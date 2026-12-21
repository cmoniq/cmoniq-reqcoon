/**
 * The session of the browser: the live flag, the token of the live mode, the report.
 *
 * These lines are the only ones the server writes into the script: the
 * script itself runs in the browser and knows nothing of the server.
 *
 * The proposals travel beside the report: they are records of the service, and the report
 * is the reading of the workspace. A proposal is shown next to the requirement it changes,
 * so the page needs both.
 */
export function renderScriptSession(
  liveMode: boolean,
  csrf: string,
  embeddedJson: string,
  embeddedProposals: string,
): string {
  return `
const LIVE = ${liveMode ? "true" : "false"};
const CSRF = ${JSON.stringify(csrf)};
let report = ${embeddedJson};
let proposals = ${embeddedProposals};
`
}
