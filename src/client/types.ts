/** Structural views of the few Client services this plugin touches. */

export interface PendingInteractionLike {
  readonly key: string
  readonly kind: string
  readonly sessionId: string
  readonly questions?: unknown
  readonly toolName?: unknown
  readonly reason?: unknown
  readonly displayReason?: unknown
}

export interface SessionStatusLike {
  readonly running: boolean | undefined
  readonly pendingInteraction: PendingInteractionLike | undefined
  readonly completionUnread: boolean
}

export interface SessionSummaryLike {
  readonly id: string
  readonly title?: string
  readonly displayTitle?: string
  readonly origin?: 'subagent'
  readonly running?: boolean
}

export interface SessionListLike {
  readonly byId: Readonly<Record<string, SessionSummaryLike>>
}

export interface SessionEventLike {
  readonly type: string
  readonly data?: unknown
}

export interface SessionEventEntryLike {
  readonly type: 'event' | 'transient'
  readonly event: SessionEventLike
}

export interface SessionEventWindowLike {
  readonly entries: readonly SessionEventEntryLike[]
}

export interface SessionBindingLike {
  readonly eventSource: {
    getSnapshot(): SessionEventWindowLike
  }
}

export interface SessionReferenceLike {
  readonly ready: Promise<SessionBindingLike>
  release(): void
}

export interface SessionsLike {
  readonly list: {
    getSnapshot(): SessionListLike
    subscribe(listener: () => void): () => void
  }
  using<T>(
    target: string,
    options: { readonly source: string },
    operation: (reference: SessionReferenceLike) => T | Promise<T>,
  ): Promise<T>
}

export interface UiSessionLike {
  readonly sessionStatus: {
    getSnapshot(): ReadonlyMap<string, SessionStatusLike>
    subscribe(listener: () => void): () => void
  }
}

export interface SlotRegistryLike {
  inject(slot: string, register: () => unknown): unknown
  register(options: Record<string, unknown>, component: unknown): unknown
}

export interface ClientScopeLike {
  get<T>(service: string): T | undefined
  readonly slots: SlotRegistryLike
  effect(install: () => void | (() => void), label?: string): unknown
  inject(
    services: readonly string[],
    callback: (scope: ClientScopeLike) => void | (() => void),
  ): void
}
