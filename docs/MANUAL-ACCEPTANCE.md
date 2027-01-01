# Manual acceptance - what a person has to do and write down

**Status for 1.4.0 and 1.5.0:** neither section is a condition of the release. The automated NVDA run on Windows
and the automated input tests are the evidence (#69, #106); the sections below describe how a person
can go further.

Two checks of the release cannot be made by a workflow: whether what a screen reader says can be
worked with (#69), and whether real Android keyboards type into a fresh field (#72). Both are
done once per release candidate, on the commit that the release evidence certifies, and the
result goes into the issue named next to them as a comment with the filled-in table. The release
evidence (`release-evidence.yml`, file `manual-checklist.txt`) repeats the lines to sign.

Everything that can be measured is measured elsewhere and does not need repeating by hand:
zoom 200 and 400 per cent with the core workflow, a 380 pixel viewport, target sizes, keyboard
reach and visible focus (`a11y-zoom.spec.js`); the keyCode 229 / "Unidentified" path in one-line,
multi-line and Backspace variants (`android-input.spec.js`); what NVDA announces at all
(`a11y-nvda.spec.js`, CI workflow `a11y-nvda.yml`).

## 1. Screen reader judgement (#69)

**Material:** the transcripts of the `a11y-nvda.yml` run on the certified commit (artifact
`a11y-nvda-<run id>`, folder `transcripts`), one file per flow, commit and time at the top.

**Optionally live:** the development site, NVDA with Chrome or Firefox on Windows, a student
account of the seed, quiz "SME Load Quiz".

| # | Flow | What to judge | Result |
|---|---|---|---|
| 1 | Focus the answer field | The field is announced as a math input and its question is clear from the context | |
| 2 | Type `x^2+1`, then arrow back through it | What is read is the expression, not markup; nothing is read twice | |
| 3 | Switch the editor off and on | The switch says what it does and its state; the answer is still there | |
| 4 | Toolbar: Tab to it, arrow through a group, activate "fraction" | Buttons have a name that says what they insert; the order follows the screen | |
| 5 | Matrix chooser: open, choose 2 x 3 with the arrows, Enter, Escape | Dialog, table and the chosen size are announced; Escape returns to the button | |
| 6 | Check the answer | STACK's validation is read after the input, not before | |

Record: date, browser and version, NVDA version, person, and for each row "ok" or what was
heard instead. A row that is not ok is a finding with its own issue, not a footnote.

## 2. Android devices (#72)

**Setup:** any quiz of the development site with an algebraic input, a student account, the page
opened fresh (not restored from the tab cache).

For each browser, in a **freshly focused** field, without pressing Enter first:

| # | Step | Expected |
|---|---|---|
| a | Tap the field, type `x+1` on the soft keyboard | `x+1` appears at once, each character once |
| b | Type `2`, then Backspace | one character removed, not two |
| c | Swipe or predictive input of a word, e.g. `sin` | the word appears once |
| d | Tap a toolbar button (fraction), type into it | the structure appears, the input goes into it |
| e | Switch to a second input of the same question, type | works the same without a gesture first |
| f | Check the answer | STACK validates what was typed |

| Browser | Device / Android | Keyboard | a | b | c | d | e | f | Date, by |
|---|---|---|---|---|---|---|---|---|---|
| Chrome | | Gboard | | | | | | | |
| Opera | | Gboard | | | | | | | |
| Firefox | | Gboard | | | | | | | |
| Firefox Klar (Focus) | | Gboard | | | | | | | |
| Chrome | | SwiftKey or Samsung keyboard | | | | | | | |

The last row covers an alternative input method; any keyboard other than Gboard will do. Chrome
and Firefox are already ticked in #72; Opera and Firefox Klar are still open there.

## 2b. Flick keys and controller on real devices (#117, #118)

**Setup:** *Input methods for students* allows "Flick keys"; a quiz with one algebraic input, one text area and one
equivalence reasoning; two variables of the question set. A student account. The site has to be reached by
`https://`: browsers hand out a controller only there (and on `localhost`).

**With a recording:** `tests/device/record.js` notes on the device what fingers, controller and keyboard did and which
values came out; `tests/playwright/recording.spec.js` plays the file and compares. How to: `tests/device/README.md`.
A step that went wrong is best handed in with its recording.

**What is automatic** and need not be repeated by hand: writing, places, selection, ABC, lines, reload and grade with
touches in Chromium and in WebKit, the engine of Safari, as an iPhone; the controller through Firefox's real Gamepad
API (`controller.spec.js`): invisible until used, analogue sticks with drift and bounce, triggers, pulled and put back,
two at once, unknown ones, three models with every button. **What only a device shows:** whether its keyboard stays
down (a) and comes and goes (f), its own gestures - page back, zoom, text magnifier - (b, d, e), turning it (g), and
whether system and browser know the buttons of the controller at hand (j).

| # | Step | Expected |
|---|---|---|
| a | Choose "Flick keys" at the field, tap into it | The keys come up from below; the keyboard of the device does not |
| b | Tap 7, flick 8 to the left, flick 3 upwards | 7, then 8 with the first variable, then ³; the page does not scroll and nothing is marked |
| c | Hold `=`, tap one of the places | The places stay open until one is tapped or the page is |
| d | Double tap a number, tap it again, then tap the fraction | The number, then the term is selected and becomes the numerator |
| e | Drag a finger over the formula | It is selected as far as the finger goes; up and down still scrolls |
| f | "ABC", type `x`, then "Flick" | The keyboard of the device comes and goes |
| g | Turn the device | The other arrangement; every place can be seen; the formula is above the keys |
| h | Text area: new line, up, delete the line, undo | The answer follows |
| i | Check, reload, submit | Graded as the typed answer |
| j | Controller (USB): left stick, right stick, let go, B, X, the directions | A key is marked, a symbol written, deleted, a line added, the cursor moved; nothing when the field is left |

| Device, system, browser | a | b | c | d | e | f | g | h | i | j | Date, by |
|---|---|---|---|---|---|---|---|---|---|---|---|
| iPhone, Safari | | | | | | | | | | | |
| Android phone, Chrome | | | | | | | | | | | |
| iPad, Safari | | | | | | | | | | | |
| Laptop, Firefox, controller by USB | | | | | | | | | | | |
| Android phone, controller by USB-C | | | | | | | | | | | |

## 2a. Typed mathematical characters on real keyboards (#106)

**Setup:** a quiz of the development site with an algebraic input and an equivalence input
(`SME Visible Value Quiz` of the test seed), a student account. The automated browser test types
characters with `insertText`, which proves the editor's path but not a physical key combination.

**Owner decision of 15.12.2026:** rows a (Windows DE, AltGr+2/3 with the real OS's key events)
and d, h, k (Android long press, IME, word commit, a fast `x^2` after Redo) are manual extra tests
on a development or test site - not a job of the automatic CI pipeline, no new Windows workflow.
Row b and c (Linux, German XKB) run automatically in the XKB profile of `playwright.yml` on every
Chromium run; the simulations (Jest, `unicode.spec.js`, `android-input.spec.js`) are no device
evidence and are never reported as one. A row that has not been done stays empty here; once the
owner has accepted a done row, its one-off repetition is not required again.

| # | Device and keyboard | Keys | Expected in the editor | Sent to STACK (raw, the request's `_ans1`) | STACK's validation | After Check and reload |
|---|---|---|---|---|---|---|
| a | Windows, German layout | `x`, AltGr+2; `x`, AltGr+3 | `x²`, `x³` as exponents | `x^2`, `x^3` | valid, shows x² / x³ | editor shows x² / x³, field `x^2` / `x^3` |
| b | Linux, German XKB | `1+3`, AltGr+Komma, `x` | `1+3·x` | `1+3* x` | valid, 1+3·x | unchanged |
| c | Linux, German XKB | `2`, AltGr+Shift+Komma, `3` | `2×3` | `2*3` | valid, 2·3 | unchanged |
| d | Android, Gboard or AOSP | `x`, long press on `2` for `²`; long press for `½` | exponent; fraction | `x^2`; `(1)/(2)` | valid | unchanged |
| e | macOS, German layout | Option+P | `π` | `pi` | valid, π | unchanged |
| f | any OS with an East Asian IME | fullwidth `３＋ｘ` | `3+x` | `3+x` | valid | unchanged |
| g | any | Backspace after each of the above, then Enter | one character or structure removed; Enter behaves as before | - | - | - |
| h | Android, Gboard (word suggestions on) | in `SME Subscripts Quiz`, input with the option on: `x`, `1`, `+`, `y`, `1`, `2` | x₁+y₁₂ (#126) | `x_1+y_12` | valid | editor shows x₁+y₁₂, field `x_1+y_12` |
| i | any OS with an IME (e.g. Japanese, Pinyin) | the same keys as h through the IME, committing each | x₁+y₁₂, no doubled character | `x_1+y_12` | valid | as h |
| j | Android, Gboard | in a free-text answer (`SME Freetext Extract Quiz`), "Formula": `y=2x+1`, apply | `` `y=2x+1` `` in the answer | the answer text with `` `y=2x+1` `` | STACK's preview shows the formula; the hidden input of `lastexpr` holds `y=2x+1` | the answer as typed |
| k | Android, Gboard (word suggestions on) | in an algebraic answer, type `sin` and accept the suggestion (one commit of a whole word), then `(x)`; then "Redo question" or reload and type `x^2` quickly (F-107-Q) | sin(x); x² - no letter missing | `sin(x)`; `x^2` | valid | as typed |

The "sent" column is what this build writes for the characters (checked with the built
`tex2max` on 15.12.2026); a different raw value is a finding, the row's result is then "fail" with
the value seen in the browser's network tab (the quiz's `processattempt.php` request).

**Evidence per row (re-audit of 16.12.2026):** rows a, d, h and k are the owner's manual device
evidence for #106 and are filled in here, one block per row; the other rows are optional
(macOS, East Asian IMEs: by availability - a device that was not available is written down as
such, never replaced by a simulation). Each block holds what was actually seen: the raw value of
the `processattempt.php` request (browser network tab), STACK's validation text, the field and
the editor after Check and after reload, and every deviation. Row g (Backspace, Enter) is checked
on the same device right after a, d, h and k. The "Expected" rows are the contract, filled in
beforehand; only the "Seen" rows are evidence, and an empty "Seen" row is a check not done.

| Field | a (Windows DE) | d (Android) | h (Android, subscripts) | k (Android, word commit) |
|---|---|---|---|---|
| Device, OS version | | | | |
| Browser and version | | | | |
| Keyboard / IME and version | | | | |
| Build and commit (footer or `version.php`, SHA) | | | | |
| Site and quiz | | | | |
| Keys pressed | `x` AltGr+2; `x` AltGr+3 | `x`, long press `2` → `²`; long press → `½` | `x`,`1`,`+`,`y`,`1`,`2` in `SME Subscripts Quiz` (consolidation on) | `sin` by suggestion (one commit), `(x)`; Redo or reload, then `x^2` quickly |
| Expected in the editor | x², x³ | x², ½ | x₁+y₁₂ | sin(x); x², nothing missing or doubled |
| Seen in the editor | | | | |
| Expected raw value (`_ans1` of the request) | `x^2`, `x^3` | `x^2`; `(1)/(2)` | `x_1+y_12` | `sin(x)`; `x^2` |
| Seen raw value | | | | |
| Expected: STACK's validation after Check | valid | valid | valid | valid |
| Seen: STACK's validation after Check (its text) | | | | |
| Expected after reload: field and editor | `x^2`/`x^3`, x²/x³ | as sent | `x_1+y_12`, x₁+y₁₂ | as sent |
| Seen after reload: field and editor | | | | |
| Expected: Backspace and Enter afterwards (row g) | one character/structure; Enter as before | as a | as a | as a |
| Seen: Backspace and Enter afterwards | | | | |
| Deviations | | | | |
| Result (pass / fail) | | | | |
| Date, person | | | | |

Rows b and c run in CI (XKB profile, both Moodle versions); rows e, f, i and j:

| Row | Device / OS / browser / keyboard | Build, commit | Result, deviations | Date, by |
|---|---|---|---|---|
| e | | | | |
| f | | | | |
| i | | | | |
| j | | | | |

## 3. Where the result goes

* Comment on #69 (section 1) and #72 (section 2) with the filled-in table; for the device rows of
  section 2a (a, d, h, k and the others) on #106, once and together, with the evidence form
  filled in (actual values as seen, not the expected ones copied).
* Update the acceptance table of `docs/RESIDUAL-RISKS.md` (R1 for section 1, R3 for section 2):
  `done` with date and name.
* Tick the matching items in the issue; close it when nothing is left.
* If a check is not done before a release, the residual risk in `docs/RESIDUAL-RISKS.md` stands
  instead, accepted with a date and a name. This is the maintainer's decision; no workflow
  waits for it (#99).
