# Session 025 - build 2026122202: #71 package gate of the main workflow

**Branch:** `development` (working tree on 3f9675d, nothing committed or pushed)
**Date:** 2026-12-22
**Plugin version:** 2026122202 (release 1.4.0)
**Predecessor:** build 2026122201, committed by the owner as 3f9675d. Its tree a420613 equals the
freeze, including the 13 executable modes. Dev CI 51121944565 18/18; Playwright 51122115182 10/10.
**Order:** the re-audit of build 2026122201 (22.12.2026, section 6 B) and the logs of the main
premerge run 51142051439 (PR #151).

## 1. Read before changing

- Run 51142051439 (GitHub API, job conclusions): 22 of 24 jobs success - the ten server cells,
  Coverage, Coveralls, SAST 4.5 and 5.3, Semgrep, Workflow security, Jest, Stale files, Upgrade and
  Concurrent writes for MariaDB and PostgreSQL. Red: "Release artefact contents" and therefore
  "CI complete".
- The `##[error]` lines in the server cells' logs come from "PHP Copy/Paste Detector", a step with
  `continue-on-error: true` (advisory, as in the dev workflow and the local gate): three clones in
  test files. They do not fail a job.
- "Release artefact contents" (job 157940065163): 317 entries, `FORBIDDEN in release artefact:
  docs/` for `stackmatheditor/docs/INPUT-MODES.md`. Its list of shippable documents named
  CHANGES, INTEROP and UNICODE. INPUT-MODES.md ships since build 2026122200 on purpose
  (`.gitattributes`, README, admin help, #148 AK03, `docs_package_smoke_125`). No other copy of the
  list exists; `release-artefact.yml` forbids only `docs/sessions/`.

## 2. Changes

- `.github/workflows/moodle-plugin-ci-main.yml`, job `release-artefact`: the list and its comment
  name the four documents. The patterns, the other forbidden paths and the required contents are
  unchanged.
- `version.php` 2026122202, `SECURITY.md`, `docs/CHANGES.md`, this file.

## 3. Checks

- The job's three steps, taken from the workflow file and run against `git archive` of this
  build's tree: clean, 317 entries, the four documents present, required contents present. With
  the list of 3f9675d the same archive fails with INPUT-MODES.md, as in CI. With internal documents
  (a session log, TEST-ARCHITECTURE.md, a stray copy of INPUT-MODES.md) added to the entry list the
  new list still fails.
- Gate, PHPUnit: see the completion matrix of the build.

## 4. Open

- Owner: commit; the PR #151 checks then run on the new SHA by themselves (no manual dispatch).
