/**
 * The Cockpit in a DOM: the harness the tests of the client side share.
 *
 * The server sends the markup and the client script; the cards, the edges, the windows
 * and the explain boxes of the requirements are drawn by the script. A check of the
 * client side therefore has to run that script in a DOM — this module is the harness
 * that does it.
 */
import assert from "node:assert/strict"
import vm from "node:vm"
import { parseHTML } from "linkedom"
import { evaluateWorkspace, renderCockpitHtml } from "../src/index.js"
import type { RattorneyOngoing } from "../src/core/rattorney-types.js"
import type { WorkspaceRecords } from "../src/records/workspace-records.js"
import type { ProposalViewsBySystem } from "../src/ui/proposal-view.js"

/**
 * Click an element the way a reader does.
 *
 * The Cockpit listens for `click`, but a browser sends the whole sequence. Sending all
 * of them keeps the test honest about the page it drives.
 */
export function click(window: Window & typeof globalThis, target: Element): void {
  for (const type of ["pointerdown", "mousedown", "mouseup", "click"]) {
    target.dispatchEvent(new window.Event(type, { bubbles: true }))
  }
}

/**
 * Render the Cockpit into a DOM and let its client script build the page.
 *
 * The script is the half of the Cockpit that the server does not know: the cards, the
 * edges, the conduits and the projector are drawn by it. A check that only reads the
 * markup of the server would therefore never see them.
 *
 * The Cockpit is rendered live: the review buttons live only in the live Cockpit.
 */
export function renderCockpitInDom(
  workspaceRoot: string,
  records?: WorkspaceRecords,
  ongoing?: RattorneyOngoing,
  proposals?: ProposalViewsBySystem,
): Window & typeof globalThis {
  const html = renderCockpitHtml(evaluateWorkspace(workspaceRoot, undefined, ongoing, records), {
    liveMode: true,
    ...(proposals ? { proposals } : {}),
  })
  const start = html.indexOf("<script>")
  const end = html.indexOf("</script>")
  assert.ok(start >= 0 && end > start, "the Cockpit must carry a client script")
  const script = html.slice(start + "<script>".length, end)

  const { window } = parseHTML(html)
  /* The globals a browser hands to a page. The Cockpit asks for a few of them and
     ignores the rest. */
  const sandbox: Record<string, unknown> = {
    window,
    document: window.document,
    console,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    fetch: async () => ({ ok: true, json: async () => ({}) }),
    requestAnimationFrame: (fn: () => void) => setTimeout(fn, 0),
    cancelAnimationFrame: (id: NodeJS.Timeout) => clearTimeout(id),
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    localStorage: {
      getItem: () => null,
      setItem: () => {},
      removeItem: () => {},
    },
    navigator: window.navigator,
    location: window.location,
    URL,
    CSS: window.CSS ?? { escape: (value: string) => value },
  }
  sandbox.globalThis = sandbox
  vm.createContext(sandbox)
  vm.runInContext(script, sandbox, { timeout: 20000 })
  return window
}
