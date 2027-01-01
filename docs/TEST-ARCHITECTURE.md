# Test architecture

Since 1.4.0 (#96) every check runs on the cheapest layer that can still prove it. Behat is the
most expensive layer by far - a whole Moodle, a browser, STACK and Maxima for every scenario - so
it keeps only what nothing else can see. `docs/TEST-MIGRATION.md` lists where each former Behat
scenario went.

## Layers

| Layer | Runs | Proves | Does not prove |
|---|---|---|---|
| Jest (`tests/jest`) | the Jest job of the main CI, `make jest` | tex2max and max2tex rule by rule in all five variable modes; round trips; property and fuzz tests with a fixed seed; the toolbar templates (`fixtures/buttons.json`); MathQuill's own parser in jsdom (`math_contracts.test.js`, `contract_fixes_96.test.js`) | that STACK accepts the result; anything about the page |
| PHPUnit (`tests/unit`) | every CI cell | configuration storage, scopes, inheritance, activation, access, return URLs, forms, privacy, backup and restore, upgrade; `cas_contract_test.php` sends every contract through STACK's validation and Maxima | the browser |
| Playwright (`tests/playwright`) | `playwright.yml` on 4.5 and 5.3, strict fixtures | MathQuill in a real attempt: typing, restoring, toolbar templates and the cursor, external values, multi-line inputs, accessibility, dark mode, right to left, layout, performance; what is sent and stored (`visible-value`); STACK's own widgets next to the editor, with the editor off and on (`interop`, `docs/INTEROP.md`) | STACK's grading beyond the fixtures; Firefox |
| Behat (`tests/behat`) | main CI cells 4.5/8.2/PostgreSQL and 5.3/8.4/MariaDB 11.4, dev workflow | the CAS works (preflight); one answer from the editor through STACK and Maxima; the configuration page reached the way a teacher reaches it, saved and reloaded; the login redirect | conversion rules (Jest), CAS contracts (PHPUnit) |

## The contract fixture

`tests/fixtures/math_contracts.json` is the single list of what each button and each formerly
Behat-tested construct means: LaTeX, the exact Maxima tex2max must write, the packages it needs,
and what STACK does with it (`accept`, optionally with a `value`, or `known-defect` with the stage
and a description). Three suites read it:

* `tests/jest/math_contracts.test.js` - tex2max gives exactly `maxima`; the same after the LaTeX
  went through the bundled MathQuill (a `mathquillDefect` is pinned the other way round: it has
  to keep failing until it is fixed); every visible button and every group has a contract.
* `tests/unit/cas_contract_test.php` - STACK's validation and Maxima accept every `accept`
  contract (and give `value` where one is set) and still reject every `known-defect`; a fixed
  defect fails until the fixture says so.
* `tests/behat/cas_contract.feature` - the one contract marked `browserSmoke` end to end.

A new button needs a contract; `math_contracts.test.js` fails without one.

## Rules for new tests

1. A conversion rule is a Jest test, in every variable mode where the mode matters.
2. Whether STACK accepts something is a contract in the fixture, checked by PHPUnit against the
   real CAS. `SME_REQUIRE_CAS=1` (main CI) turns a missing CAS into a failure.
3. Behaviour of the field, the toolbar or the page is a Playwright test. Fixtures are strict
   (`SME_STRICT_FIXTURES`); an optional skip has to be declared, and `SME_NO_OPTIONAL_SKIPS=1`
   forbids it on 5.3.
4. A Behat scenario is added only when the check needs Moodle's navigation, a moodleform round
   trip or STACK's grading in a real attempt, and none of the layers above can show it. It must
   not reset the CAS or purge caches; the step library repairs the CAS configuration cheaply.

## Free-text answers (#107, #108)

The free-text modes follow the same rules; nothing new was added to the browser layer that a
cheaper layer can prove.

| What | Layer | Where |
|---|---|---|
| Markdown codec, `storable()` before every write, formula keys, list structure | Jest | `markdown_codec_108.test.js` |
| region parser, × contract, shared formula contract of both modes | Jest | `freetext_codec_107.test.js`, `freetext_regions_107.test.js` |
| ownership of the textarea: generation, `lastSynced`/`dirty`, external change without an event, conflict, teardown of only the own handlers, maxlength | Jest | `freetext_tiny_108.test.js`, `freetext_regions_107.test.js` |
| the TinyMCE component as built (`amd/build`): registration, dialog result only for the same object and content | Jest | `tiny_commands_108.test.js` (`loadBuilt`) |
| options, context, fallback reasons, one component (no `tiny_stackmatheditor`) | PHPUnit | `freetext_tiny_test.php`, `freetext_editor_test.php` |
| the real editor in an attempt: typing, check, reload, review, locks, replaced fields, TinyMCE off, a failing component, the profile editor untouched | Playwright | `freetext.spec.js`, `freetext_tiny.spec.js`, `freetext_lifecycle.spec.js` |

## Older STACK and real keyboard layouts

- `tests/release/legacy/legacy_smoke.sh` (#107, #71, #176): a Moodle 4.5 site with exactly the STACK
  `version.php` declares as the minimum, STACK 4.15.0 since build 2026122700 (before: 4.12.0). It is the
  profile `legacy` of `tests/playwright/profiles.js` and a cell of `playwright.yml` (Moodle 4.5,
  Chromium, STACK tag v4.15.0), job name "... / legacy STACK"; the other cells follow STACK's master.
  Expectations that depend on STACK's own output come from STACK itself: the equivalence case runs the
  same chain with the editor off for the site first and requires the same PRT summary and grade with
  the editor.
- `tests/release/xkb/run-xkb.sh` with `keyboard-xkb.spec.js` (#106): the German layout under X11,
  keys sent through the X server; the profile `xkb`, run in the Chromium cells of
  `playwright.yml` (Xvfb, `setxkbmap de`, xdotool) with its own report and summary.

## Profiles and the test manifest (PW-5, build 2026121000)

`tests/playwright/profiles.js` names the profiles - `default` (every spec but the ones that need
their own runner), `firefox`, `webkit`, `legacy`, `xkb`, `nvda`, `plugins` - and which specs each runs; the
config takes the specs of the profile in `SME_PROFILE`. `tests/playwright/manifest.json` lists,
per profile, every test by file, describe and title (`node profiles.js --write-manifest`, checked
in CI with `--check-manifest`). Each profile is collected in an environment of its own
(`collectionEnv`: its browser, its X display, the CI site contract), never in the calling job's:
the Firefox job's `SME_BROWSER` once made the default profile lose its Chromium-only cases
(CI-04). A mismatch prints each test with its profile and direction.

`run-summary.js` gives two verdicts and fails on either (CI-05). **Completeness:** a report of this
run (not missing, unreadable or older than `SME_RUN_STARTED`), every spec of the profile with
tests, every test of the profile's manifest present, no unknown test, no test of another profile,
no unaccepted skip, no fixme. **Verdict:** no failed, timed-out or interrupted test, no flaky test
(passed only on a retry) and no error outside a test. When the setup ended a job, the summary says
that no test ran - never that tests passed. `tests/jest/run_summary_profiles.test.js` has a
negative case for each rule. A profile that collects nothing - an XKB run without a display, say -
is therefore red, never empty and green; the XKB run starts only on a site that was built and
seeded.

## Coverage (#123, #132, #178)

Coverage is measured where the tests already run, in the same run, never in a suite of its own
for the upload. Since build 2026121505 (#132) for both languages, with branches, over the whole
own runtime code, with the 1.5 minimum: **95 % statements and lines, 80 % branches, per
language** (#133; 1.4: 85 %, #132; 1.6: 99 %, #134 - not yet), the input methods included. Since build 2026122800 (#178) every functional
domain and the changes of the MathQuill fork have to be **above 90 % in each figure** as well.

### Scope (#132 AK01)

| Language | In the scope | Left out, and why |
|---|---|---|
| PHP | `tests/coverage.php`: `classes/`, `input/*/classes/`, `backup/`, `cli/`, `configure.php`, `db/upgrade.php`, `lib.php`, `settings.php` - every executable runtime file | `version.php`, `db/access.php`, `db/events.php`, `db/hooks.php`, `db/services.php` (declarations: one array or constants, no branch); `lang/` (strings); `tests/`, `tools/`, `.github/` (development code); `thirdparty/` (the vendored MathQuill build, below) |
| JavaScript | every `amd/src/*.js` and `input/*/amd/src/*.js` (53 files, `tests/jest/coverage_scope.test.js` checks the list against the directories), and the lines of the shipped MathQuill bundle that the fork changed (below) | `amd/build/` (generated from `amd/src`, the same code), the upstream lines of `thirdparty/mathquill` (vendor code), `tests/` |

A file of the scope that no test runs counts with nothing covered: PHP - `tools/coverage_report.php`
compiles it under Xdebug in a process of its own (a class file returns before declaring
anything, a script becomes the body of a function nobody calls) and counts its lines and
branches as not covered; JavaScript - `coverage_scope.test.js` registers the Istanbul counters
of every source at zero, so a module no test loads stays in the report at 0 %.

The MathQuill fork (`thirdparty/mathquill`, 0.10.1-sme.9, fork commit f7a7ddce, built files with
their SHA-256 in `thirdparty/readme_moodle.txt`) is shipped as its build. Its own changes - the
matrix environments and the `insertMatrix`/vector API, `matrixAtCursor`/`resizeMatrix`,
`autoOperatorNamesOnlyWholeWord`, the typed space, the soft-keyboard paths (sme.4, sme.6), typed
Unicode (sme.7, `thirdparty/mathquill/patches/mathquill-0002-...patch`), the typed times sign (sme.8, 0003) and
the IME composition (sme.9, 0004) - are measured on the shipped bundle since build 2026121506
(#132 AK01, re-audit of 2026121505):

- `tools/mathquill_fork_lines.py` lists the lines of `thirdparty/mathquill/mathquill.js` that the
  fork added or changed against its upstream base (mathquill/mathquill bb9974ab, built with the
  fork's own `npm ci && make`): 946 lines in 22 ranges, `tests/jest/mathquill_fork_changes.json`,
  with the SHA-256 of both builds (the fork build is byte for byte the shipped file).
- A coverage run with `SME_MQ_COVERAGE=1` (`tests/jest/mq_coverage_setup.js`) instruments the
  bundle where the tests read it, into a counter of its own: the plugin's figures, minimum and lcov
  are not affected, and it is the same single Jest run.
- `tests/jest/mathquill_fork_coverage.js` fails closed (re-audit 2026121506): it instruments the
  bundle itself, the same way as the run (`tests/jest/mq_instrument.js`), and accepts a report file
  only with that instrumentation's hash, schema and maps (spans included) and a counter for every
  statement, function and branch arm (an integer of at least 0 - a counter of 0 is code that did not
  run, a missing one is no report); no files, a file without the bundle, empty or changed maps,
  another bundle, another Istanbul version, an empty scope or an invalid plugin summary end with
  exit 2. The scope is every statement and branch a changed line belongs to: the line holds a
  character of it (not white space) that is not part of a statement, branch or function nested in
  it - so a statement or `if` that starts on an unchanged line counts when the fork changed a part
  of it (bundle lines 5884-5886), and both `if (a)` and `return b` of `if (a) return b;`. Lines are
  counted as Istanbul counts them (re-audit 2026121701): the start line of each statement of the
  scope, covered when one of the scope's statements starting there ran - a comment or a brace the
  fork changed is no line of code; the changed lines the statements own (comments and braces
  included) are kept as a diagnostic (`ownedlines` in `--json`), not gated. The inventory's ranges
  must be pairs of whole line numbers inside the bundle, in order, not overlapping, adding up to its
  line count. The scope's size follows from bundle and inventory (`--print-expected`) and is pinned in
  `tests/jest/mathquill_fork_scope.json` (567 statements, 524 lines, 242 branch arms): a scope that
  differs - a shortened inventory, a changed counting, another bundle - ends with exit 2 until the
  pin is changed on purpose. It reports the
  scope on its own and together with the plugin's JavaScript and checks the sum (the JavaScript
  scope of AK01) against 95/95/80; the fork has no minimum of its own (owner, re-audit
  2026121506). `--json` writes the figures with the comparison, `--raw` the compact raw report
  (each statement and branch of the scope with span, changed lines and counters); in CI both are
  part of the artefact `coverage-js-dev`/`coverage-js-main`. Its own tests:
  `tests/jest/mathquill_fork_gate_132.test.js` (42 cases). `npm run coverage:mathquill` locally; in
  CI the JavaScript jobs of both workflows (step "MathQuill fork changes in the JavaScript scope").

Measured here is what this repository's tests run of the fork's changes. The fork's own Mocha
suite (`test/unit/`, 848 cases on sme.9) tests the same changes in the fork and is not counted
(it runs the fork's TypeScript build of its test page, not the shipped bundle).

### Functional domains (#178)

`tests/coverage-domains.json` names eleven domains of the PHP scope and five of the JavaScript, each file in
exactly one; the fork's changes are a domain of their own. A file without a domain, in two domains or
missing in the measurement ends the check with an error, so nothing can drop out.

- PHP: `tools/coverage_report.php --domains=tests/coverage-domains.json --above=90` - lines, branches, blocks
  and functions of each domain;
- JavaScript and fork: `tests/jest/coverage_domains.js --above=90` - statements, lines, branches and
  functions (the fork's report has no functions).

"Above" is meant literally: 90.00 % is not above 90 %, compared as whole numbers. Both checks run in the
development and the main pipeline, print the absolute counters and keep them as JSON (`coverage-php.json`,
`domains-js.json`) next to the raw data (`coverage-raw.json`, `coverage-cli/`, `coverage-final.json`,
`mathquill-fork-raw.json`). The minimums per language (95/95/80, #133) apply beside them.

**The command line scripts** run as processes of their own (`tests/security/cli_entries_smoke.sh
--coverage=<directory>`): each process writes what Xdebug saw of its script, and the report adds them up. For
the script a process was started with, Xdebug records the top level too, so `cli/` has branches. What the
PHPUnit run includes of these scripts does not count for them.

### Measurement (#132 AK02)

| | PHP | JavaScript |
|---|---|---|
| Tool | Xdebug 3 (coverage mode, `XDEBUG_CC_BRANCH_CHECK`) via `tools/coverage_collect.php`, loaded before PHPUnit (`auto_prepend_file`, only with `SME_COVERAGE_RAW` set); report and checks `tools/coverage_report.php` | Istanbul (babel-plugin-istanbul 8.0.0, Jest 30 with jsdom 26) in `tests/jest/amd_prepare.js`, Jest's globalSetup, read by `tests/jest/amd_loader.js` (`SME_JS_COVERAGE=1`, `npm run coverage`): every source is instrumented under its own path in `amd/src`; the five ES-module sources (`tiny_*.js`) are turned into AMD by Babel 8 (`@babel/core` 8.1.9, `@babel/plugin-transform-modules-amd` 8.1.5 in `tests/jest/amd-transform`, its own lockfile, #147), instrumented before that, on the original code |
| Statements / lines | Xdebug's executable lines. **For PHP both figures are one measurement:** Xdebug has no counter for statements, so `statements` in the Clover file are the executable lines (`tools/coverage_report.php`; PHPUnit's own Clover does the same, and Coveralls counts lines). The 95 % for PHP statements are therefore the 95 % for lines, not a second, independent proof (method of #132) | Istanbul statements and lines |
| Branches | the arms of every decision in functions and methods: each exit of an Xdebug basic block with more than one exit (if/else, `&&` `||` `?:` `??`, each `case`, a loop going on or ending, catch), counted twice: raw, and without the exits past a loop over an array, see below | Istanbul branches (the same notion) |
| Reports | `coverage-plugin.xml` (Clover, repository-relative paths, per file), `coverage-php.json` (per file: lines, branches, blocks, uncovered lines), `coverage-php.txt` | `coverage/coverage-final.json`, `lcov.info` (repository-relative), `cobertura-coverage.xml`, `coverage-summary.json` |
| Minimum (#133) | `--min-lines=95 --min-branches=80` | `coverageThreshold` 95/95/80 in `jest.config.js` for the plugin's modules, and the same figures for modules and fork together (`mathquill_fork_coverage.js`): the common figure is the one that counts |

**The two PHP branch figures (#178, rule of build 2026122900).** Every report gives both, for each file, domain and
in total:

- **raw**: every exit Xdebug describes, without exception;
- **branches**: the same without the exits that no run can take. There is one kind of them. The start of a
  `foreach` has an exit past the whole loop; PHP takes it for an iterator without elements, never for an array -
  an empty array enters the loop's own check, whose two arms count.

Which loops always run over an array is not guessed from the source and does not depend on a run:
`tests/coverage-dispositions.json` lists them one by one with file, function, line text and reason. A loop that is
not listed counts, and as not taken until a test takes the exit; that holds for every loop over an iterator (five
recordsets, two node lists, the navigation nodes) and for every loop somebody adds. The totals are the same for
every run of the same source. An entry that matches no loop, or whose exit a run did take, ends the report
with an error.

At a `catch`, "this exception is another one" leads to the end of the function, where Xdebug records nothing any
more, so it always reports this exit as not taken. It is a way through the program and stays in both figures as
not taken ("unrecordable" in `coverage-php.json`); `untaken_exits_178_test::test_a_defect_is_not_an_empty_answer`
tests such ways by their effect.

The minimum of 80 % holds for both figures, the 90 % per domain for the second one. `tests/security/coverage_report_test.sh`
proves the rule with real runs: every way through a loop, returns, exceptions and iterators, and each kind of wrong
list. Build 2026122800 had left the exit out wherever no run had taken it; an untested iterator was hidden that way.

Not measured as PHP branches: the top level of a file that is included. Xdebug records no branch hits for the
top level of an included file - `settings.php` runs line by line under the admin tree and Xdebug
still reports none of its arms taken - so an included file's top level counts with its lines only. That is
why `configure.php` and the CLI scripts only read their input and call a class
(`configure_controller`, `data_maintenance::repair_report()`), whose branches are measured.
Their lines are measured as well (re-audit 2026121800): `configure_controller_test.php` requests
`configure.php` itself and `cli_entries_test.php` runs both CLI scripts in the PHPUnit process (the
collector measures only that process). The only line not run there is `cli_error()` for an unknown
option of `repair_config.php`, which ends the process; `tests/security/cli_entries_smoke.sh` runs
both scripts as processes on a development site (CI quality job), unknown option included.
PHPUnit's own `--path-coverage` was not used: on this plugin it held 4 GB of memory and had run
27 of 305 tests after 15 minutes (path counts grow exponentially with the branches of a function).

The measured process (Dev CI 49796200257): in CI `coverage_collect.php` is in PHP's configuration,
so every PHP process of the step loads it - also `moodle-plugin-ci`, which starts PHPUnit as a
child process with the same environment and ends after it. Up to build 2026121505 that wrapper
wrote its own data (none of the plugin's files) over the child's when it ended: all 30 files "not
run", 0 %. The collector now measures only the PHPUnit process (the script PHP runs is
`vendor/bin/phpunit`), keeps only the plugin's files, names the process in the data and never
replaces an existing file (a second PHPUnit process ends with exit status 1); the report refuses
data of another process and a run that ran none of the plugin's files (exit 2, not a low figure).
`coverage_report_test.sh` runs the collector itself under a wrapper that starts PHPUnit as its
child (the old collector fails five of its cases), and the whole run was repeated locally through
`moodle-plugin-ci phpunit` with the collector in PHP's configuration, as in CI.

Unrun files and the line count: a scope file no test runs is compiled on its own (above); for
such a file Xdebug reports a few executable lines more or fewer than when the file runs (the
statement of a declaration, the end of a method). The CI run of 2026121505 measured every file in
that way - 2788 lines - and the local run of the same tree, where 27 files ran, 2785. The same
unrun measurement on PHP 8.3 locally gives 2788 lines, file by file the CI figures of PHP 8.2: the
difference is the measurement of unrun files, not the PHP version.

Clover gate and Coveralls before #132 (#132 D01): the gate reported 78.56 % (2143/2728) and
Coveralls 79.03 % (2299/2909) for the same run of build 2026121503. PHPUnit's Clover report has a
`<line type="method">` entry for every method; Coveralls counts those as relevant lines, the gate
counted statements only. `classes/` held 181 methods with a body (2909 - 2728 = 181), of which 156
ran (2299 - 2143). The Clover report of `coverage_report.php` has statement lines only, so
Coveralls now shows the line figure of the report.

### Where it runs

| Branch | Where | Published |
|---|---|---|
| development (push, PR) | PHP: the PHPUnit cell 4.5 / PHP 8.2 / PostgreSQL (`coverage: xdebug`, mod_adaptivequiz, CAS required); JavaScript: the JS/CSS job (`npm run coverage`) | job "Coverage publication (Coveralls)": flags `phpunit-moodle45` and `jest`, one build (parallel uploads, then closed) |
| main (push, PR, by hand) | PHP: the `coverage` job (4.5 / 8.3 / PostgreSQL, mod_adaptivequiz, CAS); JavaScript: the `jest` job | the same in the main workflow |

The upload job is not part of "CI complete" - an outage of Coveralls is no test failure - but
`fail-on-error` makes a failed upload a red job, never a green one. Before the uploads the job
runs `coverage_report.php check-upload` for each report: the flag's own format (`phpunit-moodle45`
takes the PHP Clover report, `jest` the LCOV report), repository-relative paths of the plugin, and
the commit the report was made on (the PHP figures' `sha`, `coverage/commit.txt` of the Jest run)
equal to the published `GITHUB_SHA`. `workflow_checks_test.sh` requires that check before both
uploads in both workflows. `tests/security/coverage_report_test.sh` (101 cases, plus the run's own
data in CI) runs in the coverage cell with Xdebug: complete data, an arm not taken, lines or
branches below the minimum, a scope file never loaded (measured at zero), missing, unparsable
and foreign data, data of another process than PHPUnit, data that names no process, a run that ran
none of the plugin's files, a scope file that does not exist, too many skipped tests, unknown
options and non-numeric thresholds; the collector under a wrapper process, a second PHPUnit
process, a process that is not PHPUnit; for the upload a report of another commit, each report under the other
flag, a flag that is none of the plugin's, an absolute path, a missing or malformed report, a
missing commit file, a report without a recorded commit and no commit to publish. `tools/coverage_gate.php` (Clover floor, #123) and its test stay as they
are; the workflows use `coverage_report.php`.

### Figures of build 2026122900 (28 December 2026)

Local runs on the delivered product code: Moodle 4.5.17, PHP 8.3.6, Xdebug 3.5.3, PostgreSQL 16, mod_adaptivequiz and
CAS; Node 22, Jest 30. "Before" is development 4be4119 (build 2026122800): its own raw data, counted by the rule above.

| PHP domain | Lines | Raw branches before | Raw branches | Branches before | Branches |
|---|---|---|---|---|---|
| Web services | 100.00 % (119/119) | 89.65 % (52/58) | 91.30 % (42/46) | 96.29 % (52/54) | 100.00 % (42/42) |
| Attempts and access | 99.71 % (353/354) | 89.60 % (181/202) | 94.67 % (231/244) | 91.41 % (181/198) | 96.25 % (231/240) |
| Stored configuration | 100.00 % (367/367) | 93.14 % (231/248) | 93.95 % (233/248) | 97.88 % (231/236) | 98.72 % (233/236) |
| Editor definitions and STACK inputs | 99.86 % (723/724) | 89.78 % (290/323) | 91.02 % (294/323) | 96.98 % (290/299) | 98.32 % (294/299) |
| Configuration page and settings | 99.29 % (701/706) | 86.92 % (226/260) | 90.62 % (232/256) | 91.12 % (226/248) | 95.08 % (232/244) |
| Page output and navigation | 99.33 % (450/453) | 86.84 % (264/304) | 90.41 % (264/292) | 91.34 % (264/289) | 95.30 % (264/277) |
| Backup and restore | 100.00 % (78/78) | 91.17 % (31/34) | 91.17 % (31/34) | 93.93 % (31/33) | 93.93 % (31/33) |
| Privacy | 99.13 % (114/115) | 93.18 % (41/44) | 93.18 % (41/44) | 100.00 % (41/41) | 100.00 % (41/41) |
| Upgrade | 100.00 % (53/53) | 86.66 % (26/30) | 86.66 % (26/30) | 100.00 % (26/26) | 100.00 % (26/26) |
| Data repair | 100.00 % (202/202) | 95.76 % (113/118) | 95.76 % (113/118) | 100.00 % (113/113) | 100.00 % (113/113) |
| Command line scripts | 100.00 % (25/25) | 83.33 % (10/12) | 83.33 % (10/12) | 100.00 % (10/10) | 100.00 % (10/10) |
| **PHP together** | 99.65 % (3185/3196) | 89.71 % (1465/1633) | 92.10 % (1517/1647) | 94.69 % (1465/1547) | 97.18 % (1517/1561) |

In "Upgrade" and "Command line scripts" every exit a run can take is taken; the raw figure stays below 90 % because four of
30 and two of twelve exits lie past a loop over an array. Of the 44 exits open in the second figure 17 are the other
exception at a `catch`. The other 28 are second checks of what Moodle or STACK guarantees, one by one with cause and risk
in the evidence of the build.

| JavaScript domain | Statements before | Statements | Branches before | Branches |
|---|---|---|---|---|
| Conversion | 98.09 % (2414/2461) | 98.13 % (2469/2516) | 96.11 % (1807/1880) | 96.26 % (1856/1928) |
| Formula fields | 96.99 % (1808/1864) | 97.26 % (1813/1864) | 91.52 % (1252/1368) | 92.39 % (1264/1368) |
| Toolbar and choosers | 97.62 % (659/675) | 97.62 % (659/675) | 93.39 % (438/469) | 93.39 % (438/469) |
| Free text | 99.38 % (1447/1456) | 99.38 % (1447/1456) | 96.65 % (1010/1045) | 96.65 % (1010/1045) |
| Page start, MathJax and links | 100.00 % (403/403) | 100.00 % (403/403) | 98.03 % (299/305) | 98.03 % (299/305) |
| MathQuill fork (its own changes) | 98.76 % (560/567) | 98.76 % (560/567) | 91.73 % (222/242) | 91.73 % (222/242) |
| **JavaScript together, without the fork** | 98.13 % (6731/6859) | 98.22 % (6793/6916) | 94.84 % (4806/5067) | 95.15 % (4867/5115) |

Blocks, functions and lines of each domain, and the figures per file, are in the reports of the run.

### Earlier figures (CI run 50975066153 on development 51cc8d0, build 2026122200, 22 December 2026)

Raw counters of each build. The column 2026122200 is the CI run 50975066153 on development
51cc8d0, whose content is build 2026122200: the PHPUnit cell 4.5 / PHP 8.2 / PostgreSQL with
Xdebug 3.5.3 (job 157369612628, artefact 17511199609) and the JS/CSS job (job 157369476015,
artefact 17512172892). The local run of build 2026122200 (Moodle 4.5.17, PHP 8.3.6, Xdebug 3.5.3,
21 December 2026) counted PHP lines 94.11 % (2945/3129): it ran before the type fix of
`configure_form::mode_and_origin()`, whose two lines more CI counts; its branches and its
JavaScript figures are the CI's. The columns 2026121801 and 2026122100 are the local runs of those
builds; CI run 50870820093 on 24a1bfc counted the same figures as the column 2026122100. Build
2026122201 changes no code in scope, only a Playwright test and documentation.

| | 2026121801 | 2026122100 (24a1bfc) | 2026122200 (CI, 51cc8d0) |
|---|---|---|---|
| PHP lines (statements) | 93.96 % (2757/2934) | 93.83 % (2787/2970) | 94.12 % (2947/3131) |
| PHP branches | 81.73 % (1222/1495) | 81.73 % (1253/1533) | 81.80 % (1331/1627) |
| PHP `cli/` lines | 95.65 % (22/23) | 95.65 % (22/23) | 95.65 % (22/23), local |
| JavaScript statements | 90.50 % (6180/6828) | 90.54 % (6212/6861) | 90.78 % (6229/6861) |
| JavaScript lines | 90.54 % (6149/6791) | 90.57 % (6180/6823) | 90.81 % (6196/6823) |
| JavaScript branches | 83.17 % (4296/5165) | 83.21 % (4317/5188) | 83.28 % (4321/5188) |
| MathQuill fork changes alone (946 lines of the bundle) | statements 92.06 % (522/567), lines 91.79 % (481/524), branches 66.94 % (162/242) | the same | statements 96.29 % (546/567), lines 96.37 % (505/524), branches 80.99 % (196/242) |
| JavaScript with the fork changes (the AK01 scope) | statements 90.62 % (6702/7395), lines 90.63 % (6630/7315), branches 82.44 % (4458/5407) | statements 90.65 % (6734/7428), lines 90.66 % (6661/7347), branches 82.48 % (4479/5430) | statements 91.20 % (6775/7428), lines 91.20 % (6701/7347), branches 83.18 % (4517/5430) |

Build 2026122200 (re-audit 2026122100, #132 AK04/AK06): the JavaScript denominator is unchanged; the
two TinyMCE modules only Moodle's build had run, `tiny_configuration.js` and `tiny_plugin.js`, are
now tested from `amd/src` (`tests/jest/tiny_configuration_plugin_132.test.js`: the editor's contract
of admitted content, toolbar and options; the plugin's registration once per TinyMCE, the options
and commands it sets up, and its rejection when TinyMCE, the strings or the metadata cannot be
loaded) - 0 % to 100 % each. The fork's branches were read arm by arm, risk first
(`tests/jest/mathquill_fork_input_132.test.js`): what a keyboard writes - Chrome's Ctrl-Shift-U
entry, a bare "Unidentified" keydown against Android's 229, a composition committed once, a
deletion's input event, the `overrideTypedText` and `disableCopyPaste` options -, what a deletion
in a matrix leaves (Delete and Backspace out of an empty first row or column, an empty 1x1 matrix),
and the insertion API the toolbar calls (a selection replaced by the matrix, the environments of
vectors and matrices, the refusal of an unknown environment or an impossible size, resizing where
there is no matrix). Of the 46 arms still not run, 10 are compiler artefacts of the fork's
TypeScript build (`_super !== null && ... || this`, `e === null || e === void 0`), 13 the implicit
`else` of guards, and 23 guards that need a detached or foreign element (`e.target !== textarea`,
`!(textarea instanceof HTMLTextAreaElement)`, `!block`, `!table`, `isTooDeep()`), the textarea's
select while a composition runs, the last row or column that `deleteOutOfCell()` never asks to
delete, the matrix built from parsed blocks, Shift-Spacebar in a matrix, the ideographic space and
an option the plugin does not set (`typingAsteriskWritesTimesSymbol`). The PHP denominator grows by #148 (input mode defaults:
`definitions`, `configure_controller`, `configure_form`, `editor_injector`, `data_maintenance`).

**Public and internal figures.** Coveralls shows one build per push with two flags: `phpunit-moodle45`
(the PHP lines of the PHPUnit cell 4.5 / PHP 8.2 / PostgreSQL, the report's `<line>` entries) and
`jest` (the plugin's JavaScript, `npm run coverage`, without the fork: its lines and its branches).
Its headline counts lines and branches together. Build 83865277 (CI run 50975066153, development
51cc8d0, 22 December 2026, 69 files in two jobs):

| Coveralls build 83865277 | Figure |
|---|---|
| Headline (badge) | 88.92 % = (9143 lines + 4321 branches) / (9954 + 5188) |
| Lines alone | 91.85 % (9143/9954) = PHP 2947/3131 + JavaScript 6196/6823 |
| Branches | 83.28 % (4321/5188), JavaScript only |
| Flag `phpunit-moodle45` | 94.12 % (31 files) |
| Flag `jest` | 87.56 % (38 files, lines and branches) |

The headline is therefore neither the line coverage nor a gate: the gates here are per language and
per kind (85 % statements and lines, 80 % branches, 1.4), and PHP's branches (Xdebug's path
coverage) and the fork's counters are measured and gated in CI, but not published. The fork's
counters are kept as the JS/CSS job's artefact (`mathquill-fork.json`). The figure 91.6 % that this
section gave until build 2026122200 (development 81099ad: 8906/9725 = JS 6149/6791 + PHP 2757/2934)
was the line rate alone, not the headline, which also counts the branches. The Coveralls figure of main shows main's code (RC1, build 2026121800) until
the next merge; the badge and this section are compared again after it.

Build 2026121801 (re-audit 2026121800): the PHP denominator grows by 27 lines of new code
(`stack_inputs::local_return_url()`, `question_bank_cmid()`, `editor_injector::build_slot_insertstars()`)
and the entry points are run in PHPUnit for the first time: `cli/diagnose_legacy_config.php` 0/6 ->
6/6, `cli/repair_config.php` 0/18 -> 16/17 (one `exit(0)` less: `--help` is now the `else` of the
repair; the line not run is `cli_error()` for an unknown option, which ends the process and is
checked by `tests/security/cli_entries_smoke.sh`), `configure.php` 0/7 -> 7/7. Nothing left the
scope. The fork's own figures rise with `tests/jest/mathquill_fork_paths_132.test.js` (critical paths:
the matrix parser's padding and refusal, `text()`, `mathspeak()`, deleting out of a cell, Shift+Enter).
The JavaScript figures are taken with Jest 30 and jsdom 26 (Dependabot, 18 December 2026); on the
same code Jest 29 and Jest 30 count the same except one branch of `stack_bridge.js` (`e.submitter`,
reported by jsdom 26 only). Since build 2026122500 the tests run in jsdom 31
(`tests/jest/jsdom_environment.js`, #164).

The fork's lines are counted differently from build 2026121800 on (re-audit 2026121701): the start
lines of the scope's statements (524), as Istanbul counts lines, instead of every changed line a
statement owns (778, comments and braces included). On the same raw counters of this build the old
counting gives 654/778 = 84.06 % for the fork and 6796/7561 = 89.88 % with the plugin's lines; the
new one 435/524 = 83.01 % and 6577/7307 = 90.00 %. On the raw counters of build 2026121700:
435/524 = 83.01 % and 6537/7273 = 89.88 % (new) against 654/778 and 6756/7527 (old). Statements and
branches are counted as before (ownership scope).

For build 2026121506 the PHP figure was the same through `moodle-plugin-ci phpunit` with the
collector in PHP's configuration, as in CI (2700/2907, 1200/1471; the data names `vendor/bin/phpunit`
as the measured process). Per file: `coverage-php.json`/`coverage-php.txt` and
`coverage-summary.json` of the run.

The fork's changes on their own were below 85/80 up to build 2026121800 (82.71/83.01/53.71 %); in
build 2026121801 92.06/91.79/66.94 %; from build 2026122200 on 96.29/96.37/80.99 %, above the
minimum in every kind without a minimum of their own. The arms left are named above; the fork's
Mocha suite tests them in the fork. Counted together with the plugin's JavaScript - the
scope AK01 names - the minimum holds. The fork has no minimum of its own; it stays in the common
denominator (owner, re-audit 2026121506).

Critical paths of the 2026121505 report (re-audit), and where they stand (line numbers of that build):

| Path | Status |
|---|---|
| `configure_controller`: input methods inherited from the quiz (up to 1.4 the student switch) | tested, positive and negative (`critical_paths_132_test`, `input_methods_test`) |
| `configure_controller`: an absent form field keeps the stored size and free-text editor | tested (`configure_controller_test::test_fields_that_were_not_sent_keep_their_value`): Moodle's form gives the stored value for a field that was not sent, so the page's own branch for a missing property is not taken |
| `configure_controller`: somebody else is saving (#178 AK04) | tested: `configure_controller_test::test_a_conflict_while_saving_is_shown_and_changes_nothing`, in the browser `save-conflict.spec.js` with a lock another process holds |
| `configure_controller`: `configure_capability()` null (85) | gone (#178): one table names the modules and their capabilities; any other module is refused (tested in `configure_controller_test::test_refuses_other_modules`) |
| `configure_controller`: quiz-level `_enabled` read again (257, 298) | not reachable: `$config` already holds the quiz layer (`config_manager::get_config()` merges it), so the stored-value branch above always decides first; counted, kept |
| `configure_controller`: question preview fails (192-196) | tested: a question whose STACK options are gone; the form is shown without the preview (`untaken_exits_178_test`) |
| `quiz_helper`: unreadable `quiz_slots`, the `questionbankentryid` column (154-157, 182-186, 211-241, 435-492) | the code for the column of Moodle before 4.0 is gone (#178); the failure paths are tested with a database that refuses the read (`unreadable_data_178_test`) |
| `config_manager`: the `questionid` layers (338-345, 481-508) | tested on a table with that column (`older_table_178_test`) |
| `config_manager::collapse_scope()` surplus rows (702-712) | tested on a table without the unique index (`older_table_178_test`) |
| `external/get_config.php` return description (130-138) | tested: the real result through core_external's own return check, and a refused outsider |
| `external/get_subscripts.php` (120, 139) | 120, no attempt table: tested with a database that lacks it (`untaken_exits_178_test`); 139: gone |
| `privacy/provider.php` (126) | the SQL text of `get_users_in_context()`; the method runs in `privacy_provider_test` (users found), Xdebug attributes the statement to the line of its interpolation - an artefact of the line count, not an untested path |
| restore: a second row for one scope (106-110), no restored rows (126) | 126 tested (`critical_paths_132_test`); 106-110 need a backup with two rows for one scope, which the unique index prevents since 2026100801 |

A test that starts, answers or shows a STACK question uses the CAS of config.php through the trait
`tests/classes/real_cas.php`; without it STACK starts an image that Moodle has deleted (#179). `real_cas_test` fails for a class
that forgets it.

Code that no supported Moodle reaches was removed for #178; what is still not run is counted, not excluded.

## Static analysis (#121, #122)

PHPStan, Psalm (types and taint) and Semgrep run in both workflows; `docs/SAST.md`.

## Timings

Each Behat run appends one JSON line per scenario to `$SME_BEHAT_TIMINGS`;
`.github/behat-timings.py` turns them into JSON, CSV and a Markdown table for the job summary and
the artefact `behat-timings-<moodle>-<php>-<db>`. The baseline before #96 and the local numbers
after it are in `docs/TEST-MIGRATION.md`.

## Release formalities are not tests (#99)

`CI complete` depends directly on the functional jobs. There is no job for a maturity
declaration, a sign-off or a release guard: those are the maintainer's decisions and are recorded
in `docs/RESIDUAL-RISKS.md`. Everything that tests something stays fail-closed - a failing,
cancelled or skipped job keeps `CI complete` red, which `.github/ci-complete.sh --self-test`
checks on every run.

## Pre-merge path (#96, #99)

The candidate on `development` gets the full main pipeline before it is merged, without a
default-branch change and without a new gate: `moodle-plugin-ci-main.yml` runs on
`pull_request` to `main`, so a pull request `development -> main` (left open, not merged) runs
the complete Moodle x PHP x DB matrix, the upgrade from the release moodle.org serves, the
concurrent writes, the coverage floor, SAST and Semgrep on the candidate's SHA. The same jobs can be
started by hand with "Use workflow from: development" (`workflow_dispatch`). After the merge the
same pipeline runs on `main` again.

Locally, on build 2026120801, the upgrade job and the concurrency job ran on both sites against
the release archive itself (`/home/claude/env/release-local.sh`, evidence `108-release-m45`,
`108-release-m53`): a fresh install from the archive, and the install of the
previous release from moodle.org (1.3.0, build 2026100800), `tests/upgrade/seed_before.php`,
in-place upgrade to the archive, `check_database_schema.php`, `verify_after.php` 23/23, the read-only diagnosis
with a zero report and an unchanged table checksum, the unlocked control run (the unique index
refuses the second rows) and three locked runs with one row per scope.

`tests/upgrade/seed_before.php` and `verify_after.php` now read which release the site came from:
the leftovers of a deleted quiz and a row of a course module that never existed can only come from
a release before 2026100800 (no delete observer, no orphan cleanup). The release moodle.org serves
as 1.3.0 is build 2026100800, so on it those two cases are checked the other way round (the old
release already removed the rows) instead of failing for a state no such site can have.

## PHPUnit deprecations by origin (#96)

| Where | What | Origin | Action |
|---|---|---|---|
| Moodle 5.3 (PHPUnit 11), every test class of this plugin | "Metadata found in doc-comment ... Metadata in doc-comments is deprecated" (one per class) | this plugin's `@covers`/`@coversNothing` docblocks, the form Moodle core uses on 4.5 | kept: attributes (`#[CoversClass]`) are not available with PHPUnit 9.6 on Moodle 4.5; to change when 4.5 support ends |
| Moodle 5.3, `tests/upgrade/verify_after.php` (CLI, not PHPUnit) | `course_delete_module` deprecated since 5.2 | the harness calls the core function both versions have | kept: the replacement does not exist on 4.5; a notice, not a failure |
| Moodle 4.5/5.3, the seed (CLI) | STACK `installhelper` notices (`maximalibraries`), "Not sending email" | STACK and core on a test site | outside the plugin |

No deprecation comes from the plugin's runtime code.

## Mapping of the open #96 points (build 2026120801)

| #96 point | Where it is now |
|---|---|
| all 16 group contracts kept; every mathematically relevant button directly covered | `tests/fixtures/math_contracts.json` (150 contracts), `tests/unit/cas_contract_test.php` (real STACK parser and Maxima), `tests/jest/math_contracts.test.js`, `button_contract.test.js` (`test_every_visible_button_has_a_contract`) |
| access matrix fully in PHPUnit, browser only integration and visibility | `tests/unit/configure_access_test.php`, `configure_capability_test.php`; browser: `permissions.spec.js`, `configure-access.spec.js`, `configure-links.spec.js` (link visible to whom, click target) |
| every former Behat contract has a Playwright test | `docs/TEST-MIGRATION.md`, 92-row mapping with its audit |
| hidden STACK input checked after each relevant step | `visible-value.spec.js`, `capture-flush.spec.js` (before/after flush/request), `interop.spec.js` (`expectContract`: field, request, stored step, reload), `freetext*.spec.js` (textarea value after every edit) |
| server-side compatibility stays in the PHPUnit/CI matrix | dev and main PHPUnit matrix (Moodle 4.5 - 5.3, PHP 8.2 - 8.4, pgsql and mariadb), unchanged |
| release evidence knows the browser variants | `playwright.yml`: Chromium with every suite and Firefox with the cross-browser suites, Moodle 4.5 and 5.3 (R6); `release-evidence.yml` collects the measured items |
| AdaptiveQuiz paths without a browser where possible | `backup_restore_adaptivequiz_test.php`, `configure_capability_test.php` with `SME_REQUIRE_ADAPTIVEQUIZ=1` on the 4.5 cell and the 5.3 pgsql cell (mod_adaptivequiz 2.6, question bank model; #111) |
| no silent coverage loss | coverage minimum 95/95/80 (until 1.4: 85/85/80) per language over the whole runtime scope (#132, above); PHPUnit, Jest and Playwright counts in the evidence of each build |
| upgrade and concurrency gates unchanged in strength | main CI jobs unchanged; locally run on build 2026120801 against the release archive (above) |

The prohibitions of #96 (deleting tests, `@skip`/`@wip`, weakened assertions, removed production
checks, DOM mocks instead of browser behaviour, string tests instead of STACK/CAS contracts, a
smaller matrix) are rules, not tasks; none of them was done. Where a scenario needs something a
site may not have (an optional plugin, NVDA), it skips with the reason, and `SME_STRICT_FIXTURES=1`
(CI) makes a missing fixture a failure.

## Input methods (1.5)

| What | Test |
|---|---|
| An input method has the host and nothing else: no MathQuill, no STACK input, no converter, no keys of the page | `tests/jest/input_method_contract_150.test.js`, read from the sources |
| The same formula gives STACK the same value with the toolbar, the Flick keys and the keyboard, in all five variable modes; every symbol of `classes/definitions.php` has a Flick place | `tests/jest/same_value_150.test.js` |
| Site, quiz and question: every combination of three lists; the student's choice; a method that is not installed | `tests/unit/input_methods_test.php`, `tests/jest/input_methods_150.test.js` |
| What is selected goes into the symbol; variables; matrices of a size; rows | `editor_commands_150`, `selection_150`, `input_method_fields_150` |
| Undo and redo give STACK the same values, held states and the automatic index included; the history outlives a change of the method | `editor_history_150`, `input_method_fields_150` |
| A method that fails at any moment; a proposed formula (for 1.6), with a method that exists in the test only | `editor_session_150` |
| Finger, places in the window, arrangements, controller | `flick_150`, `untaken_exits_178.test.js`, `tests/playwright/flick.spec.js` (Chromium with touch events, WebKit as an iPhone, Firefox with the mouse, a stand-in for the controller) |
| The controller through the browser's own Gamepad API: invisible until used, analogue ways, the plug, two at once, unknown ones, every button of three models | `tests/playwright/controller.spec.js` (Firefox with its test service, Moodle 4.5 and 5.3) |
| What was recorded on a device gives the same values here | `tests/device/record.js`, `tests/playwright/recording.spec.js` (every file in `tests/device/recordings`) |
| An answer on its whole way - STACK's input, request, stored step, reload, grade - with the Flick keys and with a controller; choice, focus, selection, ABC, plugin overview | `tests/playwright/flick-answer.spec.js` (Moodle 4.5 and 5.3, Chromium, Firefox and WebKit) |
| Upgrade from 1.3 and 1.4 settings, restore of older backups | `upgrade_150_test.php`, `config_schema_153_test.php`, `tests/upgrade/verify_after.php` |

Not covered by a workflow: real phones, a tablet and a real controller (`MANUAL-ACCEPTANCE.md`, section 2b).

### The requirements of 1.5 and their tests

P and Q are the numbers of the specification. "Device" is `MANUAL-ACCEPTANCE.md`, section 2b.

| No. | Requirement, short | Tests |
|---|---|---|
| P1 | Two subplugins, each switched off alone in the plugin overview | `input_methods_test::test_the_methods_are_plugins`; `flick-answer.spec.js` "Moodle's plugin overview" (the administrator's way: link, box, save, overview, attempt) |
| P2 | A method only sends commands | `input_method_contract_150` |
| P3 | Choice at the field; what is unfinished stays | `input_method_fields_150` "the choice at a field", "back and forth ..."; `flick.spec.js` "the choice works at this field at once" |
| P4 | What site, quiz and question allow together | `input_methods_test::test_every_combination`, `configure_access_test`, `config_schema_153_test`; `input_method_fields_150` "without a method ..." |
| P5 | The choice is kept in the browser | `input_methods_150` "the start", "a browser without storage"; `flick.spec.js` "the choice works ... from the next page on" |
| P6 | Upgrade | `upgrade_150_test`, `upgrade_step_test`, `tests/upgrade/verify_after.php` |
| P7 | A method that fails | `editor_session_150` "a method that fails"; `flick.spec.js` "a method that cannot be loaded" |
| P8 | Undo and redo give STACK the same values | `editor_history_150`, `input_method_fields_150` "undo and the choice" (digits at the end, held states, automatic index, rows) |
| P9 | The history survives the choice, not the reload | `flick-answer.spec.js` "the history survives choosing another method" |
| P10 | Selecting with a finger and the mouse | `selection_150`; `flick-answer.spec.js` "a finger selects", "the mouse selects"; device |
| P11 | Buttons take in what is selected | `editor_commands_150` "something selected" (every template) |
| P12 | Commands for lines | `input_method_fields_150` "lines", "an equation system in one input"; `flick.spec.js` "several lines and equations" |
| P13 | Tap, eight directions, abort, hold | `flick_150` "the finger", "on the page" (18 and 150 pixels are inside, in every direction) |
| P14 | Every symbol has a place | `same_value_150` "every symbol a question can offer is on the Flick keys"; `flick_150` "the layout" |
| P15 | Variables per level; suggestions for authors only | `variables_test`; `flick_150` "variables: on their key" |
| P16 | Arrangements | `flick_150` "three arrangements"; `flick.spec.js` five window sizes, every key and page, axe |
| P17 | "ABC" and back | `flick_150` "the keyboard of the device and back"; `flick-answer.spec.js` "ABC and back"; device |
| P18 | Controller | `flick_150` "a controller"; `flick.spec.js` "a controller writes while the field has the focus"; `flick-answer.spec.js` "a controller: the same value on the whole way"; device |
| P19 | A proposed formula (interface for 1.6) | `editor_session_150` "a proposed formula"; `input_method_fields_150` "a proposal ..." |
| Q1 | The same value with every method | `same_value_150` (five variable modes), `editor_commands_150` "a name with more than one index" |
| Q2 | An upgrade changes nothing at first | as P6 |
| Q3 | A failure keeps the answer | as P7 |
| Q4 | Everything without a flick | `flick_150` "with the keyboard", "names for a screen reader"; `flick.spec.js` "without a finger", axe |
| Q5 | No answer leaves the site; the choice stays in the browser | `input_method_contract_150` "where data goes": one web service of the own site, asked with usage and slots, never with an answer. The choice: `localStorage`, `input_methods_150`. Privacy API: `privacy_provider_test`, null providers of the methods in `input_methods_test` |
| Q6 | Moodle 4.5 to 5.3, STACK from 2026111800 | the matrix of `moodle-plugin-ci-dev.yml` and `playwright.yml` |
| Q7 | Coverage | "Coverage" above |
| Q8 | One ZIP | `.github/check-components.sh`, `tests/release/smoke.php`, `docs_package_smoke_125` |
