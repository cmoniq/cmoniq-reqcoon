import { renameSync, writeFileSync } from "node:fs"
import { reportWarning } from "../logging/output.js"
import { eventOf } from "../logging/events.js"
import { reportFileWarning } from "../cli-refusals.js"

/**
 * The report file of the Cockpit.
 *
 * The file is written again and again while the Cockpit runs, so that a reader of it sees
 * the report of the workspace as it is now. The file is written aside and renamed, so that
 * a reader never sees half a report.
 */
export async function writeReportFile(port: number, target: string): Promise<void> {
  try {
    // connection: outside — the web interface of reqcoon itself
    const response = await fetch(`http://127.0.0.1:${port}/api/report`)
    if (!response.ok) throw new Error(`the cockpit answered ${response.status}`)
    const payload = await response.text()
    const temporary = `${target}.tmp`
    writeFileSync(temporary, payload)
    renameSync(temporary, target)
  } catch (err) {
    reportWarning(
      reportFileWarning(err instanceof Error ? err.message : String(err)),
      eventOf("reqcoon", "ui", "warned"),
    )
  }
}
