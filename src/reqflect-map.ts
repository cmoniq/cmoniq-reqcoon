/**
 * The requirements that govern the commands, the routes and the zones of Reqcoon.
 *
 * The map is a declaration and nothing else: it names the requirements, it never looks
 * for them, and it does not need reqflect to be installed. A host that shows the map
 * keeps its own behaviour when reqflect is absent (SRQ-RFL-003).
 */

/** The requirements that govern the commands of the command line. */
export const CLI_SRQ_MAP: Readonly<Record<string, readonly string[]>> = {
  report: ["SRQ-REQ-009", "SRQ-REQ-041"],
  search: ["SRQ-REQ-009", "SRQ-REQ-022"],
  show: ["SRQ-REQ-009", "SRQ-REQ-022"],
  test: ["SRQ-REQ-009", "SRQ-REQ-057"],
  "cache-status": ["SRQ-REQ-064"],
  sync: ["SRQ-REQ-064"],
}

/** The requirements that govern the routes of the Cockpit. */
export const ROUTE_SRQ_MAP: Readonly<Record<string, readonly string[]>> = {
  "/": ["SRQ-REQ-010", "SRQ-REQ-041"],
  "/api/report": ["SRQ-REQ-009", "SRQ-REQ-041"],
  "/healthz": ["SRQ-REQ-011", "SRQ-REQ-064"],
}

/**
 * The requirement that governs each zone of the Cockpit.
 *
 * The zone is the part of the page that a requirement is about; the element of reqflect
 * carries the id of that requirement and shows the chip of it.
 */
export const UI_ZONE_SRQ_MAP: Readonly<Record<string, string>> = {
  graph: "SRQ-REQ-032",
  tree: "SRQ-REQ-022",
  systems: "SRQ-REQ-007",
  "project-strip": "SRQ-REQ-041",
  instructions: "SRQ-REQ-018",
  detail: "SRQ-REQ-010",
}

/** The requirements that govern a command of the command line. */
export function srqsForCliCommand(command: string): readonly string[] {
  return CLI_SRQ_MAP[command] ?? []
}

/** The requirements that govern a route of the Cockpit. */
export function srqsForRoute(path: string, routes: Readonly<Record<string, readonly string[]>> = ROUTE_SRQ_MAP): readonly string[] {
  const found = routes[path]
  return found ? [...found] : []
}

/** The requirement that governs a zone of the Cockpit. */
export function srqForZone(zone: string): string | undefined {
  return UI_ZONE_SRQ_MAP[zone]
}
