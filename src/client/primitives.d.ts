/**
 * The DSH Web shell owns the React/primitives singleton table. The plugin's
 * bundle keeps those imports external; this declaration gives the source the
 * small prop surface this plugin uses without pinning a package version.
 */
declare module '@deepseek-ai/dsh-client-ui-primitives' {
  import type { ButtonHTMLAttributes, ComponentType, ReactNode } from 'react'

  export const Modal: ComponentType<{
    open: boolean
    onClose: () => void
    title: string
    description?: string
    closeLabel: string
    children?: ReactNode
    footer?: ReactNode
  }>

  export const Button: ComponentType<{
    variant?: 'primary' | 'ghost' | 'outline' | 'toolbar'
    size?: 'md' | 'sm'
    children?: ReactNode
  } & ButtonHTMLAttributes<HTMLButtonElement>>
}
