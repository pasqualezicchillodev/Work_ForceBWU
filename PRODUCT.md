# Product

## Register

product

## Users

Shift supervisors and operations coordinators of teams with continuous hourly
coverage (call centers, staffed desks, services with a daily service window).
They are not technical users and do not use the app all day: they open it at the
start of the month to generate the plan, then come back in bursts when something
changes (an absence, a coverage gap, overtime to confirm).

The real work is almost always the same: look at the operators × days grid,
spot where people are missing, move or fix a shift, save. It is a visual
scanning task followed by micro-editing, not report reading.

## Product Purpose

It generates shift plans with a solver that respects hard constraints (fixed
daily hours per operator, lunch break on 8-hour shifts, absences) and minimizes
soft violations (consistent weekly start times, workload distribution).
Then it leaves manual control to the user: the solver proposes, the person
decides.

Success means the supervisor closes the month's plan without opening Excel,
and when a last-minute absence comes in, fixes it in under a minute.

## Brand Personality

Sober, dense, quiet. The interface should not draw attention to itself: it is a
tool used under pressure, with an uncovered shift and someone waiting for an
answer. The voice, in Italian and English, is direct, with no management jargon.
Labels say what happens ("Regenerate", "Save", "Missing hours"), not what things
are.

## Anti-references

- **Monitoring dashboards.** Big number + label + tiny chart, repeated in a grid
  of cards. Here metrics are a glance, not the content: whoever opens a plan
  wants to see the grid, not its summary.
- **Over-animated consumer tools** (Monday, Asana). Every decorative transition
  is time taken from someone fixing a coverage gap.
- **Old-school ERP.** Density yes, but not at the cost of readability: no
  light-gray text, no tables without hierarchy.
- **A modal for every confirmation.** If an inline bar is enough, a modal is
  laziness.

## Design Principles

- **The grid is the product.** Everything else is framing and has a vertical
  budget. No surrounding element may push the grid off the first screen.
- **Context does not scroll away.** Days, weeks, operator names and totals stay
  pinned while navigating: a cell without a visible header is an unreadable
  cell.
- **Readable density.** Tabular figures, text contrast ≥4.5:1, color used for
  status (covered / partial / uncovered) and never for decoration.
- **Everything reachable by keyboard.** Shift editing is the core feature: if it
  only works with the mouse, half the work is slower than it needs to be.
- **Unsaved state announces itself.** Never disable a command without saying
  why; never lose an edit silently.

## Accessibility & Inclusion

Target: WCAG 2.1 AA. In practice:

- Contrast ≥4.5:1 on normal text, ≥3:1 on large text and on borders that carry
  information.
- Color is never the only channel: coverage and absences always also carry a
  number or a text code (FER / PER / MAL in Italian, VAC / TO / SIC in English).
- The shift grid exposes `grid` / `row` / `gridcell` semantics with roving
  tabindex and arrow-key navigation.
- Visible focus everywhere (base `:focus-visible` in `index.css`, inner ring on
  adjacent grid cells).
- Interface in Italian and English (the saved choice, otherwise the browser
  language: `en*` gives English, anything else Italian). Dates are `DD-MM-YYYY`
  in Italian and `YYYY-MM-DD` in English, times `HH:MM`
  (`frontend/src/lib/format.ts`).

## Visual system

The palette is already committed in `frontend/tailwind.config.js` and must be
preserved: off-white `#F9F5F1` as the global "white", a dusty violet accent
(`brand`, OKLCH hue 297, low chroma), warm greige neutrals (hue 80), semantic
colors mapped to the Tailwind scales (emerald / amber / red / sky). Font: Inter.
Shadows: `card` and `elevated`. New surfaces use these tokens and do not
introduce new ones.

Light and dark theme: the dark theme, with the same brand violet, follows the
system setting until the user chooses with the button in the top bar.
