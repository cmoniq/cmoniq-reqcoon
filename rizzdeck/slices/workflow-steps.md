- **A step is something the actor does.** What a tool does inside belongs in a step only when the actor has to
  react to it.
- **Compare every step with the real thing:** the source or `--help` of the command that the step names, and the
  skill for the same job. An agent follows a wrong step word for word. When the two disagree, correct the wrong one.
- **Keep a cell under about 150 characters.** Leave out CSS classes, selectors, function names and lists of
  internal checks. A longer cell usually holds two steps, or a detail that belongs in a requirement.

| | Action of a step that starts with `demo prepare` |
|---|---|
| Wrong | Derive the version, prepend the changelog, and verify all release gates |
| Right | Run `demo prepare`, then rewrite the new changelog section for outside readers |

The wrong step retells the inside of the tool and hides what the agent has to do.
