- Simon on per-tool access tokens: *"so quotapus issues it's own tokens? I am not sure if this is maybe too
  complicated for now..."*. A request now names its tool as a label; no secret is issued. Before you put a
  mechanism into a row (tokens, prices, budgets, a second process), ask what it protects today and what the
  simpler form loses.
- When Simon defers a concern, record it as a deferred task (chain `deferred`, status `blocked`) and as a
  "Deferred" line in the scope of the PRQ. Do not keep a weaker row "for later".
- An option that costs effort is offered as a row marked *(optional)* with a short estimate of the effort.
  Simon decides in or out (hot reload: *"how hard would it be to make it hot reload?"* → offered → *"in!"*).
- **When a detail of a requirement makes the implementation disproportionately hard, propose an
  adjustment to the requirement instead of forging ahead with complex code.** This applies when the
  difficulty comes from an arbitrary constraint (a naming convention, a format, a timing) and not from
  the problem itself, and a simpler alternative fulfils the intent of the requirement. Explain why the
  adjustment (1) significantly simplifies the implementation - less code, no special cases or
  workarounds - and (2) only insignificantly alters the requirement - the intent is kept, the outcome is
  equivalent or better, any trade-off is stated. Example: the trace id "must use hyphens", but a shell
  cannot export a variable named `cmon-trace`; propose `cmon_trace` for the environment variable - no
  shell workaround, and the trace id itself is unchanged. When in doubt, ask Simon before investing in
  the complex solution.
