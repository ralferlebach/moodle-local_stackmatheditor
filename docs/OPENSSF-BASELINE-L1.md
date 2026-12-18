# OpenSSF OSPS Baseline, Level 1 (#125)

Criteria version **v2026.08.28** (https://baseline.openssf.org/versions/2026-08-28), all 24
Level-1 controls. Project entry: https://www.bestpractices.dev/projects/17699 (state when this
was written: Baseline 1 at 88 %, with QA-05.01 and VM-02.01 "Unmet").

"Badge entry" is what the entry said when it was read on 8 December 2026. Re-read on 14 December
2026 from the public JSON (https://www.bestpractices.dev/en/projects/17699.json): all 24 entries
unchanged (compared row by row), Baseline answers 21 Met, QA-05.01 and VM-02.01 Unmet, BR-01.02
and BR-01.03 open; the passing level still at 0 % with every answer "?". Nothing here claims
what is stored online after that date.

Private reporting channel, checked on the development candidate on 14 December 2026 without a
report: GitHub's public API `repos/ralferlebach/moodle-local_stackmatheditor/private-vulnerability-reporting`
answers `{"enabled": true}`; the form linked in SECURITY.md
(`/security/advisories/new`) asks a visitor to sign in (HTTP 403 without a session), as GitHub
does for every private report. SECURITY.md names the contact, the channel, the scope and the
disclosure handling; `tests/jest/docs_package_smoke_125.test.js` checks that its links resolve
and that it ships in the release archive. "Status here"
is the state of this candidate with its evidence. Repository settings (MFA, rulesets, secret scanning) are the owner's and cannot be seen
in the code; they are marked as the owner's statements.

| Control | Requirement (v2026.08.28) | Badge entry 17699 | Status here | Evidence | Where |
|---|---|---|---|---|---|
| OSPS-AC-01.01 | When a user attempts to read or modify a sensitive resource in the project's authoritative repository, the system MUST require the user to complete a multi-factor authentication process. | Met | Met | Owner: 2FA with passkey/security key and authenticator app for the only account with access (badge entry). | repository setting |
| OSPS-AC-02.01 | When a new collaborator is added, the version control system MUST require manual permission assignment, or restrict the collaborator permissions to the lowest available privileges by default. | Met | Met | Owner: no further collaborators; GitHub requires an explicit invitation with a chosen role. | repository setting |
| OSPS-AC-03.01 | When a direct commit is attempted on the project's primary branch, an enforcement mechanism MUST prevent the change from being applied. | Met | Met | Ruleset "Protect main": pull request required, no bypass (badge entry, owner screenshot). Note: the badge entry's justification text for AC-03.01 repeats AC-02.01's; the AC-03.02 text describes this control. | repository setting |
| OSPS-AC-03.02 | When an attempt is made to delete the project's primary branch, the version control system MUST treat this as a sensitive activity and require explicit confirmation of intent. | Met | Met | Ruleset "Protect main" blocks deletion, empty bypass list. Note: the badge entry files this text under BR-01.01. | repository setting |
| OSPS-BR-01.01 | When a CI/CD pipeline operates on untrusted metadata, those parameters MUST be sanitized and validated prior to use in the pipeline. | Met | Met | Every workflow expression reaches scripts only through env (check_workflows.py R2, inventory of 322 expressions); the release ref is validated (valid-ref.sh) and resolved with --end-of-options; 35 tests. docs/SUPPLY-CHAIN.md. The badge entry needs this justification (it currently carries AC-03.02's). | .github/tools/check_workflows.py, .github/tools/valid-ref.sh, tests/security/workflow_checks_test.sh |
| OSPS-BR-01.03 | When a CI/CD pipeline operates on untrusted code snapshots, it MUST prevent access to privileged CI/CD credentials and assets. | ? | Met | Untrusted PR code runs only in pull_request workflows with read-only token and no secrets; no pull_request_target (R5); persist-credentials false (R4); write tokens only in release publish (tags/dispatch) and Scorecard; workflow approval for outside contributors and read-only default token (owner settings). | docs/SUPPLY-CHAIN.md |
| OSPS-BR-03.01 | When the project lists a URI as an official project channel, that URI MUST be exclusively delivered using encrypted channels. | Met | Met | GitHub, moodle.org/plugins, bestpractices.dev, coveralls.io: HTTPS only. | README.md |
| OSPS-BR-03.02 | When the project lists a URI as an official distribution channel, that channel MUST be protected from adversary-in-the-middle attacks using cryptographically authenticated channels. | Met | Met | Releases on GitHub and moodle.org/plugins over HTTPS (authenticated TLS). | README.md |
| OSPS-BR-07.01 | The project MUST prevent the unintentional storage of unencrypted sensitive data, such as secrets and credentials, in the version control system. | Met | Met | Secret scanning and push protection (owner); .gitignore keeps config/credentials out; CI uses only GITHUB_TOKEN; no secret in the repository (Semgrep registry rules, Scorecard). | .gitignore |
| OSPS-DO-01.01 | When the project has made a release, the project documentation MUST include user guides for all basic functionality. | Met | Met | README.md: installation, configuration (site, activity, question), use, conversion rules, pitfalls. | README.md |
| OSPS-DO-02.01 | When the project has made a release, the project documentation MUST include a guide for reporting defects. | Met | Met | README.md "Bug and problem reports"; CONTRIBUTING.md (what a report contains). | README.md, CONTRIBUTING.md |
| OSPS-GV-02.01 | The project MUST have one or more mechanisms for public discussions about proposed changes and usage obstacles. | Met | Met | GitHub issues and pull requests. | issues |
| OSPS-GV-03.01 | The project documentation MUST include an explanation of the  contribution process, or clearly state that public contributions are not accepted | Met | Met | CONTRIBUTING.md: process (PR against development, main by PR only), requirements, CI. | CONTRIBUTING.md |
| OSPS-LE-02.01 | The license for the source code MUST meet the OSI Open Source Definition or the FSF Free Software Definition. | Met | Met | GPL-3.0-or-later (OSI and FSF). | LICENSE |
| OSPS-LE-02.02 | The license for the released software assets MUST meet the OSI Open Source Definition or the FSF Free Software Definition. | Met | Met | The release ZIP contains the same licence (LICENSE, headers); bundled MathQuill (MPL-2.0, with its Symbola fonts) is declared in thirdpartylibs.xml. | thirdpartylibs.xml |
| OSPS-LE-03.01 | The license for the source code MUST be maintained in the corresponding repository's LICENSE file, COPYING file, LICENSES/ directory, or LICENSE/ directory. | Met | Met | LICENSE in the repository root. | LICENSE |
| OSPS-LE-03.02 | The license for the released software assets MUST be included in the released source code, or in a LICENSE file, COPYING file, or LICENSE/ directory alongside the corresponding release assets. | Met | Met | LICENSE is part of the release archive (not export-ignore). | .gitattributes |
| OSPS-QA-01.01 | The project's source code repository MUST be publicly readable at a static URL. | Met | Met | https://github.com/ralferlebach/moodle-local_stackmatheditor | repository |
| OSPS-QA-01.02 | The version control system MUST contain a publicly readable record of all changes made, who made the changes, and when the changes were made. | Met | Met | public git history. | repository |
| OSPS-QA-02.01 | When the package management system supports it, the source code repository MUST contain a dependency list that accounts for the direct language dependencies. | Met | Met | version.php ($plugin->dependencies: qtype_stack), thirdpartylibs.xml, tests/jest and tests/playwright package.json/lock, .github/sast/composer.json/lock, .github/semgrep and .github/tools requirements. | version.php |
| OSPS-QA-04.01 | Projects with multiple repositories MUST document a list of codebases that are part of the project. | Met | Met | README.md and thirdparty/readme_moodle.txt name the MathQuill fork https://github.com/ralferlebach/mathquill as the second codebase. | README.md |
| OSPS-QA-05.01 | The version control system MUST NOT contain generated executable artifacts. | Unmet | Deviation | Decision below: amd/build (Moodle's required AMD build output) and thirdparty/mathquill (vendored fork build) stay in the repository; both are reproducible and checked. | this section |
| OSPS-QA-05.02 | The version control system MUST NOT contain unreviewable binary artifacts. | Met | Met | Six binaries, each reviewable and listed with sha256 (docs/BINARY-INVENTORY.md; the sixth is the GeoGebra test applet `tests/fixtures/geogebra/angle.ggb`, 568 bytes, a zip of XML, build 2026120801); tests/security/binary_inventory_test.sh fails on any new or changed binary. | tests/security/binary-inventory.sha256 |
| OSPS-VM-02.01 | The project documentation MUST contain security contacts. | Unmet | Met | SECURITY.md "Who handles reports": Ralf Erlebach (@ralferlebach) via GitHub private vulnerability reporting. The badge entry is still "Unmet" and can be switched with this file. | SECURITY.md |

## What changes in the badge entry

* **VM-02.01** can be set to Met with `SECURITY.md` (security contact and private channel).
* **QA-05.01** stays a documented deviation (`docs/BINARY-INVENTORY.md`): the AMD build output and
  the vendored MathQuill build are required by Moodle's plugin conventions; both are reproducible
  and verified in CI.
* **BR-01.01, AC-03.01, AC-03.02:** in the entry as read on 8 December 2026 the justification
  texts were shifted by one row. Prepared texts for the owner to enter, one per control (not
  entered from here):
  * AC-03.01: "The ruleset 'Protect main' requires a pull request for every change to main and has
    an empty bypass list, so a direct commit to main is rejected."
  * AC-03.02: "The ruleset 'Protect main' blocks deleting main; its bypass list is empty."
  * BR-01.01: "Workflow expressions reach scripts only through environment variables (checked by
    .github/tools/check_workflows.py, rule R2); the release ref is validated by
    .github/tools/valid-ref.sh and resolved with --end-of-options; tests in
    tests/security/workflow_checks_test.sh. See docs/SUPPLY-CHAIN.md."

Level 2 and 3 controls are outside the 1.4 scope. Several are already covered by this candidate
(AC-04.01/02 read-only default permissions, BR-05.01 locked dependencies, GV-03.02
CONTRIBUTING.md, QA-06.01-03 CI and test policy, VM-03.01 private reporting).
