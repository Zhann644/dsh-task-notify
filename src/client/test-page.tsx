/**
 * A URL-gated test page. It is not reachable from normal DSH navigation:
 * open the Web UI with `?task-notify-test=1` (or `#task-notify-test`) and the
 * same shell.overlay entry renders this panel instead of the fallback warning.
 * Every button goes through the real permission gate and dispatcher.
 */

import { Button, Modal } from '@deepseek-ai/dsh-client-ui-primitives'
import { useState } from 'react'
import type {
  Language,
  NotificationInfo,
  NotificationKind,
  NoticeReason,
} from './copy.ts'
import type { NoticeStore } from './overlay-store.ts'
import type { NotificationGate } from './permissions.ts'

interface TestPageProps {
  readonly language: Language
  readonly gate: NotificationGate
  readonly store: NoticeStore
  readonly onSend: (info: NotificationInfo) => boolean
  readonly onClose: () => void
}

const TEXT = {
  zh: {
    title: '系统通知测试',
    description: '点击下面的按钮，检查操作系统是否显示通知、是否播放声音。这个页面只在 URL 带 ?task-notify-test=1 时出现，正常使用不会显示。',
    notifications: '发送测试系统通知',
    completed: '任务完成',
    interrupted: '任务中断',
    approval: '等待审批',
    question: '等待回答',
    status: '当前状态',
    permission: '通知权限',
    secure: '安全上下文',
    request: '请求通知权限',
    recheck: '重新检测',
    warning: '测试 DSH 原生警告弹窗',
    unsupported: '模拟不支持',
    insecure: '模拟非安全连接',
    denied: '模拟权限拒绝',
    sendFailed: '模拟发送失败',
    sent: '已请求系统通知。如果系统没有显示，请检查系统通知设置和勿扰模式。',
    notSent: '没有发送成功：请先授予通知权限，并确认页面是 HTTPS 或 localhost。',
    close: '关闭测试页',
    yes: '是',
    no: '否',
  },
  en: {
    title: 'System notification test',
    description: 'Use the buttons to check whether the operating system displays the notification and plays a sound. This page only appears with ?task-notify-test=1 in the URL; normal use never shows it.',
    notifications: 'Send a test system notification',
    completed: 'Task completed',
    interrupted: 'Task interrupted',
    approval: 'Approval needed',
    question: 'Answer needed',
    status: 'Current state',
    permission: 'Notification permission',
    secure: 'Secure context',
    request: 'Request permission',
    recheck: 'Check again',
    warning: 'Test the native DSH warning',
    unsupported: 'Simulate unsupported',
    insecure: 'Simulate insecure origin',
    denied: 'Simulate denied permission',
    sendFailed: 'Simulate send failure',
    sent: 'A system notification was requested. If nothing appears, check the OS notification and Do Not Disturb settings.',
    notSent: 'Not sent: grant notification permission and use HTTPS or localhost first.',
    close: 'Close test page',
    yes: 'Yes',
    no: 'No',
  },
} as const

function samples(language: Language): Record<NotificationKind, NotificationInfo> {
  if (language === 'zh') {
    return {
      completed: {
        kind: 'completed',
        sessionId: 'test-completed',
        sessionTitle: '测试会话',
        preview: '任务已完成。这是一条系统通知测试，用来检查通知中心是否显示、是否播放声音。',
      },
      interrupted: {
        kind: 'interrupted',
        sessionId: 'test-interrupted',
        sessionTitle: '测试会话',
        detail: 'error',
        message: '模拟错误：连接超时。',
      },
      approval: {
        kind: 'approval',
        sessionId: 'test-approval',
        sessionTitle: '测试会话',
        toolName: 'bash',
        reason: '需要执行 rm -rf build 清理构建目录。',
      },
      question: {
        kind: 'question',
        sessionId: 'test-question',
        sessionTitle: '测试会话',
        question: '是否继续部署到生产环境？',
      },
    }
  }
  return {
    completed: {
      kind: 'completed',
      sessionId: 'test-completed',
      sessionTitle: 'Test session',
      preview: 'The task completed. This is a system-notification test for the notification center and its sound.',
    },
    interrupted: {
      kind: 'interrupted',
      sessionId: 'test-interrupted',
      sessionTitle: 'Test session',
      detail: 'error',
      message: 'Simulated error: the connection timed out.',
    },
    approval: {
      kind: 'approval',
      sessionId: 'test-approval',
      sessionTitle: 'Test session',
      toolName: 'bash',
      reason: 'Needs to run rm -rf build to clean the build directory.',
    },
    question: {
      kind: 'question',
      sessionId: 'test-question',
      sessionTitle: 'Test session',
      question: 'Continue deploying to production?',
    },
  }
}

export function TaskNotifyTestPage({ language, gate, store, onSend, onClose }: TestPageProps) {
  const copy = TEXT[language]
  const [message, setMessage] = useState('')
  const [, setRevision] = useState(0)

  const send = (kind: NotificationKind): void => {
    const ok = onSend(samples(language)[kind])
    setMessage(ok ? copy.sent : copy.notSent)
  }

  const request = async (): Promise<void> => {
    await gate.request()
    setRevision((value) => value + 1)
  }

  const retry = async (): Promise<void> => {
    await gate.retry()
    setRevision((value) => value + 1)
  }

  const showWarning = (reason: NoticeReason): void => {
    store.show(reason)
    onClose()
  }

  const permission = gate.permissionState

  return (
    <Modal
      open
      onClose={onClose}
      title={copy.title}
      description={copy.description}
      closeLabel={copy.close}
      footer={<Button variant="primary" onClick={onClose}>{copy.close}</Button>}
    >
      <div style={{ display: 'grid', gap: 18 }}>
        <section style={{ display: 'grid', gap: 8 }}>
          <strong>{copy.notifications}</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="outline" onClick={() => send('completed')}>{copy.completed}</Button>
            <Button variant="outline" onClick={() => send('interrupted')}>{copy.interrupted}</Button>
            <Button variant="outline" onClick={() => send('approval')}>{copy.approval}</Button>
            <Button variant="outline" onClick={() => send('question')}>{copy.question}</Button>
          </div>
        </section>

        <section style={{ display: 'grid', gap: 8 }}>
          <strong>{copy.status}</strong>
          <div style={{ color: 'var(--dsw-alias-label-secondary)' }}>
            {copy.permission}: <code>{permission}</code>
            {' · '}
            {copy.secure}: {gate.secure ? copy.yes : copy.no}
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="outline" onClick={() => { void request() }}>{copy.request}</Button>
            <Button variant="outline" onClick={() => { void retry() }}>{copy.recheck}</Button>
          </div>
        </section>

        <section style={{ display: 'grid', gap: 8 }}>
          <strong>{copy.warning}</strong>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Button variant="ghost" onClick={() => showWarning('unsupported')}>{copy.unsupported}</Button>
            <Button variant="ghost" onClick={() => showWarning('insecure')}>{copy.insecure}</Button>
            <Button variant="ghost" onClick={() => showWarning('denied')}>{copy.denied}</Button>
            <Button variant="ghost" onClick={() => showWarning('send-failed')}>{copy.sendFailed}</Button>
          </div>
        </section>

        {message === '' ? null : (
          <div style={{ color: 'var(--dsw-alias-label-secondary)', fontSize: 12 }}>{message}</div>
        )}
      </div>
    </Modal>
  )
}
