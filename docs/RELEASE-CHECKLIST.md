# Release checklist

A tagged release is validated and published by one workflow: **Actions → Release orchestrator**.
Enter the existing `vMAJOR.MINOR.PATCH` tag and start one run. Do not start the release artefact
workflow separately.

## Automated release gates

The orchestrator resolves the tag once to a commit SHA and dispatches the following checks on
that tag:

| Gate | Workflow | Required evidence |
| --- | --- | --- |
| Moodle Plugin CI Main | `moodle-plugin-ci-main.yml` | `CI complete` and all required jobs green |
| Playwright | `playwright.yml` | All supported Moodle versions, all browsers, and complete matrix |
| NVDA | `a11y-nvda.yml` | Windows NVDA job completed successfully |
| k6 | `load-k6.yml` | Self-contained load smoke completed successfully |
| JMeter | `load-jmeter.yml` | Self-contained load smoke completed successfully |
| Release evidence | `release-evidence.yml` | Exact-SHA evidence workflow completed successfully |
| Release artefact | `release-artefact.yml` | ZIP tests passed and GitHub Release contains ZIP, SHA-256, and SBOM |

The first five checks run concurrently. The orchestrator waits for each to finish and runs
`.github/required-runs.sh` to validate the full Playwright matrix, NVDA job, and named CI jobs.
Only after those checks pass does it start Release Evidence. The full exact-SHA gate is checked
again before Release artefact is dispatched.

Every run must have `head_sha` equal to the single SHA resolved from the tag and must finish with
`conclusion: success`. A missing run, different SHA, failure, cancellation, or timeout stops the
process before Release artefact is started.

## Release artefact checks

The artefact workflow builds the distributable ZIP from the tagged commit and tests that exact
archive: install and smoke on Moodle 4.5 and 5.3, upgrade tests, PHPUnit and Behat. It publishes
the archive with its SHA-256, SBOM, and toolchain evidence only after those checks pass. The
workflow also confirms that the selected tag resolves to the same SHA it was dispatched on.

The release maturity declared in `version.php` is reported; it is not a technical release gate.
The plugin's declared release version must match the tag, as enforced by the artefact workflow.

## Failure and retry

Use the linked run in the orchestrator summary to diagnose a failed gate. After fixing the cause,
rerun the orchestrator with the same tag. Individual workflows can still be started for debugging,
but their results do not replace the orchestrator's complete validation run.

Never move or overwrite a tag during a release run. The report artifact and workflow summary
record the tag, resolved SHA, gate run links, and published asset links.

For operator instructions, see [RELEASE-ORCHESTRATOR.md](RELEASE-ORCHESTRATOR.md).
