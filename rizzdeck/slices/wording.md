- **VERY IMPORTANT — Repeat the exact name; never use pronouns or substitute nouns for the system or actors.**
  Simon: *"never say 'the service', just say 'rizzstructions' repeat yourself instead of using
  pronouns or other referencing words. put that as very important in the in-house rules"*. Always repeat the
  explicit system or subject name (`rizzstructions`, `reqcoon`, `rattorney`, `quotapus`, `the developer`) rather
  than writing `"the service"`, `"the system"`, `"the tool"`, `"it"`, `"its"`, `"they"`, `"this"`, or `"that"`
  to refer back to a system or noun. Repetition is a feature in requirements: every clause stays unambiguous
  even when read in isolation.
  The rule covers every subject and object a requirement names, not only systems and actors. Simon, on *"WHILE reqcoon is not registered or not enabled there"*: *"don't use reference words like
  there, repeat 'registry of Cmoniq tools'"*. Never write `"there"`, `"here"`, `"itself"`, `"the former"`,
  `"the latter"`, or `"that clause"`; repeat the full noun phrase instead:
  ❌ *"WHILE reqcoon is registered in the registry of Cmoniq tools, … and WHILE reqcoon is not registered there"*
  ✅ *"WHILE reqcoon is registered in the registry of Cmoniq tools, … and WHILE reqcoon is not registered in the
  registry of Cmoniq tools"*.
- **Tool names are lowercase** — quotapus, reqcoon, reqoncile, rizzstructions, preferret — also at the start of
  a sentence.
- **Simon's own words stay verbatim** in quotes and rationale, his spelling included. When his proposed wording
  becomes the text of a requirement, correct only the spelling and say that you did ("scheduled",
  "availability", "in accordance with").
- **Neutral pronouns.** The developer is "the developer", never "he" or "his".
- **Plain words and shared ontology.** Prefer "the room left" to "quota headroom", "subscription key" to "API credential". Record every shared domain term or ambiguous word in `.reqcoon/ontology.json` (`reqcoon ontology --check`) by default instead of separate glossary files; keep page-local terms in the page's terms table only when they are local to one document.
- **The rows say what Simon wants, also when it is not built.** A new row is `open`; its verification says
  "Test — still to be written" and what happens today.
