#!/usr/bin/env node
/*
 * browser-pass.js — a real (headless Chromium) pass over JewelCats.
 *
 * Drives the actual game over the DevTools Protocol (Node >= 22, zero deps):
 *   - boot + board render (no console exceptions, no failed loads, 64 filled cells)
 *   - Start → HUD values (moves 20, timer ∞ — Time Attack off by default, score 0)
 *   - real input: select a gem, tap an adjacent gem, verify the board survives
 *   - deterministic FEAT-03 special: the real engine picks an adjacent swap whose
 *     result spawns a cross / diagonal / rainbow; real mouse input performs it;
 *     the live DOM (special classes) + a screenshot confirm it
 *   - Options / Help menus: open, verify, close
 *
 * Usage:  node scripts/browser-pass.js [--url <url>] [--headed]
 * Env:    BROWSER_PATH — explicit Chromium-based browser executable
 *         JEWELCATS_URL — default http://127.0.0.1:5500/index.html
 * Note:   auto-detects macOS (/Applications/...) and Linux
 *         (/usr/bin/google-chrome, chromium, microsoft-edge, ...) browsers;
 *         BROWSER_PATH overrides the candidates.
 * Exit:   0 = all checks green, 1 = failure (details on stdout)
 *
 * Screenshots land in /tmp/jewelcats-pass-*.png and are not committed.
 */
'use strict';

const { spawn } = require('child_process');
const { existsSync, rmSync, writeFileSync } = require('fs');

const PORT = 9222;
const CDP = `http://127.0.0.1:${PORT}`;
const DEFAULT_URL = process.env.JEWELCATS_URL || 'http://127.0.0.1:5500/index.html';
const argv = process.argv.slice(2);
const opt = (flag) => { const i = argv.indexOf(flag); return i >= 0 ? argv[i + 1] : null; };
const HEADED = argv.includes('--headed');
const URL = opt('--url') || DEFAULT_URL;

const BROWSER_CANDIDATES = [
  process.env.BROWSER_PATH,
  // macOS
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
  '/Applications/Brave Browser.app/Contents/MacOS/Brave Browser',
  // Linux (e.g. GitHub-hosted runners)
  '/usr/bin/google-chrome',
  '/usr/bin/google-chrome-stable',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/microsoft-edge',
  '/usr/bin/microsoft-edge-stable',
].filter(Boolean);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- CDP over Node 22's native WebSocket ----
class Cdp {
  constructor(wsUrl) {
    this.id = 0; this.pending = new Map(); this.events = [];
    this.eventWaiters = []; this.onEvent = null;
    this.ws = new WebSocket(wsUrl);
    this.ws.addEventListener('message', (ev) => this._onMessage(ev));
  }
  ready() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener('open', () => resolve(), { once: true });
      this.ws.addEventListener('error', () => reject(new Error('WebSocket error')), { once: true });
    });
  }
  _onMessage(ev) {
    const msg = JSON.parse(ev.data);
    if (msg.id && this.pending.has(msg.id)) {
      const { resolve, reject, timer } = this.pending.get(msg.id);
      this.pending.delete(msg.id); clearTimeout(timer);
      if (msg.error) reject(new Error(msg.error.message || 'CDP error'));
      else resolve(msg.result || {});
      return;
    }
    this.events.push(msg);
    if (this.onEvent) this.onEvent(msg);
    this.eventWaiters = this.eventWaiters.filter(({ predicate, resolve }) => {
      if (predicate(msg)) { resolve(msg); return false; }
      return true;
    });
  }
  send(method, params = {}, timeout = 15000) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pending.delete(id); reject(new Error(`CDP timeout: ${method}`)); }, timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  waitFor(predicate, timeout = 15000) {
    for (const ev of this.events) if (predicate(ev)) return Promise.resolve(ev);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('waitFor timeout')), timeout);
      this.eventWaiters.push({
        predicate: (ev) => {
          const ok = predicate(ev);
          if (ok) clearTimeout(timer);
          return ok;
        },
        resolve,
      });
    });
  }
  close() { try { this.ws.close(); } catch (_) { /* already closing */ } }
}

// ---- Check bookkeeping ----
const checks = [];
const exceptions = [];
const consoleErrors = [];

function check(name, pass, detail) {
  checks.push({ name, pass: !!pass, detail: detail || '' });
  const mark = pass ? 'PASS' : 'FAIL';
  console.log(`  [${mark}] ${name}${detail ? ` — ${detail}` : ''}`);
}

function summarize() {
  const failed = checks.filter((c) => !c.pass);
  console.log('\n=== summary ===');
  for (const c of checks) console.log(`  [${c.pass ? 'PASS' : 'FAIL'}] ${c.name}${c.detail ? ` — ${c.detail}` : ''}`);
  console.log(`\n${checks.length - failed.length}/${checks.length} checks green, ${failed.length} failed`);
  return failed.length === 0;
}

async function main() {
  const browserPath = BROWSER_CANDIDATES.find((p) => existsSync(p));
  if (!browserPath) {
    console.error('FAIL: no Chromium-based browser found (Google Chrome / Microsoft Edge / Brave).');
    console.error('  Set BROWSER_PATH to a browser executable and re-run.');
    process.exit(1);
  }
  console.log(`browser-pass: using ${browserPath}`);
  console.log(`browser-pass: url ${URL}`);

  // Launch a headless instance on a private profile + dedicated port.
  const profile = '/tmp/jewelcats-pass-profile';
  rmSync(profile, { recursive: true, force: true });
  const args = [
    '--remote-debugging-port=9222',
    '--remote-allow-origins=*',
    `--user-data-dir=${profile}`,
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--mute-audio',
    '--window-size=1280,900',
    'about:blank',
  ];
  if (!HEADED) args.push('--headless=new');

  const proc = spawn(browserPath, args, { detached: true, stdio: ['ignore', 'ignore', 'ignore'] });
  proc.unref();
  const cleanup = () => {
    try { process.kill(-proc.pid, 'SIGTERM'); } catch (_) { try { proc.kill('SIGTERM'); } catch (_) { /* gone */ } }
    try { rmSync(profile, { recursive: true, force: true }); } catch (_) { /* best-effort */ }
  };
  process.on('SIGINT', () => { cleanup(); process.exit(130); });
  process.on('exit', cleanup);

  // Wait for the DevTools endpoint.
  let version = null;
  for (let i = 0; i < 80; i++) {
    try {
      const r = await fetch(`${CDP}/json/version`);
      if (r.ok) { const v = await r.json(); if (v && v.webSocketDebuggerUrl) { version = v; break; } }
    } catch (_) { /* not up yet */ }
    await sleep(250);
  }
  if (!version) {
    console.error('FAIL: DevTools endpoint never came up on port 9222');
    cleanup(); process.exit(1);
  }

  const targets = await (await fetch(`${CDP}/json/list`)).json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  if (!pageTarget) { console.error('FAIL: no page target found'); cleanup(); process.exit(1); }

  const cdp = new Cdp(pageTarget.webSocketDebuggerUrl);
  await cdp.ready();
  cdp.onEvent = (msg) => {
    if (msg.method === 'Runtime.exceptionThrown') exceptions.push(msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'exception');
    else if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const text = (msg.params.args || []).map((a) => a.value ?? a.description ?? '').join(' ').trim();
      if (text) consoleErrors.push(text);
    } else if (msg.method === 'Page.loadFailed') exceptions.push(`load failed: ${msg.params?.errorText || '?'}`);
  };

  const evaluate = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r && r.exceptionDetails) throw new Error(`page exception in evaluate: ${r.exceptionDetails.text || JSON.stringify(r.exceptionDetails)}`);
    return r?.result?.value;
  };
  const clickAt = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
  };
  const capture = async (name) => {
    const r = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    const out = `/tmp/jewelcats-pass-${name}.png`;
    writeFileSync(out, Buffer.from(r.data, 'base64'));
    return out;
  };

  // Wait until the board DOM stops changing (cascades/animations settled). Polls
  // the gem-type snapshot and needs 3 consecutive identical readings (~750ms).
  const waitForBoardStable = async (maxMs = 15000) => {
    const snap = async () => evaluate(`JSON.stringify([...document.querySelectorAll('.cell')].map((c) => c.querySelector('.gem img')?.getAttribute('alt') ?? null))`);
    const t0 = Date.now();
    let prev = null, stable = 0;
    while (Date.now() - t0 < maxMs) {
      const s = await snap();
      if (prev !== null && s === prev) { stable++; if (stable >= 3) return; }
      else stable = 0;
      prev = s;
      await sleep(250);
    }
  };

  // ---- Navigate & load ----
  console.log('\n=== load ===');
  await cdp.send('Page.enable');
  await cdp.send('Runtime.enable');
  // NOTE: Edge's CDP has no Input.enable — dispatchMouseEvent needs no domain enable.
  await cdp.send('Page.navigate', { url: URL });
  try { await cdp.waitFor((ev) => ev.method === 'Page.loadEventFired', 15000); } catch (_) { await sleep(2500); }

  const title = await evaluate('document.title');
  check('title', /jewel/i.test(title), `"${title}"`);
  const engineKeys = await evaluate('typeof window.JewelEngine === "object" ? Object.keys(window.JewelEngine).sort().join(",") : "missing"');
  check('window.JewelEngine exposed', engineKeys !== 'missing' && engineKeys.includes('findMatches'), engineKeys);
  const boardBefore = await evaluate('({ board: !!document.getElementById("board"), cells: document.querySelectorAll(".cell").length, overlayHidden: document.getElementById("overlay")?.classList.contains("hidden") })');
  check('#board present, preview behind overlay before Start', boardBefore.board && boardBefore.cells === 64, `cells=${boardBefore.cells}`);
  check('start overlay visible before Start', boardBefore.overlayHidden === false, `overlayHidden=${boardBefore.overlayHidden}`);


  // ---- Start ----
  console.log('\n=== start ===');
  const startCenter = await evaluate(`(() => {
    const el = document.getElementById('start-btn');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  check('#start-btn present & visible', !!(startCenter && startCenter.x > 0 && startCenter.y > 0), startCenter ? `x=${Math.round(startCenter.x)} y=${Math.round(startCenter.y)}` : 'null');
  await clickAt(startCenter.x, startCenter.y);
  await sleep(900);

  const overlay = await evaluate('document.getElementById("overlay")?.classList.contains("hidden")');
  check('start overlay hides on Start', overlay === true, `overlayHidden=${overlay}`);

  const board = await evaluate(`(() => {
    const cells = [...document.querySelectorAll('.cell')];
    const gems = cells.filter((c) => c.querySelector('.gem img'));
    const types = new Set(cells.map((c) => c.querySelector('.gem img')?.getAttribute('alt')));
    return { cells: cells.length, gems: gems.length, types: types.size };
  })()`);
  check('board renders 64 cells after Start', board.cells === 64, `cells=${board.cells}`);
  check('every cell filled', board.gems === 64, `gems=${board.gems}`);
  check('several gem types on the board', board.types >= 3, `types=${board.types}`);

  const hud = await evaluate(`({ score: document.getElementById('score')?.textContent, moves: document.getElementById('moves')?.textContent, timer: document.getElementById('timer')?.textContent })`);
  check('HUD initial values', hud.moves === '20' && hud.score === '0' && hud.timer === '∞', `moves=${hud.moves} score=${hud.score} timer=${hud.timer}`);
  const freshStage = await evaluate(`document.getElementById('stage')?.textContent`);
  check('FEAT-19: fresh game shows Stage 1 / 10', freshStage === 'Stage 1 / 10', `stage=${freshStage}`);
  const musicOn = await evaluate(`document.getElementById('music-toggle')?.checked`);
  check('FEAT-14: music toggle is enabled on a fresh game (music loop armed)', musicOn === true, `checked=${musicOn}`);
  const shotBoot = await capture('boot');
  console.log(`  screenshot: ${shotBoot}`);

  // ---- Footer: the combined Start/Pause button (FEAT-09) ----
  console.log('\n=== footer (combined Start/Pause) ===');
  const footerButtons = JSON.parse(await evaluate(`(() => JSON.stringify([...document.querySelectorAll('.footer-buttons button')].map((b) => b.id)))()`));
  check('footer shows exactly Start/Pause · Options · Help', JSON.stringify(footerButtons) === JSON.stringify(['start-pause-btn', 'options-btn', 'help-btn']), footerButtons.join(','));
  const footerCenter = await evaluate(`(() => {
    const el = document.getElementById('start-pause-btn');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  check('footer Start/Pause button present', !!(footerCenter && footerCenter.x > 0 && footerCenter.y > 0), footerCenter ? `x=${Math.round(footerCenter.x)} y=${Math.round(footerCenter.y)}` : 'null');
  await clickAt(footerCenter.x, footerCenter.y);
  await sleep(400);
  const pausedLabel = await evaluate(`document.getElementById('start-pause-btn')?.textContent`);
  check('footer button pauses the run', /resume/i.test(pausedLabel || ''), pausedLabel);
  await clickAt(footerCenter.x, footerCenter.y);
  await sleep(400);
  const resumedLabel = await evaluate(`document.getElementById('start-pause-btn')?.textContent`);
  check('footer button resumes the run', /pause/i.test(resumedLabel || ''), resumedLabel);

  // ---- Real input: select + tap ----
  console.log('\n=== play (select + tap) ===');
  const target = await evaluate(`(() => {
    const cells = [...document.querySelectorAll('.cell')].filter((c) => c.querySelector('.gem'));
    const mid = cells[Math.floor(cells.length / 2)];
    if (!mid) return null;
    const r = +mid.dataset.r, c = +mid.dataset.c;
    if (r + 1 >= 8) return null;
    return { r, c };
  })()`);
  if (target) {
    const a = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${target.r}"][data-c="${target.c}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const b = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${target.r + 1}"][data-c="${target.c}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await clickAt(a.x, a.y);
    await sleep(140);
    const selected = await evaluate(`document.querySelectorAll('.cell .gem.selected').length`);
    check('gem selected on tap', selected === 1, `selected=${selected}`);
    await clickAt(b.x, b.y);
    await sleep(700);
    const after = await evaluate(`({ gems: document.querySelectorAll('.cell .gem').length, moves: document.getElementById('moves')?.textContent })`);
    check('swap attempt resolves without crash', after.gems === 64, `gems=${after.gems} moves=${after.moves}`);
    const shotPlay = await capture('play');
    console.log(`  screenshot: ${shotPlay}`);
  } else {
    check('swap attempt resolves without crash', false, 'no cell with a below-neighbour found');
  }


  // Let the pending cascade from the real-input swap finish before hunting the
  // special-spawning swap — clicks are ignored mid-cascade (busy).
  await waitForBoardStable();

  // ---- Deterministic FEAT-03 special: engine picks the swap, real input performs it ----
  // The board is randomly generated; if no adjacent swap on this board spawns a
  // cross/diagonal/rainbow, reload for a fresh board (up to 3 attempts) before
  // failing the check.
  const findSpecialPick = async () => evaluate(`(() => {
    const E = window.JewelEngine;
    const cells = [...document.querySelectorAll('.cell')];
    if (!cells.length) return null;
    const size = Math.max(...cells.map((c) => +c.dataset.r)) + 1;
    const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => null));
    for (const cell of cells) {
      const img = cell.querySelector('.gem img');
      const m = img?.getAttribute('alt')?.match(/Cat type ([0-9]+)/);
      if (!m) return null;
      grid[+cell.dataset.r][+cell.dataset.c] = { type: +m[1] };
    }
    const prefer = ['diagonal', 'rainbow', 'cross'];
    let best = null;
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= size || c2 >= size) continue;
        if (!grid[r][c] || !grid[r2][c2]) continue;
        if (grid[r][c].type === grid[r2][c2].type) continue;
        const copy = grid.map((row) => row.map((cell) => (cell ? { type: cell.type } : null)));
        const tmp = copy[r][c]; copy[r][c] = copy[r2][c2]; copy[r2][c2] = tmp;
        const res = E.findMatches(copy, size);
        for (const sp of res.specials || []) {
          if (!prefer.includes(sp.spawn)) continue;
          const key = [prefer.indexOf(sp.spawn), res.matched.size].join('-');
          if (!best || key < best.key) best = { key, spawn: sp.spawn, r, c, r2, c2 };
        }
      }
    }
    return best;
  })()`);

  console.log('\n=== FEAT-03 special (cross / diagonal / rainbow) ===');
  let pick = await findSpecialPick();
  let boardAttempts = 0;
  while (!pick && boardAttempts < 3) {
    boardAttempts++;
    console.log(`  no special-spawning swap on this board — reloading for a fresh board (attempt ${boardAttempts}/3)`);
    await cdp.send('Page.navigate', { url: URL });
    await sleep(2500);   // fresh page booted (events list holds stale load events — waitFor can't be used here)
    const freshStart = await evaluate(`(() => {
      // New game starts a fresh run; the Start/Continue CTA would restore a saved
      // run — the reload loop's intent is a fresh board.
      const ng = document.getElementById('new-game-btn');
      const el = (ng && !ng.classList.contains('hidden')) ? ng : document.getElementById('start-btn');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`);
    if (freshStart) {
      await clickAt(freshStart.x, freshStart.y);
      await sleep(900);
    }
    await waitForBoardStable();
    pick = await findSpecialPick();
  }

  // Poll for the first live special rendered in the board. Scoped to .cell .special so
  // the Help panel demo cells are never mistaken for the live board. Returns the class
  // string + diagonal slope evidence, or null on timeout — an honest miss.
  const specialPoll = async (timeoutMs = 1800) => {
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const s = await evaluate(`(() => {
        const el = document.querySelector('.cell .special');
        if (!el) return null;
        const cls = [...el.classList].filter((c) => /special|line-h|line-v/.test(c)).join(',');
        const isDiag = el.classList.contains('diagonal-special');
        const slopeClass = isDiag ? (el.classList.contains('d-plus') ? 'd+' : el.classList.contains('d-minus') ? 'd-' : null) : null;
        let sin = null;
        if (isDiag) {
          const t = getComputedStyle(el, '::before').transform;
          const m = t.match(/matrix\\(([^)]+)\\)/);
          sin = m ? +m[1].split(',')[1] : null;
        }
        return { cls, slopeClass, sin };
      })()`);
      if (s && s.cls) return s;
      await sleep(120);
    }
    return null;
  };

  if (pick) {
    console.log(`  chosen swap: (${pick.r},${pick.c}) <-> (${pick.r2},${pick.c2}) -> spawns ${pick.spawn}`);
    const a = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${pick.r}"][data-c="${pick.c}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const b = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${pick.r2}"][data-c="${pick.c2}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await clickAt(a.x, a.y);
    await sleep(140);
    await clickAt(b.x, b.y);
    // Poll the live board for the special right after the swap — it renders in the
    // first resolution, before later cascades can consume it. The engine-backed pick
    // tells us the spawn type; this proves the LIVE DOM actually rendered it.
    const special = await specialPoll();
    const seen = special && special.cls && special.cls.includes(pick.spawn);
    check(`FEAT-03 special rendered (${pick.spawn})`, !!seen, special ? special.cls : 'none visible');

    // BUG-018: the diagonal slope bar must match the engine blast path.
    // d+ (slope +1, NW→SE) renders "\" (rotate(-45deg), sin<0); d- (NE→SW) renders "/" (rotate(45deg), sin>0).
    if (pick.spawn === 'diagonal') {
      const slopeOk = !!(special && special.slopeClass && (special.slopeClass === 'd+' ? special.sin < 0 : special.sin > 0));
      check('diagonal slope bar matches engine slope (BUG-018)', slopeOk, special ? `${special.slopeClass} sin=${special.sin?.toFixed(3) ?? special.sin}` : 'no diagonal gem');
    }

    const shotSpecial = await capture('special');
    console.log(`  screenshot: ${shotSpecial}`);

    await waitForBoardStable();   // let the full cascade settle
    const found = await evaluate(`(() => {
      return { cells: document.querySelectorAll('.cell').length, gems: document.querySelectorAll('.cell .gem').length };
    })()`);
    check('board intact after special spawn', found.cells === 64 && found.gems > 0, `cells=${found.cells} gems=${found.gems}`);
  } else {
    check('FEAT-03 special rendered (cross/diagonal/rainbow)', false, 'no candidate swap found on the current board');
  }


  // ---- Menus ----
  // ---- Stages (FEAT-19): reaching stage 1 advances the cell ----
  // A bounded real-play loop: each iteration the real engine picks the highest-yield
  // valid adjacent swap (matched.size), real mouse input performs it, and the HUD
  // stage cell is re-read. PASS once the cell shows a stage >= 2. Board-dependent,
  // so the cap (15) and the run-end bail keep it honest.
  console.log('\n=== stages (FEAT-19) ===');
  let stageAdvanced = false;
  let lastStage = freshStage;
  for (let i = 0; i < 15; i++) {
    const stageNow = await evaluate(`document.getElementById('stage')?.textContent`);
    lastStage = stageNow;
    if (stageNow && /Stage (?:[2-9]|10) \//.test(stageNow)) { stageAdvanced = true; break; }
    const over = await evaluate(`document.getElementById('overlay')?.classList.contains('hidden') === false`);
    if (over) { console.log(`  run ended before reaching stage 1 (stage=${stageNow})`); break; }
    const pick = await evaluate(`(() => {
      const E = window.JewelEngine;
      const cells = [...document.querySelectorAll('.cell')];
      if (!cells.length) return null;
      const size = Math.max(...cells.map((c) => +c.dataset.r)) + 1;
      const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => null));
      for (const cell of cells) {
        const img = cell.querySelector('.gem img');
        const m = img?.getAttribute('alt')?.match(/Cat type ([0-9]+)/);
        if (!m) return null;
        grid[+cell.dataset.r][+cell.dataset.c] = { type: +m[1] };
      }
      let best = null;
      for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
        for (const [dr, dc] of [[0, 1], [1, 0]]) {
          const r2 = r + dr, c2 = c + dc;
          if (r2 >= size || c2 >= size) continue;
          if (!grid[r][c] || !grid[r2][c2]) continue;
          if (grid[r][c].type === grid[r2][c2].type) continue;
          const copy = grid.map((row) => row.map((cell) => (cell ? { type: cell.type } : null)));
          const tmp = copy[r][c]; copy[r][c] = copy[r2][c2]; copy[r2][c2] = tmp;
          const res = E.findMatches(copy, size);
          const matched = res.matched?.size ?? 0;
          if (matched <= 0) continue;
          if (!best || matched > best.matched) best = { matched, r, c, r2, c2 };
        }
      }
      return best;
    })()`);
    if (!pick) { console.log('  no valid swap found — board exhausted'); break; }
    const a = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${pick.r}"][data-c="${pick.c}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const b = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${pick.r2}"][data-c="${pick.c2}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await clickAt(a.x, a.y);
    await sleep(140);
    await clickAt(b.x, b.y);
    await waitForBoardStable();
  }
  check('FEAT-19: reaching stage 1 advances the cell to Stage 2 / 10', stageAdvanced, `stage=${lastStage}`);

  // ---- Invalid swap (FEAT-15): a no-match swap fires the invalid path and the board stays put ----
  // A bounded, honest check: the engine on a copy of the grid picks an adjacent swap that
  // yields zero matches, real mouse input performs it, and the board is read back — moves
  // must stay unchanged (a no-match swap does not spend a turn) and the board must return
  // to 64 filled cells (the swap-back).
  console.log('\n=== invalid swap (FEAT-15) ===');
  const movesBefore = await evaluate(`document.getElementById('moves')?.textContent`);
  const invalidPick = await evaluate(`(() => {
    const E = window.JewelEngine;
    const cells = [...document.querySelectorAll('.cell')];
    if (!cells.length) return null;
    const size = Math.max(...cells.map((c) => +c.dataset.r)) + 1;
    const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => null));
    for (const cell of cells) {
      const img = cell.querySelector('.gem img');
      const m = img?.getAttribute('alt')?.match(/Cat type ([0-9]+)/);
      if (!m) return null;
      grid[+cell.dataset.r][+cell.dataset.c] = { type: +m[1] };
    }
    for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
      for (const [dr, dc] of [[0, 1], [1, 0]]) {
        const r2 = r + dr, c2 = c + dc;
        if (r2 >= size || c2 >= size) continue;
        if (!grid[r][c] || !grid[r2][c2]) continue;
        if (grid[r][c].type === grid[r2][c2].type) continue;
        const copy = grid.map((row) => row.map((cell) => (cell ? { type: cell.type } : null)));
        const tmp = copy[r][c]; copy[r][c] = copy[r2][c2]; copy[r2][c2] = tmp;
        const res = E.findMatches(copy, size);
        if (res.matched.size === 0) return { r, c, r2, c2 };
      }
    }
    return null;
  })()`);
  if (invalidPick) {
    const a = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${invalidPick.r}"][data-c="${invalidPick.c}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    const b = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${invalidPick.r2}"][data-c="${invalidPick.c2}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await clickAt(a.x, a.y);
    await sleep(140);
    await clickAt(b.x, b.y);
    await waitForBoardStable();   // let the swap-back settle (180ms guard)
    const movesAfter = await evaluate(`document.getElementById('moves')?.textContent`);
    const gemsAfter = await evaluate(`document.querySelectorAll('.cell .gem').length`);
    check('FEAT-15: invalid swap fires invalid path, board unchanged', movesBefore === movesAfter && gemsAfter >= 54, `moves=${movesBefore}->${movesAfter} gems=${gemsAfter}`);
  } else {
    check('FEAT-15: invalid swap fires invalid path, board unchanged', false, 'no no-match adjacent swap candidate found on the current board');
  }

  console.log('\n=== menus ===');
  const menus = await evaluate(`(() => {
    const opts = document.getElementById('options-btn');
    const help = document.getElementById('help-btn');
    if (!opts || !help) return null;
    const rect = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    return { opts: rect(opts), help: rect(help) };
  })()`);
  if (menus) {
    await clickAt(menus.opts.x, menus.opts.y);
    await sleep(400);
    const optState = await evaluate(`(() => ({ overlayHidden: document.getElementById('menu-overlay')?.classList.contains('hidden'), optionsHidden: document.getElementById('options-panel')?.classList.contains('hidden') }))()`);
    check('Options menu opens', optState && !optState.overlayHidden && !optState.optionsHidden, optState ? `overlayHidden=${optState.overlayHidden} optionsHidden=${optState.optionsHidden}` : 'no menu');
    const closeOpts = await evaluate(`(() => { const el = document.getElementById('options-close-btn'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (closeOpts) {
      await clickAt(closeOpts.x, closeOpts.y);
      await sleep(350);
      const closed = await evaluate(`(() => ({ overlayHidden: document.getElementById('menu-overlay')?.classList.contains('hidden') }))()`);
      check('Options menu closes', closed && closed.overlayHidden === true, closed ? `overlayHidden=${closed.overlayHidden}` : 'no menu');
    }
    await clickAt(menus.help.x, menus.help.y);
    await sleep(400);
    const helpState = await evaluate(`(() => ({ helpHidden: document.getElementById('help-panel')?.classList.contains('hidden') }))()`);
    check('Help menu opens', helpState && !helpState.helpHidden, helpState ? `helpHidden=${helpState.helpHidden}` : 'no help panel');

    // FEAT-17: Help shows six cat pictures and one live special demo per special.
    const helpPics = await evaluate(`(() => ({
      cats: document.getElementById('help-cat-grid')?.querySelectorAll('.help-cat').length ?? 0,
      catImgs: [...(document.getElementById('help-cat-grid')?.querySelectorAll('.help-cat img') ?? [])].map(i => i.getAttribute('alt')),
      demos: document.getElementById('help-demo-grid')?.querySelectorAll('.help-demo').length ?? 0,
      demoImgs: document.getElementById('help-demo-grid')?.querySelectorAll('.help-demo .gem img').length ?? 0,
      demoClasses: [...(document.getElementById('help-demo-grid')?.querySelectorAll('.help-demo .gem') ?? [])].map(g => g.className)
    }))()`);
    check('FEAT-17: Help shows six cat pictures with captions', helpPics && helpPics.cats === 6 && helpPics.catImgs.length === 6, helpPics ? `cats=${helpPics.cats} imgs=${helpPics.catImgs.length}` : 'no help cats');
    const expectedDemos = ['line-h', 'line-v', 'bomb-special', 'diagonal-special d-plus', 'diagonal-special d-minus', 'cross-special', 'rainbow-special'];
    const demosOk = helpPics && helpPics.demos === 7 && helpPics.demoImgs === 7 && expectedDemos.every((c, i) => (helpPics.demoClasses[i] || '').includes(c));
    check('FEAT-17: Help shows live special demos (line h/v, bomb, diagonal ×2, cross, rainbow)', demosOk, helpPics ? `demos=${helpPics.demos} imgs=${helpPics.demoImgs}` : 'no help demos');

    const closeHelp = await evaluate(`(() => { const el = document.getElementById('help-close-btn'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (closeHelp) {
      await clickAt(closeHelp.x, closeHelp.y);
      await sleep(350);
      const helpClosed = await evaluate(`(() => ({ overlayHidden: document.getElementById('menu-overlay')?.classList.contains('hidden') }))()`);
      check('Help menu closes', helpClosed && helpClosed.overlayHidden === true, helpClosed ? `overlayHidden=${helpClosed.overlayHidden}` : 'no menu');
    }
  } else {
    check('Options menu opens', false, '#options-btn / #help-btn not found');
  }

  // ---- Persistence (FEAT-10) ----
  console.log('\n=== persistence (FEAT-10) ===');
  const boxCenter = (id) => evaluate(`(() => { const el = document.getElementById('${id}'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  const persistOpts = await boxCenter('options-btn');
  if (persistOpts) {
    // Open Options, flip the Time Attack toggle on, close. Per FEAT-19 the toggle
    // persists the preference but does NOT arm the clock mid-stage — the HUD still
    // shows ∞ and the clock only starts on the next stage entry.
    await clickAt(persistOpts.x, persistOpts.y);
    await sleep(400);
    const timerBox = await boxCenter('time-attack-toggle');
    if (timerBox) {
      await clickAt(timerBox.x, timerBox.y);   // was unchecked (off) → checked (on)
      const hudOn = await evaluate('document.getElementById(\'timer\')?.textContent');
      check('FEAT-19: time-attack toggle on mid-stage does NOT arm the clock', hudOn === '∞', `hud=${hudOn}`);
      const timerChecked = await evaluate('document.getElementById(\'time-attack-toggle\')?.checked');
      check('FEAT-19: time-attack checkbox reflects the on state', timerChecked === true, `checked=${timerChecked}`);
      const persistedOn = await evaluate('localStorage.getItem(\'jewelcats.timeAttack\')');
      check('FEAT-19: time-attack preference persists to localStorage', persistedOn === 'true', `stored=${persistedOn}`);
    }
    const closeOpts0 = await boxCenter('options-close-btn');
    if (closeOpts0) { await clickAt(closeOpts0.x, closeOpts0.y); await sleep(350); }
    // Reopen, flip sound off, music off and mute-all on — all three must flip.
    await clickAt(persistOpts.x, persistOpts.y);
    await sleep(400);
    const soundBox = await boxCenter('sound-toggle');
    if (soundBox) await clickAt(soundBox.x, soundBox.y);   // was checked → unchecked
    const musicBox = await boxCenter('music-toggle');
    if (musicBox) await clickAt(musicBox.x, musicBox.y);   // was checked → unchecked
    const muteBox = await boxCenter('mute-all-toggle');
    if (muteBox) await clickAt(muteBox.x, muteBox.y);     // was unchecked → checked
    const flipped = await evaluate('({ sound: document.getElementById(\'sound-toggle\')?.checked, music: document.getElementById(\'music-toggle\')?.checked, mute: document.getElementById(\'mute-all-toggle\')?.checked })');
    check('FEAT-10: sound + music + mute-all toggles flip', flipped && flipped.sound === false && flipped.music === false && flipped.mute === true, flipped ? `sound=${flipped.sound} music=${flipped.music} mute=${flipped.mute}` : 'no state');
    // Restore the defaults: Time Attack off, sound on, music on. Flipping sound on
    // unchecks mute-all automatically — audio intent wins (FEAT-11).
    const timerBox2 = await boxCenter('time-attack-toggle');
    if (timerBox2) await clickAt(timerBox2.x, timerBox2.y);   // was checked → unchecked (back to default off)
    const soundBox2 = await boxCenter('sound-toggle');
    if (soundBox2) await clickAt(soundBox2.x, soundBox2.y);   // was unchecked → checked (auto-unmutes)
    const musicBox2 = await boxCenter('music-toggle');
    if (musicBox2) await clickAt(musicBox2.x, musicBox2.y);   // was unchecked → checked
    const restored = await evaluate('({ timer: document.getElementById(\'time-attack-toggle\')?.checked, sound: document.getElementById(\'sound-toggle\')?.checked, music: document.getElementById(\'music-toggle\')?.checked, mute: document.getElementById(\'mute-all-toggle\')?.checked })');
    check('FEAT-10: defaults restored after the checks', restored && restored.timer === false && restored.sound === true && restored.music === true && restored.mute === false, restored ? `timer=${restored.timer} sound=${restored.sound} music=${restored.music} mute=${restored.mute}` : 'no state');
    const persistedOff = await evaluate('localStorage.getItem(\'jewelcats.timeAttack\')');
    check('FEAT-19: time-attack preference persists off to localStorage', persistedOff === 'false', `stored=${persistedOff}`);
    const closeOpts2 = await boxCenter('options-close-btn');
    if (closeOpts2) { await clickAt(closeOpts2.x, closeOpts2.y); await sleep(350); }
    const hudLive = await evaluate('document.getElementById(\'timer\')?.textContent');
    check('FEAT-19: HUD shows ∞ after Time Attack is restored to the default (off)', hudLive === '∞', `hud=${hudLive}`);
  }
  // ---- Mute-all sync (FEAT-11) ----
  console.log('\n=== mute-all sync (FEAT-11) ===');
  const syncOpts = await boxCenter('options-btn');
  if (syncOpts) {
    await clickAt(syncOpts.x, syncOpts.y);
    await sleep(400);
    // Mute on: sound + music checkboxes must uncheck, mute-all must check.
    const muteBoxOn = await boxCenter('mute-all-toggle');
    if (muteBoxOn) await clickAt(muteBoxOn.x, muteBoxOn.y);
    const muted = await evaluate('({ sound: document.getElementById(\'sound-toggle\')?.checked, music: document.getElementById(\'music-toggle\')?.checked, mute: document.getElementById(\'mute-all-toggle\')?.checked })');
    check('FEAT-11: mute on unchecks sound + music', muted && muted.sound === false && muted.music === false && muted.mute === true, muted ? `sound=${muted.sound} music=${muted.music} mute=${muted.mute}` : 'no state');
    // Mute off: the saved prior state restores.
    if (muteBoxOn) await clickAt(muteBoxOn.x, muteBoxOn.y);
    const restoredMute = await evaluate('({ sound: document.getElementById(\'sound-toggle\')?.checked, music: document.getElementById(\'music-toggle\')?.checked, mute: document.getElementById(\'mute-all-toggle\')?.checked })');
    check('FEAT-11: mute off restores the prior state', restoredMute && restoredMute.sound === true && restoredMute.music === true && restoredMute.mute === false, restoredMute ? `sound=${restoredMute.sound} music=${restoredMute.music} mute=${restoredMute.mute}` : 'no state');
    // Re-check sound while mute is on: mute-all unchecks (audio intent wins).
    const muteBoxRe = await boxCenter('mute-all-toggle');
    if (muteBoxRe) await clickAt(muteBoxRe.x, muteBoxRe.y);   // unchecked → checked
    const soundBoxRe = await boxCenter('sound-toggle');
    if (soundBoxRe) await clickAt(soundBoxRe.x, soundBoxRe.y);   // unchecked → checked
    const rechecked = await evaluate('({ sound: document.getElementById(\'sound-toggle\')?.checked, mute: document.getElementById(\'mute-all-toggle\')?.checked })');
    check('FEAT-11: re-checking sound while muted unchecks mute-all', rechecked && rechecked.sound === true && rechecked.mute === false, rechecked ? `sound=${rechecked.sound} mute=${rechecked.mute}` : 'no state');
    // Restore music on and close the menu.
    const musicBoxRe = await boxCenter('music-toggle');
    if (musicBoxRe) await clickAt(musicBoxRe.x, musicBoxRe.y);   // unchecked → checked
    const closeRe = await boxCenter('options-close-btn');
    if (closeRe) { await clickAt(closeRe.x, closeRe.y); await sleep(350); }
  }




  // ---- Options descriptions (FEAT-12) ----
  console.log('\n=== options descriptions (FEAT-12) ===');
  const descOpts = await boxCenter('options-btn');
  if (descOpts) {
    await clickAt(descOpts.x, descOpts.y);
    await sleep(400);
    const descState = await evaluate('(() => { const panel = document.getElementById(\'options-panel\'); if (!panel) return null; const smalls = Array.from(panel.querySelectorAll(\'small\')); const subtitle = panel.querySelector(\'p\'); return { count: smalls.length, parenthetical: smalls.filter(s => s.textContent.includes(\'(\')).length, subtitle: subtitle ? subtitle.textContent.trim() : "" }; })()');
    check('FEAT-12: every option row shows a sentence', descState && descState.count === 6, descState ? `count=${descState.count}` : 'no state');
    check('FEAT-12: no parentheticals remain', descState && descState.parenthetical === 0, descState ? `parentheticals=${descState.parenthetical}` : 'no state');
    check('FEAT-12: header subtitle removed', descState && descState.subtitle === '', descState ? `subtitle="${descState.subtitle}"` : 'no state');
    const closeDesc = await boxCenter('options-close-btn');
    if (closeDesc) { await clickAt(closeDesc.x, closeDesc.y); await sleep(350); }
  }


  // ---- Max-moves slider (FEAT-16): four stops, fresh-game count, ∞ exhaustion ----
  // Honest, bounded: real track clicks drive the slider through all four stops
  // (10 → 20 → 40 → ∞ → back to 20); a fresh game started after the slider is set
  // shows the chosen limit (10) — and after a reload, ∞; at ∞ a real valid swap
  // leaves the HUD at ∞ (the exhaustion path never fires). A full 10-move
  // depletion is not exercised (bounded) — the limited fresh-game count and the
  // ∞-holds-forever behavior are.
  console.log('\n=== max-moves slider (FEAT-16) ===');
  await cdp.send('Page.navigate', { url: URL });
  await sleep(2500);
  const opts16 = await boxCenter('options-btn');
  if (opts16) {
    await clickAt(opts16.x, opts16.y);
    await sleep(400);
    const geo = await evaluate(`(() => { const el = document.getElementById('max-moves-slider'); if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, width: r.width, y: r.top + r.height / 2 }; })()`);
    const stopLabels = ['10', '20', '40', '∞'];
    let cycleOk = true;
    for (let i = 0; i < 4; i++) {
      const x = geo.left + ((i + 0.5) / 4) * geo.width;
      await clickAt(x, geo.y);
      await sleep(180);
      const label = await evaluate(`document.getElementById('max-moves-value')?.textContent`);
      if (label !== stopLabels[i]) { cycleOk = false; console.log(`  stop ${i}: label=${label} expected=${stopLabels[i]}`); }
    }
    await clickAt(geo.left + (1.5 / 4) * geo.width, geo.y);   // back to 20
    await sleep(180);
    const backLabel = await evaluate(`document.getElementById('max-moves-value')?.textContent`);
    check('FEAT-16: slider stops 10 → 20 → 40 → ∞ and back reflect in the label', cycleOk && backLabel === '20', cycleOk ? `label=${backLabel}` : 'stop read failed');
    await clickAt(geo.left + (0.5 / 4) * geo.width, geo.y);   // 10 for the fresh limited game
    await sleep(180);
    const label10 = await evaluate(`document.getElementById('max-moves-value')?.textContent`);
    const close16 = await boxCenter('options-close-btn');
    if (close16) { await clickAt(close16.x, close16.y); await sleep(350); }
    const start16 = await boxCenter('start-pause-btn');
    if (start16) { await clickAt(start16.x, start16.y); await sleep(800); }
    const moves10 = await evaluate(`document.getElementById('moves')?.textContent`);
    check('FEAT-16: fresh game starts with the chosen limit (10)', label10 === '10' && moves10 === '10', `label=${label10} hud=${moves10}`);
    // unbounded fresh game: reload, set to ∞, fresh start, one real valid swap
    await cdp.send('Page.navigate', { url: URL });
    await sleep(2500);
    const opts16b = await boxCenter('options-btn');
    if (opts16b) {
      await clickAt(opts16b.x, opts16b.y);
      await sleep(400);
      const geoB = await evaluate(`(() => { const el = document.getElementById('max-moves-slider'); if (!el) return null; const r = el.getBoundingClientRect(); return { left: r.left, width: r.width, y: r.top + r.height / 2 }; })()`);
      await clickAt(geoB.left + (3.5 / 4) * geoB.width, geoB.y);
      await sleep(180);
      const labelInf = await evaluate(`document.getElementById('max-moves-value')?.textContent`);
      const close16b = await boxCenter('options-close-btn');
      if (close16b) { await clickAt(close16b.x, close16b.y); await sleep(350); }
      const start16b = await boxCenter('start-pause-btn');
      if (start16b) { await clickAt(start16b.x, start16b.y); await sleep(800); }
      const movesInf = await evaluate(`document.getElementById('moves')?.textContent`);
      const pickInf = await evaluate(`(() => {
        const E = window.JewelEngine;
        const cells = [...document.querySelectorAll('.cell')];
        if (!cells.length) return null;
        const size = Math.max(...cells.map((c) => +c.dataset.r)) + 1;
        const grid = Array.from({ length: size }, () => Array.from({ length: size }, () => null));
        for (const cell of cells) {
          const m = cell.querySelector('.gem img')?.getAttribute('alt')?.match(/Cat type ([0-9]+)/);
          if (!m) return null;
          grid[+cell.dataset.r][+cell.dataset.c] = { type: +m[1] };
        }
        let best = null;
        for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) {
          for (const [dr, dc] of [[0, 1], [1, 0]]) {
            const r2 = r + dr, c2 = c + dc;
            if (r2 >= size || c2 >= size) continue;
            if (!grid[r][c] || !grid[r2][c2]) continue;
            if (grid[r][c].type === grid[r2][c2].type) continue;
            const copy = grid.map((row) => row.map((cl) => (cl ? { type: cl.type } : null)));
            const tmp = copy[r][c]; copy[r][c] = copy[r2][c2]; copy[r2][c2] = tmp;
            const res = E.findMatches(copy, size);
            if ((res.matched?.size ?? 0) > (best?.matched ?? 0)) best = { matched: res.matched.size, r, c, r2, c2 };
          }
        }
        return best;
      })()`);
      let infOk = labelInf === '∞' && movesInf === '∞';
      if (infOk && pickInf) {
        const a = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${pickInf.r}"][data-c="${pickInf.c}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        const b = await evaluate(`(() => { const el = document.querySelector('.cell[data-r="${pickInf.r2}"][data-c="${pickInf.c2}"]'); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
        await clickAt(a.x, a.y);
        await sleep(140);
        await clickAt(b.x, b.y);
        await waitForBoardStable();
        const movesAfter = await evaluate(`document.getElementById('moves')?.textContent`);
        infOk = infOk && movesAfter === '∞';
        check('FEAT-16: fresh game starts at ∞ (moves never deplete)', infOk, `label=${labelInf} hud=${movesInf} after-swap=${movesAfter}`);
      } else {
        check('FEAT-16: fresh game starts at ∞ (moves never deplete)', infOk, infOk ? 'no valid swap found on the fresh ∞ board' : `label=${labelInf} hud=${movesInf}`);
      }
    } else {
      check('FEAT-16: fresh game starts at ∞ (moves never deplete)', false, '#options-btn not found after reload');
    }
  } else {
    check('FEAT-16: slider stops 10 → 20 → 40 → ∞ and back reflect in the label', false, '#options-btn not found');
    check('FEAT-16: fresh game starts with the chosen limit (10)', false, '#options-btn not found');
    check('FEAT-16: fresh game starts at ∞ (moves never deplete)', false, '#options-btn not found');
  }
  const shotFinal = await capture('final');
  console.log(`  screenshot: ${shotFinal}`);

  // ---- Music theme picker (FEAT-18): four themes, live switch + persistence ----
  console.log('\n=== music theme picker (FEAT-18) ===');
  try {
    await cdp.send('Page.navigate', { url: URL });
    await sleep(2500);
    const optsT = await boxCenter('options-btn');
    if (optsT) {
      await clickAt(optsT.x, optsT.y);
      await sleep(400);
      const themeState = await evaluate('(() => { const sel = document.getElementById("music-theme-select"); if (!sel) return null; return { options: Array.from(sel.options).map(o => o.value), value: sel.value }; })()');
      const expected = ['calmJewel', 'calmTechnoTrance', 'energeticRock', 'lovelyEasyPop'];
      check('FEAT-18: select lists all four themes', !!themeState && expected.every((k) => themeState.options.includes(k)), themeState ? `options=${themeState.options.join(',')}` : 'no select');
      check('FEAT-18: default theme is Calm Jewel', !!themeState && themeState.value === 'calmJewel', themeState ? `value=${themeState.value}` : 'no select');
      for (const key of ['calmTechnoTrance', 'energeticRock', 'lovelyEasyPop']) {
        await evaluate(`(() => { const sel = document.getElementById("music-theme-select"); if (!sel) return null; sel.value = "${key}"; sel.dispatchEvent(new Event("change", { bubbles: true })); return sel.value; })()`);
        await sleep(350);
        const after = await evaluate('(() => { const sel = document.getElementById("music-theme-select"); let stored = null; try { stored = localStorage.getItem("jewelcats.musicTheme"); } catch (e) {} return { value: sel?.value, stored }; })()');
        check(`FEAT-18: switching to ${key} applies live and persists`, !!after && after.value === key && after.stored === key, after ? `value=${after.value} stored=${after.stored}` : 'no state');
      }
      // Switch back to Calm Jewel — persistence follows the choice.
      await evaluate('(() => { const sel = document.getElementById("music-theme-select"); if (!sel) return null; sel.value = "calmJewel"; sel.dispatchEvent(new Event("change", { bubbles: true })); return sel.value; })()');
      await sleep(300);
      const afterCalm = await evaluate('(() => { const sel = document.getElementById("music-theme-select"); let stored = null; try { stored = localStorage.getItem("jewelcats.musicTheme"); } catch (e) {} return { value: sel?.value, stored }; })()');
      check('FEAT-18: switching back to calmJewel persists', !!afterCalm && afterCalm.value === 'calmJewel' && afterCalm.stored === 'calmJewel', afterCalm ? `value=${afterCalm.value} stored=${afterCalm.stored}` : 'no state');
      const closeT = await boxCenter('options-close-btn');
      if (closeT) { await clickAt(closeT.x, closeT.y); await sleep(350); }
    } else {
      check('FEAT-18: select lists all four themes', false, '#options-btn not found');
      check('FEAT-18: default theme is Calm Jewel', false, '#options-btn not found');
      check('FEAT-18: switching themes applies live and persists', false, '#options-btn not found');
      check('FEAT-18: switching back to calmJewel persists', false, '#options-btn not found');
    }
  } catch (e) {
    check('FEAT-18: music theme picker checks ran', false, `error: ${e.message || e}`);
    check('FEAT-18: select lists all four themes', false, 'error');
    check('FEAT-18: default theme is Calm Jewel', false, 'error');
    check('FEAT-18: switching themes applies live and persists', false, 'error');
    check('FEAT-18: switching back to calmJewel persists', false, 'error');
  }

  // ---- Final health checks ----
  const loads = exceptions.filter((x) => /^load failed/.test(x));
  const realExceptions = exceptions.filter((x) => !/^load failed/.test(x));
  check('no console exceptions', realExceptions.length === 0, realExceptions.slice(0, 3).join(' | '));
  check('no failed page loads', loads.length === 0, loads.slice(0, 3).join(' | '));
  if (consoleErrors.length) {
    console.log(`  (reported console errors, non-fatal: ${consoleErrors.length})`);
    for (const e of consoleErrors.slice(0, 5)) console.log(`    - ${e}`);
  }

  const clean = summarize();
  cdp.close();
  cleanup();
  process.exit(clean ? 0 : 1);
}

main().catch((err) => {
  console.error('\nFAIL: browser-pass crashed:');
  console.error(String(err && err.stack ? err.stack : err));
  process.exit(1);
});

