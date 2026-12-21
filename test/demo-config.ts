/**
 * The config of the demo project, as the JSON configs of a workspace hold it.
 */
export const DEMO_CONFIG = {
  system: { id: "demo", name: "Demo", prefix: "DEM" },
}

/** The config of the demo project, with its link to the requirement. */
export function demoConfig(): Record<string, unknown> {
  return {
    system: { ...DEMO_CONFIG.system, tracked_impl: ["src"] },
    links: [{ srq: "SRQ-DEM-001", impl: ["src/a.ts"] }],
  }
}
