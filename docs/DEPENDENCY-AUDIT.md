# Dependency audit - 1.4.0

Recorded 6 October 2026 against version 2026100603, with `npm audit` on the lock files the
repository carries (#69); re-run for builds 2026100801 and 2026120700, and, as one inventory of all
lock files, on 21 December 2026 for build 2026122200 (below). Neither package is part of the plugin a site
installs: everything under `tests/` is excluded from the release archive by `.gitattributes`.
The vendored MathQuill build is 0.10.1-sme.9 (#106, #132); its provenance and checksums are in
`thirdparty/readme_moodle.txt`.

## What would ship

    tests/jest        npm audit --omit=dev    0 vulnerabilities
    tests/playwright  npm audit --omit=dev    0 vulnerabilities

No runtime dependency of the plugin comes from npm. The JavaScript a browser receives is the
plugin's own `amd/build` and the vendored MathQuill build, whose provenance is recorded in
`thirdparty/readme_moodle.txt`.

## Development tools - the inventory of 21 December 2026 (build 2026122200, #147)

One table for every lock file the repository carries, measured on the lock files of this build:
`npm audit` (tests/jest, tests/jest/amd-transform, tests/playwright), `pip-audit` 2.10.1 against the
PyPI advisory service (`.github/semgrep/requirements.txt`, hash-pinned, `--no-deps`: the file pins
every package), `composer audit --locked` (`.github/sast/composer.lock`), and `npm audit` of
`@guidepup/setup` 0.30.0, which the NVDA workflow runs through `npx`. Nothing of it ships: everything
under `tests/` and `.github/` is excluded from the release archive (`.gitattributes`), and the
runtime audit above has no finding.

| Lock file | Packages | Findings |
|---|---|---|
| `tests/jest/package-lock.json` (Jest 30.5.2, Babel 7) | 351 | 18 moderate entries from 4 advisories (glob, minimatch) |
| `tests/jest/amd-transform/package-lock.json` (Babel 8) | 44 | none |
| `tests/playwright/package-lock.json` (Playwright, axe, Guidepup) | 16 | none |
| `@guidepup/setup` 0.30.0 (`npx` in the NVDA workflow) | - | none |
| `.github/semgrep/requirements.txt` (Semgrep 1.189.0) | - | 6 advisories in 2 packages (mcp, wcmatch) |
| `.github/sast/composer.lock` (PHPStan, Psalm) | 33 | none |

| Advisory | Package (version in the lock) | Severity | Where | Reachable here | Fixed in | Why not taken | Re-check |
|---|---|---|---|---|---|---|---|
| [GHSA-qxr8-q827-836c](https://github.com/advisories/GHSA-qxr8-q827-836c) | npm glob 13.0.7 | moderate | tests/jest: jest > @jest/core, jest-runtime, @jest/reporters > glob | no: the ignore patterns are the test runner's own; it globs the checkout's own paths | glob 14.0.6 | Jest 30.5.2 requires glob ^13; a higher major only through an override, which #147 forbids | every Jest update (Dependabot group "jest") |
| [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4) | npm glob 10.5.0 | moderate | tests/jest: babel-plugin-istanbul 8.0.0 > test-exclude 7 > glob | no: no AbortSignal is given to glob; the coverage collector reads the checkout | glob 13.0.7 | test-exclude 7 requires glob ^10 | same |
| [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249) | npm minimatch 9.0.9 / 10.2.6 | moderate | tests/jest: glob > minimatch | no: patterns come from the Jest configuration, not from input | minimatch 11.0.1 | glob 10/13 require minimatch ^9/^10 | same |
| [GHSA-c859-jr93-m5j4](https://github.com/advisories/GHSA-c859-jr93-m5j4) | npm minimatch 9.0.9 / 10.2.6 | moderate | same | no: minimatch.escape() is not called on untrusted text | minimatch 11.0.8 | same | same |
| GHSA-84m7-p3x7-pcfv, GHSA-5h93-6whr-6q8j, GHSA-w4fh-qvv9-3v23, GHSA-rwrf-2pqf-9j8j, GHSA-qx49-fqc8-xw99 (CVE-2026-59951, -116685, -116684, -116686, -115563) | PyPI mcp 1.29.0 | (PyPI service gives none) | Semgrep's dependency, `.github/semgrep/requirements.txt` | no: the jobs run `semgrep scan` only - no MCP client or server, no HTTP transport, no OAuth, no bearer tokens | mcp 1.30.0 | Semgrep 1.189.0 and the newest 1.190.0 both require exactly `mcp==1.29.0` | every Semgrep update (Dependabot pip) |
| GHSA-53pm-wgxf-c6qf (CVE-2026-132276) | PyPI wcmatch 8.5.2 | (PyPI service gives none) | same | no: Semgrep matches the repository's own file names, not untrusted ones | wcmatch 11.2 | Semgrep requires `wcmatch~=8.3` | same |

**Fixed in this build:** [GHSA-rfgr-cjwv-66j6](https://github.com/advisories/GHSA-rfgr-cjwv-66j6), npm
semver 6.3.1 (ReDoS in range parsing): semver 6.3.2 lies inside every range Jest's packages ask for,
so `tests/jest/package.json` now declares it - with `babel-plugin-istanbul`, both used directly by
the test harness (`babel_toolchain_147.test.js`, `amd_prepare.js`) - and the lock file resolves it;
no override. GHSA-c6wh-w8c3-cv3g (glob 7, recorded on 7 December) left with Jest 29.

**Residual risk, owner decision (re-audit 2026122100, owner decision 2):** the 18 npm entries and the
6 PyPI advisories above are in CI tooling only, not reachable on the paths the jobs use, and have no
fix the tools' own version ranges allow. They stay until Jest, respectively Semgrep, release a
version that allows the fixed package; Dependabot proposes those updates (grouped, #147 AK05), and
this table is re-measured with each of them. A finding that becomes reachable, or a fix inside the
ranges, is taken at once, as semver was here. This is a documented acceptance for these entries,
not a general one.

## Re-running

    cd tests/jest && npm audit
    cd tests/jest/amd-transform && npm audit
    cd tests/playwright && npm audit
    cd .github/sast && composer audit --locked
    pip-audit -r .github/semgrep/requirements.txt --disable-pip --no-deps
