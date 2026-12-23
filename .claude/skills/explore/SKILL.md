---
name: explore
description: Test Old Time Tunes against what musicians need. Use when asked to test, explore, validate or try out the app, after changing anything about notes, keys, fingers or a screen, and before sharing it with someone new.
---

# Explore

Read `docs/testing.md` first. It holds the needs (N1 to N10), the severity scale and the rules. The latest round in
`docs/testing/` says what is still open.

1. **Choose.** Notes, keys or fingers changed: run the ear tests, then walk one cross-tuned tune. A screen changed: one session
   for the moment it belongs to. Asked for a general round: take the needs marked "fails" or "not tested" first.
2. **Write the charter before touching the app:** Explore (part) as (who, where, hands) to find out (one question).
3. **Build, then use the real app.** `npx nx run ott-app:export`, then `tools/explore/ear.mjs`, `walk.mjs`, or a script using
   `app.mjs`. Test takes come from `tools/explore/make_takes.py`. Look at screenshots, not just text.
4. **Doubt yourself.** Before calling something a bug, rule out the script. Say what the setup can't show: synthesizer, not a
   fiddle; Chrome at phone size, not an iPhone; Claude, not a musician.
5. **Write the round** in `docs/testing/<date>-round-<n>.md` like the last one, and update "Where each need stands". Never leave
   "Not covered" empty. Never mark a need "met" without a sit-down.
6. **Fix severity 1 when the fix is clear,** and repeat the same session to prove it. List the rest for David, worst first.

Don't invent what a musician would feel or say. Write it as a question for the next sit-down.
