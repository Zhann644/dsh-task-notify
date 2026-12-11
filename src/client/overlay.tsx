/**
 * The only surface this plugin puts into the DSH page.
 *
 * Normally it returns null. When notifications are unavailable it renders the
 * native DSH Modal warning. A URL-gated test page (`?task-notify-test=1`) takes
 * precedence so the same overlay can exercise real notifications on demand.
 */

import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { useState, useSyncExternalStore } from 'react'
import { noticeCopy, type Language, type NotificationInfo } from './copy.ts'
import type { NoticeStore } from './overlay-store.ts'
import type { NotificationGate } from './permissions.ts'
import { TaskNotifyTestPage } from './test-page.tsx'
import type { TestPageStore } from './test-store.ts'

export interface TaskNotifyOverlayProps {
  readonly store: NoticeStore
  readonly language: Language
  readonly gate: NotificationGate
  readonly testStore: TestPageStore
  readonly onSend: (info: NotificationInfo) => boolean
}

function testPageRequested(): boolean {
  if (typeof location === 'undefined') return false
  try {
    const params = new URLSearchParams(location.search)
    return params.has('task-notify-test') || location.hash === '#task-notify-test'
  } catch {
    return false
  }
}

/** Show a discoverable test button only on the loopback host used for testing. */
function loopbackTestHost(): boolean {
  if (typeof location === 'undefined') return false
  return location.hostname === '127.0.0.1'
    || location.hostname === 'localhost'
    || location.hostname === '::1'
    || location.hostname === '[::1]'
}

function clearTestPageParam(): void {
  if (typeof location === 'undefined' || typeof history === 'undefined') return
  try {
    const url = new URL(location.href)
    let changed = false
    if (url.searchParams.has('task-notify-test')) {
      url.searchParams.delete('task-notify-test')
      changed = true
    }
    if (url.hash === '#task-notify-test') {
      url.hash = ''
      changed = true
    }
    if (changed) history.replaceState(history.state, '', url)
  } catch {
    // Hiding the panel is enough if the URL cannot be rewritten.
  }
}

export function TaskNotifyOverlay({ store, language, gate, testStore, onSend }: TaskNotifyOverlayProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot)
  const storedOpen = useSyncExternalStore(testStore.subscribe, testStore.getSnapshot, testStore.getSnapshot)
  const [urlOpen, setUrlOpen] = useState(testPageRequested)
  const testOpen = urlOpen || storedOpen

  if (testOpen) {
    return (
      <TaskNotifyTestPage
        language={language}
        gate={gate}
        store={store}
        onSend={onSend}
        onClose={() => {
          setUrlOpen(false)
          testStore.hide()
          clearTestPageParam()
        }}
      />
    )
  }

  if (!snapshot.visible) {
    const showLauncher = loopbackTestHost() || gate.permissionState !== 'granted'
    if (!showLauncher) return null
    return (
      <div style={{ position: 'fixed', right: 16, bottom: 16, zIndex: 2147483000, pointerEvents: 'auto' }}>
        <Button
          size="sm"
          variant="outline"
          title={language === 'zh' ? '打开系统通知测试页' : 'Open the system notification test page'}
          onClick={() => testStore.show()}
        >
          {language === 'zh' ? '通知测试' : 'Notify test'}
        </Button>
      </div>
    )
  }
  const copy = noticeCopy(snapshot.reason, language)
  return (
    <Modal
      open
      onClose={() => store.hide()}
      title={copy.title}
      description={copy.description}
      closeLabel={copy.close}
      footer={(
        <>
          <Button
            variant="ghost"
            onClick={() => {
              store.hide()
              testStore.show()
            }}
          >
            {language === 'zh' ? '测试页' : 'Test page'}
          </Button>
          <Button variant="outline" onClick={() => { void gate.retry() }}>{copy.retry}</Button>
          <Button variant="primary" onClick={() => store.hide()}>{copy.close}</Button>
        </>
      )}
    />
  )
}
