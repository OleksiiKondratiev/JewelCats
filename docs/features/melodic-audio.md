# FEAT-18 — Premium melodic audio: 4 themes, reverb/echo bus, per-type SFX + Music theme picker

| Field | Value |
|---|---|
| ID | FEAT-18 |
| Item | #13 — richer background music (themes, chord pad, effects chain), richer sound effects, and a Music theme picker in Options |
| Status | Done (rewrite pass) |
| Component | `game.js` (`audioBus`, `sfx`, `music`), `index.html` (Options panel) |
| Affected lines | `game.js` (audio modules, options wiring, boot); `index.html` (Options panel) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — 53/53 checks |

## Symptom (what before)

- **Music**: one fixed 3-voice loop (square melody + sparse triangle bassline + off-beat
  sparkle) on the raw AudioContext — no chord pad variation, one tempo, one 4-bar progression,
  no way to pick a feel, 3 themes.
- **SFX**: every effect synthesized straight to `destination` — no reverb/echo/compression,
  flat match pop (single tone), blast with no per-type identity, no low body, no low thump.
- **Options**: theme picker with 3 themes (bouncy / dreamy / energetic).

## Goal

Upgrade the audio layer while keeping the zero-dependency/zero-asset procedural Web Audio approach:

1. **Shared effects bus** (`audioBus`) — dry + wet + music + sparkle + deep + ambientWet channels;
   reverb via generated stereo impulse (3.6s, decay 3.0); two staggered echoes (0.23s @ 0.06,
   0.31s @ 0.045); deep-room send (0.07); one final output via compressor (-16dB / knee 18 /
   ratio 2.2 / attack 0.012 / release 0.32).
2. **4 themed music loops** (Calm Jewel / Calm Techno-Trance / Energetic Rock / Lovely Easy-Listening
   Pop) on an 8-bar C-major progression (C→Am→F→G→Em→Dm→C→G), 128 steps (16/bar), per-theme
   stepMs/swing/wet/pad, proper triad chords (root/third/fifth) so pads carry real major/minor
   identity. Each theme carries its own **composed 128-step melody** — a real tune, not an
   arpeggio: phrase A (bars 0-3) builds up, phrase B (bars 4-7) answers and cadences back to the
   tonic; motion is mostly stepwise with deliberate small leaps; every theme has its own density,
   register and rhythm. Arpeggiated bass (root→fifth→octave) on steps 0/8/12, chord pad on the
   bar boundary, sparse sparkle on top.
3. **Richer SFX** — per-jewel-type profiles (6 types: freq / tone / body / sparkle); match pop =
   noise + tone + sparkle + low body; blast = per-type loudness + per-shape sounds (line sweep
   h/v, diagonal two-sweep, cross row+column, bomb + deep thump, rainbow rising sparkle arpeggio);
   chain = 3-note arpeggio; gameOver = descending phrase + pad tail + breath; stageComplete =
   rising fanfare + deep layer + sparkle.
4. **Music theme picker** — `<select>` rebuilt from `music.getThemes()`, persisted in localStorage,
   applied live on change (loop suspends + re-arms from the bar boundary), validated via
   `music.validateTheme()`.

## Implementation

- **`audioBus` module** — channels: dry (0.76), wet (0.20), music (musicHP 55 / musicLP 4100),
  sparkle (sparkleHP 700 / sparkleLP 7200), deep (deepHP 30 / deepLP 600), ambientWet (reverbHP 180 /
  reverbLP 5000). Generated stereo impulse (2ch, 3.6s, decay 3.0, modulation 0.10 sin + 0.08 sin).
  Echoes: delayA 0.23s @ 0.06, delayB 0.31s @ 0.045, both into reverbHP. deepRoomSend 0.07 → reverbHP.
  dryMix→master (0.82) → compressor → destination. `setAmbience(v)`: wetMix 0.08+v*0.24, dryMix
  0.90−v*0.20, musicLowPass 5600−v*2200. `setMasterVolume(v)`: master.gain setTargetAtTime.
- **`sfx` module** — `PROFILE_BY_TYPE[6]` (freq 520/587.33/659.25/440/493.88/523.25; triangle/sine
  alternating; body 0.44–0.50; sparkleFreq/gain/ms; gain 0.24–0.28). `tone()` supports slideTo /
  attack / duration / decayTo / when / busKey / bodyGain (bodyGain → `bus.deep` sine at f*0.5).
  `noise()` supports loop / decay / busKey. `tryVoice()`/`releaseVoice()` cap active voices at 52.
  Per-type match: predominant color → profile; gain scales with count (0.7 + n*0.06, capped 1.4);
  pitch rises with chain (×1 + chain*0.06). Per-type blast: loudness bomb 1.05 / rainbow 0.55 /
  cross 0.8 / diagonal 0.75 / line 0.6; line sweep (h/v), diagonal two-sweep, cross row+column,
  bomb + deep thump, rainbow rising sparkle arpeggio; quiet body thump under all. `chain(n)`: 3-note
  arpeggio + sparkle, offset by chain depth. `gameOver()`: descending phrase + slow pad tail + breath
  (busKey music, bodyGain). `stageComplete()`: rising fanfare + deep layer + sparkle.
- **`music` module** — 8 bars × 16 steps = 128 steps. `PROG[8]` — proper triads (root/third/fifth):
  C (C3 E3 G3), Am (A2 C3 E3), F (F2 A2 C3), G (G2 B2 D3), Em (E2 G2 B2), Dm (D2 F2 A2), C, G. `THEMES` with
  4 wired themes (calmJewel 118ms swing 0.12 wet 0.34; calmTechnoTrance 92ms swing 0 wet 0.45;
  energeticRock 78ms swing 0.10 wet 0.25; lovelyEasyPop 110ms swing 0.18 wet 0.42), each with
  baseSparkle/padType/padGain/padAttack/padTail/prog/stepMs/swing/wet plus a **composed 128-entry
  `melody` array** (one frequency per step across the whole 8-bar loop — no per-bar shifting).
  Melody writing: diatonic to C major (never clashes with the progression), phrase A (bars 0-3)
  builds up, phrase B (bars 4-7) answers and cadences back toward the tonic; stepwise motion with
  deliberate small leaps; per-theme identity — Calm Jewel sparse quarter-note flow (C5-G5),
  Trance hypnotic flowing 8ths (narrow register), Rock driving syncopated 8ths with a D6 peak,
  Easy-Pop warm bouncy quarters with a swing feel. `buildSteps(t)` copies the composed melody
  directly and assembles the bass array (root at steps 0/8/12 → root, 1.5×, 2×) and the sparkle
  array. Volume hierarchy keeps the melody the clearest music voice (melody 0.08, bass 0.09,
  pad 0.045, sparkle 0.042 — all × master volume) while staying under the sfx layer.
  `playNote()` (wetMix-aware, optional
  when), `playPad()` (bar-boundary triad spanning bar+tail), `scheduleStep()` (swing on
  stepInBar % 4 === 2, pad on stepInBar===0, theme-driven wet, volume scaling), `suspendLoop()`.
  Public: `setEnabled/isEnabled/setMuted/isMuted/start/pause/resume/stop/validateTheme/setTheme/
  getTheme/getThemes/setVolume/getVolume`.
- **Options panel** — theme `<select>` rebuilt from `music.getThemes()` on boot, persisted via
  `localStorage['jewelcats.musicTheme']` (null-safe, validated), applied live on `change`
  (`music.setTheme`), live-synced in `syncTimerToggle()`.

## Validation gate

- `node tests/engine.test.js` — 1175 assertions, green (unchanged — no engine change).
- `node docs/bugs/repro.js` — all pass (unchanged).
- `node scripts/skills-verify.js` — all 12 tracked skills ok.
- `node scripts/security-scan.js` — clean.
- `node scripts/browser-pass.js` — 53/53 checks: FEAT-18 select lists 4 themes, default Calm Jewel;
  switching to Calm Techno-Trance / Energetic Rock / Lovely Easy-Listening Pop applies live and
  persists; switching back to Calm Jewel persists; no console exceptions; no failed loads.

## Files touched

- `game.js` — `audioBus` (new effects chain), `sfx` (profiles, tone/noise helpers, per-type
  match/blast/chain/gameOver/stageComplete), `music` (4-theme 8-bar loop, pad voice, arpeggiated bass,
  setTheme/getTheme/getThemes/validateTheme/setVolume), options section (theme select, persistence,
  change handler, boot), call sites (match → predominant color; blast → {color, isColumn}; theme picker)
- `index.html` — no stale captions (picker label is generic)
- `scripts/browser-pass.js` — FEAT-18: 4 themes, default Calm Jewel, live switch + persistence for
  all 3 non-default themes, switch-back
- `docs/features/melodic-audio.md` — this file

## Risks

- Pad-vs-melody clipping: pads kept low (0.045–0.05) and the shared compressor caps the mix; the
  loop re-arms from the bar boundary on theme change so no seam fires.
- Bus nodes persist for the page lifetime (created once, cached) — by design; no per-game re-creation
  or node leak.
- Theme swap mid-play suspends and re-arms the loop from the bar boundary — tail notes of the old
  theme may finish under the new one (short ≤0.5s tails), acceptable.
- localStorage-persisted theme may not exist on next page load (first run) — validated against the
  engine's theme table with a null-safe fallback to the default.

