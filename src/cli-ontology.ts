import { readPositionals } from "./cli-args.js"
import { ontologyRefusal, queryOntology, readWorkspaceOntology } from "./core/ontology.js"
import { findWorkspaceShadowedOntologyTerms, formatShadowedOntologyTermsRefusal } from "./core/ontology-terms.js"
import { eventOf } from "./logging/events.js"
import { reportRefusal } from "./logging/output.js"

export async function runOntology(args: string[], root: string, write: (text: string) => Promise<void>) {
  const query = readPositionals(args, ["--root"]).join(" ")
  const check = args.includes("--check")
  try {
    if (check && query) throw new Error("--check validates the whole ontology and takes no query")
    const ontology = readWorkspaceOntology(root)
    if (ontology.state !== "valid") throw new Error("Ontology: " + ontologyRefusal(root, ontology))
    if (check) {
      const shadowed = findWorkspaceShadowedOntologyTerms(root, ontology)
      if (shadowed.length > 0) throw new Error(formatShadowedOntologyTermsRefusal(shadowed))
    }
    const { concepts, requirements, dependsOn } = queryOntology(ontology.index, query)
    const counts = { concepts: concepts.length, requirements: requirements.length, dependencies: dependsOn.length }
    if (args.includes("--json")) {
      await write(JSON.stringify(check ? { ok: true, ...counts } : { concepts, requirements, dependsOn }, null, 2))
    } else if (check) {
      await write("Ontology OK — " + counts.concepts + " concepts, " + counts.requirements + " SRQs, " + counts.dependencies + " dependencies")
    } else {
      await write([
        ...concepts.map(c => [
          c.label + " [" + c.id + "]  " + c.definition,
          ...(c.scope ? ["  Scope " + (c.scope === "workspace" ? "workspace" : c.scope.join(", "))] : []),
          ...(c.authority ? ["  Authority " + c.authority] : []),
          ...(c.aliases ? ["  Also called " + c.aliases.join(", ")] : []),
          ...(c.avoid ? ["  Avoid " + c.avoid.join(", ")] : []),
          ...(c.broader ? ["  Broader term " + c.broader] : []),
          ...(c.visions ? ["  Visions " + c.visions.join(", ")] : []),
          ...(c.prqs ? ["  PRQs " + c.prqs.join(", ")] : []),
          ...(c.ucs ? ["  UCs " + c.ucs.join(", ")] : []),
          ...(c.srqs.length ? ["  " + c.srqs.join(", ")] : []),
        ].join("\n")),
        ...requirements.map(r => r.id + " [" + r.project + "]"),
        ...dependsOn.map(l => l.consumer + " depends on " + l.provider + (l.contract ? " — " + l.contract : "")),
      ].join("\n"))
    }
    return 0
  } catch (error) {
    reportRefusal("REFUSED: " + (error instanceof Error ? error.message : String(error)) +
      "\nCheck the query, .reqcoon/ontology.json and registered SRQs under " + root, eventOf("reqcoon", "cli", "refused"))
    return 1
  }
}
