# Release orchestrator

One manual start validates a tagged release end to end and, only when every required check is
green on exactly the tag's commit, builds and publishes its artefact (#185). It replaces the
hand operation of starting Moodle Plugin CI Main, Playwright, Accessibility NVDA, k6, JMeter,
Release Evidence and Release Artefact one by one on the same ref, and it removes the mistake the
old flow invited: a green run on `main` or `development` is not evidence for the release tag.

It adds no test logic of its own. It reuses the existing single workflows and the existing gate
(`.github/required-runs.sh`), so those stay the single source of truth for what "green" means.
The single workflows remain independently startable for a targeted re-run or for debugging.

## How to start it

Actions → **Release orchestrator** → **Run workflow**. Give only the release tag, for example
`v1.5.0`, and start it. Nothing else is asked.

The tag must already exist and point at the commit to release. A manually started workflow only
appears in the Actions list once its file is on the default branch, so the orchestrator shows up
after `main` has it.

## What it does

1. **Validates the tag** (`vMAJOR.MINOR.PATCH`, with an optional pre-release suffix) and the
   ref-safety rules of `valid-ref.sh`. A malformed or unsafe tag stops the run before anything is
   dispatched.
2. **Resolves the tag to a commit SHA once.** Every step below uses that one SHA; the resolved
   commit is printed in the run's summary. An annotated tag is dereferenced to its commit.
3. **Ensures the required runs on that commit.** For each of
   - Moodle Plugin CI Main (`moodle-plugin-ci-main.yml`),
   - Playwright (`playwright.yml`, started with its full release scope `moodle_branch: all`,
     `browser: all`),
   - Accessibility NVDA (`a11y-nvda.yml`),
   - k6 (`load-k6.yml`),
   - JMeter (`load-jmeter.yml`),
   - Release Evidence (`release-evidence.yml`, started with the resolved SHA so it stops if it is
     not the commit it began on),

   it reuses an existing successful — or still-running — run on the commit, or dispatches the
   workflow on the tag when there is none, and waits for all of them to finish.
4. **Runs the gate** `.github/required-runs.sh` for the commit: per workflow the newest run whose
   `head_sha` is exactly this commit, completed with conclusion success, and for main CI, Playwright
   and NVDA with the named jobs among the green ones. A missing, red, cancelled, unfinished or
   foreign-SHA run fails it.
5. **Only on `RESULT: PASS`**, it dispatches Release Artefact (`release-artefact.yml`) on the tag
   and waits. That workflow re-checks the same gate before it builds, and its own job graph
   (build → install, upgrade, archive tests → publish) publishes nothing untested.
6. **Confirms the assets.** The release of the tag has to carry the plugin ZIP, its `.sha256`, the
   CycloneDX SBOM (`.cdx.json`) and the SBOM's `.sha256`.

It is **idempotent**: when the release already carries the assets, no artefact run is started, and
evidence of another commit is never used (every check is tied to the resolved SHA).

## The result

The run's summary holds a status matrix: one row per required run with its result and a direct
link, the gate output, and — on success — the release and its asset names. The same matrix is in
the job log. The workflow's own conclusion is the gate: it is green only when the gate passed and
the assets are present.

## Expected runtime

It is dominated by the longest required workflow. Playwright over the full matrix is the long pole
at roughly 45–60 minutes; main CI runs in parallel. When the six runs already exist and are green
on the commit, the orchestrator reuses them and only the artefact build remains, a few minutes.
A cold start — nothing run on the commit yet — is on the order of an hour, plus the artefact build.

## When the gate fails

The run stops with a non-zero result and **no artefact is built or published.** The matrix and
the gate output name the cause:

- **a required run is red or cancelled** — open its link, fix the cause, and start the
  orchestrator again (it will reuse the other green runs);
- **a required run is missing and did not appear** — the dispatch did not take; start that single
  workflow by hand on the tag, or re-run the orchestrator;
- **a green run is on another commit** — the tag was re-pointed after the runs; start the checks
  again on the tag's current commit (the orchestrator does this for you on the next start);
- **the release-artefact run did not succeed** — open its link; its build, install, upgrade or
  archive tests found a problem, and by design it published nothing.

Re-running is safe: the orchestrator reuses green runs and does not publish twice.

## Permissions

The orchestrator job runs with `actions: write` (to dispatch the workflows and read their state)
and `contents: read`. It introduces no personal access token; the Actions `GITHUB_TOKEN` is
enough. The release itself is created by Release Artefact's own `publish` job, which alone holds
`contents: write`.

## What it does not do

It does not mark any manual acceptance as done. The NVDA listening check and the real
device/controller tests stay what the release process already makes them (`MANUAL-ACCEPTANCE.md`,
`RESIDUAL-RISKS.md`); they are a gate only where the process says so.

## Tests

`tests/security/release_orchestrator_test.sh` drives the orchestrator against a stand-in for `gh`
and the real gate: tag validation and resolution, the fail-closed gate (a red, missing or
foreign-SHA required run blocks the artefact), reuse of a green run, dispatch of a missing one,
the artefact lock (no build without a passed gate; a failed artefact run releases nothing), and
idempotency. It runs in the "Workflow lint" job of main and dev CI.
