/** Same notification path for real task events and the test page. */

import { composeNotification, type Language, type NotificationInfo } from './copy.ts'
import type { NotificationGate } from './permissions.ts'

function iconUrl(): string {
  try {
    return new URL('favicon.svg', document.baseURI).href
  } catch {
    return '/favicon.svg'
  }
}

function languageTag(): string {
  try {
    return typeof navigator === 'undefined' ? 'en' : navigator.language
  } catch {
    return 'en'
  }
}

export class NotificationDispatcher {
  readonly #gate: NotificationGate
  readonly #language: Language

  constructor(gate: NotificationGate, language: Language) {
    this.#gate = gate
    this.#language = language
  }

  /** Build and show one OS notification; false when permission or the browser refused it. */
  send(info: NotificationInfo): boolean {
    const text = composeNotification(info, this.#language)
    const turnLevel = info.kind === 'completed' || info.kind === 'interrupted'
    return this.#gate.notify(text.title, {
      body: text.body,
      tag: turnLevel ? `dsh-turn-${info.sessionId}` : `dsh-${info.kind}-${info.sessionId}`,
      icon: iconUrl(),
      lang: languageTag(),
      silent: false,
      requireInteraction: info.kind === 'approval' || info.kind === 'question',
    })
  }
}
