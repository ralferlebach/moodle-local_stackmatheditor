# Session 032 - build 2026122500: release evidence and tool vulnerabilities (#163, #164)

**Branch:** `development` (working tree on f3ffc58, nothing committed or pushed)
**Date:** 2026-12-25
**Plugin version:** 2026122500 (release 1.4.0)
**Predecessor:** the delivery 2026122400-r2 (session 031), committed by the owner as 70b2c21, merged with
`main` in f3ffc58; tree 37f5737.
**Order:** `SME_1.4_ReAudit_2026122400-r2_Abschlussauftrag_2026-12-25.md` (#163 R1-R3, #164) and the owner's
answers of the same morning.

## 1. Owner decisions

- The release stays 1.4.0; the build number goes on counting. (The order says "no version change"; the
  owner's own answer came with it and decides.)
- The advisories are to be fixed, not accepted.
- jQuery stays the version Moodle ships, and Dependabot is to leave out new major versions as long as
  Moodle prescribes it.
- An npm override for glob and minimatch in `tests/jest`, the one exception to #147.

## 2. Decisions

- **parse5:** no override. Jest publishes the environment without a fixed jsdom
  (`@jest/environment-jsdom-abstract`). jsdom 27 and later report each of their own errors twice through it;
  `jsdom_environment.js` forwards them once, so no test had to change.
- **Semgrep:** a lock with newer mcp and wcmatch was built and gave the same results, but Semgrep's own
  ranges forbid it, and the order rules that out. The engine alone needs neither. It is Semgrep's own
  program from the same wheel. The negative tests and a comparison finding by finding showed four
  differences, all handled in `run-semgrep.sh`: `--json-output` is accepted and writes nothing (one run
  per format); with `--error` a SARIF run counts findings that have a reasoned exception (JSON decides,
  the two are compared); of two rules with the same id one is dropped (the ids are made different, and
  the rules used are compared with the rules given); `.min.js` is not taken for JavaScript
  (`--scan-unknown-extensions` for MathQuill). After that both give the same findings, also on the test
  files of all 85 rules.
- **R1:** the checkout is compared with the commit of the run before anything of it is executed.
- **R2, R3:** `.github/tools/release_evidence.py`. A valid npm report covers as many packages as the lock file
  has; that also finds a partial answer.

## 3. Counter-checks

- The old evidence workflow ends green in 40 cases of the new regression that have to be red.
- Of six faults put into the new workflow, four are found by the regression. The other two (the audit or
  the required runs may fail) change nothing: the completeness check stops the run all the same.

All full runs: completion matrix.
