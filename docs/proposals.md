# The proposals of reqcoon: an agent proposes, the developer decides

**Status:** the flow of a change of a requirement in reqcoon, written on 2026-12-04 for the
chain `reqflect-mvp` (task: *reqcoon decides proposals*). The kinds of record and their
rules are in [records-service.md](records-service.md) (§2.7, §2.8), the rights of the
clients in [records-access.md](records-access.md), the offline mode in
[offline-mode.md](offline-mode.md).

## 1. The idea

A requirement of a product is text in Git. Nobody may change it silently: a change is a
**proposal**, the developer **decides** it, and both stay on the record.

- the **developer and the agents propose** a change of a requirement (SRQ-REQ-049);
- the **service of reqcoon** accepts a proposal from an agent or from the command line, and
  a decision **only from the developer with login** (SRQ-REQ-072);
- **only the developer accepts** a proposal (SRQ-REQ-052).

An agent that wants to change a requirement does not change it: it writes a proposal that
names the target, the exact new text, the facts it was made on and the reason. The
developer sees the proposal next to the text of today and decides.

**Carrying out an accepted change is not part of this flow.** The decision is the fact; what
the product does with it comes later.

## 2. The flow

| Step | What happens |
|---|---|
| propose | the command line or an agent writes the proposal into the service of the records |
| show | the Cockpit shows the proposal next to the current text of the requirement, with the state of the proposal (SRQ-REQ-050) |
| decide | the developer accepts or rejects it; a rejection names its reason (SRQ-REQ-073) |
| keep | the service keeps the proposal and the decision; neither of them ever changes (SRQ-REQ-076) |
| review | an acceptance leaves a human requirement review of the **new** text behind, with the hash the new text will have (SRQ-REQ-077) |

The **facts** of a proposal are the hash of the text that was there when it was made. They
are not a state of the proposal and nothing is stored for them: the staleness is
**calculated** every time the proposal is shown.

## 3. The rules

| Rule | What it means |
|---|---|
| a stale proposal cannot be accepted | the facts of the proposal are compared with the hash of the text of the target today; a proposal whose text has changed since it was made is shown as **stale** and cannot be accepted (SRQ-REQ-074). A **rejection** is still possible — a rejection changes nothing, and it is the only way to close a proposal that no longer fits |
| one decision per proposal | the id of a decision is the proposal, so a second decision about the same proposal carries the same id with other content — and the service refuses it as a conflict (SRQ-REQ-075) |
| neither kind changes | a proposal and a decision are records of what happened; a correction is a new proposal (SRQ-REQ-076) |
| a rejection names its reason | the author of a proposal that was rejected must be able to learn from it (SRQ-REQ-073) |

## 4. While the service is away

The service of the records may be unreachable — the remote server is down, the network is gone. The
developer still decides:

- the proposals of the **local snapshot** are shown, and the decision **waits in the
  outbox** of the checkout; the service gets it when it returns (SRQ-REQ-078);
- an **acceptance** whose **facts do not hold any more** when it arrives — the text of the
  requirement has changed in the meantime — is **refused, parked as a conflict and shown**
  to the developer (SRQ-REQ-079). The same discipline as the offline mode of
  `rattorney`: nothing is lost, and a human decides what happens to it.

The client knows more than the service here: the service holds the proposal and the
decision, not the workspace of the developer. The **guard of the replay** compares the
facts of the queued **acceptance** with the hash of the text of today, and holds the
delivery back when they differ.

Only the acceptance is held back: it is the one decision that leads to a change. A
rejection changes nothing, so it reaches the service even when the text moved on — the
wording of SRQ-REQ-079, approved on 2026-12-04.

## 5. The command line

```bash
reqcoon propose --target SRQ-REQ-050 \
  --text "Reqcoon shall show a proposal next to the current requirements." \
  --reason "The wording does not say what the page shows." \
  [--system <id>] [--proposer <name>]
```

The command finds the target in the projects of the workspace, takes the facts of the
proposal from the text of today and computes the hash the new text will have. Without the
service the proposal waits in the local outbox.

## 6. The code and the tests

| File | What it holds |
|---|---|
| `src/records/proposal-model.ts` | the two kinds of record and the rules of their identity |
| `src/records/proposal-shapes.ts` | the checks of the proposal and of the decision |
| `src/records/proposal-rules.ts` | the rules of the service about a decision and the review of the new text |
| `src/core/proposal-states.ts` | the state of a proposal as the Cockpit shows it |
| `src/core/target-hashes.ts` | the hash of the text of every target of a workspace |
| `src/ui/proposal-view.ts` | the proposals of every system, with the decisions that wait |
| `src/ui/proposal-endpoint.ts` | the endpoint of the decision: the rules and the write |
| `src/ui/proposal-guard.ts` | the guard that holds a queued decision back when it no longer fits |
| `src/ui/page/script/proposals.ts` | the card of a proposal and the buttons that decide it |
| `src/cli-propose.ts` | the command that proposes a change |

| Test | What it proves |
|---|---|
| `test/proposal-records.test.ts` | the proposal and the decision in the service: the rights, the immutability, the stale proposal, the one decision per proposal, the review of the new text |
| `test/proposal-cockpit.test.ts` | the proposal next to the text of today, the decision of the developer, the decision that waits in the outbox and is parked as a conflict |
| `test/cli-propose.test.ts` | the command: the proposal, the facts it rests on, and the two refusals |
