# Curve Drafter

A tool for quickly drafting data curves and composing them into result charts by merging. Unit-agnostic — intended for energy but works for any numeric series.

## Stack

Single-page app built as plain HTML + CSS + JS, split across three files:
- `index.html` — markup and modals
- `style.css` — all styling
- `app.js` — all logic

No build step, no framework, no server required. Open `index.html` directly in a browser.

## Curve

A curve is a series of 100 numeric values (configurable via the `N` constant in `app.js`). It has a name and can span positive, negative, or mixed domains.

## Creating a curve

Open the **New Curve** modal and provide:

- **Name** — free text
- **Draw mode** — click and drag on a canvas to paint values; set min/max to control the value range. A zero line is shown when the range crosses zero. Unfilled regions are forward/backward filled on save.
- **Paste mode** — paste newline-separated numbers (e.g. copied from a spreadsheet). Values beyond 100 are truncated; fewer than 100 are padded with the last value.
- **Fill with 0s** button — fills the entire canvas with zero as a baseline before drawing.
- **Clear** button — resets the canvas.

Once created, the curve appears as a draggable card on the drawing board showing a sparkline, name, and value range.

## Drawing board

The board is a free-form canvas where curve cards can be repositioned by dragging. Cards show:
- Badge (Curve / Merged)
- Name
- Sparkline with filled area
- Min / max values and point count
- For merged curves: the source formula (e.g. `Solar + Wind`)

On hover, each card shows **Edit (✏)** and **Delete (✕)** action buttons.

## Composing curves (merging)

Two ways to open the merge modal:

1. **Drag one card onto another** — drop target highlights in purple; releasing opens the merge modal with both curves pre-selected.
2. **Merge Curves button** in the header (enabled once ≥ 2 curves exist).

In the merge modal:
- Enter a name for the result
- Select ≥ 2 source curves (order matters for subtract)
- Choose an operation: **Add**, **Subtract**, **Average**, **Multiply**, **Min**, **Max**

The resulting merged curve appears as a new card on the board. Arrows connect each source card to the merged card, exiting from whichever side faces the target (not always the bottom).

Merged curves can themselves be used as sources for further merges.

## Editing and deleting curves

- **Edit (✏)**: reopens the create modal (for drawn/pasted curves) or merge modal (for merged curves) pre-filled with existing data. Saving an edit recomputes all downstream merged curves automatically.
- **Delete (✕)**: removes the curve. If other merged curves depend on it, a confirmation prompt lists them — confirming cascades the deletion to all dependents.

## Arrows

Arrows between source and merged cards are dashed bezier curves. Each arrow exits from the card edge nearest the target (left, right, top, or bottom) and curves in perpendicular to that side, giving clean routing regardless of relative card positions.
