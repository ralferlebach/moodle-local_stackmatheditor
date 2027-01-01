# Supply chain and workflow security (#124)

OpenSSF Scorecard, pinned GitHub Actions, least-privilege tokens and the handling of untrusted
input in the workflows (OSPS-BR-01.01, OSPS-BR-01.03). Scorecard is an indicator, not a security
certification and not a release gate (#99): no job fails on a score.

## Scorecard

`.github/workflows/scorecard.yml` follows the publish policy of
[ossf/scorecard-action](https://github.com/ossf/scorecard-action):

* Triggers: `push` to `main`, weekly `schedule`, `branch_protection_rule`. No `pull_request`: no
  untrusted code runs in it.
* Workflow default `permissions: read-all`; only the `analysis` job gets `security-events: write`
  (SARIF upload to code scanning) and `id-token: write` (OIDC for `publish_results: true`).
* The job has exactly the steps the policy allows: checkout (no persisted credentials),
  `ossf/scorecard-action` v2.6.0, `actions/upload-artifact`, `github/codeql-action/upload-sarif`
  v4.39.7 - all pinned by commit SHA.
* Results: SARIF in the repository's code scanning (bound to the analysed commit), the
  `scorecard-results` artifact, and the public API
  `https://api.scorecard.dev/projects/github.com/ralferlebach/moodle-local_stackmatheditor`.

The badge (`https://api.scorecard.dev/projects/github.com/ralferlebach/moodle-local_stackmatheditor/badge`)
goes into the README after the first published `main` run; before that the endpoint has no data
and a badge would show nothing true.

### Local scan of an earlier candidate (Scorecard CLI v5.7.0, `--local`)

**Historical, not the current commit.** This scan was run on the candidate of build 2026120800
(8 December 2026). It has not been repeated for later builds and its score is not a statement
about them: build 2026120801 added a sixth reviewed binary and changed workflows, build
2026120802 changed workflows again. A current Scorecard result comes from the Scorecard workflow
on `main` (after the merge) or from a CLI run by someone allowed to run it. For build 2026120802
the CLI was not run again: the copy in the development container could not be checked against an
upstream checksum (the checksum file was not available), an unverified external binary is not
executed, and the API checks would need a GitHub token, which is not used here. No score is
claimed for 2026120802.

**Scorecard on the candidate (CI-01).** The development CI runs Scorecard on every candidate
commit (`moodle-plugin-ci-dev.yml`, job `scorecard-candidate`, `.github/tools/scorecard-candidate.sh`).
The `scorecard-action` cannot do that: it refuses every branch but the default one, also with
`publish_results: false` (run 48554819504). The job uses the official CLI instead:

- Scorecard 5.7.0, release archive `scorecard_5.7.0_linux_amd64.tar.gz`, SHA-256
  `3b08ec0a8681806c3e744ec9210742a502c7d66f06f25523b70f7128738235d3` - the value of the release's
  `scorecard_checksums.txt` and of its SLSA provenance (`multiple.intoto.jsonl`, builder
  `slsa-github-generator` v2.1.0, source `ossf/scorecard@refs/tags/v5.7.0`, d7552fb3). The job
  refuses any other archive. The provenance's signature itself is not verified in the job.
- Two scans, kept apart: **candidate code** (`--local=.`, the files of the checked-out commit) and
  **repository at the commit** (`--repo`, `--commit`, through the API). Checks about the
  repository or its default branch (branch protection, code review, maintenance, ...) are
  labelled so; they do not describe the candidate's files.
- Permissions `contents: read` only; the API token is the job's `GITHUB_TOKEN`. No OIDC token, no
  SARIF upload, no badge, no publication. The public `scorecard.yml` (main) is unchanged.
- The raw reports, the tool version and the commit and tree are kept as the artefact
  `scorecard-candidate`. A failed scan, a missing report or a report of another commit fails the
  job (`tests/security/scorecard_candidate_test.sh`); a score does not - there is no threshold.

### Scorecard findings on the candidate (run 48683700260, commit a8bbdf3, #124 AK03/D01)

The job ran on `a8bbdf3dc9df50afe7575c67d59684383587b093` (tree `fbb0bb1f`) with Scorecard 5.7.0
(GitCommit d7552fb3); reports in the artefact `scorecard-candidate`. Aggregates: `--local` 7.5,
`--repo` 7.7 - indicators, not a target. Every check below 10, and why:

| Check | Scan | Score | Finding | Triage |
|---|---|---:|---|---|
| Vulnerabilities | local | 3 | advisories in lock files: GHSA-5h93-6whr-6q8j, GHSA-84m7-p3x7-pcfv, GHSA-qx49-fqc8-xw99, GHSA-rwrf-2pqf-9j8j, GHSA-w4fh-qvv9-3v23 (PyPI `mcp` 1.29.0, fixed in 1.30.0), GHSA-53pm-wgxf-c6qf (PyPI `wcmatch` 8.5.2, fixed in 11.2); in `tests/jest/package-lock.json` (Jest 30, `npm audit` of 21 December 2026, all moderate) GHSA-qxr8-q827-836c, GHSA-3g3m-2fjr-6pw4 (npm `glob` 13.0.7 and 10.5.0), GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 (npm `minimatch` 10.2.6 and 9.0.9) - GHSA-rfgr-cjwv-66j6 (`semver` 6.3.1) is fixed in build 2026122200 (6.3.2); `tests/jest/amd-transform`, `tests/playwright` and `.github/sast/composer.lock` none. The full inventory with paths, reachability, fixed versions and re-check is in `docs/DEPENDENCY-AUDIT.md` | **Not in the plugin package**, CI tools only. `mcp` and `wcmatch` are dependencies of Semgrep (`.github/semgrep/requirements.txt`, hash-pinned); Semgrep 1.189.0 (in use since 2026121801, Dependabot) requires exactly `mcp==1.29.0` and `wcmatch~=8.3`, so they cannot be raised without breaking Semgrep. Not reachable here: the job runs `semgrep scan` only (no MCP client or server, no OAuth, no bearer tokens), with a read-only token, on the repository's own paths (no untrusted names for `wcmatch`). `glob` and `minimatch` are development dependencies of Jest 30 (`tests/jest/package-lock.json`, not in the plugin package), in the versions Jest's own ranges allow; the test runner globs and matches the checkout's own paths only. **Residual risk, owner decision** then; all of them fixed in build 2026122500 (`docs/DEPENDENCY-AUDIT.md`). |
| Vulnerabilities | repo | 10 | "0 existing vulnerabilities" | **Not a result**: in API mode at this commit Scorecard read no files (Dangerous-Workflow "no workflows found", Pinned-Dependencies "no dependencies found", Token-Permissions "no tokens found"). The local scan is the valid one; the wrapper now marks these checks "not evaluated in API mode". |
| Fuzzing | local | 0 | no fuzzer integration | Not commissioned in 1.4. The converters have property tests (`tests/jest/property.test.js`) - not counted by Scorecard. |
| SAST | local | 0 | "no pull requests merged into dev branch" | The SAST tools run on every commit (PHPStan 8, Psalm 2 with taint, Semgrep - `moodle-plugin-ci-dev.yml`); Scorecard counts SAST only on merged pull requests. Owner process (direct pushes), see the owner table below. |
| Code-Review | repo | 0 | 0/24 approved changesets | Single maintainer, direct pushes. Owner task (review/PR requirement), not a code cause. |
| License | local | 9 | "license file does not contain an FSF or OSI license" | `LICENSE` is the unchanged GPLv3 text; the API scan recognises it ("GNU General Public License v3.0"). The local detector reads the file without GitHub's licence database; no change. |
| Packaging | local | -1 | no publishing workflow | The plugin is published in the Moodle plugin directory by hand; `release-artefact.yml` builds and tests the ZIP. Not applicable. |
| Token-Permissions | local | 10 | warnings: `release-artefact.yml` job `publish` has `contents: write` and `actions: write` | Intended and documented: the only writing job; it runs no repository code, downloads the tested ZIP, publishes the release (contents) and deletes the internal artefact (actions). R6 allowlist in `check_workflows.py`. |

No security cause in the plugin's own code or workflows was confirmed by the scan; nothing was
"fixed" for the score. The binary of the scan is no longer uploaded with the reports.

The CLI's local mode runs the checks that need no GitHub API. Before (development
192f827) and after the work of build 2026120800:

| Check | 192f827 | candidate | Cause / triage |
|---|---|---|---|
| Binary-Artifacts | 10 | 10 | five reviewed binaries, see BINARY-INVENTORY.md |
| Dangerous-Workflow | 10 | 10 | no `pull_request_target`, no expression in a script |
| Dependency-Update-Tool | 0 | 10 | `.github/dependabot.yml` (Actions, npm, Composer, pip) |
| Fuzzing | 0 | 0 | not fuzzed; no fuzzing in the 1.4 scope |
| License | 9 | 9 | GPL-3.0-or-later; the CLI does not recognise the GPL text as FSF/OSI (it is) |
| Packaging | -1 | -1 | the release is a Moodle plugin ZIP, not a package registry release |
| Pinned-Dependencies | 1 | 10 | every action by commit SHA, pip with `--require-hashes`, Composer from lock files |
| SAST | 0 | 0 | the CLI counts SAST only from merged pull requests (none in a local scan); the SAST jobs exist (docs/SAST.md) |
| Security-Policy | 0 | 10 | `SECURITY.md` |
| Token-Permissions | 0 | 10 | read-only defaults, write only where needed (below) |
| Vulnerabilities | 9 | 3 | see below |
| **Score** | **4.3** | **7.5** | |

Raw reports: Nachweis ZIP (`scorecard-local-192f827.json`, `scorecard-local-candidate.json`).

**Vulnerabilities** (OSV, all in CI-only development tools, none in the plugin or its release
archive):

| Advisory | Package | Where | Since build 2026122500 |
|---|---|---|---|
| GHSA-5h93-6whr-6q8j, GHSA-84m7-p3x7-pcfv, GHSA-qx49-fqc8-xw99, GHSA-rwrf-2pqf-9j8j, GHSA-w4fh-qvv9-3v23 | PyPI `mcp` 1.29.0 | `.github/semgrep/requirements.txt` | not installed: Semgrep's scan engine runs without its Python packages |
| GHSA-53pm-wgxf-c6qf, GHSA-5fhc-4v76-7q52 | PyPI `wcmatch` 8.5.2 | same | same |
| GHSA-qxr8-q827-836c, GHSA-3g3m-2fjr-6pw4; GHSA-c859-jr93-m5j4, GHSA-g3hv-75wg-m249 | npm `glob` 13.0.7, 10.5.0; `minimatch` 10.2.6, 9.0.9 | `tests/jest/package-lock.json` | glob 15.0.12, minimatch 11.0.23 (override allowed by the owner for these two) |
| GHSA-wp8c-jm64-5g84 | npm `parse5` 7.3.0 (high) | same, through jsdom 26 | parse5 8.1.1 with jsdom 31.3.0 |

Before that build the table held the reasons why each was not reachable; now none is left. Paths, versions
and how: `docs/DEPENDENCY-AUDIT.md`. The Scorecard numbers above are from the older run.

## Pinning and updates

* Every `uses:` names a full commit SHA with the version as a comment;
  `.github/tools/check_workflows.py` rule R1 fails on a tag, a branch, a short SHA or a missing
  version comment.
* Python tools are installed with `pip install --require-hashes` from a compiled requirement file
  (`.github/tools/requirements-workflow-security.txt`); Semgrep's wheel is downloaded with
  `--require-hashes` (`.github/semgrep/requirements.txt`, one package) and only its scan engine is
  used, without its Python packages (`.github/semgrep/install-semgrep.sh`, #164); PHP
  tools from `.github/sast/composer.lock`, downloaded binaries against a pinned sha256: actionlint,
  the Scorecard CLI 5.7.0 (`scorecard-candidate`) and cloudflared 2026.10.7 for the NVDA tunnel
  (`a11y-nvda.yml`; until 10 December 2026 that job took whatever "latest" was, unchecked).
* Updates: Dependabot (`.github/dependabot.yml`) proposes Actions, npm, Composer and pip updates
  as pull requests to development, where every workflow check runs on them. Packages that only
  work as a set are grouped (#147 AK05): Jest with its environment (`tests/jest`), Babel core with
  its plugin (`tests/jest/amd-transform`), Guidepup with its Playwright binding and axe-core with
  its Playwright binding (`tests/playwright`). The groups apply to version updates only - security
  updates stay enabled and come on their own - and a major update of a GitHub Action is never
  grouped with the routine minor and patch updates.

### The Dependabot round of 18 December 2026 (#139-#146, #147)

One inventory, one candidate. Before/after as in the lockfiles; "development" is where the update
is now, "this build" what build 2026121900 adds to make it work. No PR was a security update: the
advisories `npm audit` reports are listed in `docs/DEPENDENCY-AUDIT.md`, none of them in shipped
code (nothing under `tests/` or `.github/` is in the release archive).

| PR | Update | Disposition |
|---|---|---|
| #139 + #141 | jest 29.7.0 -> 30.5.2, jest-environment-jsdom 29.7.0 -> 30.5.2 (jsdom 20 -> 26) | Taken as one set in build 2026121801 (523db1c); the two harness assumptions jsdom 26 corrects are fixed in the tests, not skipped (CHANGES 2026121801). |
| #140 | @babel/plugin-transform-modules-amd 7.29.7 -> 8.1.5 (needs @babel/core ^8) | Superseded by this build: Jest 30 runs on Babel 7 (babel-jest, jest-snapshot, babel-preset-current-node-syntax), so one tree with both majors has unmet peers (`npm ci` ERESOLVE; with an override 15 unmet peers). Babel 8 is now a package of its own, `tests/jest/amd-transform` (@babel/core 8.1.9, the plugin 8.1.5, own lockfile, 0 advisories), used by Jest's globalSetup `tests/jest/amd_prepare.js` in plain Node (Babel 8 is ES modules only). The plugin is gone from `tests/jest`. The PR itself (root lockfile) stays unmergeable and can be closed as superseded. No `--force`, no `--legacy-peer-deps`, no override. |
| #142 | @guidepup/playwright 0.19.1 -> 0.21.0 (peer @guidepup/guidepup >= 0.38) | On development (merged with #144). Peers met (`tests/playwright` lockfile). |
| #144 | @guidepup/guidepup 0.33.0 -> 0.41.0 (engines: Node >= 24) | On development. This build: Node 24 in the Playwright job that installs `tests/playwright` and in the NVDA workflow, where `@guidepup/setup` goes 0.24.1 -> 0.30.0 (engines Node >= 24), the combination of the Guidepup Playwright project's own NVDA CI (integration 0.21.0, library 0.40, setup 0.30.0, Node 24). On Node 22 `npm ci` warned EBADENGINE. The NVDA run itself is Windows-only and the owner's (#103 AK13); the names of some toolbar buttons changed (#143), so one targeted run was due: [run 50871060579](https://github.com/ralferlebach/moodle-local_stackmatheditor/actions/runs/50871060579) on 24a1bfc (build 2026122100), Node 24.24.0, setup 0.30.0: 6/6 passed. |
| #143 | @axe-core/playwright 4.13.0 -> 4.14.1 (axe-core 4.14: `label-content-name-mismatch`, WCAG 2.5.3, on) | On development. This build repairs the finding: a toolbar button's accessible name holds the text on its face as words (`amd/src/button_name.js`): "Sine, sin", "Power, xⁿ", "Fraction, a⁄b"; a tooltip that already holds it, and a face of one character or of symbols only, stay as they are. The tooltip's word stays first (what NVDA says first, `a11y-nvda.spec.js`). `a11y.spec.js` passes with axe 4.14.1, no rule disabled. |
| #145 | actions group: checkout 7.0.1, setup-node 7.2.0, cache 6.1.0, download-artifact 8.0.2, action-gh-release 3.0.6, codeql upload-sarif 4.39.7 | Taken in build 2026121801 (full SHA pins, R1); the merge on development changed nothing further. The majors (checkout, setup-node, cache, download-artifact) are reviewed path by path in CHANGES 2026121801; from now on a major comes in a PR of its own. |
| #146 | semgrep 1.188.0 -> 1.189.0 (hash-locked requirements) | Taken in build 2026121801; the blocking rules, the rule tests and the SAST behaviour are unchanged (B1 stays BLOCKED for the reasons in `docs/SAST.md`). |

### The Dependabot round of 24 December 2026 (#157-#162)

Taken on development in 70b2c21, without a change of the plugin; what build 2026122500 changed after that is named.
#160 names two security fixes of Guidepup; the others are version updates.

| PR | Update | Disposition |
|---|---|---|
| #157 | semver 6.3.2 -> 7.8.6 (`tests/jest`, used by `babel_toolchain_147.test.js`) | Integrated, the lock file is the one of the PR. Three copies of 7.8.6 become one; `@babel/core` 7 and `@babel/helper-compilation-targets` 7 ask for ^6 and keep 6.3.2, the version with the fix of GHSA-rfgr-cjwv-66j6. |
| #158 | jquery 3.7.1 -> 4.1.0 (`tests/jest`) | **Not taken.** The tests load jQuery in the place of the one Moodle gives the plugin, and every supported version ships 3.7.1 (`lib/jquery/plugins.php` of MOODLE_405, 500, 501, 502 and 503_STABLE, 24 December 2026). jQuery 4 removes functions 3.7.1 has, so tests on 4.1.0 would say nothing about the page a student gets. It moves when a supported Moodle version moves; until then `.github/dependabot.yml` asks for no new major version of jQuery (owner decision, 25 December 2026). |
| #159 | shivammathur/setup-php 2.40.0 -> 2.41.0, softprops/action-gh-release 3.0.6 -> 3.1.0, in build 2026122500 3.1.1 | Integrated in all seven workflows, together with #163 in `release-artefact.yml`. Both pins are the commits of the upstream tags. setup-php now installs the newest patch release of the requested PHP series by default; the series of every job are unchanged. action-gh-release checks the uploaded files against their SHA-256 before it publishes a draft and refuses two files of one name; the release has two files with different names. No permission changes. 3.1.1 (25 December) repairs regressions of 3.1.0, among them a finished release reported as failed when the answer to the last request is unclear. |
| #160 | @guidepup/playwright 0.21.0 -> 0.22.0, @guidepup/guidepup 0.41.0 -> 0.41.1 | Integrated, one lock file with #161. 0.41.1 fixes GHSA-39p5-r5x9-2v8x (command injection) and GHSA-pgj9-93hp-rgjq (NVDA relay reachable from the network with known credentials). 0.22.0 needs Node >= 24, which both jobs that install `tests/playwright` have; `release-evidence.yml` runs only `npm audit` there, on Node 22, and installs nothing. The NVDA build is the same (0.2.1-2026.3.2), the setup tool stays 0.30.0. |
| #161 | @playwright/test 1.63.0 -> 1.66.1 (Chromium 161, Firefox 162.0.1) | Integrated, one lock file with #160. No test, skip, timeout or retry changed. One test was too early with Firefox 162: with the editor off, `structures.spec.js` filled in an answer before STACK listened to its input; it now waits for the page's JavaScript. |
| #162 | semgrep 1.189.0 -> 1.190.0 | Integrated; only Semgrep's own hashes change. The red run of the PR was a failed download of a Composer package, not Semgrep. It still requires `mcp==1.29.0` and `wcmatch~=8.3`, so the update itself fixes none of the advisories above; build 2026122500 no longer installs them. |

## Bill of materials (#172)

`.github/tools/sbom.py` writes two CycloneDX 1.6 documents; the release workflow publishes them next to
the ZIP and its checksum:

| File | What it lists |
|---|---|
| `moodle-local_stackmatheditor-<release>-<build>.cdx.json` | the distribution ZIP: the plugin with licence, release, build, commit, tag and the ZIP's SHA-256; what the site has to have (Moodle, `qtype_stack`); MathQuill with version, MPL-2.0, upstream commit, published fork commit and the patches in the package; the Symbola fonts on their own, with their licence; the input methods (`smeinput_softkeyboard`, `smeinput_flick`) with their build; every file with its SHA-256 |
| `...-toolchain.cdx.json` | what the lock files pin for tests, build and analysis (npm, Composer, Python). Nothing of it is in the ZIP |

* The first is made from the ZIP and nothing else - `version.php`, `thirdpartylibs.xml` and
  `thirdparty/readme_moodle.txt` as they are in the archive, read as text. A library without version or
  licence, a file under `thirdparty/` no library accounts for and a MathQuill file whose hash is not the
  recorded one end the run.
* `sbom.py validate` checks it against the ZIP in the other direction. The publishing job, which runs no
  code of the repository, checks the ZIP's hash, the commit and MathQuill's entry once more with `jq`, and
  the release action fails on a missing file. So there is no release without a bill of materials, and
  none with that of another ZIP.
* The documents hold no timestamp but the commit's, and the same archive gives the same document.
* Checks: `tests/security/sbom_test.sh` (34 cases; the two workflow steps are run as they stand in the
  workflow) in the job `Workflow lint` (main) and `Workflow security` (development); the archive job of the main CI makes and
  validates the documents of every candidate.
* On demand, for any ZIP of a release:
  `python3 -I .github/tools/sbom.py validate <zip> <sbom> --commit <sha> --tag v<release>`.

A new bundled library needs its entry in `thirdpartylibs.xml` and its origin in `sbom.py`; until then the
script refuses the archive.

## Permissions

| Workflow | Triggers | Default | Write access |
|---|---|---|---|
| moodle-plugin-ci-dev | push, pull_request | contents: read | none |
| moodle-plugin-ci-main | push, pull_request, workflow_dispatch | contents: read | none |
| playwright, load-k6, load-jmeter | workflow_dispatch | contents: read | none |
| a11y-nvda, release-evidence | workflow_dispatch | contents/actions: read | none |
| release-artefact | push (tags), workflow_dispatch | contents/actions: read | job `publish`: contents/actions write (creating the release) |
| scorecard | push main, schedule, branch_protection_rule | read-all | job `analysis`: security-events, id-token |

The write column is enforced: rule R6 of `.github/tools/check_workflows.py` refuses any job-level
`write` that its allowlist does not name (exactly the two rows above), and
`tests/security/workflow_checks_test.sh` proves the refusal with a fixture.
`actions/checkout` runs with `persist-credentials: false` everywhere (rule R4); no workflow uses
`pull_request_target` or `workflow_run` with untrusted code (R5).

### Trust boundaries, path by path (#124 AK02/AK06, build 2026121000)

| Path | Who controls the input | What it can reach | Evidence |
|---|---|---|---|
| Triggers | `push`/`pull_request` on development and main, tags, `workflow_dispatch`, schedule | a fork's pull request runs with a read-only token and no secrets (GitHub's `pull_request` rules) | R5: no `pull_request_target`, no `workflow_run` |
| Checkout ref | the event (branch, PR merge ref, tag); a dispatched release ref | the checked-out tree only; `valid-ref.sh` refuses options, revision syntax and shell metacharacters before a ref reaches git | `workflow_checks_test.sh`: 5 valid, 18 invalid refs |
| Expressions | PR titles, branch names, inputs | data: they reach scripts through `env:`, never inside `run:` | R2 and `--inventory` (no expression in `run`) |
| Token | `GITHUB_TOKEN` per job, read-only except the two allowlisted jobs | no persisted credentials in the work tree (R4) | R3, R4, R6 |
| Secrets | none but `GITHUB_TOKEN` | - | the table above |
| Caches | two kinds (corrected 14.12.2026; the earlier "keys from lock files only" was wrong): **Composer download cache** `~/.cache/composer` in six jobs of `moodle-plugin-ci-dev.yml` and one of `moodle-plugin-ci-main.yml`, key `composer-<os>-<commit SHA>`, restored by the prefix `composer-<os>-` - i.e. the newest entry any earlier run of the branch (or, for a pull request, of its base branch) saved; **npm cache** of `actions/setup-node` (`cache: npm`) in the JavaScript jobs, keyed by the hash of `tests/jest/package-lock.json`. The release lane uses no cache (`release-artefact.yml`: `package-manager-cache: false`, clean checkout) | a cache entry is written only by runs on a branch of this repository; a pull request (also from a fork) can restore the base branch's entries but writes only into its own merge-ref scope, which no other run reads. The Composer cache holds public package downloads, which Composer installs as the lock files of moodle-plugin-ci, Moodle and `.github/sast` name; npm checks every package against the `integrity` hash of the lock file. Nothing cached is published | GitHub's branch-scoped cache isolation; zizmor `cache-poisoning` exception for `moodle-plugin-ci-dev.yml` (`.github/zizmor.yml`, reason given there) |
| Artefacts | jobs of the same run | coverage reports, the release archive; every `download-artifact` takes artefacts of the same run (no `run-id`, no other repository), so what is installed or tested was built from the checked-out commit in that run | the five `download-artifact` steps (dev, main, release-artefact) |
| NVDA site hand-over (`a11y-nvda.yml`, dispatch only) | the job "Test site behind a tunnel" of the same run **and attempt**: artefact `nvda-site-<attempt>` (`site.env`: tunnel URL, course and quiz ids, the password of the throw-away test accounts) | the Windows job downloads it with `gh run download` (job token, `actions: read`), masks every `*PASS` value and appends the lines to `GITHUB_ENV`; the values come from `seed-env.php`, which admits only `SME_[A-Z0-9_]` keys and values without quotes, `$`, backticks, `;`, `|`, `&`, angle brackets, backslash or line breaks, so a line cannot add another variable or a command. An artefact of an earlier attempt is never read; after "Re-run failed jobs" the job stops with the reason (run 48604756141) | `tests/security/seed_env_test.sh` (19 cases); attempt-scoped names in the workflow |
| Scorecard on the candidate | the checked-out candidate and the API at its commit | `contents: read`, the job's `GITHUB_TOKEN`; the binary is checked against a pinned SHA-256 before it runs; reports only are uploaded | `tests/security/scorecard_candidate_test.sh` (7 cases) |
| Publishing | the tag and release jobs | `publish` (release) and `analysis` (Scorecard, main) only | R6 allowlist | The Coveralls publication jobs
have `contents: read` and only the run's `GITHUB_TOKEN`; no repository secret is used anywhere
except that token.

## Untrusted input (OSPS-BR-01.01) and untrusted code (OSPS-BR-01.03)

`python3 .github/tools/check_workflows.py --inventory` lists every `${{ }}` expression of every
workflow with file, line, the key it feeds and its trust boundary (`outside`: refs, branch and PR
metadata, dispatch inputs, matrix values; `repository`: the repository's own values). The
candidate of build 2026121400 has 346 entries (322 at 2026121000, 344 at a8bbdf3 after the
attempt-scoped NVDA hand-over; +2 for the SAST analysis record step of the dev and main
workflows), regenerated with the command above and also written by every dev CI run
(`ci-logs/workflow-inventory.tsv` of the Workflow security job); rule R2 guarantees that
none of them is inside a `run:` script - they reach scripts only through `env:` and are quoted
there. Rules:

| Rule | Checks |
|---|---|
| R1 | actions pinned by full SHA with a version comment |
| R2 | no expression inside `run:` (all through `env:`) |
| R3 | a top-level `permissions:` block, read-only by default |
| R4 | `persist-credentials: false` on every checkout |
| R5 | no `pull_request_target` |
| R6 | a `write` permission only for the workflow, job and scope the allowlist names: the release and `security-events` of the CodeQL analysis (#179) |
| R7 | the five status checks the ruleset of `main` requires are each reported once, by their workflow, on every pull request to `main`, and never skipped (#179) |

`release-artefact.yml` (the finding of the issue): the requested ref
(`github.event.inputs.ref || github.ref`) arrives as an environment variable, is validated by
`.github/tools/valid-ref.sh` (only `refs/heads|tags/` plus a plain name; no option, no revision
syntax, no shell metacharacter) and resolved with `git rev-parse --verify --end-of-options`.

Untrusted pull-request code runs only in the read-only `pull_request` workflows, without secrets;
the publishing job (`release-artefact` `publish`) runs on tags and dispatch by maintainers only,
and the Coveralls upload receives only the coverage file of the run.

Tests (`tests/security/workflow_checks_test.sh`, 42 cases, in `Workflow lint` of main and
`Workflow security` of development): the checker accepts the good fixture and refuses each bad one for its own
rule; the ref validator accepts plain branch and tag refs and refuses `--upload-pack=...`,
`HEAD@{1}`, `main^`, `a..b`, `$(id)`, backticks, `;`, newlines, spaces and empty refs; the
repository's own workflows pass. The same job runs actionlint 1.7.12 and zizmor 1.33.1
(`.github/zizmor.yml` lists its one justified exception: the Composer download cache of the
development workflow, which holds only public packages).

## Required status checks (#179)

The ruleset of `main` requires these names; each comes from the pull request's own run:

| Status | Reported by | Green when |
|---|---|---|
| `CI complete` | `moodle-plugin-ci-main.yml` | every job of the main pipeline succeeded |
| `npm audit` | the same | no advisory of any severity in the three npm lock files (`.github/tools/npm_audit.py`); a registry that gives no answer is red, a lock file nobody named too, and an answer that contradicts itself (figures, findings, exit code, number of packages) |
| `Static rules` | the same | both SAST jobs and Semgrep succeeded |
| `Workflow lint` | the same | actionlint, zizmor and the checks above |
| `CodeQL` | `codeql.yml` | every language analysed, no open finding of high severity and none that cannot be classified (`docs/SAST.md`) |

The aggregate of the development pipeline is called "CI complete (development)": a push to
`development` runs on the same commit as the pull request to `main` and must not report under its name.

## Owner tasks (repository settings, not code)

| Setting | Why | State |
|---|---|---|
| Branch protection / ruleset for `main` (PR required, no force push, no deletion) | Scorecard Branch-Protection, OSPS-AC-03 | ruleset "Protect main" active (owner statement on bestpractices.dev 17699) |
| Same for `development` | the pre-merge branch | owner decision |
| Workflow approval for outside contributors | OSPS-BR-01.03 | enabled (owner screenshot) |
| Default `GITHUB_TOKEN` read-only; Actions may not create or approve PRs | OSPS-BR-01.03, Token-Permissions | enabled (owner screenshot) |
| Require SHA pinning for actions | Pinned-Dependencies, #179 AK06 | proposed: Settings, Actions, General, "Require actions to be pinned to a full-length commit SHA". Every workflow fulfils it (rule R1 green); a later unpinned action would not start |
| Approval of workflows from forks | #179 AK06 | proposed: the same page, "Require approval for all external contributors". A pull request of a fork then runs nothing until a maintainer allows it, also from somebody whose first change was merged |
| Code scanning in the ruleset of `main` | #179 AK05 | after the first scan of `main` with this workflow: Rules, "Require code scanning results", tool CodeQL, security alerts "High or higher", alerts "Errors". Before there is a result on `main` the rule would block every pull request |
| Private vulnerability reporting | SECURITY.md | enabled (owner screenshot) |
| Coveralls: repository activated | #123 badge and upload | done: the upload of dev CI run 48266155421 succeeded (Coveralls job 193018159); the README badge shows `main` after the merge |
