import assert from "node:assert/strict"
import { test } from "node:test"
import { SCRIPT_NODE_DETAIL } from "../src/ui/page/script/node-detail.js"
import { SCRIPT_NODE_DETAIL_ARTEFACTS } from "../src/ui/page/script/node-detail-artefacts.js"

test("reqcoon cockpit requirement and artefact detail windows link directly to rattorney ui", () => {
  assert.ok(SCRIPT_NODE_DETAIL.includes("function rattorneyTasksLink(sys, queryId)"))
  assert.ok(SCRIPT_NODE_DETAIL.includes('base + "/?project=" + encodeURIComponent(sys.id) + "&q=" + encodeURIComponent(queryId)'))
  assert.ok(SCRIPT_NODE_DETAIL.includes("Tasks in rattorney"))
  assert.ok(SCRIPT_NODE_DETAIL.includes("${rattorneyTasksLink(sys, s.id)}"))
  assert.ok(SCRIPT_NODE_DETAIL_ARTEFACTS.includes("rattorneyTasksLink(sys, art.id)"))
})
