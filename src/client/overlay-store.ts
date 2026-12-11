/** Tiny uSES-compatible store shared by the non-React watcher and the Modal. */

import type { NoticeReason } from './copy.ts'

export interface NoticeSnapshot {
  readonly visible: boolean
  readonly reason: NoticeReason
}

export class NoticeStore {
  #snapshot: NoticeSnapshot = { visible: false, reason: 'unsupported' }
  readonly #listeners = new Set<() => void>()

  readonly getSnapshot = (): NoticeSnapshot => this.#snapshot

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  show(reason: NoticeReason): void {
    if (this.#snapshot.visible && this.#snapshot.reason === reason) return
    this.#snapshot = { visible: true, reason }
    this.#publish()
  }

  hide(): void {
    if (!this.#snapshot.visible) return
    this.#snapshot = { visible: false, reason: this.#snapshot.reason }
    this.#publish()
  }

  get visible(): boolean {
    return this.#snapshot.visible
  }

  #publish(): void {
    for (const listener of this.#listeners) listener()
  }
}
