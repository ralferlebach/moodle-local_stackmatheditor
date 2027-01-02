# Release checklist

What has to be true before `MATURITY_STABLE`, and where the proof comes from. The rule behind
all of it: a run is evidence only if it names the exact commit it ran against.

## 0. The one-start way: the release orchestrator

The steps of section 2 — start the required workflows on the tag's commit, wait, run the gate,
then build the artefact — can be run with a single start of the **Release orchestrator**
(`release-orchestrator.yml`, #185): Actions → Release orchestrator → Run workflow → give the tag
(for example `v1.5.0`). It resolves the tag to one commit, reuses or dispatches the six required
workflows on it, runs the same gate (`.github/required-runs.sh`), and only on a pass builds and
publishes the artefact; it is fail-closed and idempotent. Operation, runtime, result links and
what to do on a failed gate are in `RELEASE-ORCHESTRATOR.md`. The sections below remain the
underlying definition of what it coordinates, and the single workflows stay independently
startable for a targeted re-run.

## 1. Code gates, automated

Run on every push and pull request (`moodle-plugin-ci-dev.yml`) and, for the release branch, in
the full matrix (`moodle-plugin-ci-main.yml`):

| Gate | Where |
| --- | --- |
| PHP lint, code analysis, PHPCS, PHPDoc, savepoints, validate, mustache, gherkin | dev + main |
| PHPUnit across the declared Moodle / PHP / database matrix | main |
| Behat, including the STACK CAS preflight | dev |
| Jest, ESLint, AMD build freshness, stylelint | dev + main |
| Coverage minimum (#132, #133: 95 % lines/statements, 80 % branches, PHP and JavaScript each; #178: every functional domain and the MathQuill fork above 90 % in each figure) | dev + main |
| `npm audit`, `Static rules` (SAST and Semgrep), `Workflow lint` | main, required for the merge; the same checks in dev |
| `CodeQL` (`codeql.yml`) | every pull request to main, required for the merge; also on pushes to dev + main |
| Release artefact, stale files | main |

`ci-complete` fails if any of them does.

## 2. Release evidence for the exact artefact

`release-evidence.yml`, started by hand on the commit to certify: it certifies the commit it is
started on and no other; the input `sha` can only confirm it (#163). A manually started workflow
only appears in the Actions list once its file is on the default branch - so this one shows up
after `main` has it, and the branch to certify is then chosen in the dialog under "Use workflow
from". It records what is being
certified (commit, version, vendored MathQuill with checksums), runs a dependency audit, builds
the release archive and writes the checklist of what a human still has to confirm. An audit without a
valid result, a missing piece of evidence and a failed upload are red, not only a finding (#163).

Start these on the same commit **first and wait until they have finished**; the evidence
workflow checks them and fails when one is missing, still running or not green, so it is run
last rather than first:

* `moodle-plugin-ci-main.yml` - code gates across the support matrix, upgrade from the
  published build on PostgreSQL and MariaDB included; its job "CI complete" has to be green
* `playwright.yml` - browser path, accessibility included (200 and 400 per cent zoom), started
  with the defaults (`moodle_branch: all`, all browsers). Since build 2026121503 the Chromium
  default profile runs in two parts per Moodle version; the green jobs the check requires, by
  their exact names: `Playwright / MOODLE_405_STABLE / chromium / part 1 of 2` and `part 2 of 2`,
  `Playwright default, both parts / MOODLE_405_STABLE`, the same three for `MOODLE_503_STABLE`,
  `Playwright / MOODLE_405_STABLE / firefox`, `Playwright / MOODLE_503_STABLE / firefox`,
  `Playwright / MOODLE_405_STABLE / chromium / legacy STACK` and `Playwright complete`. On 5.3 the
  dark colour mode exists, so its tests run there and may not skip
* `a11y-nvda.yml` - the NVDA transcripts of this commit; both jobs in one attempt (start it anew
  or use "Re-run all jobs": after "Re-run failed jobs" the Windows job has no site)
* `load-k6.yml` and `load-jmeter.yml` - performance smoke

The check is `.github/required-runs.sh`: per workflow the newest run whose `head_sha` is exactly
this commit; it has to be completed with conclusion success, and for main CI and Playwright the
named jobs have to be among its green jobs. The result is the script's exit code and the last
line of `required-runs.txt` (`RESULT: PASS` or `RESULT: FAIL`), so the file and the outcome of
the workflow cannot disagree.

**Do not cite release evidence run 37797946872** (commit bdc4a19, 8 October 2026). It ended
green although main CI was still running and Playwright had not run: the old check set its
result inside a `{ ... } | tee` block, a subshell, and lost it. Evidence for 1.4.0 is produced
with the corrected workflow.

The evidence lists the commit, the SHA-256 of the release archive and the links of these runs.

It also stops on a high or critical dependency finding. The audit itself still runs to
completion, so the evidence records what was found either way.

## 3. Branch protection: deliberately not used - the release is tested instead

`main` is not branch-protected, and that is a decision: a failing check stops the work and gets
fixed, or knowingly does not, but it does not block the merge mechanically. `ci-complete` stays
the honest signal, not a gate with a key.

Since #99 there are no formal release gates: no job waits for a maturity declaration, a sign-off
file or a guard that turns hand-made releases into drafts. What stops a release is technical and
stays fail-closed:

* `release-artefact.yml` runs on a pushed tag `v<release>`. It refuses a tag that does not match
  `$plugin->release` (the archive would be mislabelled), a commit whose functional CI of section
  2 is not green (checked directly with `.github/required-runs.sh`), and every failure of the
  archive itself. It builds the ZIP and tests exactly that file - installed into fresh 4.5 and
  5.3 sites and smoked (configuration, backup and restore, deletion, concurrent writes, CLI),
  installed as an upgrade over the build the plugins directory published before (4.5 on
  PostgreSQL and MariaDB, 5.3 on PostgreSQL), PHPUnit and Behat run from the archive - and only
  then publishes it with its SHA-256. The declared maturity is reported in the job summary and
  the release notes, not enforced.

  What it asks GitHub about the commit is exactly the list of section 2 plus `release-evidence.yml`,
  each on the tagged commit itself. Other runs on that commit do not count, for or against: this run,
  which is still in progress while it asks, an earlier attempt of it, or a run of a deleted tag
  (#163). A run started by hand on a tag builds the tagged commit or nothing.
* `CI complete` in `moodle-plugin-ci-main.yml` depends directly on the matrix, Jest, the archive
  contents, the coverage job (PHP minimum 85/80, #132), stale files, upgrade and concurrency; `.github/ci-complete.sh
  --self-test` proves on every run that a failing job is red and that no formal gate is part of
  the graph.

The order, all of it on one commit, the final commit of `main`:

1. Merge. The merge commit is a new commit, so runs on `development` or on the pull request do not
   count for it. `moodle-plugin-ci-main.yml` starts by itself.
2. Start `playwright.yml` (all branches, all browsers), `a11y-nvda.yml`, `load-k6.yml` and
   `load-jmeter.yml` on `main` and wait until all five are green.
3. Start `release-evidence.yml` on `main` and wait until it is green.
4. Check that `main` still is that commit, and push the tag `v<release>` on it
   (`git tag v1.5.0 <commit> && git push origin v1.5.0`). Do not create the release on GitHub's
   release page: that makes the tag and an empty release in one go, before anything is tested.

Then two separate steps, in this order:

1. **GitHub release** - automatic, by the tag, through the gate above.
2. **Moodle plugins directory** - by hand, after step 1. Download the ZIP and its `.sha256` from
   the GitHub release, run `sha256sum -c <zip>.sha256`, upload exactly that ZIP, and note the
   SHA-256 in the release issue. No other archive - not one built locally, not GitHub's
   automatic source archive.

No workflow can see step 2; that is residual risk R2 in `docs/RESIDUAL-RISKS.md`.

## 4. Screen reader evidence

`tests/playwright/a11y-nvda.spec.js` - the same seed, the same accounts and the same helpers as
every other browser spec, with NVDA listening. `a11y-nvda.yml` runs it inside GitHub Actions:
a Linux job builds and serves the site (Windows cannot host Moodle with Maxima), a Windows job
runs NVDA against it through a tunnel. It is started by hand, and the release evidence requires
a green run on the commit. `tests/playwright/README.md` has the commands for a local run from
Windows.

It records what NVDA says about the editor, the switch, the toolbar and the matrix chooser into
`tests/playwright/transcripts/`, one file per flow with the commit and the time at the top, and
fails when something a student depends on is silent. It cannot tell you whether what NVDA says
is understandable, in what order it comes, or whether something is read twice.

`a11y-zoom.spec.js` covers the measurable half in the normal run: 200 and 400 per cent zoom,
each with the core workflow (type, toolbar, answer in STACK), a 380 pixel viewport, 24 by 24
pixel targets, keyboard reach and a visible focus.

## 5. What no workflow can do for you

`docs/MANUAL-ACCEPTANCE.md` has the steps and the tables to fill in; the result is recorded in
the release issue and in `docs/RESIDUAL-RISKS.md`. It informs the maintainer's release decision;
no workflow waits for it (#99).

* The judgement half of the accessibility sample: read the transcripts from section 4 and say
  whether they describe something a person can work with. Record date, browser and NVDA version.
  Zoom, viewport width, keyboard reach and focus visibility are measured by `playwright.yml`
  and do not need repeating by hand.
* Real Android devices: the first soft-keyboard input in a fresh field, in Chrome, Opera,
  Firefox and Firefox Klar, and with a keyboard other than Gboard.
* The Flick keys on an iPhone, an Android phone and an iPad, and a real controller (section 2b there).
* The decision on every open P0 and P1: closed, or accepted as a residual risk with reason, name
  and date in `docs/RESIDUAL-RISKS.md`. That is the maintainer's decision, not a workflow gate -
  but an open functional P1 is a failing or missing test, and those keep the CI red.

## 6. Only then: flip the release metadata

**For 1.3.0 this order was not kept, deliberately.** `MATURITY_STABLE` was set on 6 October 2026
before the evidence runs had completed on the release commit. Ralf Erlebach accepted that risk
explicitly (#69, item 32): a stable release whose browser, accessibility and load evidence was
collected after the flag, not before it. The evidence still has to be produced; what was given up
is only that it gated the flag.

1.4.0 is published through the tests of section 3: its archive is tested before anyone can
download it. The sign-off file that the tag used to wait for was removed with #99.

Atomically, in one commit:

* `version.php`: `MATURITY_STABLE` and the final release string;
* `README.md`: the version heading is no longer "in development";
* release notes final;
* tag and plugin directory metadata.

Never a mixed state - `MATURITY_STABLE` next to "in development", or the other way round. The
maturity change is the last step, not the start of the stable test.

## 7. Dependency revisions: a deliberate non-pin

Confirmed again on 27 September 2026: no pinning by tag. The section below stands as the
project's position, and #70 is answered by it rather than left open.

The release lane installs STACK and its dependencies from their moving branches, not from tags.
That is a decision, not an oversight: pinning would freeze the test bed against a STACK that
keeps moving, and the value of this matrix is that it notices when STACK changes. What the run
does instead is write down which revisions it actually tested against
(`ci-logs/dependency-revisions.txt`), so a green run can be reconstructed afterwards even though
it cannot be repeated exactly.

The residual risk is stated plainly: the same plugin commit can be green today and red next week
for reasons outside this repository. The evidence file names the SHAs that were green.

## 8. Provenance

The vendored MathQuill build is identified by its fork commit, not by a branch name, and
`thirdparty/readme_moodle.txt` carries the commit, the toolchain and the checksums of the three
imported files. A rebuild from that commit has to produce them again.

A release has five files: the ZIP, its `.sha256`, the bill of materials of the ZIP (`.cdx.json`) with its
`.sha256`, and the toolchain's (`-toolchain.cdx.json`). The workflow makes and checks all of them
(#172, [SUPPLY-CHAIN.md](SUPPLY-CHAIN.md#bill-of-materials-172)); a release without one of them is not
complete. A dry run without a tag - "Run workflow" on a branch - makes the same files as artifacts.
