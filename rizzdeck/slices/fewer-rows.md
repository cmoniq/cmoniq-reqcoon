A row costs upkeep: a state in reqcoon, a test, an audit, a line in every review. Write a row only when
it says something that a developer would otherwise get wrong. There is no row for:

- **A development principle**, a behaviour that every tool must have anyway, such as handling a failed model
  call gracefully. Do not move it to a shared intent or into the conventions either, unless the developer asks.
- **The obvious**: "reqoncile shall show a node as not audited until an audit of that node succeeds".
- **A feature that is taken away**: the code change belongs in the plan.
- **A general failure case of a tool**: "IF quotapus gives no answer, THEN reqoncile shall report the node as
  not audited".

Keep a failure row that names a specific, non-obvious behaviour: "IF quotapus gives no answer for the
identification, THEN rizzstructions shall identify the work with the deterministic signals alone". The test:
would a developer who knows the principle still build something else? If yes, keep the row.
