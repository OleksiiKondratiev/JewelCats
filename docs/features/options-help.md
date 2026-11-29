# FEAT-07 — Separate Options & Help menus + screen layout

| Field | Value |
|---|---|
| ID | FEAT-07 |
| Item | Menu addition (requested panel layout) |
| Status | Implemented |
| Component | `index.html` (markup + CSS), `game.js` (menu open/close, footer wiring) |
| Affected lines | `index.html:604-672` (`.footer`, `.footer-buttons`), `index.html:674-682` (`.menu-overlay`), `index.html:864-945` (footer + menu markup), `game.js:488-549` (openMenu / closeMenu / hideMenu / setFooterDisabled), `game.js:551-584` (pauseGame / resumeGame) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — no automated coverage for DOM-bound features |

## Symptom (what today does)

The panel has a single footer button (`#restart-btn`, "↻ New Game") and the HUD shows Score /
Moves / Time. Settings (sound, music, timer, high score) have no home — there is no settings
surface at all.

## Goal

Split Settings (Options) and Info (Help) into two dedicated modal menus that pause the run,
and re-lay the panel footer as four buttons: Start/Pause · ↻ New Game · ⚙ Options · ? Help.

## Planned actions

1. **Footer (index.html:582-586)** — replace the single button with four:
   ```html
   <div class="footer">
     <span id="hint-msg">Tip: match 4 for a line blaster 🐾</span>
     <div class="footer-buttons">
       <button id="start-pause-btn">▶ Start</button>
       <button id="new-game-btn">↻ New Game</button>
       <button id="options-btn">⚙ Options</button>
       <button id="help-btn">? Help</button>
     </div>
   </div>
   ```
   - `#start-pause-btn` is the always-available state control (Start / Pause / Resume /
     Play Again — same labels as the existing overlay button, wired through `updateButtons`).
   - `#new-game-btn` plays a fresh game (calls `startGame()`); available at any state.
   - `#options-btn` opens the Options menu. `#help-btn` opens the Help menu.
   - `#restart-btn` is removed (replaced by the new footer controls) — both games-start
     controls live in the footer.
2. **Options menu** (`#menu-overlay`, shared container, hidden by default):
   - Modal over the board (`position: absolute; inset: 0`), same pattern as `.overlay`
     (dark blur + rounded corners, `z-index` above the board).
   - Contains: **Timer** (FEAT-06), **Sound effects** (FEAT-04), **Background music**
     (FEAT-05), **Mute all** (FEAT-08), **Reset high score** (FEAT-08, with confirm).
     New Game is NOT here (it lives in the footer).
   - A **Close** button (and Esc key) that closes the menu.
   - Toggles are `<label class="option-row"><input type="checkbox"> … </label>`.
3. **Help menu** (`#menu-overlay`, same container, different content):
   - Rules: swap → match 3+ → specials (line 4, bomb 5, rainbow 6+, diagonal 4+, cross 6+) →
     cascades (chain chime, chain bonus) → stages (FEAT-08).
   - Scoring: 60 pts/cell × chain multiplier (1 + 25% × chain), stage bonuses (FEAT-08),
     high score (FEAT-08).
   - A **Close** button (and Esc key).

4. **Menu pause/resume semantics** (game.js):
   - `openMenu(kind)` — if `state === 'playing'`: run the pause machinery (`state = 'paused'`,
     `runId++`, `clearInterval(timerId)`, `busy = false`, `deselect()`, **keep the pause
     overlay hidden**, show the menu overlay).
   - If `state === 'paused'`: keep paused (the pause overlay is visible), hide it, show the
     menu overlay.
   - If `state === 'idle'`: show the menu overlay, no pause (nothing to pause).
   - If `state === 'over'`: show the menu overlay, no pause (run already ended).
   - `closeMenu()` — hide the menu overlay; if the run was paused by the menu, call
     `resumeGame()`; otherwise stay put.
5. **Wiring**:
   - `#start-pause-btn` click → dispatch: idle/over → `startGame()`; playing → `pauseGame()`;
     paused → `resumeGame()`.
   - `#new-game-btn` click → `startGame()` (fresh run; works from any state).
   - `#options-btn` / `#help-btn` click → `openMenu('options'|'help')`.
   - Esc key (document-level) → `closeMenu()` if the menu is open.
   - The existing `#start-btn` in the overlay stays (it is the "big" CTA on the start/over
     screen); it dispatches `startGame()` (idle/over) or `resumeGame()` (paused), unchanged.
     `updateButtons` updates both footer and overlay labels.
6. **CSS**: reuse the `.overlay` pattern (`.menu-overlay` shares the base rules — dark
   backdrop, rounded corners, `backdrop-filter: blur`, `z-index: 20`). Option rows use a
   small flex layout. No new files.

## Exact contract

- **No engine change.** Menus are pure DOM state. The pause machinery already exists
  (`pauseGame`/`resumeGame`, BUG-005) — reuse it, do not duplicate it.
- **One pause-then-resume token**: the menu open/close reuses `runId` (BUG-006) — every
  pending callback from the open run becomes a no-op on close via the same `resumeGame`
  semantics (not a new token).
- **Menu visibility**: the standard pause overlay (`#overlay`) is hidden while a menu is
  open (the menu is the visible surface). The overlay returns only on explicit resume.
- **Esc key** closes the menu; the user can also press the Close button.
- **Footer buttons stay honest** (BUG-005): `updateButtons` sets the Start/Pause label per
  state; the New Game button is always "↻ New Game" (it is not a pause button).

## Files touched

- `index.html` — footer markup (+ buttons), `#menu-overlay` (one shared container), CSS
- `game.js` — footer-button wiring, `openMenu`/`closeMenu`, Esc handler, `updateButtons`
  updates both footer and overlay

## Validation gate

- Automated browser pass (`node scripts/browser-pass.js`):
  - Footer renders 4 buttons with honest labels per state (idle/playing/paused/over).
  - Options opens, pauses the run while playing, closes and resumes.
  - Help opens (read-only), pauses while playing, closes and resumes.
  - Options toggles work live (timer off freezes clock — FEAT-06; sound/music toggle —
    FEAT-04/05; mute all — FEAT-08; reset high score — FEAT-08).
  - Esc closes the menu.
  - Pause and the menu do not both show; opening Options from the pause overlay works.
  - "↻ New Game" mid-run abandons the run and starts a fresh game (and is not available in
    Options).
- `node tests/engine.test.js` must stay green (unchanged — no engine changes).

## Risks

- `updateButtons` and `openMenu` can fight when the menu is open (the label flips from a
  state change). Pin: the menu open/close path is the single source of `state` truth;
  `updateButtons` only sets labels and does not change `state`.
- Two overlays visible at once (pause + menu) is a regression risk — `openMenu` always hides
  `#overlay` and `closeMenu` restores it only on explicit resume (i.e., always on close).
- The Esc handler is document-level — do not add it to the overlay-button focus chain in a
  way that breaks keyboard navigation (the menu has focusable toggles inside it; Esc must
  still close).
- `start-pause-btn` and the overlay `start-btn` must dispatch the same actions; one bug in
  one means both are broken. Keep both handlers reading the same `state` and calling the
  same functions.

