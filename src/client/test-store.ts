/** React-free open/closed state for the URL/command/shortcut test page. */

export class TestPageStore {
  #open = false
  readonly #listeners = new Set<() => void>()

  readonly getSnapshot = (): boolean => this.#open

  readonly subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => { this.#listeners.delete(listener) }
  }

  show(): void {
    if (this.#open) return
    this.#open = true
    this.#publish()
  }

  hide(): void {
    if (!this.#open) return
    this.#open = false
    this.#publish()
  }

  toggle(): void {
    if (this.#open) this.hide()
    else this.show()
  }

  #publish(): void {
    for (const listener of this.#listeners) listener()
  }
}
