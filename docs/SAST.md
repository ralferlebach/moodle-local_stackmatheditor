# Static analysis (SAST): PHPStan, Psalm, Semgrep, CodeQL

Issues #121 (PHPStan/Psalm with the Moodle taint model) and #122 (Semgrep with Moodle SQL,
Mustache and DOM-XSS rules), since build 2026122800 also #179 (CodeQL). They add to the existing CI; they replace no part of the test
matrix (#96) and are no release formality (#99). All tools run in CI only: nothing here is a
runtime dependency, and none of the files is part of the release archive (`.github`,
`.semgrepignore` and `tests/security` are `export-ignore`).

## Where they run

| Workflow | Job | What |
|---|---|---|
| `moodle-plugin-ci-dev.yml` (push/PR to development) | `SAST / MOODLE_405_STABLE`, `SAST / MOODLE_503_STABLE` | PHPStan level 8, Psalm errorLevel 2, Psalm taint analysis, taint fixtures, negative tests |
| same | `Semgrep` | rule tests, full scan, vendor inventory, negative tests |
| `moodle-plugin-ci-main.yml` (push/PR to main) | the same three jobs, and `Static rules`, which is green only when all three are | the same |
| `codeql.yml` (push/PR to development and main, weekly) | `CodeQL Analyze (<language>, <event>)`, `CodeQL` | CodeQL for the workflows, JavaScript and Python, see below |

Both workflows' `CI complete` needs `sast` and `semgrep`: a red analysis is a red build. No step
has `continue-on-error` except the report upload; every report is uploaded with `if: always()`,
also when the analysis failed. The existing PHP/database/browser matrix is unchanged.

## PHPStan and Psalm (#121)

### Tools

`.github/sast/composer.json` and `composer.lock` (platform PHP 8.3.0), installed with
`composer install` from the lock file in the job:

| Tool | Version | Why this version |
|---|---|---|
| phpstan/phpstan | 2.4.0 | current 2.x |
| micaherne/phpstan-moodle | 1.1.0 | Moodle's component class loader, standard libraries and class aliases, without a database; supports the 5.x `public/` layout |
| vimeo/psalm | 5.26.1 | Psalm 6 and 7 need PHP >= 8.3.16; 5.26 runs on the 8.3 of every runner |

**Class loaders (CI run 48266155421).** `psalm-bootstrap.php` loads Moodle's standard libraries,
and with them Moodle's composer autoloader, which registers itself in front of every loader
already there. Moodle's `vendor/` holds nikic/php-parser 5 (for PHPUnit); Psalm 5.26 is built on
php-parser 4 (4.19.5 in the lock file). So Psalm got Moodle's parser classes and crashed
(`Emulative::__construct(): Argument #1 ($phpVersion) must be of type ?PhpParser\PhpVersion,
array given`, file `moodle/vendor/nikic/php-parser/...`). Since build 2026120802 the bootstrap
puts the tools' loader back in front once Moodle is loaded; Moodle's own classes are not in the
tools' vendor and still come from Moodle. The CI step "SAST tool versions and class loaders" runs
`.github/sast/tool-versions.sh`: one `composer show` per package (vimeo/psalm, nikic/php-parser,
phpstan/phpstan, micaherne/phpstan-moodle), each with its whole output and `## exit N` in
`sast-tool-versions.log` - in 2026120802 one call with several package names failed, because
`composer show` takes one package - and then, independently, `psalm-loaders.php`: every composer
loader in order, its php-parser version, and the file the parser class is really loaded from
(exit 1 if it is not the tools' own). The step's exit code is the highest of all calls.

Findings are reported where they are counted: `psalm-filter.py` writes the plugin's findings as
`::error` annotations with file and line, and the findings in included Moodle code (not counted)
as one `::notice` with their number per file, so the run page no longer shows red annotations for
code that is not the plugin's. The harness (`tests/security/sast_checks_test.sh`) reports the
Composer-only cases as BLOCKED (exit 3), not as passed, when the toolchain is the PHAR one.

**Local runs are not the CI's composer setup.** In the development container `composer install`
cannot download the dists (`codeload.github.com` is refused by its network proxy), so the tools
run as phars of the same versions, which carry their own, prefixed dependencies and cannot show a
loader collision. The order itself was checked locally with a composer class loader over a copy
of php-parser against Moodle 4.5.17 and 5.3.2: before the change the parser class came from
Moodle's vendor (exit 1), after it from the tools' vendor (exit 0). The CI result of the composer
setup is the proof that counts.

Local evidence run (Psalm and PHPStan as phars of the same versions): Moodle 4.5.17
(9bf85a81cca25af2547355ad8950c40118567833) and Moodle 5.3.2
(07e0b772dd712500fb508b6c0515da33f323b1f6), STACK 4.15.0
(81283e6a2590a00133042b6b39bd3e470f63d1a2) on both. CI installs the branches
MOODLE_405_STABLE / MOODLE_503_STABLE and STACK `$STACK_BRANCH` with moodle-plugin-ci
(`--no-init`: the analysis reads code, no test site is initialised).

### What is analysed

* **Analysis target:** the plugin's shipped PHP - `classes/`, `backup/`, `cli/`, `db/` and the
  `*.php` files of the plugin root.
* **Type references, not analysed:** Moodle core and STACK. PHPStan scans them through
  phpstan-moodle; Psalm loads them through `psalm-bootstrap.php` (the same bridge), reads the class
  directories as `extraFiles` and Moodle's function libraries (`lib/*lib.php`, `lib/xmldb/*`,
  `mod/quiz/locallib.php`) as stubs (Psalm takes global functions only from stubs or included
  files). `psalm-aliases.php` generates the class-alias stub (179 aliases on 4.5, 338 on 5.3).
* Psalm also analyses the Moodle files the plugin `require`s (`config.php`, `lib/setup.php`,
  ...). Those are Moodle's code: `psalm-filter.py` reports them as a count and gives the verdict
  on the plugin's own findings only.
* **Not analysed, with reason:** `tests/`, `tools/`, `.github/` (development code with its own
  gates), `thirdparty/`, `amd/`, `docs/` (not PHP of the plugin). PHPStan excludes STACK's
  standalone `api/` emulation and Composer packages' `tests/` from scanning: they re-declare
  Moodle's `get_string()` / `s()` and would shadow the real ones.

### Levels and the verdict

* PHPStan level 8 (`.github/sast/phpstan.neon`), `reportUnmatchedIgnoredErrors: true`.
* Psalm `errorLevel="2"` (`run-psalm.sh` writes the configuration for the given paths), then a
  separate `--taint-analysis` run.
* `run-psalm.sh` exit codes: 0 no finding in the plugin, 1 a finding, 2 Psalm crashed, the
  configuration is invalid, the plugin or Moodle is missing, or the report is missing/empty.

### The Moodle taint model (`stubs/moodle-taint.phpstub`)

| Kind | Moodle API | Note |
|---|---|---|
| source `input` | `optional_param`, `required_param`, `optional_param_array`, `required_param_array` | whatever the `PARAM_` type: cleaning is not escaping |
| source `input` | `external_api::validate_parameters()` | web-service parameters |
| source `input` | `$DB->get_record`, `get_records`, `get_field`, `get_records_menu`, `get_record(s)_sql`, `get_field(set)_sql`, `get_records_sql_menu`, `get_record(s)_select`, `get_recordset_*`, `get_fieldset_select` | stored data is user content (stored XSS, second-order SQL) |
| sink `sql` | the SQL text of `get_*_sql`, `count_records_sql`, `record_exists_sql`, `execute`, and the WHERE fragment of every `*_select` method | the parameter array is never a sink: placeholders (`:name`, `?`) and `get_in_or_equal()` are safe |
| sink `html` | `html_writer::tag`, `div`, `span`, `link` content; `echo` (Psalm built-in) | |
| escape `html` + `has_quotes` | `s()` | safe in text and quoted attributes |
| escape `html` only | `format_string()`, `format_text()` | safe in element text, not in an attribute (they escape no quotes) and not in SQL |
| flow, no escape | `clean_param()`, `shorten_text()` | `PARAM_RAW`/`PARAM_TEXT` change nothing a sink cares about |

`stubs/optional-modules.phpstub` declares the three functions of `mod_adaptivequiz` the plugin calls where that
module is installed (#182); the static jobs run without it, PHPStan reads the same file (`scanFiles`).
`stubs/moodle-signatures.phpstub` corrects three Moodle signatures Psalm would otherwise misread:
`get_coursemodule_from_id()` and `context_module::instance()` never return false with
`MUST_EXIST`, and `xmldb_index`'s type parameter is the boolean `XMLDB_INDEX_UNIQUE`.

### Fixtures (`.github/sast/fixtures`, #121 D02)

Each fixture names its expected result (`// @expect TaintedSql|TaintedHtml|none`);
`run-psalm.sh fixtures` fails when an unsafe fixture is not reported or a safe one is.

| Unsafe (must be reported) | Safe counterpart (must not) |
|---|---|
| `unsafe_sql.php` request value concatenated into SQL | `safe_sql.php` named placeholder + `get_in_or_equal()` |
| `unsafe_sql_select.php` request value as `*_select` WHERE | |
| `unsafe_external_sql.php` web-service parameter in ORDER BY | `safe_external_sql.php` positional placeholder |
| `unsafe_html.php` request value echoed | `safe_html.php` `s()` / `format_string()` in `html_writer` |
| `unsafe_html_writer.php` request value as `html_writer::div` content | |
| `unsafe_stored_html.php` stored name echoed raw | `safe_stored_html.php` `format_string()` in `html_writer::tag` |
| `unsafe_param_clean.php` `clean_param(PARAM_RAW)` echoed | |
| `unsafe_format_string_sql.php` `format_string()` output in SQL | |

The fixtures are test data: `.github` is export-ignore, and `.moodle-plugin-ci.yml` excludes them
from the code checker.

### Exceptions

PHPStan: `.github/sast/phpstan-exceptions.neon` - each entry names the message, the file and
the count, with the reason above it. Psalm: `.github/sast/psalm-exceptions.xml.inc`:

Sizes from Psalm runs with an empty exceptions file (`PSALM_EXCEPTIONS`) on 4.5 and 5.3, build
2026120802 (findings of severity error in the plugin; the union of both versions). Every scope is a
list of files, except the one rule about the PHP version.

| Issue type | Findings | Scope | Reason |
|---|---:|---|---|
| `MissingClassConstType` | 31 in 8 files | plugin | typed class constants need PHP 8.3; the plugin supports Moodle 4.5 on PHP 8.1 |
| `UnresolvableInclude` | 14 in 9 files (build 2026122900) | the 9 files | each is Moodle's `require_once($CFG->libdir . ...)` / `($CFG->dirroot . ...)` idiom; the declarations come from bootstrap, extraFiles and stubs |
| `RedundantCastGivenDocblockType` | 10 in 6 files | the 6 files | Moodle documents ids and times as `int`, the database drivers return strings: the plugin's casts stay |
| `RedundantConditionGivenDocblockType` | 4 in 4 files | the 4 files | `$PAGE->cm` and course-module lookups are documented as objects but are false/null for a missing module |
| `DocblockTypeContradiction` | 6 in 3 files | the 3 files | as above (`!$cm`, `is_array($this->choices)` before `load_choices()`) |
| `RiskyTruthyFalsyComparison` | 19 in 9 files | the 9 files | Moodle ids start at 1; `0`, `''` and `null` all mean "none" |
| `PropertyNotSetInConstructor` | 2 (4.5), 5 (5.3) | the two `admin_setting_*` subclasses | inherited from Moodle's admin settings |
| `ImplementedParamTypeMismatch` | 1 | `classes/privacy/provider.php` | core_privacy documents `context` inside its namespace; Moodle means `\context` |
| `ArgumentTypeCoercion` | 1 (5.3 only) | calls of `local_stackmatheditor_find_restore_key` | 5.x `navigation_node` alias seen as a subclass by the alias stub |

Build 2026121505 (#132): the configuration page moved from `configure.php` into
`classes/configure_controller.php`. Its findings moved with it, so the three PHPStan entries and
the Psalm `UnresolvableInclude` scope name the class now. With the include that
`stack_inputs::consolidates_subscripts()` needs on its own, there are 11 includes in the 7 files;
with the one `editor_injector::build_slot_input_modes()` needs for the rendered syntax hints (#150),
12.
The casts of the page's typed parameters were redundant (Psalm `RedundantCast`) and are gone.

Until build 2026120801 the four docblock and comparison rules and `UnresolvableInclude` were
suppressed for the whole plugin (re-audit 9 December 2026, finding 3); the comment on
`UnresolvableInclude` named a pattern that did not exist.

Plugin code fixed for the analysis (no behaviour change): `configure.php` (heading only with a
question record, redundant cast), `lib.php` (`returnurl` parameter is a string or nothing),
`quiz_helper::can_configure()` (missing course module returns false first),
`configure_form` (activity name without an activity), `data_maintenance`,
`privacy\provider`, `restore` (records as `stdClass`), `external\get_config` (redundant cast).

### Negative tests (#121 D03)

`tests/security/sast_checks_test.sh` (19 cases): the gates pass on the plugin and the fixtures;
a copy of the plugin with a type error and a SQL injection makes PHPStan, Psalm types and Psalm
taint red and names the probe; a relative report directory (as CI passes it) gets the report; the
tools' class loader is in front of Moodle's after the bootstrap; a missing PHPStan include and a
broken Psalm exceptions file are red, also with an older passing report in the report directory
(which is removed); a missing plugin, a missing Moodle and a missing report or fixture set are
red.

Run locally:

```
cd .github/sast && composer install
MOODLE_DIR=/path/moodle PLUGIN_DIR=/path/moodle/local/stackmatheditor RUNNER_TMP_PHPSTAN=/tmp/phpstan \
    vendor/bin/phpstan analyse -c phpstan.neon
MOODLE_DIR=... PLUGIN_DIR=... bash run-psalm.sh types|taint|fixtures /tmp/psalm
MOODLE_DIR=... PLUGIN_DIR=... bash ../../tests/security/sast_checks_test.sh
```

### Limits

Psalm's taint analysis follows calls into the plugin's own code, but Moodle's functions are
declarations (stubs), not analysed bodies: a taint flows through a Moodle function only where the
stub says so (`@psalm-flow`). `echo` counts as an attribute context too, so `format_string()`
output must go into `html_writer` content, not be echoed raw.

## Semgrep (#122)

### Tool and rules

* Semgrep CE 1.190.0, the scan engine of Semgrep's own wheel: `.github/semgrep/install-semgrep.sh`
  downloads the wheel (version and hashes in `.github/semgrep/requirements.txt`), unpacks it and starts the
  engine directly. Semgrep's Python command line is not used, because it asks for versions of mcp and
  wcmatch with known vulnerabilities (#164). The engine writes one report format per run, so a scan
  runs twice, JSON and SARIF; the two have to hold the same number of open findings, and the rules used
  have to be the rules given: the engine keeps one rule per id, so two rules of the snapshot that share
  their id with another one are read under an id with their place in front. Compared with the Python
  command line on the plugin, on MathQuill and on the test files of all 85 rules: the same findings in
  the same places.
* Local only: `--metrics=off`, `SEMGREP_SEND_METRICS=off`, `--disable-version-check`, no login,
  no `--config auto`, nothing is uploaded.
* **Registry snapshot:** the rule files of `semgrep/semgrep-rules` at commit
  8eb1ac1eaf0926a8b0434a68552f74edcda40db4 (2026-12-05), listed with their sha256 in
  `.github/semgrep/registry.lock`: `php/lang/security` (23 + audit), `javascript/browser/security`
  (10), `javascript/lang/security` (10 + audit), `javascript/jquery/security/audit` (3) - 79 rule
  files, the OWASP-tagged rules for the plugin's languages. The registry's `p/...` packs change
  without a version, so the job fetches this commit and `run-semgrep.sh` checks every hash. The
  plugin has no React/JSX (checked in the scan inventory: no `.jsx`/`.tsx`, no React import), so
  no React rules are loaded.
* **The plugin's rules** (`.github/semgrep/rules`, 6 rules, each with a test file of positive
  `ruleid:` and negative `ok:` cases):

| Rule | Covers | Not reported |
|---|---|---|
| `sme-moodle-sql-taint` (taint mode) | request, web-service and stored data into the SQL text or `*_select` WHERE of the DML API, also through variables | `PARAM_INT/BOOL/FLOAT`, `(int)` casts, `get_in_or_equal()`, `$DB->sql_*()`, the parameter array |
| `sme-moodle-sql-unbound-value` | any variable concatenated or interpolated into the SQL text, directly or through `$sql = ...` / `$sql .= ...` | `{" . $table . "}` table names, variables holding a literal or class constant, `get_in_or_equal()` / `sql_*()` fragments |
| `sme-mustache-raw-html` | `{{{name}}}` and `{{& name}}`, dotted names, in every `*.mustache` at any depth | a sink with `{{! sme-raw-html <name>: <reason> }}` directly above it |
| `sme-dom-xss-html-sink` | computed values into `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, jQuery `.html()` | constant strings, template literals without substitution |
| `sme-dom-xss-jquery-string-insert` | strings built from values into `.append/.prepend/.before/.after/.replaceWith/.wrap*`, and `$("<..." + x)` | jQuery elements and text nodes; selectors (a string not starting with `<`) |
| `sme-dom-xss-url-taint` (taint mode) | URL hash/search, `document.URL/referrer/cookie`, `window.name`, form values, `message` event data into `href/src/action` attributes, redirects, `window.open`, HTML sinks | `encodeURIComponent`, numeric conversion |

Semgrep CE analyses one function at a time: the SQL rules make no claim of interprocedural
completeness - that is the Psalm taint analysis's part.

### Scope (`.semgrepignore`, `run-semgrep.sh`)

The scan covers the whole plugin except what `.semgrepignore` lists (`.git`, `thirdparty/`,
`amd/build/`, the rule tests and Psalm fixtures - which must contain findings -, installed tools,
generated test reports). With that file Semgrep's built-in default ignores (which skip `tests/`
and minified files) are off, and `--no-git-ignore` keeps `.gitignore` out of it: nothing is
skipped silently. `--max-target-bytes=0` scans large files too.

* **Shipped code** (everything the release archive contains, decided by the same
  `export-ignore` attributes `git archive` applies): blocking, `semgrep --error --strict`.
  Candidate run (build 2026120801): 144 files (PHP 76, JavaScript 32, others with the generic
  rules), **0 findings**. The TinyMCE component is part of this plugin (`amd/src/tiny_*.js`,
  `formula_contract.js`, `classes/output/freetext_tiny.php`) and is scanned as shipped code;
  there is no second plugin and no special rule in `split_targets.py` any more.
* **Development code** (`tests/jest`, `tests/playwright`, `tests/concurrency`, `tools`, `.github`,
  ...): scanned with the same rules, reported, not blocking. Candidate run (build 2026120802):
  229 files, 108 findings, every one in a test harness; none runs on a Moodle site. Each rule
  and file is listed below with its disposition (#122 D02); there is no `nosemgrep` and no
  ignore entry for them - the dispositions are this table, generated from
  `semgrep-dev.json` of the final local gate (Nachweis ZIP, `gate-final/semgrep-report/`). A
  new finding in development code shows up in the report and in this table's next update; a finding in shipped code fails
  the job.

| Rule | Findings | Files | Disposition |
|---|---:|---|---|
| `html-in-template-string` | 21 | `tests/jest/configure_form.test.js` (1), `tests/jest/foreign_input_types_102_104.test.js` (7), `tests/jest/freetext_regions_107.test.js` (1), `tests/jest/prefill_retry_112.test.js` (1), `tests/jest/readonly_init_112.test.js` (5), `tests/jest/visible_value_100_101.test.js` (6) | Jest fixtures build the DOM a test needs from template strings with literal markup and test constants; no input from outside the test. |
| `sme-dom-xss-html-sink` | 18 | `tests/jest/configure_form.test.js` (1), `tests/jest/foreign_input_types_102_104.test.js` (1), `tests/jest/freetext_regions_107.test.js` (1), `tests/jest/freetext_tiny_108.test.js` (4), `tests/jest/freetext_unwritten_108.test.js` (4), `tests/jest/prefill_retry_112.test.js` (1), `tests/jest/readonly_init_112.test.js` (1), `tests/jest/tiny_commands_108.test.js` (4), `tests/jest/visible_value_100_101.test.js` (1) | The plugin's own DOM-XSS rule finds the same fixture markup written with `innerHTML`/`html()` in Jest; jsdom, test constants only. In shipped code the rule is blocking (0 findings). |
| `insecure-document-method` | 17 | `tests/jest/configure_form.test.js` (1), `tests/jest/foreign_input_types_102_104.test.js` (1), `tests/jest/freetext_regions_107.test.js` (1), `tests/jest/freetext_tiny_108.test.js` (4), `tests/jest/freetext_unwritten_108.test.js` (4), `tests/jest/prefill_retry_112.test.js` (1), `tests/jest/readonly_init_112.test.js` (1), `tests/jest/tiny_commands_108.test.js` (3), `tests/jest/visible_value_100_101.test.js` (1) | Jest: `document.body.innerHTML = '<form>...'` sets up the fixture page; test constants only. |
| `insecure-innerhtml` | 17 | `tests/jest/configure_form.test.js` (1), `tests/jest/foreign_input_types_102_104.test.js` (1), `tests/jest/freetext_regions_107.test.js` (1), `tests/jest/freetext_tiny_108.test.js` (4), `tests/jest/freetext_unwritten_108.test.js` (4), `tests/jest/prefill_retry_112.test.js` (1), `tests/jest/readonly_init_112.test.js` (1), `tests/jest/tiny_commands_108.test.js` (3), `tests/jest/visible_value_100_101.test.js` (1) | Same lines as insecure-document-method (both rules match the fixture setup). |
| `detect-non-literal-regexp` | 12 | `tests/jest/greek.test.js` (1), `tests/jest/nesting.test.js` (2), `tests/playwright/capture-flush.spec.js` (2), `tests/playwright/dimension.spec.js` (1), `tests/playwright/keyboard-xkb.spec.js` (1), `tests/playwright/readonly-review.spec.js` (1), `tests/playwright/unicode.spec.js` (1), `tests/playwright/visible-value.spec.js` (2), `tests/release/absent/absent.spec.js` (1) | Regular expressions built from test constants (expected values, field names) in Jest and Playwright; no user input, and the inputs are short and fixed (no ReDoS surface). |
| `detect-non-literal-fs-filename` | 10 | `tests/jest/amd_loader.js` (2), `tests/jest/i18n_contract.test.js` (1), `tests/playwright/a11y-nvda.spec.js` (2), `tests/playwright/readonly-review.spec.js` (4), `tests/playwright/run-summary.js` (1) | Test harnesses read and write their own result, fixture and report files under paths from their own configuration (Playwright output directory, Jest loader). |
| `sme-dom-xss-url-taint` | 4 | `tests/jest/freetext_tiny_108.test.js` (2), `tests/jest/freetext_unwritten_108.test.js` (2) | Jest: the fake TinyMCE writes test content into its body; the 'URL' source is jsdom's location of the test page. |
| `unsafe-dynamic-method` | 3 | `tests/jest/foreign_input_types_102_104.test.js` (1), `tests/jest/visible_value_100_101.test.js` (2) | Jest: a helper calls the method named by a test table row (all names are constants of the test). |
| `jquery-insecure-method` | 2 | `tests/jest/freetext_tiny_108.test.js` (2) | Jest: `$(form).trigger(...)`/`html()` on fixture elements; test constants only. |
| `path-join-resolve-traversal` | 2 | `tests/playwright/a11y-nvda.spec.js` (1), `tests/playwright/run-summary.js` (1) | Playwright helpers join their own output directory with a test or file name they generate. |
| `exec-use` | 1 | `tests/concurrency/concurrent_save.php` (1) | `tests/concurrency/concurrent_save.php` starts its own PHP workers with `proc_open` and a fixed argument list (CLI only, guarded by CLI_SCRIPT). |
| `insecure-object-assign` | 1 | `tests/jest/amd_loader.js` (1) | Jest's AMD loader merges the test's own dependency map into its module table. |

* **amd/build** is the grunt output of `amd/src`; the javascript job's build-freshness check keeps
  the two identical, so the scanned source is what ships.
* **Vendored MathQuill** (`thirdparty/mathquill/*.js`, `run-semgrep.sh vendor`): inventoried, not
  blocking. 35 findings: `parseHTML()` writes MathQuill's own command templates into the body of an
  inert `createHTMLDocument('')` document (3 rules, both builds); `detect-redos` (8) on MathQuill's
  own constant patterns; prototype-pollution patterns (13) on MathQuill's command tables keyed by
  its own command names; `unsafe-dynamic-method` (10) on its command dispatch. Typed input reaches
  MathQuill as LaTeX commands and text blocks, which MathQuill escapes. Changes to MathQuill are
  made in the fork (`thirdparty/mathquill/patches/`), not here.

### Inline exceptions

Every `nosemgrep` names its rule ids and has its reason in the comment line directly above it;
`nosemgrep_inventory.py` lists them (`semgrep-exceptions.tsv`) and fails the scan when one has no
reason. A `nosemgrep` that does not name every rule that fires is a Semgrep warning, which
`--strict` turns red. Current exceptions, in `amd/src` and `input/*/amd/src`:

| Place | Rule | Reason |
|---|---|---|
| `softkeyboard/method.js`, `flick/view.js` `innerHTML` | `sme-dom-xss-html-sink`, `insecure-document-method`, `insecure-innerhtml` | only `display_html`, a constant of `classes/definitions.php` (the fraction glyph) |
| `configure_links.js` `$select.append($option)`, `input_fields.js` `$input.before($wrap)`, `hold_dialog.js` (2) | `jquery-insecure-method` | jQuery elements, not strings |
| `input_fields.js` `$(input)`, `textarea_fields.js` `$(textarea)` | `jquery-insecure-selector` | the DOM element itself |
| `editor_commands.js`, `formula_tree.js` (3) | `prototype-pollution-loop` | walking the neighbours of a MathQuill node; the keys are the constants -1 and 1 |
| `editor_session.js` `surface[name]()` | `unsafe-dynamic-method` | one of the four names of the contract, from the same file |
| `input_methods.js` `require([...])` | `detect-non-literal-require` | the module name of an installed subplugin, from the server |
| `configure_links.js` redirect to the configure page | `js-open-redirect-from-function` | the server's `moodle_url`, checked to be on this site (`sameSite()`) |
| `max2tex.js` (4), `tex2max.js` (6) `new RegExp(...)` | `detect-non-literal-regexp` | names from the site's configuration, now escaped with `escapeRegExp()`; or constant tables |

Code changed for the scan: LaTeX toolbar labels are text nodes (no markup from a label), the
configure-link lookups compare ids and hrefs instead of building selectors and patterns, the
MathQuill stylesheet check compares `href` attributes, the constant function and Greek tables are
one literal-built pattern each, configured names are escaped before they become a pattern, and the
quiz-navigation redirect only follows a URL of this site.

### Mustache

The plugin ships no Mustache templates; the rule runs on every `*.mustache` the plugin will have
and is tested on `rules/moodle-mustache.mustache` (both raw syntaxes, dotted names, justified
pre-rendered HTML, a wrong or too short justification). Syntax and context checks stay with
`moodle-plugin-ci mustache`.

### Exit contract and negative tests (#122 AK05/D03)

`run-semgrep.sh`: 0 green, 1 blocking finding / failed rule test / exception without reason,
2 tool, setup, rule or scan error. Reports (JSON, SARIF, scope lists, loaded rules,
exceptions) are written also when the run fails.

`tests/security/semgrep_checks_test.sh` (27 cases): only Semgrep itself is pinned; rule tests, full scan and vendor inventory
green on the plugin; a DOM-XSS probe in `amd/src` and a SQL probe in `classes` are red and named,
with reports; an exception without a reason is red; a broken rule is red in validation and scan;
a rule test whose expected finding does not come is red; a missing or altered registry snapshot,
a failed SARIF run, a JSON report that lost findings, a rule the engine leaves out, a missing Semgrep, an unknown mode and a
missing report are red.

Run locally:

```
bash .github/semgrep/install-semgrep.sh /tmp/sg
git init /tmp/rules && git -C /tmp/rules fetch --depth 1 https://github.com/semgrep/semgrep-rules <commit> \
    && git -C /tmp/rules checkout FETCH_HEAD
SEMGREP=/tmp/sg/bin/semgrep SEMGREP_RULES_DIR=/tmp/rules bash .github/semgrep/run-semgrep.sh rules|scan|vendor /tmp/sg-reports
SEMGREP=/tmp/sg/bin/semgrep SEMGREP_RULES_DIR=/tmp/rules bash tests/security/semgrep_checks_test.sh
```

## CodeQL (#179)

`.github/workflows/codeql.yml`, advanced setup: the languages `actions`, `javascript-typescript` and `python`
with the query suite `security-extended` (`.github/codeql/codeql-config.yml`). CodeQL has no PHP; the
plugin's PHP is analysed by PHPStan, Psalm and Semgrep. Left out are only copies and samples: `amd/build`
and `mathquill.min.js` (generated from analysed sources) and the deliberately vulnerable samples of the
Semgrep rules. The MathQuill fork's source is analysed.

* The job `CodeQL` is a required status of pull requests to `main`. It runs always (GitHub counts a skipped
  required job as passed) and is green when every language was analysed and accepted by code scanning
  and no finding of high severity is open. The same commit is also analysed on the push to
  `development`; that result has another name, so it cannot stand for the pull request's.
* `.github/tools/codeql_findings.py` reads the reports: a language without a report, a report of a failed
  or empty analysis and a finding of high severity (security severity 7.0 or more, or level error) that is not
  in `.github/codeql/triage.json` fail. An entry names rule, file and the text of the line, with
  the reason; when the line changes, the finding is open again, and the same text on a second line is a finding
  of its own. Since build 2026122900 a report that cannot be placed is no green one either: a finding whose rule
  the report does not describe (whatever its level), with two rules, without a line or with an unknown level; a
  rule without a severity that can be read; a report without a list of results, without a run that says it
  was successful, with an error notice, or with files CodeQL expected and did not extract. No triage entry
  accepts a finding that cannot be placed. Findings below the threshold are listed one by one.
* The one accepted finding: `js/incomplete-sanitization` in `mathquill.js` (`TextBlock`, unchanged upstream code).
  The replacement before it has already written every backslash of the text as a command, so no typed
  one is left to escape; the result is LaTeX for the answer field, not HTML.
* Findings fixed in build 2026122800: a link built from an address the page delivered (now from Moodle's own
  root address), cache files of the test tools in the shared temporary directory, an incomplete
  replacement and an unescaped pattern in two tests.
* Checks: `tests/security/required_checks_test.sh` (85 cases): the five required names, each exactly once, on
  every pull request to `main` and never skipped; the findings gate; the npm gate.

