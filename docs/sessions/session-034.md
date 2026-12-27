# Session 034 - build 2026122700: findings of the self-audit and its re-audit (#168 - #176)

**Branch:** `development` (working tree on c386ee2, nothing committed or pushed)
**Date:** 2026-12-27
**Plugin version:** 2026122700 (release 1.4.0)
**Predecessor:** the delivery 2026122501 (session 033), committed by the owner as c386ee2; tree 4313fee.
**Order:** the re-audit of 27.12.2026 with the issues #168 - #177 and the Playwright run 51832846494
(Firefox, Moodle 4.5: one test failed twice, one was flaky), in one delivery.

## 1. Which questions of an attempt the browser is told about (#168, #175)

- `classes/attempt_view.php` is the one place that decides it. For a page: the slots the quiz page being
  built shows - page URL as the quiz sets it, page layout, navigation method, "depends on the previous
  question", attempt state, review rights and review options. For a request without a page: the slots
  the user may open now. It asks `quiz_attempt`; it has no rules of its own.
- Users: `quiz_helper::load_page_stack_slots()` for the page data (`editor_injector`) and the
  configuration links (`configure_injector`); `get_subscripts`; `get_config` for people without
  `mod/quiz:manage`, `mod/quiz:preview` or `mod/quiz:viewreports`. An adaptive quiz: the newest question of
  the running attempt, all of it for `mod/adaptivequiz:viewreport`.
- `load_attempt_stack_slots()` has no form any more that reads a whole attempt without being told to.
- The attempt the quiz page has loaded is used again (`$attemptobj`): loading it twice would evaluate
  every STACK question twice. The services load the questions only for sequential navigation or
  dependent questions; else the state and the quiz's settings are enough.
- `get_subscripts` has one answer for every refusal, the empty one. The check of the context runs once
  access is certain. Database and coding errors still reach the caller. Two older tests expected the
  login exception for people outside the course and changed with that decision.
- `get_config`: a student needs an attempt now. The load tests ask from within one.

## 2. The configuration page of an activity (#169)

In quiz mode both question references of the request are set to 0 before anything is looked up. Question
mode is unchanged.

## 3. Browser tests (#170)

- `mathjax-lifecycle.spec.js`, MathQuill blocked: Boost moves the focus to the course index button 300 ms
  after it closed the drawer. Playwright's `fill()` selects the field and then inserts the text where the
  focus is; the text was lost and an empty answer was sent. Same cause as #167, in a file that had not
  been adapted then. No answer was lost by the plugin; it is not active on that field.
- `interop.spec.js`, GeoGebra: STACK's validation answer was inserted between the press and the release of the
  mouse button. *Check* moved away, no click, no request.
- `moodleJsReady()` after the page start in every spec that acts on an attempt page; `checkReady()` before
  *Check* in every helper that had no such wait; the request waited for is `processattempt.php`, not any
  POST to the quiz (the autosave matched as well). The two cases that check at once on purpose hold
  STACK's validation requests until the click is done. The MathQuill case checks the field, the request,
  the answered page and the stored step.
- Counter-checks in Firefox with the two races forced (site copy only): old tests fail 4 of 5 and 3 of 3
  times, with the messages of the CI run; the new ones pass 5 of 5 and 3 of 3.

## 4. The rest

- #171: default of `normfunction` empty. Stored names stay; the help says how to get the automatic choice.
- #173: 97 strings, `config_manager::get_effective_max_dimension()`, `definitions::get_default_config()` and
  `has_structured_groups()`, `quiz_helper::quiz_has_stack_questions()`, the AMD module
  `structured_serializer`, the geometry models of `structured_input`. Kept: dynamic string families, help
  strings, `can_manage_quiz()` (documented alias), `get_config` (supported interface).
- #174: `.que .tox-tinymce` removed from `styles.css`; browser storage described in the README; headers
  of 5 tests and 14 scanner fixtures.
- #172: `.github/tools/sbom.py`, the release workflow, `tests/security/sbom_test.sh`.
- #176: the owner decided on 27.12.2026 to require the current STACK, 4.15.0 (build 2026111800), instead of the
  proposed 4.12.0. `version.php`, README and requirements say so; the legacy cell of the browser CI is
  pinned to the tag v4.15.0, because Moodle no longer installs the plugin on 4.12.0. CI logs the
  installed STACK build, the release text takes the minimum from `version.php`, and a test keeps README,
  requirements and the cell in step. Code for older STACK versions was not removed.

## 5. Open

Common Playwright, NVDA, k6 and JMeter runs on the commit of this build; #163 and #172 with the real
release; #177 after the publication.
