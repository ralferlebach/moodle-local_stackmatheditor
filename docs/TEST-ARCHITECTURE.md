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

- `tests/release/legacy/legacy_smoke.sh` (#107, #71): a Moodle 4.5 site with STACK 4.12.0, which has
  no free-text input. The seed imports what that STACK can read; the classic-input suites run
  strictly. It is the profile `legacy` of `tests/playwright/profiles.js` and a cell of
  `playwright.yml` (Moodle 4.5, Chromium, STACK v4.12.0). Expectations that depend on STACK's
  own output come from STACK itself: the equivalence case runs the same chain with the editor off
  for the site first and requires the same PRT summary and grade with the editor (build
  2026121000; 4.12 names no answer test in the summary, 4.13 and later write `ATEquivFirst:`).
- `tests/release/xkb/run-xkb.sh` with `keyboard-xkb.spec.js` (#106): the German layout under X11,
  keys sent through the X server; the profile `xkb`, run in the Chromium cells of
  `playwright.yml` (Xvfb, `setxkbmap de`, xdotool) with its own report and summary.

## Profiles and the test manifest (PW-5, build 2026121000)

`tests/playwright/profiles.js` names the profiles - `default` (every spec but the ones that need
their own runner), `firefox`, `legacy`, `xkb`, `nvda`, `plugins` - and which specs each runs; the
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

## Coverage (#123)

PHPUnit coverage is measured where PHPUnit already runs, never in a suite of its own for the
upload:

| Branch | Where | Floor | Published |
|---|---|---|---|
| development (push, PR) | the PHPUnit cell 4.5 / PHP 8.2 / PostgreSQL (`coverage: pcov`) | 40 % | job "Coverage publication (Coveralls)" |
| main (push, PR) | the `coverage` job (4.5 / 8.3 / PostgreSQL, CAS required) | 40 % | same job in the main workflow |

`tools/coverage_gate.php coverage.xml 40 coverage-plugin.xml` validates the Clover report
(root, project, statement counters - a malformed or empty report fails), counts this plugin's
files only (not Moodle, STACK or `tests/`), fails below the floor and writes the plugin part as
`coverage-plugin.xml` with repository-relative paths. That file is what goes to Coveralls
(`coverallsapp/github-action` v2.3.8 by SHA, Clover, flag `phpunit-moodle45`, one report per
workflow, so no parallel merge). The upload job is not part of "CI complete" - an outage of
Coveralls is no test failure - but `fail-on-error` makes a failed upload a red job, never a green
one. Badge: README, `main` branch. Local candidate run of build 2026120801 (Moodle 4.5.17, pcov): 73.12 %
(1812/2478 statements in 21 files; CI run 48266155421: the same). `tests/security/coverage_gate_test.sh` (16 cases) covers the
gate: above/below the floor, missing, unparsable and non-Clover reports, no plugin files, missing
counters, missing floor.

The repository is active on coveralls.io: the upload of dev CI run 48266155421 succeeded
(Coveralls job 193018159, 73.12 % as in the local run). The workflows need no secret beyond the
run's `GITHUB_TOKEN`.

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
| no silent coverage loss | coverage floor `tools/coverage_gate.php` (#123); Jest 43 suites / 4135 tests; PHPUnit and Playwright counts in the evidence of each build |
| upgrade and concurrency gates unchanged in strength | main CI jobs unchanged; locally run on build 2026120801 against the release archive (above) |

The prohibitions of #96 (deleting tests, `@skip`/`@wip`, weakened assertions, removed production
checks, DOM mocks instead of browser behaviour, string tests instead of STACK/CAS contracts, a
smaller matrix) are rules, not tasks; none of them was done. Where a scenario needs something a
site may not have (an optional plugin, NVDA), it skips with the reason, and `SME_STRICT_FIXTURES=1`
(CI) makes a missing fixture a failure.
