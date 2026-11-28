/* =========================================================
   💎 Jewel Blast — a colorful match-3 game
   DOM shell: rendering, HUD, input, timers. All match-3 rules
   live in engine.js (single source of truth, unit-tested) —
   see BUG-008. Never re-implement a rule here.
   ========================================================= */

(() => {
  // ---- Config ----
  const SIZE = 8;                 // 8x8 grid
  const GEM_TYPES = 6;            // number of jewel colors
  const START_MOVES = 20;
  const START_TIME = 60;
  const MATCH_BASE = 60;          // points per jewel in a 3-match
  const CHAIN_BONUS = 25;         // per chain level multiplier step

  const CAT_IMAGES = [
    '1_red_cat.png',
    '1_yellow_cat.png',
    '1_green_cat.png',
    '1_blue_cat.png',
    '1_purple_cat.png',
    '1_orange_cat.png'
  ];         // per chain level multiplier step

  // ---- DOM ----
  const boardEl = document.getElementById('board');
  const scoreEl = document.getElementById('score');
  const movesEl = document.getElementById('moves');
  const timerEl = document.getElementById('timer');
  const overlay = document.getElementById('overlay');
  const ovTitle = document.getElementById('ov-title');
  const ovText = document.getElementById('ov-text');
  const ovFinal = document.getElementById('final-score');
  const startBtn = document.getElementById('start-btn');
  const restartBtn = document.getElementById('restart-btn');

  // ---- State ----
  let grid = [];                 // grid[row][col] = gem object | null
  let selected = null;           // {r, c} of selected gem
  let busy = false;              // true while animating / resolving
  let score = 0;
  let moves = 0;
  let timeLeft = 0;
  let timerId = null;
  // Explicit game state machine: 'idle' (boot) -> 'playing' -> 'paused' -> 'over'
  let state = 'idle';
  // Monotonic run token: every scheduled async step captures it and no-ops
  // once it changes (pause / endGame / new game). BUG-006.
  let runId = 0;

  // A gem: { type: 0..GEM_TYPES-1, special: null | 'line' | 'bomb', dir: null | 'h' | 'v', id }
  // `dir` records the orientation a line gem was created with ('h' = clears its row,
  // 'v' = clears its column) and follows the gem, not the triggering run — BUG-002.
  let gemSeq = 0;

  // ---- Engine binding (single source of truth for the rules) ----
  const E = window.JewelEngine;

  // ---- Helpers ----
  function makeGem(type, special = null, dir = null) {
    return { type, special, dir, id: gemSeq++ };
  }

  function randomGem() {
    return makeGem(Math.floor(Math.random() * GEM_TYPES));
  }

  // ---- Engine-backed wrappers (single source of truth: engine.js) ----
  const createsMatchAt = (r, c, type) => E.createsMatchAt(grid, r, c, type);
  const swap = (r1, c1, r2, c2) => E.swap(grid, r1, c1, r2, c2);
  const findMatches = () => E.findMatches(grid, SIZE);
  const hasPossibleMove = () => E.hasPossibleMove(grid, SIZE);
  const collectSpecialClears = (matched) => E.collectSpecialClears(matched, grid, SIZE);
  const resolveSpecials = E.resolveSpecials;
  const inBounds = (r, c) => E.inBounds(r, c, SIZE);

  // Build a board with no initial matches
  function buildBoard() {
    grid = [];
    for (let r = 0; r < SIZE; r++) {
      const row = [];
      grid.push(row); // push first so createsMatchAt can read this row while filling it
      for (let c = 0; c < SIZE; c++) {
        let type, guard = 0;
        do {
          type = Math.floor(Math.random() * GEM_TYPES);
          guard++;
        } while (guard < 20 && createsMatchAt(r, c, type));
        row.push(makeGem(type));
      }
      // grid.push(row) moved above the inner loop
    }
    // Guarantee the starting board has at least one legal move; retry a few times
    // then fall back to a fresh random board so we can never recurse forever.
    for (let attempt = 0; attempt < 30 && !hasPossibleMove(); attempt++) {
      buildBoardFresh();
    }
    renderBoard();
  }

  function buildBoardFresh() {
    grid = [];
    for (let r = 0; r < SIZE; r++) {
      const row = [];
      grid.push(row); // push first so createsMatchAt can read this row while filling it
      for (let c = 0; c < SIZE; c++) {
        let type, guard = 0;
        do {
          type = Math.floor(Math.random() * GEM_TYPES);
          guard++;
        } while (guard < 20 && createsMatchAt(r, c, type));
        row.push(makeGem(type));
      }
      // grid.push(row) moved above the inner loop
    }
  }

  // ---- Rendering ----
  function renderBoard() {
    boardEl.innerHTML = '';
    boardEl.style.gridTemplateColumns = `repeat(${SIZE}, var(--cell))`;
    boardEl.style.gridTemplateRows = `repeat(${SIZE}, var(--cell))`;

    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        const cell = document.createElement('div');
        cell.className = 'cell';
        cell.dataset.r = r;
        cell.dataset.c = c;
        const gem = grid[r][c];
        if (gem) cell.appendChild(renderGem(gem, r, c));
        boardEl.appendChild(cell);
      }
    }
  }

  function renderGem(gem, r, c, animate) {
    const el = document.createElement('div');
    el.className = `gem g${gem.type}` + (gem.special ? ' special' : '') + (animate ? ' fall' : '');
    if (gem.special === 'bomb') {
      // Orange ring (see index.html) — the gem's own orientation field is irrelevant for a bomb.
      el.classList.add('bomb-special');
    } else if (gem.special === 'line') {
      // Horizontal vs vertical orientation is visible to the player — the same ring,
      // a different orientation bar inside it (see index.html).
      el.classList.add(gem.dir === 'v' ? 'line-v' : 'line-h');
    }

    const img = document.createElement('img');
    img.src = `cats/62px/${CAT_IMAGES[gem.type]}`;
    img.alt = `Cat type ${gem.type}`;
    el.appendChild(img);

    el.dataset.id = gem.id;
    return el;
  }

  function cellAt(r, c) {
    return boardEl.querySelector(`.cell[data-r="${r}"][data-c="${c}"]`);
  }

  function refreshGem(r, c, animate) {
    const cell = cellAt(r, c);
    cell.innerHTML = '';
    if (grid[r][c]) cell.appendChild(renderGem(grid[r][c], r, c, animate));
  }

  // ---- Game flow ----
  function startGame() {
    runId++;                   // cancel any in-flight cascade from a previous run
    score = 0;
    moves = START_MOVES;
    timeLeft = START_TIME;
    selected = null;
    busy = false;
    state = 'playing';
    gemSeq = 0;
    buildBoard();
    renderBoard();
    updateHud();
    overlay.classList.add('hidden');
    startTimer();
    updateButtons();
  }

  // Pause the run: freeze the board, stop the clock, cancel the pending cascade.
  // The board and the score are preserved — resumeGame() clears the freeze.
  function pauseGame() {
    if (state !== 'playing') return;
    state = 'paused';
    runId++;                   // every pending callback from this run becomes a no-op
    clearInterval(timerId);
    busy = false;
    deselect();
    overlay.classList.remove('hidden');
    ovTitle.textContent = 'Paused ⏸';
    ovText.textContent = 'Take a break — your progress is safe. 🐾';
    ovFinal.classList.add('hidden');
    updateButtons();
  }

  // Resume the run: keep the exact board, score, moves and timeLeft — just
  // restart the clock and re-arm the terminal condition (the pending cascade
  // was cancelled on pause, so a finished run must still end).
  function resumeGame() {
    if (state !== 'paused') return;
    state = 'playing';
    overlay.classList.add('hidden');
    busy = false;
    startTimer();              // clock continues from timeLeft — never double-counted
    updateButtons();
    if (findMatches().matched.size === 0) {
      if (moves <= 0) {
        setTimeout(() => {
          if (state === 'playing') endGame('🚫 Out of moves!');
        }, 300);
      } else if (!hasPossibleMove()) {
        setTimeout(() => {
          if (state === 'playing') shuffleBoard();
        }, 300);
      }
    }
  }

  // Keep every button label honest for the current state (BUG-005).
  function updateButtons() {
    if (state === 'playing') {
      startBtn.textContent = '▶ Start';
      restartBtn.textContent = '⏸ Pause';
    } else if (state === 'paused') {
      startBtn.textContent = '▶ Resume 🐾';
      restartBtn.textContent = '▶ Resume';
    } else if (state === 'over') {
      startBtn.textContent = '↻ Play Again 🐾';
      restartBtn.textContent = '↻ Play Again';
    } else {
      startBtn.textContent = '▶ Start';
      restartBtn.textContent = '↻ New Game';
    }
  }

  function startTimer() {
    clearInterval(timerId);
    timerId = setInterval(() => {
      if (state !== 'playing') return;
      timeLeft--;
      timerEl.textContent = timeLeft;
      if (timeLeft <= 0) endGame('⌛ Time\'s up!');
    }, 1000);
  }

  function updateHud() {
    scoreEl.textContent = score;
    movesEl.textContent = moves;
    timerEl.textContent = timeLeft;
  }

  function endGame(title) {
    if (state === 'over') return;   // idempotent: a second call cannot overwrite the title
    state = 'over';
    runId++;                        // cancel every pending callback of this run
    clearInterval(timerId);
    busy = true;
    deselect();
    ovTitle.textContent = title;
    ovText.textContent = 'Great game! Ready for another round? 🐾';
    ovFinal.textContent = score;
    ovFinal.classList.remove('hidden');
    updateButtons();
    overlay.classList.remove('hidden');
  }

  // ---- Input ----
  boardEl.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || busy || state !== 'playing') return;
    const r = +cell.dataset.r;
    const c = +cell.dataset.c;
    onCellTap(r, c);
  });

  // Swipe / drag support
  let dragStart = null;
  boardEl.addEventListener('pointerdown', (e) => {
    if (busy || state !== 'playing') return;
    const cell = e.target.closest('.cell');
    if (!cell) return;
    dragStart = { r: +cell.dataset.r, c: +cell.dataset.c, x: e.clientX, y: e.clientY };
  });
  boardEl.addEventListener('pointerup', (e) => {
    if (!dragStart || busy || state !== 'playing') return;
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.abs(dx) < 12 && Math.abs(dy) < 12) { dragStart = null; return; } // treat as tap
    let dr = 0, dc = 0;
    if (Math.abs(dx) > Math.abs(dy)) dc = dx > 0 ? 1 : -1;
    else dr = dy > 0 ? 1 : -1;
    const sr = dragStart.r, sc = dragStart.c;
    dragStart = null;
    const nr = sr + dr;
    const nc = sc + dc;
    if (inBounds(nr, nc)) attemptSwap(sr, sc, nr, nc);
  });

  function onCellTap(r, c) {
    if (!selected) {
      select(r, c);
      return;
    }
    if (selected.r === r && selected.c === c) {
      deselect();
      return;
    }
    if (isAdjacent(selected.r, selected.c, r, c)) {
      attemptSwap(selected.r, selected.c, r, c);
    } else {
      deselect();
      select(r, c);
    }
  }

  function select(r, c) {
    selected = { r, c };
    const cell = cellAt(r, c);
    const gem = cell.firstChild;
    if (gem) gem.classList.add('selected');
  }

  function deselect() {
    if (!selected) return;
    const cell = cellAt(selected.r, selected.c);
    const gem = cell?.firstChild;
    if (gem) gem.classList.remove('selected');
    selected = null;
  }

  // ---- Swap & resolve ----
  function attemptSwap(r1, c1, r2, c2) {
    deselect();
    busy = true;

    swap(r1, c1, r2, c2);
    refreshGem(r1, c1);
    refreshGem(r2, c2);

    const matches = findMatches();
    if (matches.matched.size === 0) {
      // Invalid move: swap back and don't spend a turn.
      const myRun = runId;
      setTimeout(() => {
        if (myRun !== runId) return;   // paused / overtaken — no-op
        swap(r1, c1, r2, c2);
        refreshGem(r1, c1);
        refreshGem(r2, c2);
        busy = false;
      }, 180);
      return;
    }

    // valid move — consume a move
    moves--;
    updateHud();
    resolveBoard(0);
  }

  // ---- Resolve cascades ----
  function resolveBoard(chain) {
    if (state !== 'playing') return;   // paused / over — never mutate the board
    const { matched, specials } = findMatches();
    if (matched.size === 0) {
      // no more matches
      busy = false;
      const myRun = runId;
      if (moves <= 0) {
        setTimeout(() => {
          if (myRun !== runId) return;   // paused / over — never end the game
          endGame('🚫 Out of moves!');
        }, 300);
      } else if (!hasPossibleMove()) {
        setTimeout(() => {
          if (myRun !== runId) return;   // paused / over — never shuffle
          shuffleBoard();
        }, 300);
      }
      return;
    }

    // Score: base * count, scaled by the chain multiplier so CHAIN_BONUS is live.
    const chainMult = 1 + chain * CHAIN_BONUS / 100;
    const gained = Math.round(matched.size * MATCH_BASE * chainMult);
    score += gained;
    updateHud();

    // Trigger specials' area effects from the PRE-EXISTING specials first —
    // a special created in this step must not detonate in the same step. This
    // reads the board before the placement below mutates it.
    const extraClear = collectSpecialClears(matched);

    // Resolve overlapping runs sharing a birth cell (plus / T): the longest
    // run wins deterministically (bomb for len>=5, else line); ties fall back
    // to the first run in scan order (the horizontal one). Engine-backed
    // via resolveSpecials.
    const placed = resolveSpecials(specials);

    // Place new specials AFTER the blast pass so they stay inert in this step.
    // A created line blaster records its own orientation for later blasts.
    // `placed` entries only exist because the run actually spawns a gem
    // (len >= 4, spawn set) — see findMatches.
    for (const sp of placed) {
      if (sp.spawn === 'bomb') {
        grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'bomb', dir: null };
      } else if (sp.spawn === 'line') {
        grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'line', dir: sp.dir };
      }
    }

    // Show floating score
    showPopup(`+${gained}${chain > 0 ? `  x${chain + 1}` : ''}`);

    // Full clear set: matched + blast cells, keeping the birth cell of any newly
    // created special alive so it survives its own match. Only runs that spawn a
    // gem (len >= 4, spawn set) keep their birth cell — a plain 3-match clears
    // completely. Engine-backed via popSet (all entries in `placed` spawn).
    const clearAll = E.popSet(matched, placed, extraClear);

    // Animate pop on the cells that will actually be cleared.
    clearAll.forEach((k) => {
      const [r, c] = k.split('-').map(Number);
      const cell = cellAt(r, c);
      const gem = cell?.firstChild;
      if (gem) { gem.classList.add('pop'); }
    });

    const myRun = runId;
    setTimeout(() => {
      if (myRun !== runId) return;   // paused / over — never touch the board
      // remove gems (newly-created specials are kept alive by `keep`)
      for (const k of clearAll) {
        const [r, c] = k.split('-').map(Number);
        grid[r][c] = null;
        refreshGem(r, c, false);
      }

      // gravity + refill (renderBoard re-renders surviving specials too)
      applyGravity();

      // resolve next cascade
      setTimeout(() => {
        if (myRun !== runId) return;   // paused / over — never resolve again
        resolveBoard(chain + 1);
      }, 300);
    }, 240);
  }

  // ---- Gravity ----
  // Engine-backed compaction + refill, then re-render (fall animation on new gems).
  function applyGravity() {
    E.applyGravity(grid, SIZE, randomGem);
    // Re-render whole board with fall animation on new gems
    renderBoard();
  }

  // ---- Possible move detection ----
  // (Engine-backed via the hasPossibleMove wrapper declared near the top.)

  function shuffleBoard() {
    if (state !== 'playing') return;   // never shuffle once the run is over
    // Collect the current gems (not just their types) so specials and their
    // orientation survive — BUG-004.
    const gems = [];
    for (let r = 0; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (grid[r][c]) gems.push(grid[r][c]);
      }
    }
    // A board with holes can't be written back as-is; fall back to a fresh board.
    if (gems.length !== SIZE * SIZE) { buildBoard(); renderBoard(); showPopup('✨ Shuffled!'); busy = false; return; }

    // Try a few times to land on a board with no immediate match and at least one
    // legal move. Cap the attempts so we can never infinite-loop / stack-overflow.
    const MAX_ATTEMPTS = 30;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      // Fisher–Yates shuffle of a copy, then lay it back onto the same cells.
      const pool = gems.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      let idx = 0;
      for (let r = 0; r < SIZE; r++) {
        for (let c = 0; c < SIZE; c++) grid[r][c] = pool[idx++];
      }
      if (findMatches().matched.size === 0 && hasPossibleMove()) break;
    }

    // If we couldn't find a clean shuffle, fall back to a guaranteed-fresh board.
    if (findMatches().matched.size > 0 || !hasPossibleMove()) buildBoard();

    renderBoard();
    showPopup('✨ Shuffled!');
    busy = false;
  }

  // ---- UI effects ----
  function showPopup(text) {
    const p = document.createElement('div');
    p.className = 'popup';
    p.textContent = text;
    p.style.left = `${10 + Math.random() * 60}%`;
    p.style.top = `${30 + Math.random() * 40}%`;
    boardEl.parentElement.appendChild(p);
    setTimeout(() => p.remove(), 700);
  }

  // (Engine-backed via the inBounds wrapper declared near the top.)
  function isAdjacent(r1, c1, r2, c2) {
    return Math.abs(r1 - r2) + Math.abs(c1 - c2) === 1;
  }

  // ---- Wiring ----
  // One handler, one dispatch per state: idle -> start, playing -> pause,
  // paused -> resume, over -> restart (BUG-005).
  startBtn.addEventListener('click', () => {
    if (state === 'paused') resumeGame();
    else startGame();
  });
  restartBtn.addEventListener('click', () => {
    if (state === 'playing') pauseGame();
    else if (state === 'paused') resumeGame();
    else startGame();
  });

  // Initial board preview behind the start overlay
  gemSeq = 0;
  buildBoard();
  renderBoard();
  updateHud();
  moves = START_MOVES;
  timeLeft = START_TIME;
  updateHud();
  updateButtons();
})();
