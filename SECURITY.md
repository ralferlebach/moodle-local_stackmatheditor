# Security policy

This policy covers the Moodle plugin **local_stackmatheditor** (STACK Math Editor) in this
repository, including the MathQuill build it ships in `thirdparty/mathquill`.

## Reporting a vulnerability

Please report suspected vulnerabilities **privately** through GitHub's private vulnerability
reporting:

**https://github.com/ralferlebach/moodle-local_stackmatheditor/security/advisories/new**

(Repository → Security → Report a vulnerability. A GitHub account is needed.) The report is
visible only to the maintainers of this repository and to you.

Please do **not** open a public issue, pull request or discussion for a suspected vulnerability.
The public issue tracker is for ordinary bugs and feature requests; anything that could help
someone attack a Moodle site belongs in the private report.

A useful report says which version (`version.php`: release and build number) and which Moodle and
STACK versions are affected, what an attacker can do, and how to reproduce it - ideally on a test
site, never on someone else's production site.

## Who handles reports

The plugin is maintained by Ralf Erlebach ([@ralferlebach](https://github.com/ralferlebach)), who
receives and handles the private reports. There is no separate security team. Response and fix
times depend on the maintainer's availability; no fixed deadline is promised. You will get an
acknowledgement in the advisory thread and be kept informed there.

## Supported versions

Security fixes are made for the **current published release line** (Moodle plugins directory,
`main` branch) and for the `development` branch. Older release lines receive no fixes; please
update to the current release.

| Version | Status | Supported |
|---|---|---|
| 1.3.x (1.3.0, build 2026100700) | current published release | yes |
| 1.4.0 (builds 2026100801 - 2026121701) | in development on `development`, not published | yes, as the development branch |
| 1.2.x and older | earlier releases | no |

When 1.4.0 is published, 1.4.x becomes the supported line and 1.3.x is no longer supported.

The plugin supports the Moodle versions listed in `version.php` and the README.

## Disclosure

Disclosure is coordinated: a confirmed vulnerability is fixed first, then a GitHub security
advisory is published together with the release that contains the fix, with credit to the
reporter unless they prefer otherwise. A CVE is requested through GitHub's advisory process where
it applies. Please give the maintainer reasonable time to publish a fix before disclosing details
yourself.

## Scope

In scope: the code of this plugin (PHP, AMD modules, templates, the configuration page, the web
services `local_stackmatheditor_get_config` and `local_stackmatheditor_get_subscripts`, CLI
scripts) and the bundled MathQuill build.

Out of scope, please report to the respective project: Moodle core
(https://moodle.org/security), STACK (`maths/moodle-qtype_stack`), Maxima, and other plugins such
as `mod_geogebra` or StackMathGame. If you are unsure, report here; the report will be forwarded
if it belongs elsewhere.

What the release archive contains is decided by `.gitattributes` (export-ignore). It ships the
plugin's code, `amd/build`, the MathQuill build, `docs/CHANGES.md` (the rest of `docs/` stays in the
repository), and from `tests/` the PHPUnit tests
(`tests/unit`, `tests/phpunit.xml`, `tests/coverage.php`), the Behat features and the fixtures
they read (`tests/behat`, `tests/fixtures`) - Moodle's convention. It does not ship the browser,
load, upgrade, concurrency, release and security harnesses (`tests/playwright`, `tests/jest`,
`tests/load`, `tests/upgrade`, `tests/concurrency`, `tests/release`, `tests/security`), `tools/`
or `.github/`. None of the test code runs on a Moodle site in normal operation (PHPUnit and Behat
only run in their own test environments); findings in the development tooling are welcome as
ordinary issues unless they affect the CI's secrets or the release process.
