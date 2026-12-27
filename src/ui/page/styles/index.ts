/**
 * The sheet of the page: canonical shared Ligne Claire stylesheets followed by
 * reqcoon's layout-only modules in cascade order.
 */

import { BASE_CSS, REQFLECT_CSS } from "./base.js"
import { LOCKUPS_CSS } from "./lockups.js"
import { NARROW_SCREEN_CSS } from "./narrow-screen.js"
import { OVERHEAD_PROJECTOR_CSS } from "./overhead-projector.js"
import { PROJECTS_CSS } from "./projects.js"
import { renderShellCss } from "./shell.js"
import { SHARED_STYLES_CSS, TOKENS_CSS } from "./tokens.js"
import { WINDOWS_CSS } from "./windows.js"

/**
 * The whole style sheet of the page, as one text.
 *
 * The rules of reqflect come last and only when the page carries the element of
 * reqflect: a page without reqflect has no rule of it (SRQ-RFL-003).
 */
export function pageStyles(galleryCss: string, reqflect = false): string {
  const base = [
    TOKENS_CSS,
    SHARED_STYLES_CSS,
    BASE_CSS,
    renderShellCss(galleryCss),
    LOCKUPS_CSS,
    PROJECTS_CSS,
    OVERHEAD_PROJECTOR_CSS,
    WINDOWS_CSS,
    NARROW_SCREEN_CSS,
  ].join("\n")
  return reqflect ? base + REQFLECT_CSS : base
}
