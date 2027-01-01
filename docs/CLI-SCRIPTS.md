# Command line scripts - inventory and web guard (#110)

Every PHP file of the plugin that is started on its own, rather than included by Moodle, is listed
here. Each must refuse a web request before it reads an argument, includes a file, touches a file
or the database. `tests/security/cli_guard_smoke.sh` checks the whole list; CI runs it in the job
"Quality" (step "CLI scripts refuse web requests"). Keep the two lists in sync.

## Plugin guard - the script decides which config.php, or loads none

These scripts start with `if (PHP_SAPI !== 'cli') { http_response_code(403); exit(1); }`, before
`define('CLI_SCRIPT', true)`. A web request gets status 403 and an empty body.

| Script | Why Moodle's own check is not enough | In the release archive |
|---|---|---|
| `tools/coverage_collect.php` | does not load Moodle; loaded by PHP before PHPUnit (`auto_prepend_file`), acts only with `SME_COVERAGE_RAW` set and only in the PHPUnit process (`vendor/bin/phpunit`), never over existing data (#132) | no (`export-ignore`) |
| `tools/coverage_gate.php` | does not load Moodle | no (`export-ignore`) |
| `tools/coverage_report.php` | does not load Moodle; reads the collector's data and the scope from `tests/coverage.php`, compiles unrun scope files under Xdebug in a separate process; `check-upload` reads one report and one commit file before the Coveralls upload (#132) | no (`export-ignore`) |
| `tools/fix_phpdoc.php` | does not load Moodle; rewrites PHP files under a directory from argv | no |
| `tools/mustache_check.php` | does not load Moodle; reads a directory from argv | no |
| `tests/release/smoke.php` | config.php path from argv | no |
| `tests/concurrency/concurrent_save.php` | config.php path from argv; starts writers. Loads `payload.php` beside it, which only defines a function | no |
| `tests/upgrade/seed_before.php` | config.php path from argv; writes a state file | no |
| `tests/upgrade/verify_after.php` | config.php path from argv | no |
| `.github/setup-stack-cas.php` | config.php from the working directory | no |
| `.github/stack-behat-init.php` | config.php from the working directory | no |
| `.github/sast/psalm-loaders.php` | includes psalm-bootstrap.php, which loads Moodle's libraries from `MOODLE_DIR` of the environment (#121 diagnostics) | no |
| `tests/playwright/seed-env.php` | reads the seed's JSON hand-over file from argv; loads no Moodle code (CI-03) | no |

## Moodle's guard - fixed `require` of the site's config.php

These scripts do nothing before `require(__DIR__ . '/../../../config.php')` (or the matching depth;
the two `cli/` scripts use `require_once`, so that `tests/unit/cli_entries_test.php` can run them
inside the PHPUnit process - on the command line it is the same).
Moodle refuses a web request inside `lib/setup.php` ("Command line scripts can not be executed
from the web interface") before the plugin's code runs. A second guard would not add anything; the
smoke test proves the refusal against a development site and that the database is unchanged.

| Script | In the release archive |
|---|---|
| `cli/diagnose_legacy_config.php` | yes |
| `cli/repair_config.php` | yes |
| `tests/playwright/seed.php` | no |
| `tests/playwright/seed_adaptivequiz.php` | no |
| `tests/playwright/env-report.php` | no |
| `tests/playwright/attempt-state.php` | no |
| `tests/playwright/adaptive-right.php` | no |
| `tests/playwright/editor-switch.php` | no |
| `tests/playwright/hold-lock.php` | no |
| `tests/playwright/inputmode-default.php` | no |
| `tests/playwright/frozen-config.php` | no |
| `tests/playwright/plugins/seed-plugins.php` | no |
| `tests/playwright/plugins/ggb-state.php` | no |
| `tests/jest/export_buttons.php` | no |
| `tests/jest/export_definitions.php` | no |

## What the two shipped scripts are tested with

`cli/diagnose_legacy_config.php` and `cli/repair_config.php` are maintenance functions of the
release. Their report and repair are `data_maintenance::legacy_diagnosis()` and
`data_maintenance::repair_report()` (`tests/unit/legacy_diagnosis_test.php`,
`tests/unit/repair_report_test.php`). The scripts themselves run in two places (#132, re-audit
2026121800):

- `tests/unit/cli_entries_test.php` includes each script in the PHPUnit process, with real options
  and rows: the report, the dry run that changes nothing (with and without `--orphans`), the
  repair with `--orphans --execute`, the help. These are the lines the PHP coverage counts for
  `cli/`. Only `cli_error()` for an unknown option is not run there: it ends the process.
- `tests/security/cli_entries_smoke.sh --web=<site>` runs them as processes on an installed
  development site (CI: the step "CLI scripts on a clean installation" of the quality job): exit
  status 0, no PHP error, help with `--help` and `-h`, an unknown option with exit status 2 and no
  report, and one orphaned row it inserts itself - left by the dry run and by `--duplicates
  --execute`, deleted by `--orphans --execute`. It writes to the site's table: never against a
  production site.

## Not standalone

`configure.php` is a web page with login and capability checks; `tests/unit/configure_controller_test.php`
requests it through the file itself as well (its typed parameters, a foreign return URL, no cmid,
a student, a foreign question). `lib.php`, `settings.php`,
`version.php`, `tests/coverage.php` and everything under `classes/`, `db/`, `lang/`, `backup/`
are included by Moodle and start with `defined('MOODLE_INTERNAL') || die()` or a namespace.

## Archive and checkout

`.gitattributes` keeps `tools/`, `.github/` and the test harnesses out of the release archive. A
site installed from a git checkout has them; for that case the guards above are what protects
them. Do not run `cli_guard_smoke.sh --moodle=...` against a production site.
