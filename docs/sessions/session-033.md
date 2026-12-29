# Session 033 - build 2026122501: two browser tests that acted too early (#166)

**Branch:** `development` (working tree on 2ca056e, nothing committed or pushed)
**Date:** 2026-12-25
**Plugin version:** 2026122501 (release 1.4.0)
**Predecessor:** the delivery 2026122500 (session 032), committed by the owner as 1592b29 and 2ca056e;
tree 7aa69bd.
**Order:** the Playwright run 51783184140 on 1592b29 (all profiles, both Moodle versions): Moodle 4.5,
Chromium, part 2 with one failed test (#166), part 1 with one flaky test. Everything else was green.
**Build number:** counts on by the owner's decision of 25.12.2026 (session 032).

## 1. Causes

- **`freetext_lifecycle.spec.js`, autosave (failed twice):** the test typed its whole answer 0.4 s after the
  page load and then waited 150 s for the quiz's autosave. The quiz looks for TinyMCE when the page starts
  and then every 500 ms (`mod/quiz/yui/src/autosave`, `init_tinymce`); only then does it bind the editors.
  It does not report this as pending JavaScript, so `moodleJsReady()` did not cover it. The same holds for
  every TinyMCE question without this plugin: a student who types on or changes anything later starts the
  autosave, and Check, page change and submit do not depend on it.
- **`permissions.spec.js`, keyboard in the matrix chooser (flaky):** the quiz navigation opens its drawer when
  the page starts. Below 1400 px Boost then closes the course index and 300 ms later moves the focus to its
  button (`theme/boost/amd/src/drawers.js`, `closeDrawer`). The chooser was already open; arrow keys and Enter
  went to that button. Boost reports the move as pending JavaScript.

Both are faults of the tests. The plugin's code is unchanged.

## 2. Changes

- `helpers.js`: `quizAutosaveWatchesTiny()`; used by both autosave tests with the formatted editor (the
  second one, in `freetext_unwritten.spec.js`, had the same gap and had not failed yet).
- `moodleJsReady()` at the end of the page start in the four specs that had no settling time at all:
  `permissions`, `toolbar_layout`, `jsxgraph`, `keyboard-xkb`.
- No timeout, retry, title, assertion or manifest changed.

## 3. Counter-checks

- Reproduced on 4.5 with the 500 ms stretched to 4 s (test copy only): the old autosave test fails 3 of 3
  times with the error of the CI run, the new one passes 3 of 3.
- Control without the plugin: Moodle's own essay question in a quiz without STACK, same stretch, twice. Text
  typed at once: no save timer and no request after 80 s; one more key: the autosave follows.
- With Boost's timer stretched from 300 to 1500 ms (test copy only) the old matrix test fails 4 of 5 times,
  the new one passes 5 of 5.

All full runs: completion matrix.
