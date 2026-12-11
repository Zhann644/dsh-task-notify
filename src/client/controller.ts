/**
 * Watches the Client's unified Session status and turns it into notifications.
 *
 * `uiSession.sessionStatus` already merges running state and every pending
 * interaction domain (approval, questions, plan review). Diffing it is much
 * cheaper than retaining every Session just to read its event log. Only when a
 * running task ends do we retain that one Session briefly to read the durable
 * `turn/end` reason, which is what separates "completed" from "interrupted".
 */

import { clip, readTurnOutcome, type Language, type TurnOutcome } from './core.ts'
import type { NotificationInfo, NotificationKind } from './copy.ts'
import type {
  PendingInteractionLike,
  SessionStatusLike,
  SessionSummaryLike,
  SessionsLike,
  UiSessionLike,
} from './types.ts'

export interface SessionStatusWatcherOptions {
  readonly sessions: SessionsLike
  readonly uiSession: UiSessionLike
  readonly language: Language
  readonly canNotify: () => boolean
  readonly deliver: (info: NotificationInfo) => void
  readonly warn?: (message: string, error?: unknown) => void
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, ms) })
}

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

function pendingKind(pending: PendingInteractionLike): NotificationKind | null {
  if (pending.kind === 'approval') return 'approval'
  if (pending.kind === 'question' || pending.kind === 'plan-review') return 'question'
  return null
}

function firstQuestion(pending: PendingInteractionLike): string {
  if (!Array.isArray(pending.questions) || pending.questions.length === 0) return ''
  const first = pending.questions[0]
  if (typeof first === 'string') return clip(first, 180)
  if (typeof first !== 'object' || first === null) return ''
  const record = first as Record<string, unknown>
  return clip(text(record.question) || text(record.header), 180)
}

export class SessionStatusWatcher {
  readonly #options: SessionStatusWatcherOptions
  #previous = new Map<string, SessionStatusLike>()
  #unsubscribe: (() => void) | null = null
  #ending = new Set<string>()
  #recent = new Map<string, number>()
  #stopped = false

  constructor(options: SessionStatusWatcherOptions) {
    this.#options = options
  }

  start(): void {
    if (this.#stopped) return
    const status = this.#options.uiSession.sessionStatus
    this.#previous = new Map(status.getSnapshot())
    this.#unsubscribe = status.subscribe(() => this.#onSnapshot(status.getSnapshot()))
  }

  stop(): void {
    this.#stopped = true
    this.#unsubscribe?.()
    this.#unsubscribe = null
    this.#previous.clear()
    this.#ending.clear()
    this.#recent.clear()
  }

  #onSnapshot(snapshot: ReadonlyMap<string, SessionStatusLike>): void {
    if (this.#stopped) return
    const previous = this.#previous
    for (const [sessionId, status] of snapshot) {
      const before = previous.get(sessionId)
      if (before === undefined) continue

      if (before.running === true && status.running === false) {
        void this.#onTurnEnd(sessionId)
      }

      const pending = status.pendingInteraction
      const oldPending = before.pendingInteraction
      if (pending !== undefined && (oldPending === undefined || oldPending.key !== pending.key || oldPending.kind !== pending.kind)) {
        this.#onPending(sessionId, pending)
      }
    }
    this.#previous = new Map(snapshot)
  }

  #onPending(sessionId: string, pending: PendingInteractionLike): void {
    if (!this.#options.canNotify()) return
    const kind = pendingKind(pending)
    if (kind === null) return
    const summary = this.#summary(sessionId)
    if (summary?.origin === 'subagent') return

    const key = `${kind}:${sessionId}:${pending.key}`
    if (this.#isRecent(key, 4000)) return
    this.#mark(key)

    const info: NotificationInfo = {
      kind,
      sessionId,
      sessionTitle: this.#title(sessionId, summary),
      ...(kind === 'question' ? { question: firstQuestion(pending) } : {}),
      ...(kind === 'approval'
        ? {
            toolName: text(pending.toolName),
            reason: this.#resolveReason(pending),
          }
        : {}),
    }
    this.#deliver(info)
  }

  async #onTurnEnd(sessionId: string): Promise<void> {
    if (!this.#options.canNotify() || this.#ending.has(sessionId)) return
    this.#ending.add(sessionId)
    try {
      const outcome = await this.#readOutcome(sessionId)
      if (outcome === null || this.#stopped || !this.#options.canNotify()) return

      const summary = this.#summary(sessionId)
      if (summary?.origin === 'subagent') return
      // A turn that ended because it is waiting for approval/question has
      // already produced that more useful notification.
      if (this.#previous.get(sessionId)?.pendingInteraction !== undefined) return

      const key = `turn:${sessionId}:${String(outcome.turn ?? 'latest')}:${outcome.kind}`
      if (this.#isRecent(key, 5000)) return
      this.#mark(key)

      this.#deliver({
        kind: outcome.kind,
        sessionId,
        sessionTitle: this.#title(sessionId, summary),
        detail: outcome.detail,
        ...(outcome.message === undefined ? {} : { message: outcome.message }),
        ...(outcome.preview === '' ? {} : { preview: outcome.preview }),
      })
    } finally {
      this.#ending.delete(sessionId)
    }
  }

  async #readOutcome(sessionId: string): Promise<TurnOutcome | null> {
    for (let attempt = 0; attempt < 4; attempt += 1) {
      if (attempt > 0) await delay(120 + attempt * 120)
      if (this.#stopped) return null
      try {
        const outcome = await this.#options.sessions.using(
          sessionId,
          { source: 'taskNotify' },
          async (reference) => {
            const binding = await reference.ready
            return readTurnOutcome(binding.eventSource.getSnapshot().entries)
          },
        )
        if (outcome !== null) return outcome
      } catch (error) {
        this.#warn('could not read the ended Session', error)
        return null
      }
    }
    return null
  }

  #summary(sessionId: string): SessionSummaryLike | undefined {
    return this.#options.sessions.list.getSnapshot().byId[sessionId]
  }

  #deliver(info: NotificationInfo): void {
    try {
      this.#options.deliver(info)
    } catch (error) {
      this.#warn('could not deliver a notification', error)
    }
  }

  #title(sessionId: string, summary = this.#summary(sessionId)): string {
    const title = summary?.displayTitle?.trim() || summary?.title?.trim()
    if (title) return title
    return this.#options.language === 'zh'
      ? `会话 ${sessionId.slice(0, 8)}`
      : `Session ${sessionId.slice(0, 8)}`
  }

  #resolveReason(pending: PendingInteractionLike): string {
    const displayed = pending.displayReason
    if (typeof displayed === 'string') return clip(displayed, 180)
    if (typeof displayed === 'object' && displayed !== null && !Array.isArray(displayed)) {
      const record = displayed as Record<string, unknown>
      const preferred = text(record[this.#options.language]) || text(record.en) || text(record.zh)
      if (preferred) return clip(preferred, 180)
    }
    return clip(text(pending.reason), 180)
  }

  #isRecent(key: string, windowMs: number): boolean {
    const at = this.#recent.get(key)
    return at !== undefined && Date.now() - at < windowMs
  }

  #mark(key: string): void {
    const now = Date.now()
    if (this.#recent.size > 256) {
      for (const [entry, at] of this.#recent) {
        if (now - at > 120_000) this.#recent.delete(entry)
      }
    }
    this.#recent.set(key, now)
  }

  #warn(message: string, error?: unknown): void {
    try {
      if (this.#options.warn !== undefined) this.#options.warn(message, error)
      else console.warn(`[dsh-task-notify] ${message}`, error)
    } catch {
      // Diagnostics must never break status handling.
    }
  }
}
