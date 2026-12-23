/**
 * The design tokens of the page: the scales, the palette, the semantic colours.
 *
 * Every other rule of the sheet names a token instead of a colour, so the two
 * themes live in this one place. The rules that follow it may not write a colour.
 */
export const TOKENS_CSS = `  /* ==========================================================================
     DESIGN TOKENS — three layers.
     Layer 1 atomic: the raw palette, the spacing scale, the radii, the type.
     Layer 2 semantic: what a colour means in this interface.
     Layer 3 component: the few values a single component owns.
     ========================================================================== */
  :root {
    /* --- The scales: they do not change with the theme ------------------- */
    --space-1: 4px;
    --space-2: 8px;
    --space-3: 12px;
    --space-4: 16px;
    --space-5: 24px;
    --space-6: 32px;
    --space-7: 48px;
    --space-8: 64px;

    --radius-sm: 4px;
    --radius-md: 8px;
    --radius-lg: 12px;
    --radius-pill: 999px;

    --font-display: "Space Grotesk", system-ui, -apple-system, sans-serif;
    --font-sans: "Lexend", system-ui, -apple-system, sans-serif;
    --font-mono: "IBM Plex Mono", ui-monospace, SFMono-Regular, Menlo, monospace;

    --text-2xs: 10.5px;
    --text-xs: 11.5px;
    --text-sm: 13px;
    --text-md: 15px;
    --text-prose: 15.5px;
    --text-lg: 17px;
    --text-xl: 20px;
    --text-2xl: clamp(1.3rem, 1.15rem + 0.5vw, 1.6rem);
    --text-3xl: clamp(1.45rem, 1.25rem + 0.65vw, 1.75rem);

    --duration-fast: 140ms;
    --duration-mid: 220ms;
    --duration-slow: 260ms;
    --ease-cardstock: cubic-bezier(0.22, 1, 0.36, 1);
    --focus-ring-width: 2px;

    --card-padding: var(--space-4);
    --pill-padding-y: 3px;
    --pill-padding-x: 10px;
    --control-min-size: 24px;
    --scrollbar-size: 10px;
    --scrollbar-radius: 6px;
  }

  /* ==========================================================================
     THE PALETTE — Ligne Claire Comic Ink & Multi-Ply Cardstock.
     Dyed Charcoal Cotton Stock (Ink Dark) is the default (:root), Warm Uncoated
     Comic Cream Stock (Paper Light) answers to [data-theme="light"]. The token
     table below is the only place in the whole page where a colour is written:
     every other rule names a token.
     ========================================================================== */
  /* TOKEN TABLE START */
  :root,
  [data-theme="dark"] {
    /* Surfaces — dyed charcoal multi-ply cardstock, flat matte print finish. */
    --surface-base: #1C1A18;
    --surface-sunken: #151311;
    --surface-panel: #24211D;
    --surface-raised: #2B2823;
    --surface-node-translucent: rgba(43, 40, 35, 0.97);
    --surface-window: #2D2A24;
    --surface-ohp-glass: rgba(45, 42, 36, 0.95);
    --surface-hover: #34302A;
    --shadow-window: #0B0A09;
    --scrim-drawer: rgba(11, 10, 9, 0.62);

    /* Ligne Claire ink contours, hard-offset shadows, halftone & drafting grid. */
    --ink-contour: #0B0A09;
    --ink-shadow: #0B0A09;
    --card-rim: #181613;
    --paper-catchlight: rgba(244, 238, 225, 0.10);
    --halftone-dot: rgba(244, 238, 225, 0.12);
    --grid-line: rgba(244, 238, 225, 0.048);
    --btn-skirt: #0B0A09;
    --stub-bg: #221F1B;
    --selection-bg: #6AA9DC;
    --selection-text: #10161C;
    --btn-fulfilled-bg: #205E3C;
    --btn-fulfilled-text: #FFFDF6;
    --btn-violated-bg: #9E2B22;
    --btn-violated-text: #FFFDF6;

    /* Raccoon brand mark & stylized wordmark lockup — synced from 05_documentation/00_site/static/img/brand-marks/reqcoon.svg & lockups/lockups.css. */
    --raccoon-ear: #7C7469;
    --raccoon-face: #E2DCCF;
    --raccoon-mask: #1F1D1A;
    --raccoon-eye: #F4F0E8;
    --raccoon-ink: #12110E;
    --raccoon-word-a: #EDE7DC;
    --raccoon-word-b: #B6ADA0;
    --raccoon-word-mask: #1A1714;
    --raccoon-word-mask-stroke: #D8D0C2;
    --raccoon-word-eye: #F4F0E8;

    /* Text — warm bone-cream paper inks, all WCAG AA on charcoal stock. */
    --text-primary: #F4EEE1;
    --text-secondary: #D7D0C1;
    --text-muted: #B0A899;
    --text-quiet: #968E80;

    /* Primary accent — Franco-Belgian Ligne Claire Drafting Cerulean Blue. */
    --accent-primary: #6AA9DC;
    --accent-on: #10161C;
    --accent-wash: rgba(106, 169, 220, 0.16);
    --accent-border: #4A85B5;

    /* Borders — drafted hairlines inside inked frames. */
    --border-subtle: #3B362F;
    --border-strong: #544E44;
    --border-control: #787164;
    --focus-ring-color: #6AA9DC;

    /* Common Ligne Claire scrollbar tokens (fnd-scrollbar). */
    --scrollbar-track: #151311;
    --scrollbar-thumb: #544E44;
    --scrollbar-thumb-hover: #787164;
    --scrollbar-thumb-active: #6AA9DC;

    /* Automated alignment status — matte comic print inks on sunken wells. */
    --status-aligned: #69C28E;
    --status-aligned-bg: rgba(58, 139, 94, 0.22);
    --status-aligned-border: #3A8B5E;
    --status-stale: #D1A662;
    --status-stale-bg: rgba(209, 166, 98, 0.14);
    --status-stale-border: #8E6E3B;
    --status-drifted: #F07A6E;
    --status-drifted-bg: rgba(209, 73, 59, 0.22);
    --status-drifted-border: #D1493B;
    --status-unimplemented: #72C2C7;
    --status-unimplemented-bg: rgba(91, 168, 173, 0.18);
    --status-unimplemented-border: #4F9499;
    --status-orphan: #C2ADE8;
    --status-orphan-bg: rgba(169, 149, 214, 0.18);
    --status-orphan-border: #8B76BA;
    --status-ai-draft: #C2ADE8;
    --status-ai-draft-bg: rgba(169, 149, 214, 0.18);
    --status-ai-draft-border: #8B76BA;

    /* Human review stamp — distinct ink seal, never conflated with automation. */
    --stamp-fulfilled: #69C28E;
    --stamp-fulfilled-bg: rgba(58, 139, 94, 0.20);
    --stamp-violated: #F07A6E;
    --stamp-violated-bg: rgba(209, 73, 59, 0.20);
    --stamp-unreviewed: #968E80;

    /* Hierarchy kinds — calm matte pigments, no screaming yellow. */
    --kind-system: #6AA9DC;
    --kind-vis: #D08CA4;
    --kind-prq: #6AA9DC;
    --kind-epi: #AE98D6;
    --kind-uc: #63B4B8;
    --kind-srq: #C48B62;
    --kind-impl: #7BBF82;
    --kind-test: #79B5CC;
    --kind-doc: #CFC8B8;

    /* Extensions — Reqoncile archival brass, Rattorney coral-terracotta, Rizzstructions fedora gold (aligned with palettes.json). */
    --ext-reqoncile-wash: rgba(184, 147, 90, 0.22);
    --ext-reqoncile-stroke: #B8935A;
    --ext-reqoncile-ink: #DCC194;
    --ext-rattorney-ink: #F09A84;
    --ext-rattorney-line: #D96B52;
    --ext-rattorney-trace: rgba(217, 107, 82, 0.22);
    --ext-rizz-beam: rgba(232, 190, 74, 0.18);
    --ext-rizz-halo: rgba(106, 169, 220, 0.14);
    --ext-rizz-border: #E8BE4A;
    --ext-rizz-ink: #F7DC79;

    /* Ecosystem finalized wordmark lockup pigments (synced from lockups.css). */
    --lc-ink: #2A221B;
    --lc-outline-ink: #161310;
    --lc-word-base: #EDE7DC;
    --lc-word-muted: #9E9488;
    --lc-monocle-glass: #28363D;
    --lc-monocle-outer: #14110E;
    --lc-monocle-gold: #F0C454;
    --lc-hub-slate: #354656;
    --lc-redact-bg: #161412;
    --lc-redact-border: #5A5248;
    --lc-redact-text: #E25244;
    --lc-reqcoon-mask-fill: #1A1714;
    --lc-reqcoon-mask-stroke: #D8D0C2;
    --lc-p-squirrelevant-a: #D9753B;
    --lc-p-quotapus-a: #EE80A4;
    --lc-p-rizz-a: #F0C64A;
    --lc-p-reqoncile-a: #62B87E;
    --lc-p-reqoncile-b: #D96B52;
    --lc-p-reqflect-a: #E0B24C;
    --lc-p-reqflect-b: #689DC2;
    --lc-p-cmon-a: #EBBF4E;
    --lc-p-adapter-i: #D98A4E;
    --lc-p-noblerot-a: #7A5887;
    --lc-p-noblerot-b: #44A092;
    --lc-p-taskybara-a: #58C480;
    --lc-p-taskybara-b: #C89B68;
    --lc-marvin-optic: #58CF84;
    --lc-dev-screen-bg: #2A695E;
    --lc-dev-screen-text: #68E88E;
    --lc-dev-screen-border: #E2B852;
  }

  [data-theme="light"] {
    /* Surfaces — warm uncoated comic cream paper stock. */
    --surface-base: #F4EEE1;
    --surface-sunken: #E9E1CF;
    --surface-panel: #ECE4D2;
    --surface-raised: #FFFDF6;
    --surface-node-translucent: rgba(255, 253, 246, 0.98);
    --surface-window: #FFFDF7;
    --surface-ohp-glass: rgba(255, 253, 246, 0.95);
    --surface-hover: #F5EFE0;
    --shadow-window: rgba(38, 33, 26, 0.20);
    --scrim-drawer: rgba(26, 24, 22, 0.40);

    /* Ligne Claire ink contours + refined archival paper-cast shadows (not heavy black blobs). */
    --ink-contour: #23201B;
    --ink-shadow: rgba(46, 39, 29, 0.16);
    --card-rim: #D7CEBA;
    --paper-catchlight: rgba(255, 255, 255, 0.78);
    --halftone-dot: rgba(35, 32, 27, 0.13);
    --grid-line: rgba(35, 32, 27, 0.055);
    --btn-skirt: rgba(35, 32, 27, 0.34);
    --stub-bg: #F3ECDC;
    --selection-bg: #6AA9DC;
    --selection-text: #10161C;
    --btn-fulfilled-bg: #1F5C3B;
    --btn-fulfilled-text: #FFFDF6;
    --btn-violated-bg: #9E2B22;
    --btn-violated-text: #FFFDF6;

    /* Raccoon brand mark & stylized wordmark lockup — synced from brand-marks/reqcoon.svg & lockups/lockups.css. */
    --raccoon-ear: #7C7469;
    --raccoon-face: #E2DCCF;
    --raccoon-mask: #1F1D1A;
    --raccoon-eye: #F4F0E8;
    --raccoon-ink: #12110E;
    --raccoon-word-a: #2A221B;
    --raccoon-word-b: #6E6458;
    --raccoon-word-mask: #2A221B;
    --raccoon-word-mask-stroke: #2A221B;
    --raccoon-word-eye: #F4F0E8;

    /* Text — crisp dark charcoal comic ink, all WCAG AA on cream stock. */
    --text-primary: #1A1816;
    --text-secondary: #3B3730;
    --text-muted: #585247;
    --text-quiet: #666054;

    /* Primary accent — Deep Drafting Cerulean Blue for WCAG AA on cream stock. */
    --accent-primary: #1F5B94;
    --accent-on: #FFFDF6;
    --accent-wash: rgba(31, 91, 148, 0.11);
    --accent-border: #2E6DA8;

    --border-subtle: #D5CCB8;
    --border-strong: #B6AC96;
    --border-control: #70695C;
    --focus-ring-color: #1F5B94;

    /* Common Ligne Claire scrollbar tokens (fnd-scrollbar). */
    --scrollbar-track: #E9E1CF;
    --scrollbar-thumb: #AFA593;
    --scrollbar-thumb-hover: #70695C;
    --scrollbar-thumb-active: #1F5B94;

    /* Automated alignment status — deep print inks on warm sunken wells. */
    --status-aligned: #1D5E3A;
    --status-aligned-bg: rgba(38, 105, 68, 0.12);
    --status-aligned-border: #2E7A50;
    --status-stale: #7E5414;
    --status-stale-bg: rgba(180, 128, 42, 0.12);
    --status-stale-border: #A87A30;
    --status-drifted: #9C261D;
    --status-drifted-bg: rgba(176, 50, 39, 0.12);
    --status-drifted-border: #C44236;
    --status-unimplemented: #165B63;
    --status-unimplemented-bg: rgba(22, 91, 99, 0.11);
    --status-unimplemented-border: #2C7E87;
    --status-orphan: #553885;
    --status-orphan-bg: rgba(85, 56, 133, 0.11);
    --status-orphan-border: #7B5CAE;
    --status-ai-draft: #553885;
    --status-ai-draft-bg: rgba(85, 56, 133, 0.11);
    --status-ai-draft-border: #7B5CAE;

    /* Human review stamp */
    --stamp-fulfilled: #1D5E3A;
    --stamp-fulfilled-bg: rgba(38, 105, 68, 0.11);
    --stamp-violated: #9C261D;
    --stamp-violated-bg: rgba(176, 50, 39, 0.11);
    --stamp-unreviewed: #666054;

    /* Hierarchy kinds */
    --kind-system: #1F5B94;
    --kind-vis: #8C3D57;
    --kind-prq: #1F5B94;
    --kind-epi: #553885;
    --kind-uc: #165B63;
    --kind-srq: #9B5128;
    --kind-impl: #2E6B38;
    --kind-test: #246078;
    --kind-doc: #585247;

    /* Extensions */
    --ext-reqoncile-wash: rgba(143, 107, 40, 0.18);
    --ext-reqoncile-stroke: #8F6B28;
    --ext-reqoncile-ink: #6B5014;
    --ext-rattorney-ink: #A63D24;
    --ext-rattorney-line: #C04A2E;
    --ext-rattorney-trace: rgba(192, 74, 46, 0.14);
    --ext-rizz-beam: rgba(184, 125, 16, 0.14);
    --ext-rizz-halo: rgba(31, 91, 148, 0.15);
    --ext-rizz-border: #B87D10;
    --ext-rizz-ink: #805008;

    /* Ecosystem finalized wordmark lockup pigments (Light theme, synced from lockups.css). */
    --lc-ink: #2A221B;
    --lc-outline-ink: #2A221B;
    --lc-word-base: #2A221B;
    --lc-word-muted: #7C7469;
    --lc-monocle-glass: #DCEEF2;
    --lc-monocle-outer: #2A221B;
    --lc-monocle-gold: #E6B84C;
    --lc-hub-slate: #23303B;
    --lc-redact-bg: #23201D;
    --lc-redact-border: #2A221B;
    --lc-redact-text: #E25244;
    --lc-reqcoon-mask-fill: #2A221B;
    --lc-reqcoon-mask-stroke: #2A221B;
    --lc-p-squirrelevant-a: #D9753B;
    --lc-p-quotapus-a: #EE80A4;
    --lc-p-rizz-a: #F0C64A;
    --lc-p-reqoncile-a: #62B87E;
    --lc-p-reqoncile-b: #D96B52;
    --lc-p-reqflect-a: #E0B24C;
    --lc-p-reqflect-b: #689DC2;
    --lc-p-cmon-a: #EBBF4E;
    --lc-p-adapter-i: #D98A4E;
    --lc-p-noblerot-a: #7A5887;
    --lc-p-noblerot-b: #44A092;
    --lc-p-taskybara-a: #58C480;
    --lc-p-taskybara-b: #C89B68;
    --lc-marvin-optic: #58CF84;
    --lc-dev-screen-bg: #2A695E;
    --lc-dev-screen-text: #68E88E;
    --lc-dev-screen-border: #E2B852;
  }
  /* TOKEN TABLE END */

`
