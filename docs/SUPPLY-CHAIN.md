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
  v4.39.5 - all pinned by commit SHA.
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

No score and no triage are claimed here before that job has run on the candidate.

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

| Advisory | Package | Where | Exposure | Decision |
|---|---|---|---|---|
| GHSA-5h93-6whr-6q8j, GHSA-84m7-p3x7-pcfv, GHSA-qx49-fqc8-xw99, GHSA-rwrf-2pqf-9j8j, GHSA-w4fh-qvv9-3v23 | PyPI `mcp` 1.29.0 (fixed 1.30.0) | `.github/semgrep/requirements.txt` | the MCP SDK's HTTP transports and OAuth; Semgrep only uses it for `semgrep mcp`, which the jobs never run | Semgrep 1.188.0 (latest) pins `mcp==1.29.0`; update when Semgrep does (Dependabot pip) |
| GHSA-53pm-wgxf-c6qf | PyPI `wcmatch` 8.5.2 (fixed 11.2) | same | ReDoS on untrusted names; Semgrep matches the repository's own file names | Semgrep pins `wcmatch~=8.3`; same |
| GHSA-c6wh-w8c3-cv3g | npm `glob` (fixed 14.0.6) | Jest/Playwright development dependencies | an absolute `ignore` pattern with braces in the root path; the test runners' own globs on the checkout | no fixed version within Jest's dependency range; development only |

## Pinning and updates

* Every `uses:` names a full commit SHA with the version as a comment;
  `.github/tools/check_workflows.py` rule R1 fails on a tag, a branch, a short SHA or a missing
  version comment.
* Python tools are installed with `pip install --require-hashes` from compiled requirement files
  (`.github/tools/requirements-workflow-security.txt`, `.github/semgrep/requirements.txt`), PHP
  tools from `.github/sast/composer.lock`, downloaded binaries against a pinned sha256: actionlint,
  the Scorecard CLI 5.7.0 (`scorecard-candidate`) and cloudflared 2026.10.7 for the NVDA tunnel
  (`a11y-nvda.yml`; until 10 December 2026 that job took whatever "latest" was, unchecked).
* Updates: Dependabot (`.github/dependabot.yml`) proposes Actions, npm, Composer and pip updates
  as pull requests to development, where every workflow check runs on them.

## Permissions

| Workflow | Triggers | Default | Write access |
|---|---|---|---|
| moodle-plugin-ci-dev | push, pull_request | contents: read | none |
| moodle-plugin-ci-main | push, pull_request, workflow_dispatch | contents: read | none |
| playwright, load-k6, load-jmeter | workflow_dispatch | contents: read | none |
| a11y-nvda, release-evidence | workflow_dispatch | contents/actions: read | none |
| release-artefact | push (tags), workflow_dispatch | contents/checks/actions: read | job `publish`: contents/actions write (creating the release) |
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
| Caches | `actions/setup-*` and Composer/npm caches keyed by lock files | GitHub scopes caches to the branch; a PR reads the base branch's caches and cannot write them | GitHub cache isolation; keys from lock files only |
| Artefacts | jobs of the same run | coverage reports, the NVDA site hand-over, the release archive; every `download-artifact` takes artefacts of the same run (no `run-id`, no other repository), so what is installed or tested was built from the checked-out commit in that run | the five `download-artifact` steps (dev, main, release-artefact) |
| Publishing | the tag and release jobs | `publish` (release) and `analysis` (Scorecard, main) only | R6 allowlist | The Coveralls publication jobs
have `contents: read` and only the run's `GITHUB_TOKEN`; no repository secret is used anywhere
except that token.

## Untrusted input (OSPS-BR-01.01) and untrusted code (OSPS-BR-01.03)

`python3 .github/tools/check_workflows.py --inventory` lists every `${{ }}` expression of every
workflow with file, line, the key it feeds and its trust boundary (`outside`: refs, branch and PR
metadata, dispatch inputs, matrix values; `repository`: the repository's own values). The
candidate has 322 entries (Nachweis ZIP `124-workflow-inventory.tsv`); rule R2 guarantees that
none of them is inside a `run:` script - they reach scripts only through `env:` and are quoted
there. Rules:

| Rule | Checks |
|---|---|
| R1 | actions pinned by full SHA with a version comment |
| R2 | no expression inside `run:` (all through `env:`) |
| R3 | a top-level `permissions:` block, read-only by default |
| R4 | `persist-credentials: false` on every checkout |
| R5 | no `pull_request_target` |

`release-artefact.yml` (the finding of the issue): the requested ref
(`github.event.inputs.ref || github.ref`) arrives as an environment variable, is validated by
`.github/tools/valid-ref.sh` (only `refs/heads|tags/` plus a plain name; no option, no revision
syntax, no shell metacharacter) and resolved with `git rev-parse --verify --end-of-options`.

Untrusted pull-request code runs only in the read-only `pull_request` workflows, without secrets;
the publishing job (`release-artefact` `publish`) runs on tags and dispatch by maintainers only,
and the Coveralls upload receives only the coverage file of the run.

Tests (`tests/security/workflow_checks_test.sh`, 35 cases, in the `Workflow security` job of
development and main): the checker accepts the good fixture and refuses each bad one for its own
rule; the ref validator accepts plain branch and tag refs and refuses `--upload-pack=...`,
`HEAD@{1}`, `main^`, `a..b`, `$(id)`, backticks, `;`, newlines, spaces and empty refs; the
repository's own workflows pass. The same job runs actionlint 1.7.12 and zizmor 1.33.1
(`.github/zizmor.yml` lists its one justified exception: the Composer download cache of the
development workflow, which holds only public packages).

## Owner tasks (repository settings, not code)

| Setting | Why | State |
|---|---|---|
| Branch protection / ruleset for `main` (PR required, no force push, no deletion) | Scorecard Branch-Protection, OSPS-AC-03 | ruleset "Protect main" active (owner statement on bestpractices.dev 17699) |
| Same for `development` | the pre-merge branch | owner decision |
| Workflow approval for outside contributors | OSPS-BR-01.03 | enabled (owner screenshot) |
| Default `GITHUB_TOKEN` read-only; Actions may not create or approve PRs | OSPS-BR-01.03, Token-Permissions | enabled (owner screenshot) |
| Require SHA pinning for actions | Pinned-Dependencies | to enable now that every workflow is pinned (rule R1 green) |
| Private vulnerability reporting | SECURITY.md | enabled (owner screenshot) |
| Coveralls: repository activated | #123 badge and upload | done: the upload of dev CI run 48266155421 succeeded (Coveralls job 193018159); the README badge shows `main` after the merge |
