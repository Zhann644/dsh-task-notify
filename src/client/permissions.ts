/**
 * Browser Notification permission gate.
 *
 * The plugin never talks to the Host: the person watching DSH may be on a
 * different machine, so the system notification must be created by the page's
 * own browser. This class owns permission acquisition, the unsupported-state
 * warning, and the actual `new Notification(...)` call.
 */

import type { NoticeStore } from './overlay-store.ts'

type PermissionMode = 'ok' | 'unsupported' | 'insecure' | 'denied' | 'request-failed'
type PermissionResult = NotificationPermission | 'error'

function notificationCtor(): typeof Notification | undefined {
  try {
    return typeof window !== 'undefined' && typeof window.Notification === 'function'
      ? window.Notification
      : undefined
  } catch {
    return undefined
  }
}

function secureContext(): boolean {
  try {
    return typeof window === 'undefined' || window.isSecureContext !== false
  } catch {
    return true
  }
}

function askPermission(ctor: typeof Notification): Promise<NotificationPermission> {
  return new Promise((resolve, reject) => {
    let settled = false
    const settle = (value: NotificationPermission): void => {
      if (settled) return
      settled = true
      resolve(value)
    }
    try {
      const returned = ctor.requestPermission((value) => settle(value))
      if (returned !== undefined && typeof returned.then === 'function') {
        returned.then(settle, reject)
      }
    } catch (error) {
      reject(error)
    }
  })
}

export class NotificationGate {
  readonly #store: NoticeStore
  #mode: PermissionMode = 'ok'
  #requesting = false
  #gestureArmed = false
  #gestureHandler: (() => void) | null = null
  #permissionStatus: PermissionStatus | null = null
  #disposed = false

  constructor(store: NoticeStore) {
    this.#store = store
  }

  get canNotify(): boolean {
    if (this.#disposed) return false
    const ctor = notificationCtor()
    return ctor !== undefined && secureContext() && ctor.permission === 'granted'
  }

  /** Current browser permission, or `unsupported` when the API is absent. */
  get permissionState(): NotificationPermission | 'unsupported' {
    const ctor = notificationCtor()
    return ctor === undefined ? 'unsupported' : ctor.permission
  }

  /** Whether this page can use the Notification API at all. */
  get secure(): boolean {
    return secureContext()
  }

  start(): void {
    if (this.#disposed) return
    if (!this.#detect()) {
      this.#showMode()
      return
    }
    this.#watchPermission()
    const ctor = notificationCtor()
    if (ctor === undefined) {
      this.#mode = 'unsupported'
      this.#showMode()
      return
    }
    if (ctor.permission === 'granted') {
      this.#store.hide()
      return
    }
    if (ctor.permission === 'denied') {
      this.#mode = 'denied'
      this.#showMode()
      return
    }
    // Ask once without a gesture (some browsers allow it); a dismissed or
    // gesture-required prompt leaves the one-shot gesture listener armed.
    this.#armGesture()
    void this.request()
  }

  stop(): void {
    this.#disposed = true
    this.#disarmGesture()
    try {
      this.#permissionStatus?.removeEventListener?.('change', this.#onPermissionChange)
    } catch {
      // Older PermissionStatus implementations are callback-only.
    }
    this.#permissionStatus = null
  }

  async retry(): Promise<void> {
    if (this.#disposed) return
    if (!this.#detect()) {
      this.#showMode()
      return
    }
    const ctor = notificationCtor()
    if (ctor === undefined) {
      this.#mode = 'unsupported'
      this.#showMode()
      return
    }
    if (ctor.permission === 'granted') {
      this.#mode = 'ok'
      this.#store.hide()
      this.#disarmGesture()
      return
    }
    this.#store.hide()
    this.#armGesture()
    await this.request()
  }

  async request(): Promise<PermissionResult> {
    if (this.#disposed || this.#requesting) return 'default'
    const ctor = notificationCtor()
    if (ctor === undefined) {
      this.#mode = 'unsupported'
      this.#showMode()
      return 'error'
    }
    if (!secureContext()) {
      this.#mode = 'insecure'
      this.#showMode()
      return 'error'
    }
    if (ctor.permission === 'granted') {
      this.#mode = 'ok'
      this.#store.hide()
      return 'granted'
    }
    if (ctor.permission === 'denied') {
      this.#mode = 'denied'
      this.#showMode()
      return 'denied'
    }

    this.#requesting = true
    try {
      const result = await askPermission(ctor)
      if (result === 'granted') {
        this.#mode = 'ok'
        this.#store.hide()
        this.#disarmGesture()
        return 'granted'
      }
      if (result === 'denied') {
        this.#mode = 'denied'
        this.#showMode()
        this.#disarmGesture()
        return 'denied'
      }
      return 'default'
    } catch {
      this.#mode = 'request-failed'
      this.#showMode()
      return 'error'
    } finally {
      this.#requesting = false
      if (!this.#disposed && this.#mode === 'ok' && ctor.permission === 'default') {
        this.#armGesture()
      }
    }
  }

  /** Send one OS notification through the browser; false when it could not be created. */
  notify(title: string, options: NotificationOptions): boolean {
    if (this.#disposed || !this.canNotify) return false
    const ctor = notificationCtor()
    if (ctor === undefined) return false
    try {
      const notification = new ctor(title, options)
      notification.onclick = () => {
        try {
          window.focus()
        } catch {
          // Window focus is best effort.
        }
        notification.close()
      }
      return true
    } catch (error) {
      // A granted permission is not a guarantee: mobile browsers reject the
      // constructor entirely and some desktop settings suppress it.
      this.#mode = 'ok'
      this.#store.show('send-failed')
      console.warn('[dsh-task-notify] could not display the system notification', error)
      return false
    }
  }

  #detect(): boolean {
    const ctor = notificationCtor()
    if (ctor === undefined) {
      this.#mode = 'unsupported'
      return false
    }
    if (!secureContext()) {
      this.#mode = 'insecure'
      return false
    }
    if (ctor.permission === 'denied') {
      this.#mode = 'denied'
      return false
    }
    this.#mode = 'ok'
    return true
  }

  #showMode(): void {
    if (this.#disposed) return
    if (this.#mode === 'unsupported') this.#store.show('unsupported')
    else if (this.#mode === 'insecure') this.#store.show('insecure')
    else if (this.#mode === 'denied') this.#store.show('denied')
    else if (this.#mode === 'request-failed') this.#store.show('request-failed')
  }

  #watchPermission(): void {
    if (this.#disposed || typeof navigator === 'undefined' || navigator.permissions === undefined) return
    try {
      void navigator.permissions.query({ name: 'notifications' }).then((status) => {
        if (this.#disposed) return
        this.#permissionStatus = status
        try {
          status.addEventListener('change', this.#onPermissionChange)
        } catch {
          // Callback-only PermissionStatus cannot be observed; the explicit
          // retry button and the next page load still re-check.
        }
      }).catch(() => {
        // Permissions API is optional.
      })
    } catch {
      // Permissions API is optional.
    }
  }

  readonly #onPermissionChange = (): void => {
    if (this.#disposed) return
    const state = this.#permissionStatus?.state
    if (state === 'granted') {
      this.#mode = 'ok'
      this.#store.hide()
      this.#disarmGesture()
      return
    }
    if (state === 'denied') {
      this.#mode = 'denied'
      this.#showMode()
      this.#disarmGesture()
      return
    }
    this.#mode = 'ok'
    this.#store.hide()
    this.#armGesture()
  }

  #armGesture(): void {
    if (this.#gestureArmed || this.#disposed || typeof document === 'undefined') return
    this.#gestureArmed = true
    const handler = (): void => {
      this.#disarmGesture()
      void this.request()
    }
    this.#gestureHandler = handler
    document.addEventListener('pointerdown', handler, { capture: true, once: true })
    document.addEventListener('keydown', handler, { capture: true, once: true })
  }

  #disarmGesture(): void {
    const handler = this.#gestureHandler
    if (handler === null) {
      this.#gestureArmed = false
      return
    }
    if (typeof document !== 'undefined') {
      document.removeEventListener('pointerdown', handler, { capture: true })
      document.removeEventListener('keydown', handler, { capture: true })
    }
    this.#gestureHandler = null
    this.#gestureArmed = false
  }
}
