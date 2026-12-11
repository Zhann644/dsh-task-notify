/**
 * Browser half: one shell-overlay entry (normally rendering nothing), a
 * permission gate, and a Session-status watcher that creates system
 * notifications. The Host is deliberately uninvolved: client and server may be
 * different machines, and only this browser knows which desktop to notify.
 */

import { createElement } from 'react'
import { detectLanguage } from './copy.ts'
import { SessionStatusWatcher } from './controller.ts'
import { NotificationDispatcher } from './dispatcher.ts'
import { NoticeStore } from './overlay-store.ts'
import { TaskNotifyOverlay } from './overlay.tsx'
import { NotificationGate } from './permissions.ts'
import { TestPageStore } from './test-store.ts'
import type { ClientScopeLike, SessionsLike, UiSessionLike } from './types.ts'

/** The slot registry is the only hard dependency for the fallback warning. */
export const inject = ['slots']

interface CommandUiLike {
  register(command: {
    name: string
    label: () => string
    available: () => boolean
    ui: { kind: 'action'; run: () => void }
  }): () => void
}

function installTestShortcut(testStore: TestPageStore): () => void {
  if (typeof window === 'undefined') return () => {}
  const onKeyDown = (event: KeyboardEvent): void => {
    if (!(event.ctrlKey || event.metaKey) || !event.altKey || !event.shiftKey) return
    if (event.key.toLowerCase() !== 't') return
    event.preventDefault()
    testStore.toggle()
  }
  window.addEventListener('keydown', onKeyDown, true)
  return () => { window.removeEventListener('keydown', onKeyDown, true) }
}

export function apply(ctx: ClientScopeLike): void {
  const store = new NoticeStore()
  const testStore = new TestPageStore()
  const language = detectLanguage()
  const gate = new NotificationGate(store)
  const dispatcher = new NotificationDispatcher(gate, language)

  // Test affordances are deliberately outside the normal DSH chrome: a
  // keyboard chord and a console hook. The URL parameter is checked by the
  // overlay itself.
  ctx.effect(() => installTestShortcut(testStore), 'dsh-task-notify: test-page shortcut')
  try {
    const target = window as unknown as Record<string, unknown>
    target.__dshTaskNotifyTest = () => { testStore.show() }
    ctx.effect(() => () => { delete target.__dshTaskNotifyTest }, 'dsh-task-notify: test-page console hook')
  } catch {
    // A non-browser embedding has no window; the shortcut is simply absent.
  }

  ctx.inject(['slots'], (scope) => {
    scope.slots.inject('shell.overlay', () => scope.slots.register(
      {
        name: 'shell.overlay',
        id: 'task-notify',
        order: 80,
      },
      () => createElement(TaskNotifyOverlay, {
        store,
        language,
        gate,
        testStore,
        onSend: (info) => dispatcher.send(info),
      }),
    ))
    scope.effect(() => {
      gate.start()
      return () => { gate.stop() }
    }, 'dsh-task-notify: notification permission gate')
  })

  // The slash-command entry is the discoverable test path. It is optional so a
  // composition without the command UI still keeps notifications working.
  ctx.inject(['commandUi'], (scope) => {
    const commandUi = scope.get<CommandUiLike>('commandUi')
    if (commandUi === undefined) return
    scope.effect(() => {
      try {
        return commandUi.register({
          name: 'task-notify-test',
          label: () => (language === 'zh' ? '系统通知测试' : 'System notification test'),
          available: () => true,
          ui: { kind: 'action', run: () => { testStore.show() } },
        })
      } catch (error) {
        console.warn('[dsh-task-notify] could not register the test command', error)
        return () => {}
      }
    }, 'dsh-task-notify: test-page command')
  })

  // Session services are core to the Web shell but load as their own client
  // plugins. Deferring the watcher keeps the permission warning independent of
  // them, and starts notifications as soon as both are present.
  ctx.inject(['sessions', 'uiSession'], (scope) => {
    const sessions = scope.get<SessionsLike>('sessions')
    const uiSession = scope.get<UiSessionLike>('uiSession')
    if (sessions === undefined || uiSession === undefined) return
    const watcher = new SessionStatusWatcher({
      sessions,
      uiSession,
      language,
      canNotify: () => gate.canNotify,
      deliver: (info) => { dispatcher.send(info) },
    })
    scope.effect(() => {
      watcher.start()
      return () => { watcher.stop() }
    }, 'dsh-task-notify: session status watcher')
  })

  console.info(
    '[dsh-task-notify] client loaded; press Ctrl+Alt+Shift+T or run /task-notify-test to open the test page',
  )
}
