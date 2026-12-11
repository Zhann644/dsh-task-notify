/**
 * Host entry for `dsh-task-notify`.
 *
 * Notifications are produced by the browser, not the Host: the client and the
 * server may live on different machines, so only the browser knows which
 * desktop belongs to the person watching the task. This half exists solely so
 * the bundle is a normal Cordis entry with a stable id; it installs no
 * services, routes, or timers.
 */
export const name = 'dsh-task-notify'

/** No Host-side behavior. */
export function apply(): void {
  console.log('[dsh-task-notify] host entry loaded; notifications are created by the browser')
}
