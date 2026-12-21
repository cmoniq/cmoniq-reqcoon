import { outgoingHeaders } from "@cmoniq/cmoniq-logging"

/**
 * The trace of the caller, on its way to the next hop.
 *
 * A call to another program carries the trace of the run that made it, so that the line of
 * the service that answers carries the trace of the call that asked for it. The headers that
 * have no value are left out: a header with an empty value is a header that says nothing.
 */
export function traceHeaders(): Record<string, string> {
  const carried: Record<string, string> = {}
  for (const [name, value] of Object.entries(outgoingHeaders())) {
    if (typeof value === "string" && value.length > 0) carried[name] = value
  }
  return carried
}
