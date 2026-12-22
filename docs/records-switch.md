# The switch from the old reviews to the service of the records

**Status:** prepared on 2026-12-04 (task `records-10` of the chain `reqcoon-records`).
**Scope:** the comparison, the stop of the old reviews, the import, the handover of the
outboxes, the verification, the cutover and the way back — prepared and rehearsed
locally, not run against the board.

## 1. What the switch is

The old system of reviews lives in files: the state of the cockpit, the baselines of
`reqcoon_baselines` and the reviews below `.reqcoon/reviews`. The new system is the
service of the records ([records-service.md](records-service.md)). The switch moves the
reviews of the old system into the service and lets the service be the only place where
a review is written.

The switch is a sequence of steps, and each step can fail. Two rules hold the whole
time:

1. **There is never more than one writer.** While the switch runs, the old system does
   not accept a new review and the service is being filled. After the cutover, only the
   service is written.
2. **The way back never loses a record.** The rollback lets the old system write again;
   the records that exist — the imported reviews and the records that the outboxes
   handed over — stay where they are.

## 2. The steps

| Step | What it does | Writes |
|---|---|---|
| `compare` | reads the old reviews and the records of the service; names the reviews the service does not hold and the conflicts | nothing |
| `stop-new-reviews` | the old system stops accepting a new review — the short stop | the state of the old system |
| `import-reviews` | writes every old review as a `human-alignment-review` | the service |
| `drain-outboxes` | hands the queued records of the checkouts over, one at a time | the service |
| `verify` | reads the records of the service and names every id that is missing | nothing |
| `cutover` | the clients write only to the service | the state of the clients |

The comparison runs first and writes nothing, so a conflict is found before the old
system is stopped. A conflict — two old files that disagree about the same requirement,
or a review of the service that differs from the old file — stops the switch. Simon
decides which one is right; the switch does not decide.

## 3. The handover of the outboxes

The clients keep a durable outbox per checkout ([offline-mode.md](offline-mode.md)). A
record that was written while the service was away waits there. The switch takes those
outboxes in:

- every queued record is delivered to the service one at a time;
- the id of a record is the hash of its content, so a record that is delivered twice
  changes nothing the second time — the handover happens **exactly once**;
- a record the service refuses is **parked** with its reason and is not lost: it waits
  in the outbox until someone decides what happens to it;
- the outbox is not a store of record: after the handover the record lives in the
  service, and the backup of the service covers it.

## 4. The way back

The rollback is possible at every step, also after the cutover:

- the old system accepts a new review again;
- **no record is deleted**: the imported reviews and the handed-over records stay in the
  service, and the backup of the service carries them;
- the clients that already write to the service keep writing to it — the rollback does
  not move a record back into the old files, because that would be a second place for
  the records.

## 5. The rehearsal

`reqcoon-records switch rehearse` runs the switch against invented data — no real
review is read and no real service is written. The rehearsal runs the switch without a
fault and then once per step with the fault injected at that step, and it checks after
every run:

- no record is lost on the way back;
- the old system was closed while the service was written;
- the run without a fault reaches the cutover.

The report is the evidence: `test/records-switch.test.ts` asserts the same rules.

```
reqcoon-records switch rehearse
reqcoon-records switch rehearse --json
```

## 6. The comparison before the switch

`reqcoon-records switch compare --reviews <dir>` compares the old reviews with the
records of the service and prints counts and ids. It writes nothing and prints no
content: reading the real reviews is the reviewer's decision, and the switch needs the ids.

## 7. The run of the switch

`reqcoon-records switch run --reviews <dir> --window <file>` is the cutover. It reads the
old reviews of the directories it is given, takes the queued records of the checkouts,
opens the **window** — the marker file that stops the writers of a review — runs the steps
against the service and closes the window again.

| Argument | What it names |
|---|---|
| `--reviews <dir>` | a directory with the old reviews; the flag may be given again for every directory |
| `--workspace <dir>` | the root of the workspace, whose checkouts carry the outboxes |
| `--window <file>` | the marker of the window; without it the run refuses, because the window is what makes the switch safe |

The **window** is the short stop of the plan: while the marker is there, the writers of a
review refuse to write (`src/records/switch-window.ts`). The writers learn the marker
through the environment `REQCOON_RECORDS_SWITCH_WINDOW`, so the operator names the same
path there that the run is given.

The run **stops on every conflict**: the comparison happens before the window is opened
and before a single review is written. A conflict is a decision of Simon, not of the tool.
When a later step fails, the run goes back: the old system writes again, the records that
were written stay in the service, and nothing is deleted.

The clients are pointed at the service **by the operator** — a marker cannot reach a
machine that does not read it. The run says at the end which way the write went.

## 8. What is not done yet

- The switch has **not** been run against the board. The chain waits for the one
  question of `records-12`.
- The **rows** of the four kinds of review are drafted, not approved
  (`06_agents_working_directory/process-review/drafts/two-kinds-of-review-rows-v2.md`).
  No import runs before they are approved.
- The **clients** are not pointed at the service by the run: the operator does that, and
  the window only reaches the machines that read its marker.
- The **audit** of the changed nodes is not part of the switch: the auditor is a task
  of its own (`records-14`).

## 9. The code

| File | What it holds |
|---|---|
| `src/records/switch.ts` | the steps, the executor, the one-writer rule and the rollback |
| `src/records/switch-world.ts` | the world of the real switch: the old reviews, the service, the queued records |
| `src/records/switch-rehearsal.ts` | the rehearsal with invented data and its report |
| `src/records/switch-run.ts` | the run against the real service: the window, the outboxes, the way back |
| `src/records/switch-window.ts` | the marker of the window and the refusal of the writers |
| `src/records/switch-commands.ts` | the commands of the switch: the rehearsal, the comparison and the run |
| `src/records/cli-args.ts` | the arguments of the commands and the settings of the client |
| `src/records/switch-cli.ts` | the actions of the switch as the tool carries them out |
| `test/records-switch.test.ts` | the rules of the switch and the rehearsal |
| `test/records-switch-run.test.ts` | the run against a service in the process: the import, the outboxes, the conflict, the window |
