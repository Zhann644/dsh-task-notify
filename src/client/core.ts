/**
 * Pure session-event helpers. Kept free of DOM and Cordis so the decisions that
 * matter — what a turn end means and what text a notification carries — are
 * testable without a browser.
 */

export type Language = 'zh' | 'en'

export type TurnOutcomeKind = 'completed' | 'interrupted'

/** Stable detail code plus an optional provider/Host message. */
export interface TurnOutcome {
  readonly kind: TurnOutcomeKind
  /** `completed`, `stopped`, `error`, `max-tokens`, `interrupted`, or `aborted`. */
  readonly detail: string
  /** Raw failure text from the turn-end reason, already clipped by the caller. */
  readonly message?: string
  /** Text of the last assistant message in the same turn, clipped for a notification. */
  readonly preview: string
  /** Durable turn number when the window still carries it. */
  readonly turn?: number
}

interface EventLike {
  readonly type?: unknown
  readonly data?: unknown
}

interface EntryLike {
  readonly type?: unknown
  readonly event?: EventLike
}

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined
}

export function clip(value: string, max: number): string {
  const text = value.replace(/\s+/g, ' ').trim()
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - 1)).trimEnd()}…`
}

/** Read every text block out of an LLM content value. */
export function contentText(content: unknown): string {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => {
        const block = record(part)
        return block?.type === 'text' && typeof block.text === 'string' ? block.text : ''
      })
      .filter((text) => text !== '')
      .join('\n')
  }
  const block = record(content)
  return typeof block?.text === 'string' ? block.text : ''
}

/** Interpret the durable `turn/end` reason across the string and object generations. */
export function classifyTurnEnd(reason: unknown): Pick<TurnOutcome, 'kind' | 'detail' | 'message'> | null {
  if (typeof reason === 'string') {
    if (reason === 'completed') return { kind: 'completed', detail: 'completed' }
    if (reason === 'aborted') return { kind: 'interrupted', detail: 'stopped' }
    if (reason === 'error') return { kind: 'interrupted', detail: 'error' }
    if (reason === 'max-tokens') return { kind: 'interrupted', detail: 'max-tokens' }
    if (reason === 'interrupted') return { kind: 'interrupted', detail: 'interrupted' }
    return null
  }

  const value = record(reason)
  if (value === undefined) return { kind: 'completed', detail: 'completed' }

  switch (value.kind) {
    case 'completed':
      return { kind: 'completed', detail: 'completed' }
    case 'blocked':
    case 'forked':
      // Waiting for the user is announced by the pending-interaction channel;
      // a fork marker is not a finished task the person asked to run.
      return null
    case 'aborted': {
      const cause = record(value.reason)?.kind
      if (cause === 'parent' || cause === 'disposed') return null
      return { kind: 'interrupted', detail: cause === 'user' ? 'stopped' : 'aborted' }
    }
    case 'error': {
      const error = record(value.error)
      const message = typeof error?.message === 'string' ? error.message : ''
      return { kind: 'interrupted', detail: 'error', ...(message === '' ? {} : { message }) }
    }
    case 'max-tokens':
      return { kind: 'interrupted', detail: 'max-tokens' }
    case 'interrupted':
      return { kind: 'interrupted', detail: 'interrupted' }
    default:
      return { kind: 'completed', detail: 'completed' }
  }
}

/**
 * Fold a loaded Session window into the latest turn outcome.
 * @param entries - the Session event window currently loaded by the controller.
 * @returns the last closed turn's outcome, or null while the window has no
 *   closed turn (the caller may retry as the live tail advances).
 */
export function readTurnOutcome(entries: readonly EntryLike[]): TurnOutcome | null {
  let lastEnd: EventLike | undefined
  let lastAssistantAny = ''
  const assistantByTurn = new Map<number, string>()

  for (const entry of entries) {
    if (entry?.type !== 'event') continue
    const event = entry.event
    if (event === undefined || typeof event.type !== 'string') continue

    if (event.type === 'assistant/message') {
      const data = record(event.data)
      const message = record(data?.message)
      const text = clip(contentText(message?.content), 180)
      if (text === '') continue
      lastAssistantAny = text
      const turn = data?.turn
      if (typeof turn === 'number') assistantByTurn.set(turn, text)
    } else if (event.type === 'turn/end') {
      lastEnd = event
    }
  }

  if (lastEnd === undefined) return null
  const data = record(lastEnd.data)
  const reason = classifyTurnEnd(data?.reason)
  if (reason === null) return null
  const turn = typeof data?.turn === 'number' ? data.turn : undefined
  const preview = turn === undefined ? lastAssistantAny : (assistantByTurn.get(turn) ?? lastAssistantAny)
  return {
    ...reason,
    preview,
    ...(turn === undefined ? {} : { turn }),
  }
}
