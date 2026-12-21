/**
 * The sheet of the page: the rules of the interface in the order the browser reads them.
 *
 * The sheet is cut into modules of one concern, and this file is the place where
 * they meet. The order matters: a rule of the same specificity loses to the rule
 * that comes later, so the parts keep the order they had in the sheet of one file.
 */

import { BASE_CSS, REQFLECT_CSS } from "./base.js"
import { LOCKUPS_CSS } from "./lockups.js"
import { NARROW_SCREEN_CSS } from "./narrow-screen.js"
import { OVERHEAD_PROJECTOR_CSS } from "./overhead-projector.js"
import { PROJECTS_CSS } from "./projects.js"
import { renderShellCss } from "./shell.js"
import { TOKENS_CSS } from "./tokens.js"
import { WINDOWS_CSS } from "./windows.js"

/**
 * The whole style sheet of the page, as one text.
 *
 * The gallery of the information dialog brings its own rules: they belong to the
 * dialog, and the dialog is opened from the top bar, so they join the sheet there.
 *
 * The rules of reqflect come last and only when the page carries the element of
 * reqflect: a page without reqflect has no rule of it (SRQ-RFL-003).
 */
export function pageStyles(galleryCss: string, reqflect = false): string {
  return [
    TOKENS_CSS,
    BASE_CSS,
    renderShellCss(galleryCss),
    LOCKUPS_CSS,
    PROJECTS_CSS,
    OVERHEAD_PROJECTOR_CSS,
    WINDOWS_CSS,
    NARROW_SCREEN_CSS,
    ...(reqflect ? [REQFLECT_CSS] : []),
  ].join("")
}
