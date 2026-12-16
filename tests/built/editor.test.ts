import assert from 'node:assert/strict'
import test from 'node:test'
import { JSDOM } from 'jsdom'
import { act, createElement } from 'react'
import { thread } from './worker'
import type { RequestData } from '../../src/types'

// JSDOM supplies the editor DOM. Resolve after the real compiled worker
// responds, without assuming how fast a machine can run ngspice.
function gate() {
  let resolve!: () => void
  let reject!: (e: Error) => void
  const ready = new Promise<void>((yes, no) => {
    resolve = yes
    reject = no
  })
  return { ready, resolve, reject }
}
let next = gate()
class Bridge {
  worker = thread()
  onmessage?: (event: { data: unknown }) => void
  postMessage(data: RequestData) {
    const job = next
    this.worker.once('error', job.reject)
    this.worker.once('message', (data) => {
      this.onmessage?.({ data })
      job.resolve()
    })
    this.worker.postMessage(data)
  }
  terminate() {
    void this.worker.terminate()
  }
}

test(
  'double-clicking the captured schematic switch recalculates LED current and supports undo',
  { timeout: 25000 },
  async () => {
    const dom = new JSDOM('<!doctype html><main></main>', {
      url: 'https://example.org/#example=First%20light',
    })
    const { window } = dom
    const { document, location, history, localStorage, Element, HTMLElement, SVGElement } = window
    Object.assign(window, { setTimeout, clearTimeout })
    Object.assign(globalThis, {
      IS_REACT_ACT_ENVIRONMENT: true,
      window,
      document,
      location,
      history,
      localStorage,
      Element,
      HTMLElement,
      SVGElement,
      Worker: Bridge,
      matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
      ResizeObserver: class {
        observe() {}
        disconnect() {}
      },
    })
    const { createRoot } = await import('react-dom/client')
    const { default: App } = await import('../../src/App')
    const root = createRoot(document.querySelector('main')!)
    const symbol = () => document.querySelector('[data-part="S1"]')!
    const current = () => document.querySelector('.dc-readings strong')?.textContent ?? 'missing'
    const settle = async () => {
      await act(async () => {
        await next.ready
      })
      next = gate()
    }
    try {
      await act(() => root.render(createElement(App)))
      const count = document.querySelectorAll('.part-card').length
      const parts = document.querySelectorAll('.part').length
      assert.equal(count, 46)
      assert.equal(parts, 5)
      assert.equal(document.querySelectorAll('.connection').length, 5)
      console.log(`Rendered ${count} parts in the catalog and ${parts} symbols`)
      await settle()
      const on = current()
      assert.match(on, /^8\.53\d+ mA$/)
      assert.match(symbol().textContent ?? '', /Closed/)
      // Pointer capture sends the event to the root SVG, even though
      // the element at the release coordinates belongs to S1.
      document.elementFromPoint = () => symbol().querySelector('path')!
      const svg = document.querySelector('svg.schematic')!
      await act(() => {
        svg.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }))
      })
      assert.match(symbol().textContent ?? '', /Open/)
      assert.equal(current(), 'missing', 'the old reading must vanish before recalculation')
      await settle()
      const off = current()
      assert.match(off, /^3\.80\d+ nA$/)
      await act(() => {
        document.querySelector<HTMLButtonElement>('[title="Undo"]')!.click()
      })
      assert.match(symbol().textContent ?? '', /Closed/)
      await settle()
      assert.equal(current(), on)
      console.log(`Switch ${on} to ${off} to ${current()}`)
      const resistor = document.querySelector('[data-part="R1"]')!
      await act(() => {
        resistor.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      })
      const input = document.querySelector<HTMLInputElement>('.number-control input')!
      assert.equal(input.value, '330')
      // The same suffix entry used in the first experiment in the README.
      await act(() => {
        input.focus()
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, '2k')
        input.dispatchEvent(new window.Event('input', { bubbles: true }))
      })
      await act(() => {
        input.blur()
      })
      await settle()
      assert.equal(current(), '1.483 mA')
      assert.equal(input.value, '2')
      assert.equal(document.querySelector<HTMLSelectElement>('[aria-label="Resistance unit"]')!.value, '1000')
    } finally {
      await act(() => root.unmount())
      window.close()
    }
  },
)
