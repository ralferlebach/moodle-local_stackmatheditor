# Session 028 - build 2026122302: second stable re-audit of 23.12.2026 (rest of #154)

**Branch:** `development` (working tree on 06b806e, nothing committed or pushed)
**Date:** 2026-12-23
**Plugin version:** 2026122302 (release 1.4.0)
**Predecessor:** build 2026122301, committed by the owner as 06b806e; tree 69c2c4f equals the freeze.
**Order:** `SME_1.4_ReAudit_2026122301_Abschlussauftrag_2026-12-23.md`: #154 and two details of the test
catalogue (S16.O03, S02.O01), one round. For #153 only the browser regression was missing; Playwright
run 51332879155 on 06b806e completed with success.

## 1. Decisions

- **Check and rebuild are two things.** An unchanged editor is not rebuilt when it is switched on, but it
  is checked. A row of a relation system that never showed its part of the answer is remembered as
  such until it is edited, so a row the student empties later is not mistaken for one.
- **The input is hidden at the end of the mount, not at its beginning.** MathQuill draws the stored
  answer a tick after the field is made, so "complete" cannot be known earlier. Until then the editor is
  laid out (MathQuill measures) but invisible. New value of the marker: `building`.
- **No earlier check instead:** a synchronous check would report empty fields that fill a tick later.
- **An input that is locked during these ticks** keeps its field without a notice or a marker: nothing
  failed.
- **Free-text bar:** it stands beside its textarea and hides nothing; unchanged.
- **S16.O03 / S02.O01:** one PHPUnit test each, no new gate.

## 2. Counter-checks against build 2026122301

- `safe_mount_154.test.js`: 30 of 71 fail. Relation system and textarea, started switched off and
  switched on unchanged, fail on the final state: the input is hidden behind the empty editor. The
  others fail on the moment of hiding.
- `safe-mount-154.spec.js`, switched on without a change: fails, the input is one pixel wide.
- Four older assertions described the old moment of hiding (three normal mounts, the first
  application of the switch) and were changed with it.

## 3. Findings of the full Playwright run

Four tests failed once each in the full run or its repetition. Three have a cause outside the changed
code; the cause of the fourth is open:

- `interop.spec.js` (5.3): after dragging one of ten random points the test looked for "a point clear of
  the edges" again instead of measuring the same one; the dragged point was now near the edge and no
  other was clear. It measures the dragged point now, and takes the one with the most room.
- `structures.spec.js` (4.5): STACK answered the validation of an intermediate answer after 6.9 s, when
  the student was back at the graded one; STACK then marks the field as waiting and starts nothing.
  The Check of another question no longer waits for that mark, but still for every running request.
- `structures.spec.js`, 380 px screen (5.3): STACK quotes an unfinished vector in its feedback on one line
  that cannot wrap (419 px; 384 px without it). Whether it was there when the width was measured depended
  on the reply. The test measures the editor without STACK's feedback.
- `freetext_lifecycle.spec.js` (5.3): Chromium delivered no more frames before a click, which waits for
  them; the page's scripts went on. Not seen again in 16 repetitions on both sites; cause not
  established, test unchanged.

All full runs of the build: completion matrix.
