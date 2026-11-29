# BUG-019 — Mute all crashes the music loop (`pause` is not defined)

| Field | Value |
|---|---|
| ID | BUG-019 |
| Severity | Medium |
| Type | UX / runtime bug |
| Status | Fixed (7c571da) |
| Component | `game.js` (`music` module) |
| Affected lines | `game.js:315-318` (`setMuted`) |
| Repro | manual — toggle Mute all in the Options menu; surfaced by the browser pass ('no console exceptions') |

## Symptom

Toggling **Mute all** in the Options menu throws an uncaught `ReferenceError` and the music loop
is never suspended cleanly. The error is invisible to the user (no crash, no toast) apart from a
silent console exception and the loop advancing while the mute is applied.

## Reproduction steps

1. Start a game (the overlay hides, the board renders).
2. Open the Options menu.
3. Flip the **Mute all** toggle on.
4. The console reports:

   ```
   ReferenceError: pause is not defined
       at Object.setMuted (game.js:317)
       at HTMLInputElement.<anonymous> (game.js:1044)
   ```

## Expected behaviour

Toggling mute-all silences sound and music immediately and the music loop suspends cleanly —
no uncaught exception.

## Actual behaviour

`setMuted(true)` calls `pause()` — an identifier that does not exist in the music module's closure
(`pause` is a property of the returned object, not a local function). The call throws before the
loop can be suspended. The `muted` flag still silences `playNote()`, but the scheduled loop is
never stopped and continues advancing until the mute is toggled off.

## Root cause

```js
      setMuted(v) {
        muted = v;
        if (v) pause();   // silence immediately — suspend the loop
      },
```

`pause()` is never defined in the closure — the object literal defines it as a method, which is
outside the scope where `setMuted` executes.

## Suggested fix

Add a local `suspendLoop()` function in the closure and use it from `setMuted(true)`, `pause()` and
`stop()` — the same net effect as the original `pause()` body:

```js
    function suspendLoop() {
      playing = false;
      if (timeoutId !== null) { clearTimeout(timeoutId); timeoutId = null; }
    }

    return {
      ...
      setMuted(v) { muted = v; if (v) suspendLoop(); },
      pause() { suspendLoop(); },
      stop() { suspendLoop(); }
    };
```

## Acceptance criteria

- [ ] Toggling mute-all no longer throws — the music loop suspends cleanly.
- [ ] Browser pass flips sound + music + mute-all and reports zero console exceptions.
- [ ] No behaviour change beyond the crash fix.

## Related

FEAT-08 (unified mute), FEAT-10 (options persist across games — exercises the toggles in the pass).
