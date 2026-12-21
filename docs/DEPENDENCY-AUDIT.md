# Dependency audit - 1.4.0

Recorded 6 October 2026 against version 2026100603, with `npm audit` on the two lock files the
repository carries (#69). Re-run on 8 October 2026 for build 2026100801, and again on
7 December 2026 for build 2026120700 (results below). Neither package is part of the plugin a site
installs: everything under `tests/` is excluded from the release archive by `.gitattributes`.
The vendored MathQuill build is now 0.10.1-sme.8 (#106); its provenance and checksums are in
`thirdparty/readme_moodle.txt`.

## What would ship

    tests/jest        npm audit --omit=dev    0 vulnerabilities
    tests/playwright  npm audit --omit=dev    0 vulnerabilities

No runtime dependency of the plugin comes from npm. The JavaScript a browser receives is the
plugin's own `amd/build` and the vendored MathQuill build, whose provenance is recorded in
`thirdparty/readme_moodle.txt`.

## Development tools

### tests/playwright - 0 findings

The audit found one critical (`decompress`) and one moderate finding, both arriving through
`@guidepup/setup`. That package is a command-line tool, not something the tests import: it was
removed as a dependency, and the NVDA workflow and a local run call it through `npx` with a pinned
version. With `@guidepup/guidepup` 0.33.0 and `@guidepup/playwright` 0.19.1 the tree has ten
packages and no finding.

### tests/jest/amd-transform - 0 findings (19 December 2026, #147)

`@babel/core` 8.1.9 and `@babel/plugin-transform-modules-amd` 8.1.5, 44 packages: `npm audit`
reports nothing. Istanbul's plugin is deliberately not in this package (it would add
babel-plugin-istanbul 8 -> test-exclude 7 -> glob 10 / minimatch 9, moderate advisories);
`tests/jest/amd_prepare.js` takes the one Jest already has. `@guidepup/setup` 0.30.0, called
through `npx` in the NVDA workflow: 0 findings.

### tests/jest - 18 findings, accepted (7 December 2026)

`npm audit fix` without `--force` updated two transitive packages (`cross-spawn` 7.0.6 → 7.1.2,
`ws` 8.21.3 → 8.23.1). The two advisories recorded in October (braces GHSA-vfj7-8cjw-p6xm,
sprintf-js GHSA-hp3w-g68c-fv3c) no longer appear. What remains is one advisory:

| Advisory | Package | Severity | Path | Fixed version |
|---|---|---|---|---|
| [GHSA-c6wh-w8c3-cv3g](https://github.com/advisories/GHSA-c6wh-w8c3-cv3g) | glob ≤ 14.0.5 | moderate | jest > @jest/core / babel-plugin-istanbul / jest-runtime > glob 7 | glob 14.0.6+, needs a Jest major |

The other 17 entries are the Jest packages that depend on glob and inherit the rating.

**Assessment:** accepted for development use. The advisory concerns an absolute `ignore`
pattern being bypassed when the root path contains braces; the test runner only processes this
repository's own files from a path without braces, never untrusted input, and never runs on a
site. `npm audit fix --force` would mean a Jest major release the suite is not written for.

**Not a runtime blocker.** The release evidence workflow gates on the runtime audit only
(`--omit=dev`) and records the full audit as evidence.

    tests/jest        npm audit             18 moderate (glob, see above)
    tests/jest        npm audit --omit=dev  0 vulnerabilities
    tests/playwright  npm audit             0 vulnerabilities

## Re-running

    cd tests/jest && npm audit
    cd tests/playwright && npm audit

Revisit when Jest publishes a release with patched dependencies, or when either advisory gains a
fixed version.
