# Session 037 - build 2026122901: 1.5.0, input methods, the Flick keys, the controller

**Branch:** `development` (working tree on 5900723, nothing committed or pushed)
**Date:** 2026-12-29
**Plugin version:** 2026122901 (release 1.5.0)
**Predecessor:** 1.4.0, build 2026122900.
**Order:** the specification for 1.5 (#117, #118, the interface for #119 and #120), implemented as a whole. Decisions
E1 to E13 and O1 to O7 of the specification apply; #181 (old attempts are not graded again) and #178 (raw figures of
the upgrade and the command line scripts) stay as decided.

## 1. The framework

- An input method is a subplugin of type `smeinput` in `input/`. It has a host and sends commands; it knows neither
  MathQuill nor the STACK input. `docs/INPUT-METHODS.md` is the contract, `input_method_contract_150.test.js` holds the
  sources to it.
- `editor_commands.js` is the only place that changes a formula, `editor_session.js` joins an editor and a method,
  `editor_history.js` is the history of an answer. The toolbar moved to `input/softkeyboard`; class names other
  plugins may use stayed.
- What applies is what site, quiz and question all allow. The permission to switch the editor off became "none" in
  that list: on the site, in every stored configuration (upgrade step 2026122901) and in a restored backup.

## 2. Faults found on the way

| Where | What |
|---|---|
| Toolbar, up to 1.4 | A button deleted what was selected. It takes it in now; a sweep over all symbols shows that nothing selected is lost |
| `input_methods::resolve()` | Levels that allow nothing in common were read as "says nothing" |
| Equation system in one input | With no method that works the editor stayed and hid the input |
| Session | A method that failed before the editor was on the page was replaced without a word |
| Controller | A place taken back came again as long as the stick was held; letting go of both sticks wrote the place of the next key |
| Flick keys | A mouse let go outside the window left its key held |
| Symbol names | The fraction was announced by its LaTeX; the small signs on a key counted as its label (WCAG 2.5.3) |
| #182 | `mod_adaptivequiz` picks the running attempt in two ways, depending on its version. The plugin asks as the module does |

Each has a test that fails without the change.

## 3. Checks that were blind for subplugins

`moodle-plugin-ci grunt`, `make amd`, Psalm, the coverage report and the lists of Semgrep, ESLint and CodeQL knew the
plugin's own directories only. They include `input/` now; `.github/check-components.sh` compares the builds of the
input methods and the version numbers. The release run accepts exactly the three `version.php` files it knows.

The upgrade check (`tests/upgrade/verify_after.php`) expected a stored norm function from every earlier release.
1.4.0 leaves the field empty (#171), so the upgrade job would have failed with 1.4.0 as the previous release.

## 4. Results on the working tree

| Check | Result |
|---|---|
| Jest | 5815 tests, 89 files, all pass; statements 98.4 %, lines 98.4 %, branches 94.8 % |
| PHPUnit | 605 tests on Moodle 4.5 and on 5.3, all pass, one expected skip; lines 99.6 %, branches 96.4 % (Xdebug) |
| Browser, Chromium | Moodle 4.5 and 5.3: every spec of the default profile passes. Five specs first failed on test data or on the test itself and were run again: the remembered choice has another key in 1.5, a test measured during smooth scrolling, a run was cut off and left settings behind |
| Browser, Firefox | Moodle 4.5: 136 tests pass |
| Upgrade | 1.3.0, the first and the last build of 1.4.0 on Moodle 5.3: verified, database schema as defined |
| Static | codechecker, PHPDoc, ESLint, stylelint, PHPStan 8, Psalm types and taint, Semgrep (shipped code): no findings |

Not run here: NVDA, k6, JMeter, MariaDB, the release workflow.

## 5. Open

- The runs on GitHub on the commit of this build.
- Real devices: iPhone, Android phone, iPad, a controller (`docs/MANUAL-ACCEPTANCE.md`, section 2b), by the owner.
- The text of #118 still asks for a joint test with StackMathGame; the owner decided against it (E8).
