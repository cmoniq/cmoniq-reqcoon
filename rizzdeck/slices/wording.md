- **VERY IMPORTANT: repeat the exact name, never a pronoun or a substitute.** This holds for every subject and
  object a requirement names, not only for systems and actors. To refer back, never write "the service", "the system", "the tool", "it", "its", "they", "this",
  "that", "there", "here", "itself", "the former", "the latter" or "that clause". Every clause stays unambiguous
  when it is read alone:
  ❌ *"WHILE reqcoon is registered in the registry of Cmoniq tools, … and WHILE reqcoon is not registered there"*
  ✅ *"… and WHILE reqcoon is not registered in the registry of Cmoniq tools"*
- **Tool names are lowercase** (quotapus, reqcoon), also at the start of a
  sentence.
- **The developer's own words stay verbatim** in quotes and rationale, spelling included. When the developer's wording becomes the
  text of a requirement, correct only the spelling and say that you did.
- **Neutral pronouns.** The developer is "the developer", never "he" or "his".
- **Plain words and shared ontology.** Prefer "the room left" to "quota headroom". Record every shared domain term or ambiguous word in `.reqcoon/ontology.json` (`reqcoon ontology
  --check`) instead of a separate glossary; a term that is local to one document stays in the terms table of
  its page.
- **The rows say what the developer wants, also when it is not built.** A new row is `open`; its verification says
  "Test — still to be written" and what happens today.
