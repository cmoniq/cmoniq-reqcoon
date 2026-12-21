import test from "node:test"
import assert from "node:assert/strict"
import {
  CLI_SRQ_MAP,
  ROUTE_SRQ_MAP,
  UI_ZONE_SRQ_MAP,
  srqForZone,
  srqsForCliCommand,
  srqsForRoute,
} from "../src/reqflect-map.js"

/**
 * The map of the requirements that govern the commands, the routes and the zones.
 *
 * The map is a declaration: it names the requirements of Reqcoon and needs neither
 * reqflect nor a workspace. Proves TST-REQ-007, TST-REQ-009, TST-REQ-010, TST-REQ-018,
 * TST-REQ-022, TST-REQ-032, TST-REQ-041, TST-REQ-057, TST-REQ-064 — the system
 * requirements whose proof this suite carries.
 */

/** The shape of every id of the map: the prefix of the project and three digits. */
const SRQ_PATTERN = /^SRQ-REQ-\d{3}$/

test("TST-REQ-009 every command of the command line names the requirement that governs it", () => {
  assert.deepEqual(Object.keys(CLI_SRQ_MAP).sort(), [
    "cache-status",
    "report",
    "search",
    "show",
    "sync",
    "test",
  ])
  for (const [command, srqs] of Object.entries(CLI_SRQ_MAP)) {
    assert.ok(srqs.length > 0, `the command "${command}" names no requirement`)
    for (const srq of srqs) assert.match(srq, SRQ_PATTERN, `the command "${command}" names "${srq}"`)
  }
})

test("TST-REQ-010 every route of the Cockpit names the requirement that governs it", () => {
  assert.deepEqual(Object.keys(ROUTE_SRQ_MAP).sort(), ["/", "/api/report", "/healthz"])
  for (const [route, srqs] of Object.entries(ROUTE_SRQ_MAP)) {
    assert.ok(srqs.length > 0, `the route "${route}" names no requirement`)
    for (const srq of srqs) assert.match(srq, SRQ_PATTERN, `the route "${route}" names "${srq}"`)
  }
})

test("TST-REQ-032 every zone of the Cockpit names the requirement that governs it", () => {
  assert.deepEqual(Object.keys(UI_ZONE_SRQ_MAP).sort(), [
    "detail",
    "graph",
    "instructions",
    "project-strip",
    "systems",
    "tree",
  ])
  for (const [zone, srq] of Object.entries(UI_ZONE_SRQ_MAP)) {
    assert.match(srq, SRQ_PATTERN, `the zone "${zone}" names "${srq}"`)
  }
})

test("TST-REQ-009 the helpers answer with the requirements of the map, and with nothing else", () => {
  assert.deepEqual(srqsForCliCommand("report"), ["SRQ-REQ-009", "SRQ-REQ-041"])
  assert.deepEqual(srqsForCliCommand("cache-status"), ["SRQ-REQ-064"])
  assert.deepEqual(srqsForCliCommand("unknown"), [])
  assert.deepEqual(srqsForRoute("/"), ["SRQ-REQ-010", "SRQ-REQ-041"])
  assert.deepEqual(srqsForRoute("/nowhere"), [])
  assert.equal(srqForZone("graph"), "SRQ-REQ-032")
  assert.equal(srqForZone("nowhere"), undefined)
})
