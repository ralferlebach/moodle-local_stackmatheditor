# Session 038 - build 2026123000: rework of 1.5.0 after the re-audit

**Branch:** `development` (working tree on b48b656, nothing committed or pushed)
**Date:** 2026-12-30
**Plugin version:** 2026123000 (release 1.5.0)
**Predecessor:** 1.5.0, build 2026122901.
**Order:** re-audit of 30.12.2026 with #117, #118 and #133, and quality items that belong to none of them (questions about
tables in the request path, adaptive quiz with equal times).

## 1. Ordered

| Item | Result |
|---|---|
| #117, exactly 18 pixels | A tap. Thresholds are tested in every direction |
| #118, held buttons | `takeOver()` notes what is held; a button counts when it is pressed anew. Focus, hidden page, connection, other controller |
| #117, #118, whole way | `flick-answer.spec.js`: input, request, stored step, reload, grade with the Flick keys and with a controller |
| CodeQL `js/incomplete-sanitization` | The pattern is gone; see the fault with several indices below |
| `table_exists()` in the request path | Nine calls removed; `adaptivequiz_provider` recognises the optional module |
| Two running attempts with equal time | Follows the module's own query on both versions of the module |
| #133 | Scope, measurement and common figure documented; the minimums were already in force |

## 2. Faults the new tests found

| Where | What |
|---|---|
| Undo in one line | MathQuill exchanges digits at the end without the `edit` handler: formula `a*7`, answer `a*77`. `Tree.replace()` reports the change |
| "ABC" by touch | The click after the touch hit "Flick". Keys prevent it (`touchstart`) |
| Beside a short formula | The field lost the focus, the keys went, the click missed the field |
| Hint above the keys | It made the keys higher and the page scrolled: the next tap missed the field. Its line is always kept free |
| Exchanged question, Firefox | No focus event when the field is taken off the page: the keys stayed. The session watches it while it has the focus |
| Names with several indices | Inserted and shown again as another variable |
| Differential of a name | `\mathrm{d}Kosten` was read as `K` and `osten` |
| Plugin overview | Kept the old state after the setting was saved |
| `method_harness.js` | Handed the converter its definitions at the wrong place: tests "in every variable mode" had run in one. They pass in all five now |

Each has a test that fails without the change.

## 3. Results on the working tree

| Check | Result |
|---|---|
| Jest | 89 files, all pass; plugin and fork together above 95/95/80 |
| PHPUnit | 607 tests on Moodle 4.5 and on 5.3, all pass, none skipped (until now one: a test for sites without `mod_adaptivequiz` runs everywhere now) |
| Browser, Chromium | Moodle 5.3: all 309; Moodle 4.5: 307, two do not apply there (dark colour mode). After that the hint, the watch for an exchanged question and one test changed; the Flick specs ran again on 4.5 |
| Browser, Firefox | Moodle 4.5: all 144. Three specs were run again because a debugging script had left a site setting behind, one test because Firefox reported a module of Moodle that it had stopped loading itself |
| Upgrade | from 1.3.0, 1.4.0 and build 2026122901 on Moodle 5.3: verified, schema as defined |
| Static | codechecker, PHPDoc, ESLint, stylelint, gherkin lint, savepoints, validate, actionlint, zizmor, PHPStan, Psalm, Semgrep, CodeQL 2.27.7 for three languages: nothing open |

Not run here: the runs on GitHub, WebKit, NVDA, k6, JMeter, MariaDB, the release workflow.

## 4. Open

- The runs on GitHub on the commit of this build.
- Real devices: iPhone, Android phone, iPad, a controller (`docs/MANUAL-ACCEPTANCE.md`, section 2b), by the owner.
- The text of #118 still asks for a joint test with StackMathGame; the owner decided against it (E8).
