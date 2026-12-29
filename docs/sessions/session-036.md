# Session 036 - build 2026122900: what an operator applies to, the adaptive quiz, a fixed coverage rule

**Branch:** `development` (working tree on 4be4119, nothing committed or pushed)
**Date:** 2026-12-28 / 29
**Plugin version:** 2026122900 (release 1.4.0)
**Predecessor:** the delivery 2026122800 (session 035), committed by the owner as 4be4119.
**Order:** the re-audit of build 2026122800 with checklist v1.3 and its update after the CI run: the four strands
#181, #182, #178 and #179.

## 1. #181: what an operator applies to

The converter looked at the characters next to an operator. A LaTeX space (`\ `, typed with the space bar) stood
there instead of the operand, and the brackets were left out.

- `tex2max`: `asOperand()` and `operandStart()` skip what is only space, on both sides. Typographic spaces
  (`\,` `\;` `\:` `\!`) go at the start; a space after a command name before a letter stays, it ends the name.
- A generator of formulas (fractions, powers, roots, factorials, per cent, absolute values, mixed numbers, in all
  spacings) and an evaluator found what no list of examples had: `8·1½`, `6 ÷ 50 %`, `x ÷ |3|`, `2³!`, the power
  of an overlined sum. After the change twelve runs of 30 000 tries (about 38 000 comparable formulas) showed no
  difference.
- `max2tex`: a mixed number is drawn only where its brackets merely group. `4*(1)/(2)` gets a visible `\cdot`:
  without it the editor read its own drawing as 4½.
- `asciimath_codec`: the same for a fraction beside `/` and a power before `!`. `4 1/2` in free text stays what it
  was.
- `\,` given to MathQuill comes back as a comma, so typographic spaces cannot be typed; they are tested at the
  converter.
- Tests: `operand_binding_181.test.js` (source and build, six spacings, generated formulas with reload), eleven
  contracts with values for STACK (`math_contracts.json`), and eight questions "a calculation with the value 4" in
  the browser: typed, graded by STACK, reloaded, continued, graded again (`conversion-browser.spec.js`). On Moodle
  4.5 and 5.3 all eight pass; with the converters of build 2026122800 six of them fail on 4.5.
- The tags 1.3.0 and v1.4.0 and build 2026122800 were compared on the same formulas: each has faults of this kind.

## 2. #182: the attempt page of the adaptive quiz

`adaptivequiz_view` holds the one check for both ways to the data, the page and the web service `get_subscripts`;
the code that had been in `hook_callbacks`, `editor_injector` and the service moved there. The page is recognised by
the script that runs, not by its type or a parameter. For access, capability, number of attempts and password it
asks Moodle's and the module's own functions. Tested with `mod_adaptivequiz` 3.0.0dev (f633741, Moodle 4.5) and
2.6.0 (`view.php` 2174fe8, `attempt.php` e923d36, Moodle 5.3), on the module's real pages with two students and a
right that is withdrawn while an attempt runs.

## 3. #178: one rule, two figures

See `docs/TEST-ARCHITECTURE.md`, "The two PHP branch figures". The list of loops was checked with a full PHPUnit
run on Moodle 5.3 and three calls of the CLI scripts in which every `foreach` recorded the type of what it ran
over: all 86 listed lines were reached, and each ran over arrays only. The eight loops over iterators are not in the
list.

`untaken_exits_178_test` takes ways the raw figure showed as untaken. One of them was a fault:
`admin_setting_multiselect_sized::size_select()` cut off a setting whose markup closes more elements than it opens.

## 4. #179: reports that prove nothing

Both evaluations believed single figures. They now check the whole report, and what does not fit is an error, not a
result. npm's real answers for the three lock files and the CodeQL reports made locally for the previous build
pass. 46 of the 85 cases in `required_checks_test.sh` fail with the old evaluations.

## 5. Do the new tests notice a fault?

35 conditions and replacements in `tex2max`, `max2tex` and `adaptivequiz_view` were taken out or changed one at a time.
31 turned a test red at once. The other four were gaps in the tests, not faults of the code: the exponent in front of
a fraction (`x²·½`), a space before a factorial in a stored answer, the page type and a page without an address.
With a test for each, all 35 are noticed. This was a selection by hand, not a complete mutation analysis.

In the full browser runs one test of `interop.spec.js` failed in Firefox on 5.3. It clicked "Re-attempt quiz" while
Moodle's quiz page was still loading modules of its own; Firefox reported the cut-off modules as script errors 25 ms
before the navigation began, and the test counted them. It now waits for that page to finish. The list of errors the
test accepts is unchanged.

## 6. Pull requests

The owner closed both on 28.12.2026 without a merge. What a check showed:

- #180 (first `codeql.yml`): the conflict is add/add in that one file. With development's version of the file the
  tree equals development, so the pull request adds nothing.
- #158 (jQuery 4 for the tests): no conflict. It would replace the version Moodle ships (3.7.1), which the owner
  wants to keep.

## 7. Open

The runs on GitHub on the commit of this build: CI, CodeQL, Playwright (all sites, all browsers), NVDA, k6, JMeter.
#163, #172 and #177 with the real release. Whether attempts of earlier versions are graded again (#181) is the
owner's decision.
