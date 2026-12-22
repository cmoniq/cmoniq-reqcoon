/**
 * The types of the ongoing work of `rattorney`.
 *
 * They live in their own file: the registry names where the service listens, the bridge
 * reads it, and the report writes it down. One topic, one file.
 */

/**
 * The read-only source of the ongoing work of `rattorney`.
 *
 * The service is the only source: Reqcoon reads the work in flight from it, never from an
 * export and never from the database of `rattorney`.
 */
export interface WorkspaceRattorneyConfig {
  /** The service of `rattorney` — the endpoint of the read-only access. */
  readonly serviceUrl: string
  /** The read-only access that may read the ongoing work and nothing else. */
  readonly readToken: string
  /** Optional base URL of the rattorney UI (e.g. "http://127.0.0.1:4175"). */
  readonly uiUrl?: string
}

/**
 * One request of `rattorney` that is still in flight.
 *
 * The entry is what the Cockpit shows and what `reqoncile` reads out of
 * `reqcoon report --json`: an agent is working on the named requirements of the project,
 * on the named branch, since the named moment.
 */
export interface RattorneyWipRequest {
  /** The message record of `rattorney` the request belongs to. */
  readonly recordId: string
  /** The id of the request inside that record. */
  readonly requestId: string
  /** The session the request was raised in. */
  readonly session: string
  /** The branch of the checkout the session works in. */
  readonly branch?: string
  /** The headline of the request. */
  readonly title: string
  /** The phase of the request — the vocabulary of `rattorney`. */
  readonly state: string
  /** When the message carrying the request was received. */
  readonly receivedAt: string
  /** The Reqcoon project the request is bound to. */
  readonly project: string
  /** The product requirement questions the request cites. */
  readonly prqs: readonly string[]
  /** The use cases the request cites. */
  readonly ucs: readonly string[]
  /** The system requirements the request cites. */
  readonly srqs: readonly string[]
  /** The files the session wrote while the request was active. */
  readonly paths: readonly string[]
}

/** What the Cockpit shows about the ongoing work of `rattorney` for one system. */
export interface SystemRattorneyReport {
  /** True when the ongoing work could be read from the service of `rattorney`. */
  readonly connected: boolean
  /** The number of requests that are still in flight. */
  readonly activeCount: number
  /** The requests that are still in flight, oldest first. */
  readonly requests: readonly RattorneyWipRequest[]
  /** When the service read the records — the time of the data. */
  readonly asOf?: string
  /** Why the ongoing work is not there: the service could not be read. */
  readonly unavailable?: string
  /** Optional base URL of the rattorney UI. */
  readonly uiUrl?: string
}

/** The requirement ids one request of `rattorney` names. */
export interface OngoingRequirementRefs {
  /** The Reqcoon project the request is bound to. */
  readonly project: string
  /** The product requirement questions the request cites. */
  readonly prqs: readonly string[]
  /** The use cases the request cites. */
  readonly ucs: readonly string[]
  /** The system requirements the request cites. */
  readonly srqs: readonly string[]
}

/** One request in flight, as the service of `rattorney` reduced it. */
export interface OngoingRequest {
  /** The id of the request inside its message record. */
  readonly id: string
  /** The headline of the request. */
  readonly title: string
  /** Where the request stands — the vocabulary of `rattorney`. */
  readonly phase: string
  /** The requirements the request cites. */
  readonly requirements: readonly OngoingRequirementRefs[]
}

/** One record of the ongoing work, as the service of `rattorney` reduced it. */
export interface OngoingRecord {
  /** The id of the message record. */
  readonly id: string
  /** The session the request was raised in. */
  readonly session: string
  /** The branch of the checkout the session works in. */
  readonly branch?: string
  /** When the message carrying the request was received. */
  readonly receivedAt: string
  /** The files the session wrote while the request was active. */
  readonly paths: readonly string[]
  /** The requests of the record that are still in flight. */
  readonly requests: readonly OngoingRequest[]
}

/** One unfinished non-`audit-plans` task of `rattorney`, reduced to project, status, and cited requirements. */
export interface OngoingTask {
  readonly id: string
  readonly project: string
  readonly status: string
  readonly requirements: readonly OngoingRequirementRefs[]
}

/**
 * The ongoing work of `rattorney`, as the clients see it.
 *
 * When the service cannot be read the work is unavailable — never missing, never an empty
 * list, never a file of an older export.
 */
export interface RattorneyOngoing {
  /** False when the service of `rattorney` could not be read. */
  readonly available: boolean
  /** Why the ongoing work is unavailable — a kind of failure, never a secret. */
  readonly reason?: string
  /** When the service read the records — the time of the data. */
  readonly asOf?: string
  /** The UI of `rattorney`, when the workspace names one. */
  readonly uiUrl?: string
  /** The records that carry work in flight. */
  readonly records: readonly OngoingRecord[]
  /** Unfinished non-`audit-plans` tasks reduced strictly to id, project, status, and cited requirement IDs. */
  readonly tasks?: readonly OngoingTask[]
}

/** The ongoing work of `rattorney` for one system of the workspace. */
export interface SystemRattorneyData {
  /** The requests that are still in flight and bound to the system. */
  readonly requests: readonly RattorneyWipRequest[]
  /** Unfinished non-`audit-plans` tasks associated with the system or citing its requirements. */
  readonly tasks?: readonly OngoingTask[]
  /** False when the service of `rattorney` could not be read. */
  readonly available: boolean
  /** Why the ongoing work is unavailable — a kind of failure, never a secret. */
  readonly reason?: string
  /** When the service read the records — the time of the data. */
  readonly asOf?: string
  /** The UI of `rattorney`, when the workspace names one. */
  readonly uiUrl?: string
}
