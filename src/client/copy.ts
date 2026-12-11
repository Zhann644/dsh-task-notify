/** Every user-visible string the plugin owns, in the two supported languages. */

import type { Language } from './core.ts'

export type { Language } from './core.ts'

export type NotificationKind = 'completed' | 'interrupted' | 'approval' | 'question'

export type NoticeReason =
  | 'unsupported'
  | 'insecure'
  | 'denied'
  | 'request-failed'
  | 'send-failed'

export interface NotificationInfo {
  readonly kind: NotificationKind
  readonly sessionId: string
  readonly sessionTitle: string
  readonly detail?: string
  readonly message?: string
  readonly preview?: string
  readonly question?: string
  readonly toolName?: string
  readonly reason?: string
}

export interface NotificationText {
  readonly title: string
  readonly body: string
}

export interface NoticeText {
  readonly title: string
  readonly description: string
  readonly close: string
  readonly retry: string
}

/** Pick the copy language from the browser, defaulting to English. */
export function detectLanguage(language = browserLanguage()): Language {
  return language.toLowerCase().startsWith('zh') ? 'zh' : 'en'
}

function browserLanguage(): string {
  try {
    return typeof navigator === 'undefined' ? 'en' : navigator.language
  } catch {
    return 'en'
  }
}

/** Resolve a `{ zh, en }` presentation reason from a Host/Host-bridge value. */
export function resolveDisplayReason(value: unknown, language: Language): string {
  if (typeof value === 'string') return value
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return ''
  const record = value as Record<string, unknown>
  const preferred = record[language]
  if (typeof preferred === 'string') return preferred
  const fallback = language === 'zh' ? record.en : record.zh
  return typeof fallback === 'string' ? fallback : ''
}

function titleFor(kind: NotificationKind, language: Language): string {
  if (language === 'zh') {
    if (kind === 'completed') return 'DSH · 任务完成'
    if (kind === 'interrupted') return 'DSH · 任务中断'
    if (kind === 'approval') return 'DSH · 等待审批'
    return 'DSH · 等待回答'
  }
  if (kind === 'completed') return 'DSH · Task completed'
  if (kind === 'interrupted') return 'DSH · Task interrupted'
  if (kind === 'approval') return 'DSH · Approval needed'
  return 'DSH · Answer needed'
}

function detailFor(info: NotificationInfo, language: Language): string {
  if (info.kind === 'question') {
    return info.question?.trim() || (language === 'zh' ? '有一个问题等待你回答。' : 'A question is waiting for your answer.')
  }
  if (info.kind === 'approval') {
    const prefix = info.toolName
      ? language === 'zh'
        ? `工具 ${info.toolName} 等待审批。`
        : `Tool ${info.toolName} is waiting for approval.`
      : language === 'zh'
        ? '有一个审批等待你处理。'
        : 'An approval is waiting for you.'
    const reason = info.reason?.trim()
    return reason ? `${prefix}\n${reason}` : prefix
  }
  if (info.kind === 'completed') {
    return info.preview?.trim() || (language === 'zh' ? '本轮已完成。' : 'The turn completed.')
  }

  const message = info.message?.trim()
  if (language === 'zh') {
    const base = info.detail === 'stopped'
      ? '任务已被停止。'
      : info.detail === 'max-tokens'
        ? '任务达到输出上限后中断。'
        : info.detail === 'error'
          ? '任务出错中断。'
          : info.detail === 'aborted'
            ? '任务被中止。'
            : '任务异常中断。'
    return message ? `${base}\n${message}` : base
  }
  const base = info.detail === 'stopped'
    ? 'The task was stopped.'
    : info.detail === 'max-tokens'
      ? 'The task stopped at the output limit.'
      : info.detail === 'error'
        ? 'The task failed.'
        : info.detail === 'aborted'
          ? 'The task was cancelled.'
          : 'The task was interrupted.'
  return message ? `${base}\n${message}` : base
}

/** Build the OS-notification title and body. */
export function composeNotification(info: NotificationInfo, language: Language): NotificationText {
  const detail = detailFor(info, language)
  const session = language === 'zh' ? `会话：${info.sessionTitle}` : `Session: ${info.sessionTitle}`
  const body = info.kind === 'completed' && info.preview?.trim()
    ? `${session}\n${info.preview.trim()}`
    : `${session}\n${detail}`
  return {
    title: titleFor(info.kind, language),
    body: body.length > 420 ? `${body.slice(0, 419).trimEnd()}…` : body,
  }
}

/** Native-DSH modal copy for the unsupported/denied warning. */
export function noticeCopy(reason: NoticeReason, language: Language): NoticeText {
  if (language === 'zh') {
    const shared = '任务完成、等待审批或回答、任务中断时将不会有系统提示。'
    if (reason === 'insecure') {
      return {
        title: '系统通知需要安全连接',
        description: `浏览器只允许 HTTPS 或 localhost 页面发送系统通知。当前页面不是安全连接，${shared}`,
        close: '知道了',
        retry: '重新检测',
      }
    }
    if (reason === 'denied') {
      return {
        title: '系统通知已被关闭',
        description: `浏览器已阻止本站发送系统通知。请在浏览器的站点设置中允许通知后刷新页面。${shared}`,
        close: '知道了',
        retry: '重新检测',
      }
    }
    if (reason === 'request-failed') {
      return {
        title: '无法启用系统通知',
        description: `浏览器没有授予通知权限。请在站点设置中允许通知后刷新页面。${shared}`,
        close: '知道了',
        retry: '重新检测',
      }
    }
    if (reason === 'send-failed') {
      return {
        title: '系统通知发送失败',
        description: `浏览器拒绝显示系统通知。请检查站点通知权限和系统勿扰模式。${shared}`,
        close: '知道了',
        retry: '重新检测',
      }
    }
    return {
      title: '系统通知不可用',
      description: `当前浏览器或系统不支持网页系统通知。${shared}`,
      close: '知道了',
      retry: '重新检测',
    }
  }

  const shared = 'Task completion, pending approvals or questions, and interrupted turns will not produce a system prompt.'
  if (reason === 'insecure') {
    return {
      title: 'System notifications need a secure connection',
      description: `Browsers only allow system notifications on HTTPS or localhost pages. This page is not a secure context. ${shared}`,
      close: 'Got it',
      retry: 'Check again',
    }
  }
  if (reason === 'denied') {
    return {
      title: 'System notifications are blocked',
      description: `The browser is blocking notifications for this site. Allow notifications in the site settings and reload the page. ${shared}`,
      close: 'Got it',
      retry: 'Check again',
    }
  }
  if (reason === 'request-failed') {
    return {
      title: 'System notifications could not be enabled',
      description: `The browser did not grant notification permission. Allow notifications in the site settings and reload the page. ${shared}`,
      close: 'Got it',
      retry: 'Check again',
    }
  }
  if (reason === 'send-failed') {
    return {
      title: 'System notification failed',
      description: `The browser refused to display the system notification. Check the site notification permission and the system Do Not Disturb setting. ${shared}`,
      close: 'Got it',
      retry: 'Check again',
    }
  }
  return {
    title: 'System notifications are unavailable',
    description: `This browser or operating system does not support web system notifications. ${shared}`,
    close: 'Got it',
    retry: 'Check again',
  }
}
