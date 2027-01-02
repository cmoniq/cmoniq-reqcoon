# reqcoon — Workflows

How people and agents use `reqcoon` to review requirements, find them and check them. [DESIGN.md](./DESIGN.md) describes the screens, and
`05_documentation/06_design/user-workflows.md` describes the form of this file.

---

## `WF-REQ-01` — Find the requirements that need attention

- **Kind:** `ui`
- **Traces to:** `SRQ-REQ-008`, `SRQ-REQ-010`, `SRQ-REQ-024`, `SRQ-REQ-026`, `SRQ-REQ-032`, `SRQ-REQ-038`, `SRQ-REQ-057`, `SRQ-REQ-085`, `SRQ-REQ-097`
- **Actor & surfaces:** Developer · `reqcoon ui` on Desktop (`1280px`), IDE side pane (`520px`, `/?embed=pane`), narrow touch (`375px`)
- **Trigger:** The developer wants to know whether a product does what its requirements say
- **Interaction budget:** `1` key to reach the next problem, and `1` click for its details
- **Success criterion:** The developer sees which requirement is broken, outdated or not reviewed, and why
- **Proof:** `test/cockpit-selection.test.ts` (`WF-REQ-01`), `test/cockpit-cards.test.ts` (`WF-REQ-01`), `test/cockpit-marks.test.ts` (`WF-REQ-01`), `test/cockpit-projects-drawer.test.ts` (`WF-REQ-01`), `test/cockpit-detail-windows.test.ts` (`WF-REQ-01`), `test/cockpit-deeplink.test.ts` (`WF-REQ-01`), `test/cockpit-pane-inspector-and-uilink.test.ts` (`WF-REQ-01`), `test/cockpit-keyboard.test.ts` (`WF-REQ-01`), `test/cockpit-palette.test.ts` (`WF-REQ-01`), `test/cockpit-section-info.test.ts` (`WF-REQ-01`), `test/vision-cockpit.test.ts` (`WF-REQ-01`), `test/version-bound-views.test.ts` (`WF-REQ-01`), `test/workflows-records-and-ui.test.ts` (`WF-REQ-01`)
- **Connections:** `reqcoon -> rattorney (http)`, `reqcoon -> reqflect (cli)`, `rizzstructions -> reqcoon (file)`, `reqcoon -> logs (file)`
- **Map view:** `requirements`

| Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place |
|---|---|---|---|---|---|
| 1 *(opt)* | `/` `Projects` | Open the drawer, choose a project and click `Load` | The canvas shows its requirements | 1. Navigate / Triage | `/` Canvas |
| 2 | `/` Canvas | Press `N` or click `Next issue`; the arrow keys move between cards | The next problem is selected, and its chain stays bright | 1. Navigate / Triage | `/` Canvas |
| 3 | `/` Card | Click `Details`; `Escape` closes the window again | The window shows state, reviews, files, tests and workflows | 2. Inspect / Judge | `/` Detail window |
| 4 *(opt)* | `/` Detail window | Choose a version under `Switch version` | The tests and release notes of that version appear | 2. Inspect / Judge | `/` Detail window |

- **Recovery & edge branches:**
  - **A link names something unknown:** A message names it, and the canvas opens without it → rejoin Step 2.
  - **The filters hide everything:** Click `Clear filters` → rejoin Step 2.
  - **`rattorney` does not answer:** The ongoing work shows `Unavailable` → continue with Step 3.
  - **`Re-scan` fails:** A message names the reason, and the open windows stay → repeat it and rejoin Step 2.
  - **The page is an exported file (`reqcoon cockpit --out`):** It cannot scan or save → open `reqcoon ui` for that.

---

## `WF-REQ-02` — Review a requirement and whether it is met

- **Kind:** `ui`
- **Traces to:** `SRQ-REQ-015`, `SRQ-REQ-020`, `SRQ-REQ-043`, `SRQ-REQ-045`, `SRQ-REQ-067`, `SRQ-REQ-071`
- **Actor & surfaces:** Developer · `reqcoon ui` on Desktop (`1280px`), IDE side pane (`520px`, `/?embed=pane`), narrow touch (`375px`)
- **Trigger:** A requirement was written by an AI, has changed, or was never reviewed by a person
- **Interaction budget:** `1` login per session, and `2` interactions per review
- **Success criterion:** The review of the developer is saved for exactly this wording
- **Proof:** `test/cockpit-login.test.ts` (`WF-REQ-02`), `test/cockpit-login-http.test.ts` (`WF-REQ-02`), `test/cockpit-review.test.ts` (`WF-REQ-02`), `test/review-kinds-panel.test.ts` (`WF-REQ-02`), `test/review-kinds-e2e.test.ts` (`WF-REQ-02`), `test/human-review-staleness.test.ts` (`WF-REQ-02`), `test/cockpit-records-access.test.ts` (`WF-REQ-02`)
- **Connections:** `reqcoon -> logs (file)`
- **Map view:** `requirements`

| Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place |
|---|---|---|---|---|---|
| 1 | `/` Top bar | Click `Sign in`, enter name and password, and click `Log in` | The button changes to `Sign out` | — | `/` Canvas |
| 2 | `/` Detail window | Read the wording, the reason of the AI, the audits and the tests | Reviews of agents and of people stand apart | 2. Inspect / Judge | `/` Detail window |
| 3 | `/` `Requirement review` | Click `Accept`, or write a reason and click `Dispute` | The review is saved; the requirement itself is unchanged | 2. Inspect / Judge | `/` Detail window |
| 4 | `/` `Alignment review` | Click `Mark Fulfilled` or `Mark Violated`, with a note if it helps | The review is saved; evidence against it stays visible | 2. Inspect / Judge | `/` Detail window |

- **Recovery & edge branches:**
  - **You are not signed in:** The login opens, and nothing is saved → do Step 1, then repeat the click.
  - **`Dispute` has no reason:** A message asks for it → rejoin Step 3.
  - **The records service does not answer:** The review waits on this machine → it is sent as in `WF-REQ-12`.
  - **The wording changes later:** The review is marked as outdated → rejoin Step 2.

---

## `WF-REQ-03` — Decide on a proposed wording

- **Kind:** `ui`
- **Traces to:** `SRQ-REQ-049`, `SRQ-REQ-050`, `SRQ-REQ-073`, `SRQ-REQ-074`, `SRQ-REQ-075`, `SRQ-REQ-077`
- **Actor & surfaces:** Developer · `reqcoon ui` on Desktop (`1280px`), IDE side pane (`520px`, `/?embed=pane`), narrow touch (`375px`)
- **Trigger:** An agent proposed a new wording for a requirement, as in `WF-REQ-07`
- **Interaction budget:** `1` click to accept, or `2` interactions to reject
- **Success criterion:** The proposal has one decision, and a rejection has a reason
- **Proof:** `test/proposal-cockpit.test.ts` (`WF-REQ-03`), `test/proposal-records.test.ts` (`WF-REQ-03`)
- **Connections:** `reqcoon -> logs (file)`
- **Map view:** `requirements`

| Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place |
|---|---|---|---|---|---|
| 1 | `/` Detail window, `Proposals` | Sign in, then compare `Current` with `Proposed` and read the reason | The card shows whether the proposal still fits the text | 2. Inspect / Judge | `/` Detail window |
| 2a | `/` Proposal | Click `Accept` | The new wording counts as reviewed; `.specify/` is not changed yet | 2. Inspect / Judge | Chat with an agent, to make the change |
| 2b | `/` Proposal | Write a reason and click `Reject` | The proposal is closed with the reason | 2. Inspect / Judge | `/` Detail window |

- **Recovery & edge branches:**
  - **The requirement has changed since the proposal:** `Accept` is missing or refused → reject it, or ask for a new proposal.
  - **`Reject` has no reason:** A message asks for it → rejoin Step 2b.
  - **The proposal is already decided:** The second decision is refused → ends here.
  - **The records service does not answer:** The decision waits on this machine → it is sent as in `WF-REQ-12`.

---

## `WF-REQ-04` — See how the tools connect and where requirements are open

- **Kind:** `ui`
- **Traces to:** `SRQ-REQ-007`, `SRQ-REQ-097`
- **Actor & surfaces:** Developer · `reqcoon ui` on Desktop (`1280px`) and narrow touch (`375px`)
- **Trigger:** The developer wants to know which tools a change can touch
- **Interaction budget:** `1` click to open the map, and `1` per layer
- **Success criterion:** The developer sees the connections of a tool and its open requirements
- **Proof:** `test/shared-map.test.ts` (`WF-REQ-04`), `test/map-siblings-and-lenses.test.ts` (`WF-REQ-04`), `test/workflows-records-and-ui.test.ts` (`WF-REQ-04`)
- **Connections:** `reqcoon -> wotter (http)`, `reqcoon -> tracehound (http)`, `reqcoon -> tracehound (cli)`, `reqcoon -> logs (file)`
- **Map view:** `requirements`

| Step | Place | Affordance (Mouse / Keyboard) | UI State & Feedback | Moment | Next Place |
|---|---|---|---|---|---|
| 1 | `/` Top bar | Click `Map`, or `Show on Map` in the details of a workflow | The map opens over the page, and the counts of the requirements follow | 3. Explore System Map | `/` Map pop-up |
| 2 *(opt)* | `/` Map pop-up | Switch on `Workflows`, `Health` or `Activity` | The signs of that layer appear on the parts | 3. Explore System Map | `/` Map pop-up |
| 3a | `/` Map pop-up | Click a part, then a project or workflow in its panel | The map closes, and the project or workflow opens on the canvas | 3. Explore System Map | `/` Detail window |
| 3b | `/` Map pop-up | Press `Escape`, or click beside the map | The map closes; if a part is selected, the first `Escape` only clears it | 3. Explore System Map | `/` Canvas |

- **Recovery & edge branches:**
  - **A layer has no data:** It says "unavailable" with the reason, and the map stays → click `Refresh` and rejoin Step 2.
  - **The map cannot be loaded:** A message replaces it → click `Refresh` and rejoin Step 2.
  - **The private map cannot be read:** The public map stays, with the note `private map unreadable` → continue with Step 2.

---

## `WF-REQ-05` — Look up the requirements of a change

- **Kind:** `agent`
- **Traces to:** `SRQ-REQ-008`, `SRQ-REQ-009`, `SRQ-REQ-011`, `SRQ-REQ-022`, `SRQ-REQ-041`, `SRQ-REQ-082`, `SRQ-REQ-087`, `SRQ-REQ-088`
- **Actor & surfaces:** Coding agent or developer · MCP server `reqcoon mcp --readonly`, Terminal
- **Trigger:** A file is going to be changed, or a term, a requirement or a state is unclear
- **Interaction budget:** `2` calls: one to find, and one to read
- **Success criterion:** The agent can name the requirements, workflows and tests of the change
- **Proof:** `test/query.test.ts` (`WF-REQ-05`), `test/change-start-impact.test.ts` (`WF-REQ-05`), `test/ontology.test.ts` (`WF-REQ-05`), `test/reference-files.test.ts` (`WF-REQ-05`), `test/requirement-text-hash.test.ts` (`WF-REQ-05`), `test/bridge-tools.test.ts` (`WF-REQ-05`), `test/bridge-answers.test.ts` (`WF-REQ-05`), `test/bridge-refusals.test.ts` (`WF-REQ-05`), `test/mcp-server.test.ts` (`WF-REQ-05`), `test/mcp-self-reload.test.ts` (`WF-REQ-05`), `test/mcp-records-refresh.test.ts` (`WF-REQ-05`), `test/vision-cli.test.ts` (`WF-REQ-05`)
- **Connections:** `agents -> reqcoon (mcp)`, `rattorney -> reqcoon (cli)`, `reqflect -> reqcoon (cli)`, `reqoncile -> reqcoon (cli)`, `reqcoon -> logs (file)`
- **Map view:** `requirements`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon impact`, `reqcoon search`, `reqcoon_search` | Search by changed files, by path or by words | The answer lists requirements, workflows, files and tests | Step 2 |
| 2 | `reqcoon show <id>`, `reqcoon_show` | Read the wording and the chain of each hit before you change anything | You know what has to stay true | Step 3 |
| 3 *(opt)* | `reqcoon ontology <term>` | Look up the right term before you name something | The answer names the meaning and the words to avoid | Step 4 |
| 4 *(opt)* | `reqcoon report`, `reqcoon_check_drift` | See what is open or outdated | The report blocks nothing | Done |

- **Recovery & edge branches:**
  - **The call is refused:** The answer names the unknown project, id or argument → correct it and rejoin Step 1.
  - **The records service does not answer:** States show `unknown`, and the wording can still be read → do not take it for "aligned", and continue.
  - **A linked file is missing:** The report names the link → repair it as in `WF-REQ-08`.

---

## `WF-REQ-06` — Use the requirements and nudges that arrive during the work

- **Kind:** `agent`
- **Traces to:** `SRQ-REQ-081`, `SRQ-REQ-097`, `SRQ-REQ-102`
- **Actor & surfaces:** Coding agent · messages of `reqcoon`, delivered by `rizzstructions` in the IDE
- **Trigger:** The agent gets a prompt or reads or edits a file in a registered project
- **Interaction budget:** `0` calls; the messages arrive by themselves
- **Success criterion:** The agent changes requirements, tests and workflows with the code, and notices unwired workflow `Step commands`
- **Proof:** `test/reqcoon-guidance-contributions.test.ts` (`WF-REQ-06`), `test/reqcoon-workflow-hints.test.ts` (`WF-REQ-06`), `test/workflow-rizzdeck-nudge.test.ts` (`WF-REQ-06`)
- **Connections:** `ide-adapter -> reqcoon (hook)`, `reqcoon -> rizzstructions (http)`, `registry -> reqcoon (file)`, `reqcoon -> logs (file)`
- **Map view:** `turn`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | Message with the prompt | Use the named requirements and terms when you record the request | The request names what it serves | Step 2 |
| 2 | Message after a file | Read the chain of the file, and change each part that no longer fits | Requirement, code, test and workflow agree | Step 3 |
| 3 *(opt)* | Message after reading or editing `WORKFLOWS.md` | Declare unwired `Step commands` in a rizzdeck, or dismiss the low-priority nudge with `reqcoon workflows nudge dismiss` | Workflow commands compile via `rizzler`, or the nudge stays snoozed or silenced | Done |

- **Recovery & edge branches:**
  - **No message arrives:** Nothing is linked, the nudge is snoozed or silenced, or `reqcoon` is switched off → look it up as in `WF-REQ-05`.
  - **The message says that no requirement covers the file:** Link the file in the manifest of the project, or tell the developer → rejoin Step 2.
  - **A snoozed or silenced nudge should return:** Run `reqcoon workflows nudge dismiss --clear` for that project or workflow → rejoin Step 3.

---

## `WF-REQ-07` — Record an audit of your change, or propose a wording

- **Kind:** `agent`
- **Traces to:** `SRQ-REQ-049`, `SRQ-REQ-080`, `SRQ-REQ-095`
- **Actor & surfaces:** Coding agent or developer · Terminal
- **Trigger:** A change is verified, or the wording of a requirement seems wrong
- **Interaction budget:** `2` commands for an audit, and `1` for a proposal
- **Success criterion:** The audit or the proposal is stored, and no requirement was changed on the way
- **Proof:** `test/session-audit.test.ts` (`WF-REQ-07`), `test/session-audit-cli.test.ts` (`WF-REQ-07`), `test/cli-propose.test.ts` (`WF-REQ-07`), `test/proposal-records.test.ts` (`WF-REQ-07`)
- **Connections:** `reqcoon -> logs (file)`
- **Map view:** `requirements`
- **Step commands:** `reqcoon session-audit` -> steps 1-2; `reqcoon propose` -> step 3

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon session-audit --dry-run --json` | Read the whole chain and every linked file, then preview the record | The record is shown, and nothing is stored | Step 2 |
| 2 | `reqcoon session-audit --json` | Store it as `aligned`, or as `drifted` with each `--difference` | It counts until `reqoncile` audits the requirement | Done |
| 3 | `reqcoon propose --target <ID>` | Give the new wording with `--text` and the reason with `--reason` | The proposal waits for the decision in `WF-REQ-03` | Done |

- **Recovery & edge branches:**
  - **The audit is refused:** The message names the field, the hash or the quote that does not match the file → read the file again and rejoin Step 1.
  - **The proposal is refused:** The message names the unknown id or the missing option → correct it and rejoin Step 3.
  - **The records service does not answer:** The record waits on this machine → it is sent as in `WF-REQ-12`.

---

## `WF-REQ-08` — Check requirements, terms and workflows before landing

- **Kind:** `dev`
- **Traces to:** `SRQ-REQ-004`, `SRQ-REQ-005`, `SRQ-REQ-019`, `SRQ-REQ-066`, `SRQ-REQ-091`, `SRQ-REQ-094`, `SRQ-REQ-096`, `SRQ-REQ-097`, `SRQ-REQ-099`, `SRQ-REQ-102`
- **Actor & surfaces:** Developer, agent or CI · Terminal
- **Trigger:** A requirement, a term, a workflow or a manifest has changed
- **Interaction budget:** `1` command per check
- **Success criterion:** The checks of the terms and the workflows end with `0`, and the report shows no new gap
- **Proof:** `test/report.test.ts` (`WF-REQ-08`), `test/manifest.test.ts` (`WF-REQ-08`), `test/elements.test.ts` (`WF-REQ-08`), `test/missing-project.test.ts` (`WF-REQ-08`), `test/ontology-terms-parity.test.ts` (`WF-REQ-08`), `test/map-connections.test.ts` (`WF-REQ-08`), `test/untracked-incomplete-srq.test.ts` (`WF-REQ-08`), `test/workflows.test.ts` (`WF-REQ-08`), `test/workflow-steps.test.ts` (`WF-REQ-08`), `test/workflow-rizzdeck-nudge.test.ts` (`WF-REQ-08`), `test/config-migrate.test.ts` (`WF-REQ-08`), `test/test-classes.test.ts` (`WF-REQ-08`)
- **Connections:** `reqcoon -> rattorney (http)`, `reqcoon -> logs (file)`
- **Map view:** `requirements`
- **Step commands:** `reqcoon config migrate` -> step 4

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon report --project <id>` | Read the gaps of the project | It lists missing files, code without a requirement and open work | Step 2 |
| 2 | `reqcoon ontology --check` | Check the terms | Exit code `0`, or the wrong term with its place | Step 3 |
| 3 | `reqcoon workflows --check` | Check the form of the workflows, then compare changed steps with the real command yourself | Exit code `0`, or the workflow and the broken rule | Done |
| 4 | `reqcoon config migrate` | Only for an old TOML manifest: read the preview, then repeat it with `--apply` | The manifest is JSON | Step 1 |

- **Recovery & edge branches:**
  - **A check ends with `1`:** Correct the named place → repeat the same step.
  - **An option is refused:** Exit code `2` and the valid values → correct it and repeat the same step.
  - **The folder of a project is not on this machine:** The project is named as missing or not checked → run the check where the folder is.

---

## `WF-REQ-09` — Run the shared records service

- **Kind:** `ops`
- **Traces to:** `SRQ-REQ-061`, `SRQ-REQ-080`
- **Actor & surfaces:** Operator · Terminal on the machine of the service
- **Trigger:** Several machines or tools should share their reviews and audits
- **Interaction budget:** `1` command per client, and `1` to start the service
- **Success criterion:** Every client reads and writes the same records, with no more rights than it needs
- **Proof:** `test/records-service.test.ts` (`WF-REQ-09`), `test/records-http.test.ts` (`WF-REQ-09`), `test/records-access.test.ts` (`WF-REQ-09`), `test/records-access-config.test.ts` (`WF-REQ-09`), `test/records-serve.test.ts` (`WF-REQ-09`), `test/records-local-store.test.ts` (`WF-REQ-09`), `test/records-switch-run.test.ts` (`WF-REQ-09`), `test/review-import.test.ts` (`WF-REQ-09`)
- **Connections:** `reqoncile -> reqcoon (http)`, `reqflect -> reqcoon (http)`, `reqcoon -> logs (file)`
- **Map view:** `ops`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon-records-access add --client <name>` | Give each client its own access; `list` shows them | The access is stored, and no secret is shown | Step 2 |
| 2 | `reqcoon-records serve` | Start the service, and set `REQCOON_RECORDS_URL` on each client | The clients share one store | Step 3 |
| 3 *(opt)* | `reqcoon-records switch` | Move older reviews with `rehearse`, `compare` and `run`, in this order | `compare` lists what is missing before anything is moved | Done |

- **Recovery & edge branches:**
  - **A client is refused (`401`, `403`):** Its access is unknown, or it does not cover this record or project → correct it in Step 1.
  - **A record is refused because it holds a secret (`400`):** Nothing is stored → remove the secret and send it again.
  - **`compare` finds a conflict:** Do not start `run` → settle the conflict and rejoin Step 3.

---

## `WF-REQ-10` — Keep the evidence of a version

- **Kind:** `ops`
- **Traces to:** `SRQ-REQ-065`, `SRQ-REQ-086`, `SRQ-REQ-089`
- **Actor & surfaces:** Operator, release script or CI · Terminal
- **Trigger:** A version of a tool is released, or its tests have run
- **Interaction budget:** `1` command per step
- **Success criterion:** `reqcoon-records show` lists the audits, tests and release notes of the version
- **Proof:** `test/records-snapshot.test.ts` (`WF-REQ-10`), `test/vision-snapshot.test.ts` (`WF-REQ-10`), `test/records-tool-versions.test.ts` (`WF-REQ-10`), `test/records-test-report-cli.test.ts` (`WF-REQ-10`), `test/records-version-view.test.ts` (`WF-REQ-10`), `test/landing-records.test.ts` (`WF-REQ-10`)
- **Connections:** `reqcoon -> reqoncile (cli)`, `wotter -> reqcoon (cli)`, `reqcoon -> logs (file)`
- **Map view:** `requirements`
- **Step commands:** `reqcoon-records snapshot`, `reqcoon-records version set` -> steps 1-2

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon-records snapshot --system <id>` | Check project and commit with `--dry-run`, then store the snapshot | It holds the requirements of exactly that commit | Step 2 |
| 2 | `reqcoon-records version set` | Give the snapshot its version name | The name belongs to this commit only | Step 3 |
| 3 | `reqcoon-records test`, `reqcoon-records release-notes` | Attach the test result and the release notes | They belong to this version | Step 4 |
| 4 | `reqcoon-records show` | Check what the version has | Missing evidence is named | Done |

**Variants**

| Situation | What differs |
|---|---|
| A landing on `main` in this workspace | `rattorney land` stores the snapshot and plans the audits; no step is needed |
| Release notes were wrong | Repeat Step 3 with `--supersedes <id>`; the old ones stay |

- **Recovery & edge branches:**
  - **The name belongs to another commit (`409`):** Nothing is changed → check version and commit, then rejoin Step 2.
  - **The records service does not answer:** The record waits on this machine → it is sent as in `WF-REQ-12`.

---

## `WF-REQ-11` — Tie benchmark results to prompts and versions

- **Kind:** `cli`
- **Traces to:** `SRQ-REQ-083`, `SRQ-REQ-084`, `SRQ-REQ-090`
- **Actor & surfaces:** Operator of `benchhound` · Terminal
- **Trigger:** A benchmark is going to run with new prompts or a new version
- **Interaction budget:** `1` command before the benchmark
- **Success criterion:** Each result names the prompts and the version that it was measured with
- **Proof:** `test/records-prompt-versions.test.ts` (`WF-REQ-11`), `test/records-benchmark.test.ts` (`WF-REQ-11`), `test/records-benchmark-rules.test.ts` (`WF-REQ-11`), `test/records-benchmark-read.test.ts` (`WF-REQ-11`), `test/records-benchmark-replay.test.ts` (`WF-REQ-11`), `test/records-benchmark-connection.test.ts` (`WF-REQ-11`). No test covers Step 2.
- **Connections:** `reqcoon -> logs (file)`
- **Map view:** `requirements`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon-records prompt sync --lockfile <path> --system <id>` | Store the prompts before the benchmark | New prompts are stored, and known ones are not stored twice | Step 2 |
| 2 | `benchhound` | Run the benchmark on a machine that reaches the records | Set-up, runs and events are stored with their versions | Step 3 |
| 3 | `reqcoon-records prompt show <id>` | Look up the prompt that a result names | The exact text of the prompt appears | Done |

- **Recovery & edge branches:**
  - **A prompt is refused:** It holds a secret, or this version already has another text → remove the secret or raise the version, then rejoin Step 1.
  - **The service is too old for these records:** The message says so → update the service and rejoin Step 1.
  - **The records service does not answer:** The results wait as `provisional` → they are sent as in `WF-REQ-12`.

---

## `WF-REQ-12` — Keep working while the records service is away

- **Kind:** `ops`
- **Traces to:** `SRQ-REQ-064`, `SRQ-REQ-080`
- **Actor & surfaces:** Developer or agent · `reqcoon ui`, Terminal
- **Trigger:** The records service does not answer, or answers again
- **Interaction budget:** `0`; `2` commands to look and to send by hand
- **Success criterion:** Nothing is lost, and nothing waits after the service is back
- **Proof:** `test/offline-cache.test.ts` (`WF-REQ-12`), `test/offline-records.test.ts` (`WF-REQ-12`), `test/offline-shared-autosync.test.ts` (`WF-REQ-12`), `test/records-sync.test.ts` (`WF-REQ-12`), `test/proposal-cockpit.test.ts` (`WF-REQ-12`)
- **Connections:** `reqcoon -> logs (file)`
- **Map view:** `ops`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon` or `reqcoon ui` | Keep working as usual | New records wait on this machine; what only the service knows shows `unavailable` | Step 2 |
| 2 | `reqcoon cache-status` | See what waits and what is parked | Nothing is changed | Step 3 |
| 3 | `reqcoon sync` | Send it when the service is back; the next use of `reqcoon` does it too | The output counts written, pending and parked records | Done |

- **Recovery & edge branches:**
  - **The service is still away:** The output says `offline`, with exit code `0`, and everything keeps waiting → rejoin Step 3 later.
  - **A record is parked:** The requirement changed before its proposal was accepted → decide again as in `WF-REQ-03`.
  - **No service is set up:** The records are in `.reqcoon/records.db` → ends here, because nothing has to be sent.

---

## `WF-REQ-13` — Install `reqcoon` and keep it working

- **Kind:** `ops`
- **Traces to:** `SRQ-REQ-092`, `SRQ-REQ-093`
- **Actor & surfaces:** Operator of a workstation · Terminal
- **Trigger:** A new workstation, a new version, or outdated skills
- **Interaction budget:** `1` command per step
- **Success criterion:** `reqcoon doctor` ends with `0`
- **Proof:** `test/lifecycle.test.ts` (`WF-REQ-13`), `test/cli-lifecycle-full.test.ts` (`WF-REQ-13`), `test/telemetry-cli.test.ts` (`WF-REQ-13`), `test/agent-permissions.test.ts` (`WF-REQ-13`), `test/doctor-skills-drift.test.ts` (`WF-REQ-13`), `test/install-systemd-unit.test.ts` (`WF-REQ-13`)
- **Connections:** `registry -> reqcoon (file)`, `wotter -> reqcoon (http)`, `reqcoon -> logs (file)`
- **Map view:** `ops`

| Step | Surface | Action | State & Output | Next |
|---|---|---|---|---|
| 1 | `reqcoon init` | Read what it would set up | Nothing is changed | Step 2 |
| 2 | `reqcoon init --yes` | Set it up | Skills and settings are in place, and other tools are untouched | Step 3 |
| 3 | `reqcoon doctor` | Check it | Exit code `0`, or the failing part with its repair command | Done |

**Variants**

| Job | Command |
|---|---|
| After an upgrade | `reqcoon update`, then Step 3 |
| Keep the page running | `scripts/install_systemd_unit.sh` |
| Usage data, off by default | `reqcoon telemetry status`, `preview`, `enable` or `disable` |
| Feedback | `reqcoon feedback` shows it, and `--send` sends it |
| Remove it | `reqcoon uninstall`; `--purge` deletes its settings too, and the requirements of your projects stay |

- **Recovery & edge branches:**
  - **The doctor finds outdated skills:** It names each file → run `reqcoon update` and rejoin Step 3.
  - **The removal should be checked first:** Run `reqcoon uninstall --dry-run` → it lists what would go.
