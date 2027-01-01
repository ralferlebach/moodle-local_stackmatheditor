# Residual risks of 1.5.0 (as of build 2027010100)

This file describes every point a release of this build goes out with although it is not closed,
why it is tolerable, what limits it, and who accepted it when. It records the maintainer's
decision; since #99 it is not read by any workflow and cannot block a build. A functional
defect is not a residual risk to be accepted here: it is a failing or missing test, and those
keep the CI red.

| # | Risk | Issue | Why tolerable | What limits it | Closed by |
|---|---|---|---|---|---|
| R1 | No person has yet judged whether the NVDA output can be worked with (order, wording, nothing read twice) | #69 | Every announcement a student depends on is checked on every release candidate: `a11y-nvda.yml` fails when the field, the switch, the toolbar or the matrix chooser is silent, and axe, keyboard and zoom checks run in `playwright.yml` | The judgement is a reading of transcripts that already exist; it can be made after the release and a finding becomes a patch release | Not owed for 1.4.0: the automated NVDA run on Windows is the evidence. Section 1 of `docs/MANUAL-ACCEPTANCE.md` is there for whoever wants to do it |
| R2 | A release can still be made outside the gate by uploading an archive to the Moodle plugins directory by hand | #69 | `release-artefact.yml` publishes only a tested ZIP of a commit whose functional CI is green; a release published by hand on GitHub would carry an untested archive, which is why the documented way is the tag. The plugins directory has no API a workflow could check | The upload is one person's step; the evidence (`manual-checklist.txt`) asks for the SHA-256 of the uploaded archive to be compared with the one the release publishes | Accepted permanently while the plugins directory offers no upload hook |
| R3 | Android Opera and Firefox Klar have not been tried on a real device | #72 | The cause was in MathQuill's keyboard layer, shared by every engine; the fix is tested with the exact event sequence Android sends (keyCode 229, key "Unidentified") in Chromium, one-line and multi-line, Backspace included. Opera is Blink like Chrome, Firefox Klar is Gecko like Firefox, and both of those were confirmed on devices | A failure would show as the old symptom (first characters lost until Enter) with a known workaround, not as wrong answers being submitted | Not owed for 1.4.0: device tests were replaced by the automated checks (#106). Section 2 of `docs/MANUAL-ACCEPTANCE.md` is there for whoever wants to do it |
| R4 | The test bed installs STACK from its moving branches, so a green run cannot be repeated exactly | #70 | Deliberate: the matrix is meant to notice when STACK changes (`docs/RELEASE-CHECKLIST.md`, section 7) | Each run writes the STACK revisions it tested into `ci-logs/dependency-revisions.txt` | Accepted permanently, 27 September 2026 |
| R5 | `mod_geogebra` runs only where it is installed: the plugin CI's test site has no `mod_geogebra` | #102 | The editor loads on no `mod_geogebra` page in any activation mode (`context_resolver_test::test_geogebra_activity_pages`). A real `mod_geogebra` 3.7.6 activity was run in the browser on 7 December 2026, editor on (mode 1) and off (mode 0): no trace of the editor on the page, save without submitting, resume with the saved construction, submit, attempt stored and graded the same (`tests/playwright/plugins/geogebra-activity.spec.js`, Moodle 4.5 and 5.3) | The journey sets the graded number through the applet's own API; a student's construction is GeoGebra's, not the editor's | Recurring: the run needs `SME_PLUGINS=1` on a site with `mod_geogebra`; not part of the plugin CI |
| R8 | The Flick keys and the controller have not been tried on a real phone, tablet or controller | #117, #118 | The method is not allowed on a site until its administrator allows it; the toolbar stays; touch events, five window sizes, Chromium, Firefox and WebKit (Safari's engine, as an iPhone) and a virtual controller below Firefox's Gamepad API are tested; what happens on a device can be recorded and played (`tests/device`) | `docs/MANUAL-ACCEPTANCE.md`, section 2b, by the owner |
| R7 | The joint run with StackMathGame needs StackMathGame on the site | #100, #101 | StackMathGame's own verified journey (`tests/playwright/e2e/rpg-verified-play.spec.js` of local_stackmathgame, which checks against the question engine) was run against this build on 7 December 2026 with the editor on and off: editor on (MathQuill, wrong then right, back, reload, equivalence chain, finish, grade), editor off (native fields, stored step = visible value), 390 px and 200 % - Moodle 5.3: 4 of 4; Moodle 4.5: see the evidence. "Absent" is the same journey without local_stackmatheditor installed, which this site does not have | The game's code is not changed by this repository; a change there is tested by that repository | Recurring run of that journey against the editor's candidate; not part of the editor's CI |
## Acceptance

| Risk | Decision | Date | By |
|---|---|---|---|
| R1 | accepted for 1.4.0 | 2026-10-08 | Ralf Erlebach |
| R2 | accepted permanently | 2026-10-08 | Ralf Erlebach |
| R3 | accepted for 1.4.0 | 2026-10-08 | Ralf Erlebach |
| R4 | accepted permanently | 2026-09-27 | Ralf Erlebach |
| R5 | no decision recorded; for information, blocks nothing | | |
| R7 | no decision recorded; for information, blocks nothing | | |

These decisions were recorded in `docs/RELEASE-SIGNOFF.json` until build 2026100801; the file and
its checker were removed with #99, and the table above carries them over unchanged.

Closed on 23 December 2026: R6 (Firefox had not run on GitHub). The Firefox jobs of `playwright.yml`
passed on Moodle 4.5 and 5.3 with build 2026122302
([run 51422639222](https://github.com/ralferlebach/moodle-local_stackmatheditor/actions/runs/51422639222)).

Closed since build 2026100800, under the numbers of that time: R5 (one configuration per scope was enforced by the application
only) - the database enforces it with a unique index (`docs/DATA-INTEGRITY.md`); R6 (two builds
with the release name 1.3.0) - this release is 1.4.0.

#100 and #101 (the switched-off editor wrote a stale value over the visible answer; the editor
started from the value attribute instead of the current value) are fixed in build 2026110200,
#102 and #104 (a typed foreign STACK field named `_ansN` could get an editor) in build
2026110201; all are covered by Jest and Playwright and are not residual risks. What is not proven by this
repository's own tests is listed in `docs/REVIEW-1.4.0-FINAL.md`.

Once a risk is closed, its row moves to the change log of
the next release, and this file keeps only what is still open.
