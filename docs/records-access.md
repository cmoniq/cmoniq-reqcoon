# The access of the clients of the service of the records

This page specifies version 1 of the access model: who may do what with the
records of reqcoon, where the accesses live, and what the rights do **not** protect
against. The service itself is described in `records-service.md`.

## 1. The idea

Two things are kept apart on purpose:

- the **rights** live in the code — one table, `RECORDS_RIGHTS_BY_CLIENT` in
  `src/records/access.ts`. A file that is edited by mistake cannot widen a right;
- the **secrets** live in files — one file per client, with the token of that client, the
  projects it may read and the hash of the password of the developer.

An access file names *who* the client is. It never says *what* it may do: a file with a
field that is not known is refused, so a right cannot be smuggled in through a file.

## 2. The table of the rights

The service checks the access of **every** request — a read is a request like any other.

| Client | May |
|---|---|
| Developer in the Cockpit, with login | read, review, add a name/releaseTag and release notes, write prompt versions, record `session-audit` stand-ins, propose and decide |
| Agents and the command line | read, propose, record `session-audit` stand-ins |
| Recorder (after a landing or a test run) | read, add system versions, test reports, and prompt versions |
| reqoncile | read, add audit reports and test reports |
| Scoped reader (`reader` or custom project-scoped client) | read only its own projects |
| benchhound (the evaluator of a benchmark) | read, add benchmark records and prompt versions |

What follows from the table:

- the developer may add the **name** of a system version that is already stored — a name
  that is set once: a second name is refused as a conflict, and the commits of a version
  may not be changed by the developer at all;
- the recorder writes the system versions, the test reports are written by the recorder
  and by `reqoncile` (the recorder after a test run of the release, `reqoncile` after a
  test run of the audit);
- the agents and the command line **propose** changes of requirements (SRQ-REQ-049, SRQ-REQ-072) and record parallel **`session-audit`** stand-in records (`SRQ-REQ-095`), while `audit-report` remains exclusive to `reqoncile`;
- the **decision** about a proposal is the one thing only the developer may write: an
  agent that decides is refused with `forbidden` (SRQ-REQ-052, SRQ-REQ-072);
- the **benchmark records** are written by `benchhound` alone: it is the evaluator of a
  benchmark, and one evaluator owns one run (SRQ-REQ-083);
- the **prompt versions** are written by `developer`, `recorder`, and `benchhound`, while
  all readers may read them (project-scoped for `reader` via `record.system`, SRQ-REQ-090);
- the **benchmark records** are read by the clients that may read the project they belong
  to: a client that may not read the project of the parent is refused, and a parent that
  is not there is refused too — with the same message, so that the answer says nothing of
  the project (SRQ-REQ-084);
- `reader` (and any custom project-scoped client) reads nothing that belongs to a project it is not allowed to read.

A missing, wrong or unknown access is refused: with `unauthorized` (401) when the client is
not known at all, with `forbidden` (403) when it is known but the right is missing.

## 3. The access files

Every client has a file of its own in one directory:

| | |
|---|---|
| the directory | `~/.config/reqcoon/records/access`, or the directory in `REQCOON_RECORDS_ACCESS_DIR` |
| the name of the file | `<clientId>.json` — `developer.json`, `agents.json`, `cli.json`, `recorder.json`, `reqoncile.json`, `reader.json`, `benchhound.json` (plus optional custom `<clientId>.json` files with an explicit `projects` list) |
| the rights of the file | `600` — the owner alone; a file that others may read is refused instead of used |

The fields of a file:

| Field | What it is |
|---|---|
| `clientId` | the client of the access — one of the seven names above |
| `token` | the token the client sends with every call (at least 16 characters) |
| `projects` | the projects the client may read — for `reader` and custom project-scoped read-only clients |
| `password` | the hash of the password of the developer, with its salt |

The tool that writes the files is the second command of the package:

```
reqcoon-records-access add --client <developer|agents|cli|recorder|reqoncile|reader|benchhound> [--projects <a,b>] [--directory <dir>]
reqcoon-records-access list [--directory <dir>]
```

The tool asks for the password of the developer without an echo, keeps only its hash and
**never prints the token**: the token is in the file and nowhere else — not in an
argument, not in a log, not in a page, not in an error, not in an image.

**One access can be replaced without the others.** Each client has a file of its own, so
the token of the command line can be replaced while the developer logs in as before. The
registry of the accesses is built from the directory when the service starts, so a file
that is written while the service runs is read with the next start.

**Without a configured access the service does not start.** There is no default password
and no default token.

## 4. The login of the developer in the Cockpit

The Cockpit has a login for the developer:

- the session lives in the memory of the server — the cookie carries nothing but the id
  of it, with `HttpOnly`, `SameSite=Strict` and a `Max-Age`;
- every POST needs the token of the server (`x-csrf-token`), so a page of another site
  cannot log in here;
- a wrong name and a wrong password are the same answer, so the login does not tell which
  of the two was wrong;
- five wrong logins from one source lock it for fifteen minutes;
- the password is checked with scrypt against the hash in the access file of the
  developer.

### The Cockpit may open without a login

**Without a login the Cockpit shows the requirements and the links of the workspace — and
nothing more.** It shows no records and it accepts no review: the review is the one thing
a human does in the Cockpit, and it needs the developer that is logged in. That holds
before and after the switch, and it holds when the access file is missing or invalid: a
missing or invalid access never turns the limit off.

A login that is not there is no error: the Cockpit starts and serves the workspace.

**A broken access never turns the login off.** An access file that is broken, that cannot
be read or that others may read is an error: the Cockpit refuses to start. The same holds
for the file of another client — a configuration that cannot be read is not a
configuration that is absent.

### The source of the login

The lockout belongs to **the client the server sees**. A header changes nothing: the
address in `x-forwarded-for` is written by anybody and is never read. Behind a proxy the
server sees the address of the proxy, so the clients behind it share one limit.

### The cookie of the session

The cookie of the session carries `HttpOnly`, `SameSite=Strict` and a `Max-Age` — nothing
else.

The login works over plain http: the Cockpit may be reached that way, and the session
travels in the clear.

| the access directory | the Cockpit |
|---|---|
| not there, or empty | starts without a login — the requirements and the links only |
| the access of the developer with a password | starts with the login |
| accesses, but none for the developer | starts without a login |
| the access of the developer without a password | starts without a login |
| a file that is broken, unreadable or readable by others | refuses to start |

The records themselves are only for the developer that is logged in: without a session
the report of the Cockpit shows no records at all — not an empty list, no records.

The service of the records is another matter: it needs its configured access to start.

## 5. Scoped readers and their projects

The projects a scoped reader may read are an explicit list in its access file. A record of
another project is:

- **not** in its pages — it is neither counted nor searched nor named;
- **not** found by its id — the answer is `not_found` (404) with the plain message "the
  record does not exist", so that the answer shows nothing of the other project;
- **not** named in an error — a list for another project is refused with `forbidden` and a
  message that names no project.

A record that does not exist and a record of another project get **exactly the same
answer**: the same status, the same kind of error and the same message. The answer says
nothing about the record that is there and may not be read.

A record whose project cannot be found — a report of a system version that was never
stored — is treated like a record of an unknown project: the scoped reader does not see it.

### A record that he may read is whole

A snapshot or a report may name a node of another project — a node of the graph that
belongs to a project he may not read. That is no reason to take anything out of the
record: the record belongs to the project it was written for, and he may read that
project.

For a client with a project scope:

- the nodes of the snapshot are all there, with their text and their hash;
- the links of a node are all there;
- the free text of a record — the evidence of a report, the note of a review, the text of
  the release notes — stays as it was written;
- the **differences** of an audit report stay as they were written, with their nodes and
  their prose.

The limit of plan 9 decides what he may read: the **project of the record**. A record of
a project he may not read is answered exactly as a record that was never stored — the
same status, the same kind of error and the same message. A record of a project he may
read is given to him whole, also when it names a node of another project or a node whose
project nobody knows.

The stored record is never changed for this: the service answers with what was written.

## 6. The health

`GET /health` needs no login and shows nothing but the liveness of the service.
`GET /health/store` needs the access of the caller and shows the health of the store —
not the endpoint of the database.

## 7. What the rights do not protect against

**The rights are no protection against somebody who controls the account of the developer, or who
has root access to the server host.** They are a boundary between the clients of the service and
nothing more. This page must never claim the opposite.

They are also no protection against:

- a client that has the token of another client — the tokens are files with rights of
  their own, and whoever can read them can use them;
- the machine of the developer — whoever sits at the Cockpit is the developer;
- an answer of the database that lies — the service trusts the database it is configured
  with.

## 8. The code and the tests

| File | What it holds |
|---|---|
| `src/records/access.ts` | the table of the rights, the checks of a write and of a read, and project-scoped readers |
| `src/records/scope.ts` | the scope of a client with a project scope: the projects it may read and the versions that belong to them |
| `src/records/access-config.ts` | the reading and the writing of the access files, the hash of the password, the registry |
| `src/records/access-cli.ts` | the tool that writes the access files |
| `src/ui/login.ts` | the login of the developer, the session, the cookie, the page |
| `src/ui/cockpit-access.ts` | the accesses of the Cockpit: the access of the developer, or nothing when there is no login to use, and the refusal when an access cannot be trusted |

| Test | What it proves |
|---|---|
| `test/records-access.test.ts` | the whole table: every allowed action works, every other one is refused |
| `test/records-access-config.test.ts` | the files with limited rights: a file others may read is refused, a file that names a right is refused, one access can be replaced without the others |
| `test/records-reader.test.ts` | scoped reader against a **real CouchDB** in a container: the records of another project are not counted, not searched, not linked and not named in an error |
| `test/records-scope.test.ts` | through the transport: a record of another project is answered exactly as a missing one, and a record that may be read is whole — with the nodes of another project in it |
| `test/records-reader-scope.test.ts` | through the service over http and through the bridge: the differences of an audit report are whole for a scoped reader — also when they name a node of another project or a node without a project — and the stored record stays as it was written |
| `test/cockpit-login.test.ts` | the login: the page, the wrong logins, the lockout, the token of the server, the session, and no access value in a page, in an answer or in a log |
| `test/cockpit-login-http.test.ts` | the login over plain http: the developer logs in without a setting, reviews a requirement over http, and the lockout counts the address the server sees |
| `test/cockpit-access.test.ts` | the access files of the Cockpit: a file that is broken, that cannot be read or that others may read makes it refuse to start, and without a login it shows the requirements and the links only |
| `test/cockpit-records-access.test.ts` | the Cockpit and the service of the records: a missing access file gives a Cockpit without a login before and after the switch, and the report of the Cockpit shows no records without a login |

Nothing of this is landed, released or deployed: the chain waits for the one question of
task 12.
