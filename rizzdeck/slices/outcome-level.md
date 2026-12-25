- **A vision statement** (`VIS-<PREFIX>-NNN` in `.specify/vision/`) states why the project exists and the lasting
  direction its product requirements serve. Keep it short and timeless. Product requirements link upward to
  their `VIS`; epics, use cases and SRQs trace through those PRQs.
- **A PRQ says what governs the product, not what one screen shows**: "model usage shall be governed by the
  available room in the developer's subscriptions", not "the developer can see the room left". The scope says
  what this version builds of it.
- **A PRQ draws the boundary of its subject**: "models for direct calls outside of agents shall be configured in
  one place", not "the developer chooses the models".
- **Exclusivity is said with "only"**: "The subscription keys stay only with quotapus".
- **An epic title names the end state for all of it**: "All tools reach the language models through quotapus". The
  epic is done when no exception is left. Its first slice is a use case under it, not its title.
- **A use case title carries the decision it supports**: "Choose the model for a purpose and by their
  availability", not only "Choose the model for a purpose".
