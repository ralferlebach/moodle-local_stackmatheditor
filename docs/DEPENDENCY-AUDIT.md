# Dependency audit - 1.4.0

Recorded 6 October 2026 against version 2026100603, with `npm audit` on the lock files the
repository carries (#69); re-run for builds 2026100801 and 2026120700, as one inventory of all
lock files on 21 December 2026 for build 2026122200, on 24 December 2026 with the updates #157 and
#159-#162, and on 25 December 2026 for build 2026122500 (#164, below). Neither package is part of the plugin a site
installs: everything under `tests/` is excluded from the release archive by `.gitattributes`.
The vendored MathQuill build is 0.10.1-sme.9 (#106, #132); its provenance and checksums are in
`thirdparty/readme_moodle.txt`.

Since build 2026122800 (#179) the three npm lock files are audited in every pipeline to `main` (job `npm audit`,
`.github/tools/npm_audit.py`): an advisory of any severity, a registry without an answer or a lock file the
script does not know is red. On 28 December 2026 all three are without findings. Since build 2026122900 npm's
answer also has to agree with itself: whole, non-negative figures for every severity and their total, a described
finding behind each of them, the exit code of the same result, and as many packages looked at as the lock file
has (318, 44 and 16). Otherwise the scope is "not audited" and the job red, told apart from "advisories".

## What would ship

    tests/jest        npm audit --omit=dev    0 vulnerabilities
    tests/playwright  npm audit --omit=dev    0 vulnerabilities

No runtime dependency of the plugin comes from npm. The JavaScript a browser receives is the
plugin's own `amd/build` and the vendored MathQuill build, whose provenance is recorded in
`thirdparty/readme_moodle.txt`.

## Development tools - the inventory of 25 December 2026 (build 2026122500, #164)

One table for every lock file the repository carries, measured on the lock files as they are now:
`npm audit` (tests/jest, tests/jest/amd-transform, tests/playwright), `pip-audit` 2.10.1 against the
PyPI advisory service (the two requirement files), `composer audit --locked`
(`.github/sast/composer.lock`), and `npm audit` of `@guidepup/setup` 0.30.0, which the NVDA workflow
runs through `npx`. Nothing of it ships: everything under `tests/` and `.github/` is excluded from the
release archive (`.gitattributes`).

| Lock file | Packages | Findings 24 December | Findings now |
|---|---|---|---|
| `tests/jest/package-lock.json` (Jest 30.5.2, Babel 7, jsdom 31.3.0) | 318 (was 350) | 22 entries from 5 advisories (glob, minimatch, parse5) | **none** |
| `tests/jest/amd-transform/package-lock.json` (Babel 8) | 44 | none | none |
| `tests/playwright/package-lock.json` (Playwright 1.66.1, axe, Guidepup 0.41.1) | 16 | none | none |
| `@guidepup/setup` 0.30.0 (`npx` in the NVDA workflow) | - | none | none |
| `.github/semgrep/requirements.txt` (Semgrep 1.190.0) | 1 (was 67) | 7 advisories in 2 packages (mcp, wcmatch) | **none** |
| `.github/tools/requirements-workflow-security.txt` (zizmor, actionlint) | - | none | none |
| `.github/sast/composer.lock` (PHPStan, Psalm) | 33 | none | none |

How each finding was closed:

| Advisory | Before | Now | How |
|---|---|---|---|
| [GHSA-wp8c-jm64-5g84](https://github.com/advisories/GHSA-wp8c-jm64-5g84), **high** | npm parse5 7.3.0: jest-environment-jsdom 30.5.2 > jsdom 26.1.0 (`^26.1.0`) > parse5 (`^7.2.1`, 7.3.0 is the last 7) | parse5 8.1.1 | Jest's own `@jest/environment-jsdom-abstract` 30.5.2 takes any jsdom (peer `*`): with it and jsdom 31.3.0 the environment is `tests/jest/jsdom_environment.js`. Every version is inside the range that asks for it |
| GHSA-5fhc-4v76-7q52 (CVE-2026-141598), GHSA-53pm-wgxf-c6qf (CVE-2026-132276) | PyPI wcmatch 8.5.2 (Semgrep asks for `~=8.3`; fixed in 13.0.0 and 11.2) | not installed | Semgrep's wheel holds its scan engine as one program that needs no Python package. `.github/semgrep/install-semgrep.sh` unpacks the hash-checked wheel and runs the engine; Semgrep's Python command line and its 66 packages are gone |
| GHSA-84m7-p3x7-pcfv, GHSA-5h93-6whr-6q8j, GHSA-w4fh-qvv9-3v23, GHSA-rwrf-2pqf-9j8j, GHSA-qx49-fqc8-xw99 | PyPI mcp 1.29.0 (Semgrep asks for exactly this; fixed in 1.30.0) | not installed | same |
| [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c), [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4), moderate | npm glob 13.0.7 (Jest, `^13.0.6`) and 10.5.0 (test-exclude 7, `^10`) | glob 15.0.12 | `overrides` in `tests/jest/package.json`, see below |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249), [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4), moderate | npm minimatch 10.2.6 and 9.0.9 | minimatch 11.0.23 | same |

**The one exception to "no overrides" (#147):** no version of glob 13 or 10 has the fixes, and Jest 30.5.2
and test-exclude 7 ask for these majors. The owner allowed an override for glob and minimatch in
`tests/jest` on 25 December 2026, and for nothing else. All Jest suites and the coverage minimum pass
with it. It goes as soon as Jest asks for a fixed glob itself; every Jest update (Dependabot group
"jest") is the occasion to try without it. No `--force`, no `--legacy-peer-deps`.

**The scan is the same scan:** Semgrep's old command line and the engine alone were run on the same tree
with the same 85 rules: 0 open and 18 reasoned findings in shipped code (209 files), 313 in development
code (375 files), 35 in the vendored MathQuill, and 409 in the rules' own test files, where every one of
the 85 rules reports something - the same places in both. The engine's command line is what Semgrep calls
experimental; `tests/security/semgrep_checks_test.sh` therefore runs it against known findings, broken
rules and lost reports on every commit, and anything the engine hands over to the missing Python part is
an error.

The acceptance of the findings of #147 (owner decision of 21 December 2026) has nothing left to cover.
A new advisory is a new entry here, not covered by it.

**Fixed before:** GHSA-39p5-r5x9-2v8x and GHSA-pgj9-93hp-rgjq with Guidepup 0.41.1 (#160, 24 December);
[GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6), npm semver 6.3.1, with 6.3.2 in build
2026122200 - since #157 the harness itself uses semver 7.8.6, and the two Babel 7 packages that ask for
^6 keep 6.3.2; GHSA-c6wh-w8c3-cv3g (glob 7) left with Jest 29.

## Re-running

    cd tests/jest && npm audit
    cd tests/jest/amd-transform && npm audit
    cd tests/playwright && npm audit
    python3 .github/tools/release_evidence.py audit . <directory>    # the three above, checked
    cd .github/sast && composer audit --locked
    pip-audit -r .github/semgrep/requirements.txt --disable-pip --no-deps
