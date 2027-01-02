# One-click tagged release

Use this workflow for a normal plugin release. It runs the release gates in order and publishes
only after they pass.

## Start

1. Open **Actions → Release orchestrator → Run workflow**.
2. Enter the existing release tag, for example `v1.5.0`.
3. Start the workflow once and follow its summary.

The tag must already exist and must resolve to the commit intended for release. Do not move or
overwrite a tag while validation is running.

## What happens

The orchestrator resolves the tag to one commit SHA, then dispatches these workflows on that tag:

1. Moodle Plugin CI Main
2. Playwright on all supported Moodle versions and browsers
3. NVDA on Windows
4. k6 load smoke
5. JMeter load smoke

It waits for all five runs to finish successfully and checks the existing full-matrix gate for
the same SHA. Only then does it dispatch **Release Evidence**. After that workflow succeeds, it
checks the gates again and dispatches **Release artefact**. The artefact workflow builds and tests
the ZIP, then publishes the ZIP, SHA-256 files, SBOM, and toolchain evidence to the GitHub Release.

The run summary shows the resolved commit, each workflow run, and the published assets. A JSON
report is also attached as a workflow artifact.

## Failure and retry

A failed, cancelled, missing, or wrong-SHA gate stops the orchestrator before it dispatches the
release artefact workflow. Open the linked failed workflow, fix the cause, and run the orchestrator
again with the same tag. It is safe to retry: dispatches do not create a release until every gate
and the archive workflow succeed.

Individual workflows remain available for diagnosis. A manual run of one gate does not replace
running the orchestrator, which verifies that the complete evidence set belongs to the tag's
resolved commit.

## Time

The Playwright all-browser matrix and archive validation can take several hours. The orchestrator
waits for up to six hours. Leave the Actions run active until it reports success or failure.
