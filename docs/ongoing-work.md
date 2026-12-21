# The ongoing work: which data reqcoon needs, and which it does not

**Status:** the data contract between reqcoon and the service of `rattorney`.
Written on 2026-11-30 for the chain `reqcoon-records` (task 5: *live ongoing work from
rattorney with read-only access*).

reqcoon shows the ongoing work of each project and the requirements that it belongs to
(SRQ-REQ-024, UC-REQ-004). To show that, it needs to know a small thing about every request
that is still open. This page writes down **what that is** — and, just as important,
**what is not**. The service of `rattorney` reduces its records to exactly this before
they leave it, so a text of a message can never reach reqcoon, not even by accident.

## 1. The data reqcoon needs

| Field | What it is | What reqcoon does with it |
|---|---|---|
| `generatedAt` | the moment the service read the records | it is the time of the data (`asOf`) |
| `records[].id` | the id of the message record | it names the work |
| `records[].session` | the session the request was raised in | it identifies the agent at work |
| `records[].branch` | the branch of the checkout, when the session names one | it is shown next to the work |
| `records[].receivedAt` | the moment the request was raised | it orders the work, newest first |
| `records[].paths` | the paths the request claims | it shows what the work touches |
| `records[].requests[].id` | the id of the request | it names the request |
| `records[].requests[].title` | the headline of the request | it is shown as the headline |
| `records[].requests[].phase` | where the request stands (see §4) | it is shown as the phase |
| `records[].requests[].requirements` | the ids of the requirements it cites: the project, and the PRQs, UCs and SRQs | it binds the work to the requirement and marks the requirement as worked on |

That is the whole list. Ten fields, all of them an id, a moment or a headline.

## 2. The data reqcoon does not need, and therefore never receives

| What stays in `rattorney` | Why it does not leave |
|---|---|
| the text of the message: the prompt, the answer, the facts, the mood | reqcoon shows *that* work is in flight, not what the agent was told |
| the reading beyond the headline: the requested action, the expected result, the higher goal | the headline carries the intent; the rest is the work of the session |
| the ambiguity and its text, the questions that wait for an answer | the phase `question` says that it waits; the question itself is none of reqcoon's business |
| the decision: accepted or superseded, its reason, its commit | a concluded request is not work in flight — the service drops it |
| the validation: the verdict, the expected result, the evidence | the verdict is the session's own business, not a state of the workspace |
| the approvals and the ledger of the approved commits | the commit gate is `rattorney`'s own; a second reader of it is a second copy of the truth |
| the memories | they are the private material of a session |
| the tasks and the incidents | they are the work items of `rattorney`; reqcoon shows the requests, not the work items |
| the state of the message as a whole | the phase of the request is what a workspace needs |

**The rule behind the list:** the work in flight is a *state*, not a text. reqcoon shows
the state; the text belongs to the session that wrote it.

## 3. Who reduces the records

The reduction happens in the service of `rattorney`
(`src/core/ongoing-view.ts` of `request-contract-attorney`), not in reqcoon:

- reqcoon sends one `GET` to `/read/ongoing` and reads the answer defensively — an answer
  it cannot read leaves the work unavailable, it never takes the report down.
- reqcoon never sees a record of `rattorney`, never reads its store and never reads an
  export of it. The export is a copy that can be outdated; the service is the live truth.
- A bug in the reduction therefore cannot leak a text: the text never leaves the service.

## 4. The rules of the reduction

| Rule | What it means |
|---|---|
| A request is work in flight while it is not concluded | a decision, or the state `accepted` or `superseded`, concludes it |
| A record without an open request is dropped | a session that finished its work leaves no trace in the zone of the ongoing work |
| The phase says where the request stands | `reading` (no reading yet), `blocked` (a blocking ambiguity, no question open), `question` (it waits for an answer), `validated` (it carries a validation), `unvalidated` (it was answered, nothing validated yet), `working` (otherwise) |
| The headline falls back | the title of the reading, then the requested action, then a placeholder |
| The requirements are ids | the project and the PRQs, UCs and SRQs — never the words of a requirement |

## 5. The access

| Property | Value |
|---|---|
| The endpoint | `GET /read/ongoing` — one, and no other |
| The access | a second token of the service, the read-only one |
| The methods | `GET` only; no write operation exists for this access |
| The refusals | `/mcp`, every `/store/<op>` and `/health/store` answer `403` to this access; a caller without an access answers `401`; a refusal never names an access |
| The full access | unchanged — it keeps every right it had, and it may read the endpoint too |
| Without the setting | the service does not know the read-only access: nothing changes, and the endpoint answers `401` |

The endpoint is the *only* way into the records for this access. The store operations of
the service stay as they were, and this access never reaches them.

## 6. The time of the data

The service stamps every answer with `generatedAt`. reqcoon carries it into the report as
`asOf` and shows it under the card of the Cockpit. A reading without a time is a snapshot
pretending to be live — the time is what makes the difference visible.

## 7. When the service is not there

| Situation | What reqcoon shows |
|---|---|
| no service and no access are configured | no zone of the ongoing work at all — reqcoon knows nothing about `rattorney` |
| the service cannot be reached | the work is **unavailable**, with the reason; the rest of reqcoon works |
| the service refuses the access | the work is **unavailable**, with the reason |
| the answer cannot be read | the work is **unavailable**, with the reason |

"Unavailable" is never "idle": an empty list would claim that nobody works on anything,
and the truth is that nobody answered.

## 8. The configuration

The service and the access come from the environment of the process, because a secret never
belongs in a tracked file:

```bash
export REQCOON_RATTORNEY_URL="http://127.0.0.1:8787"
export REQCOON_RATTORNEY_READ_TOKEN="<the read-only access>"
```

The workspace registry may name the UI of `rattorney` in an optional `[rattorney]` section
(`ui_url`). Both the URL and the access are needed: one of them alone connects to nothing.

## 9. The code

| Where | What |
|---|---|
| `src/core/rattorney-bridge.ts` | reads the endpoint, reads the answer defensively, derives the work per project |
| `src/core/rattorney-types.ts` | the shape of the answer and of the report section |
| `src/core/manifest.ts` | the configuration: the URL, the access, the UI |
| `src/core/report.ts` | the report carries the work, the time of the data and the reason of an unavailability |
| `src/ui/page/script/panels.ts` | the card of the Cockpit: the work, the phase, the time of the data |
| `test/rattorney-bridge.test.ts` | the behaviour of the client: the work, the reason, the time, the rest of the report |
| `src/core/ongoing-view.ts` (in `request-contract-attorney`) | the reduction, in the service |
| `test/ongoing-view.test.ts` (in `request-contract-attorney`) | the rules of the reduction |
| `test/read-only-access.test.ts` (in `request-contract-attorney`) | the rights of the read-only access |
