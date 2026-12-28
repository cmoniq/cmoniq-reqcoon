- Before you put a mechanism into a row (tokens, prices, budgets, a second process), ask what it protects today
  and what the simpler form loses.
- When the developer defers a concern, record it as a deferred task (chain `deferred`, status `blocked`) and as a
  "Deferred" line in the scope of the PRQ. Do not keep a weaker row "for later".
- Offer an option that costs effort as a row marked *(optional)* with a short estimate of the effort. The developer
  decides in or out.
- **When a detail of a requirement makes the implementation disproportionately hard, propose an adjustment to
  the requirement instead of forging ahead with complex code.** This applies when the difficulty comes from an
  arbitrary constraint (a naming convention, a format, a timing), not from the problem itself. Explain why the
  adjustment clearly simplifies the implementation and hardly alters the requirement, and state any
  trade-off. Example: a shell cannot export a variable named
  `cmon-trace`, so propose `cmon_trace` for the environment variable. When in doubt, ask the developer first.
