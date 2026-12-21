- **A vision statement (`VIS-<PREFIX>-NNN` in `.specify/vision/`) states why the project exists** and the lasting direction its product requirements serve. Keep it short and timeless; product requirements link upward to their `VIS`, and epics/use cases/SRQs trace through those PRQs.
- **A PRQ says what governs the product, not what one screen shows.** Simon rewrote "It shall be possible for
  the developer to see the room left in each subscription" as *"model usage shall be governed by the available
  room in the developer's subscriptions"*. Write the lasting rule; let the scope say what this version builds
  of it ("in this version: the room left can be asked for; the scheduling comes with its task").
- **A PRQ draws the boundary of its subject.** *"models for direct calls outside of agents shall be configured
  in one place"* — not "the developer chooses the models", which also reaches the agents' own sessions.
- **Exclusivity is said with "only".** *"The subscription keys stay only with quotapus"*.
- **An epic title names the end state for all of it.** *"All tools reach the language models through
  quotapus"*, *"All work using language models is scheduled in accordance with the room left in the
  subscriptions"*. "All" is deliberate: the epic is done when there is no exception left. The first slice
  of an epic is a use case under it, not its title.
- **A use case title carries the decision it supports.** *"Choose the model for a purpose and by their
  availability"*, not only "Choose the model for a purpose".
