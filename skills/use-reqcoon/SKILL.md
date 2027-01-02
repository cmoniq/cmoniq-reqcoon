---
name: "use-reqcoon"
description: "Operates the reqcoon and reqcoon-records CLIs and read-only MCP bridge: looking up requirement chains and impact, checking terms and workflows, recording session audits and proposals, managing the shared records service, version snapshots, benchmark prompts, offline sync, and tool lifecycle. Use when running reqcoon or reqcoon-records commands. Not for writing requirements in house style (use req-house-style) or shaping workflows (use workflow-house-style)."
license: "Apache-2.0"
---

# Using `reqcoon`

## Look up the requirements of a change

### `WF-REQ-05` — Look up the requirements of a change

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon impact`, `reqcoon search`, `reqcoon_search` | Search by changed files, by path or by words | The answer lists requirements, workflows, files and tests | Step 2 |
| 2 | `reqcoon show <id>`, `reqcoon_show` | Read the wording and the chain of each hit before you change anything | You know what has to stay true | Step 3 |
| 3 *(opt)* | `reqcoon ontology <term>` | Look up the right term before you name something | The answer names the meaning and the words to avoid | Step 4 |
| 4 *(opt)* | `reqcoon report`, `reqcoon_check_drift` | See what is open or outdated | The report blocks nothing | Done |

- **Recovery & edge branches:**
  - **The call is refused:** The answer names the unknown project, id or argument → correct it and rejoin Step 1.
  - **The records service does not answer:** States show `unknown`, and the wording can still be read → do not take it for "aligned", and continue.
  - **A linked file is missing:** The report names the link → repair it as in `WF-REQ-08`.

## Use requirements and nudges during work

### `WF-REQ-06` — Use the requirements and nudges that arrive during the work

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | Message with the prompt | Use the named requirements and terms when you record the request | The request names what it serves | Step 2 |
| 2 | Message after a file | Read the chain of the file, and change each part that no longer fits | Requirement, code, test and workflow agree | Step 3 |
| 3 *(opt)* | Message after reading or editing `WORKFLOWS.md` | Declare unwired `Step commands` in a rizzdeck, or dismiss the low-priority nudge with `reqcoon workflows nudge dismiss` | Workflow commands compile via `rizzler`, or the nudge stays snoozed or silenced | Done |

- **Recovery & edge branches:**
  - **No message arrives:** Nothing is linked, the nudge is snoozed or silenced, or `reqcoon` is switched off → look it up as in `WF-REQ-05`.
  - **The message says that no requirement covers the file:** Link the file in the manifest of the project, or tell the developer → rejoin Step 2.
  - **A snoozed or silenced nudge should return:** Run `reqcoon workflows nudge dismiss --clear` for that project or workflow → rejoin Step 3.

## Record an audit or propose a wording

### `WF-REQ-07` — Record an audit of your change, or propose a wording

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon session-audit --dry-run --json` | Read the whole chain and every linked file, then preview the record | The record is shown, and nothing is stored | Step 2 |
| 2 | `reqcoon session-audit --json` | Store it as `aligned`, or as `drifted` with each `--difference` | It counts until `reqoncile` audits the requirement | Done |
| 3 | `reqcoon propose --target <ID>` | Give the new wording with `--text` and the reason with `--reason` | The proposal waits for the decision in `WF-REQ-03` | Done |

- **Recovery & edge branches:**
  - **The audit is refused:** The message names the field, the hash or the quote that does not match the file → read the file again and rejoin Step 1.
  - **The proposal is refused:** The message names the unknown id or the missing option → correct it and rejoin Step 3.
  - **The records service does not answer:** The record waits on this machine → it is sent as in `WF-REQ-12`.

> [!IMPORTANT]
>
> **WF-REQ-07 — Record an audit of your change, or propose a wording (steps 1-2)**: Before running `reqcoon session-audit` (WF-REQ-07, steps 1-2): Read the whole chain and every linked file, then preview the record Then: Store it as `aligned`, or as `drifted` with each `--difference`. Check recovery branches on error.

> [!IMPORTANT]
>
> **WF-REQ-07 — Record an audit of your change, or propose a wording (step 3)**: Before running `reqcoon propose` (WF-REQ-07, step 3): Give the new wording with `--text` and the reason with `--reason`. Check recovery branches on error.

## Check requirements, terms, and workflows

### `WF-REQ-08` — Check requirements, terms and workflows before landing

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon report --project <id>` | Read the gaps of the project | It lists missing files, code without a requirement and open work | Step 2 |
| 2 | `reqcoon ontology --check` | Check the terms | Exit code `0`, or the wrong term with its place | Step 3 |
| 3 | `reqcoon workflows --check` | Check the form of the workflows, then compare changed steps with the real command yourself | Exit code `0`, or the workflow and the broken rule | Done |
| 4 | `reqcoon config migrate` | Only for an old TOML manifest: read the preview, then repeat it with `--apply` | The manifest is JSON | Step 1 |

- **Recovery & edge branches:**
  - **A check ends with `1`:** Correct the named place → repeat the same step.
  - **An option is refused:** Exit code `2` and the valid values → correct it and repeat the same step.
  - **The folder of a project is not on this machine:** The project is named as missing or not checked → run the check where the folder is.

> [!IMPORTANT]
>
> **WF-REQ-08 — Check requirements, terms and workflows before landing**: Before running `reqcoon config migrate` (WF-REQ-08, step 4): Only for an old TOML manifest: read the preview, then repeat it with `--apply`. Check recovery branches on error.

## Run the shared records service

### `WF-REQ-09` — Run the shared records service

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon-records-access add --client <name>` | Give each client its own access; `list` shows them | The access is stored, and no secret is shown | Step 2 |
| 2 | `reqcoon-records serve` | Start the service, and set `REQCOON_RECORDS_URL` on each client | The clients share one store | Step 3 |
| 3 *(opt)* | `reqcoon-records switch` | Move older reviews with `rehearse`, `compare` and `run`, in this order | `compare` lists what is missing before anything is moved | Done |

- **Recovery & edge branches:**
  - **A client is refused (`401`, `403`):** Its access is unknown, or it does not cover this record or project → correct it in Step 1.
  - **A record is refused because it holds a secret (`400`):** Nothing is stored → remove the secret and send it again.
  - **`compare` finds a conflict:** Do not start `run` → settle the conflict and rejoin Step 3.

## Keep the evidence of a version

### `WF-REQ-10` — Keep the evidence of a version

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon-records snapshot --system <id>` | Check project and commit with `--dry-run`, then store the snapshot | It holds the requirements of exactly that commit | Step 2 |
| 2 | `reqcoon-records version set` | Give the snapshot its version name | The name belongs to this commit only | Step 3 |
| 3 | `reqcoon-records test`, `reqcoon-records release-notes` | Attach the test result and the release notes | They belong to this version | Step 4 |
| 4 | `reqcoon-records show` | Check what the version has | Missing evidence is named | Done |

- **Recovery & edge branches:**
  - **The name belongs to another commit (`409`):** Nothing is changed → check version and commit, then rejoin Step 2.
  - **The records service does not answer:** The record waits on this machine → it is sent as in `WF-REQ-12`.

> [!IMPORTANT]
>
> **WF-REQ-10 — Keep the evidence of a version**: Before running `reqcoon-records snapshot`, `reqcoon-records version set` (WF-REQ-10, steps 1-2): Check project and commit with `--dry-run`, then store the snapshot Then: Give the snapshot its version name. Check recovery branches on error.

## Tie benchmark results to prompts and versions

### `WF-REQ-11` — Tie benchmark results to prompts and versions

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon-records prompt sync --lockfile <path> --system <id>` | Store the prompts before the benchmark | New prompts are stored, and known ones are not stored twice | Step 2 |
| 2 | `benchhound` | Run the benchmark on a machine that reaches the records | Set-up, runs and events are stored with their versions | Step 3 |
| 3 | `reqcoon-records prompt show <id>` | Look up the prompt that a result names | The exact text of the prompt appears | Done |

- **Recovery & edge branches:**
  - **A prompt is refused:** It holds a secret, or this version already has another text → remove the secret or raise the version, then rejoin Step 1.
  - **The service is too old for these records:** The message says so → update the service and rejoin Step 1.
  - **The records service does not answer:** The results wait as `provisional` → they are sent as in `WF-REQ-12`.

## Keep working while the records service is away

### `WF-REQ-12` — Keep working while the records service is away

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon` or `reqcoon ui` | Keep working as usual | New records wait on this machine; what only the service knows shows `unavailable` | Step 2 |
| 2 | `reqcoon cache-status` | See what waits and what is parked | Nothing is changed | Step 3 |
| 3 | `reqcoon sync` | Send it when the service is back; the next use of `reqcoon` does it too | The output counts written, pending and parked records | Done |

- **Recovery & edge branches:**
  - **The service is still away:** The output says `offline`, with exit code `0`, and everything keeps waiting → rejoin Step 3 later.
  - **A record is parked:** The requirement changed before its proposal was accepted → decide again as in `WF-REQ-03`.
  - **No service is set up:** The records are in `.reqcoon/records.db` → ends here, because nothing has to be sent.

## Install reqcoon and keep it working

### `WF-REQ-13` — Install `reqcoon` and keep it working

| Step | Surface | Action | State & Output | Next |
| --- | --- | --- | --- | --- |
| 1 | `reqcoon init` | Read what it would set up | Nothing is changed | Step 2 |
| 2 | `reqcoon init --yes` | Set it up | Skills and settings are in place, and other tools are untouched | Step 3 |
| 3 | `reqcoon doctor` | Check it | Exit code `0`, or the failing part with its repair command | Done |

- **Recovery & edge branches:**
  - **The doctor finds outdated skills:** It names each file → run `reqcoon update` and rejoin Step 3.
  - **The removal should be checked first:** Run `reqcoon uninstall --dry-run` → it lists what would go.
