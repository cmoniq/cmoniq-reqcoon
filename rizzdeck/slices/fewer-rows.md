A row costs upkeep: a state in reqcoon, a test, an audit, a line in every review. Write a row only when
it says something that a developer would otherwise get wrong.

- **No row for a development principle.** A behaviour that every tool must have anyway is a principle, not a
  requirement. Simon: *"if a model call fails, each tool shall handle that gracefully - that is a development
  principle and does not need to be a PRQ"*. Do not move such a principle to a shared intent just to give it a
  home, and do not write it into the conventions unless Simon asks.
- **No row for the obvious.** Simon on "reqoncile shall show a node as not audited until an audit of that node
  succeeds": *"this is also clear and does not need a srq"*.
- **No row for a feature that is taken away.** "WHERE no price is configured, reqoncile shall start audits"
  only states that the price check is gone. Simon: *"definitly no SRQ needed for that"*. The code change still
  belongs in the plan; it just has no row.
- **No row for a tool's general failure case.** "IF quotapus gives no answer, THEN reqoncile shall report the
  node as not audited" is the graceful handling of the principle above. Simon: *"this is also a general
  failure case of reqconcile"*.
- **But keep a failure row that names a specific, non-obvious behaviour.** "IF quotapus gives no answer for the
  identification, THEN rizzstructions shall identify the work with the deterministic signals alone" says
  *what* the fallback is. Simon kept it: *"these 2 are fine"*. The test: would a developer who knows the
  principle still build something else? If yes, keep the row.
