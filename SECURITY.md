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

Security fixes are made for the **current release line** published in the Moodle plugins
directory and on the `main` branch, and for the `development` branch. Older release lines
receive no fixes; please update to the current release.

| Version | Supported |
|---|---|
| 1.4.x (current) | yes |
| development branch | yes |
| 1.3.x and older | no |

The plugin supports the Moodle versions listed in `version.php` and the README.

## Disclosure

Disclosure is coordinated: a confirmed vulnerability is fixed first, then a GitHub security
advisory is published together with the release that contains the fix, with credit to the
reporter unless they prefer otherwise. A CVE is requested through GitHub's advisory process where
it applies. Please give the maintainer reasonable time to publish a fix before disclosing details
yourself.

## Scope

In scope: the code of this plugin (PHP, AMD modules, templates, the configuration page, the web
service `local_stackmatheditor_get_config`, CLI scripts) and the bundled MathQuill build.

Out of scope, please report to the respective project: Moodle core
(https://moodle.org/security), STACK (`maths/moodle-qtype_stack`), Maxima, and other plugins such
as `mod_geogebra` or StackMathGame. If you are unsure, report here; the report will be forwarded
if it belongs elsewhere.

Development tooling under `tests/`, `tools/` and `.github/` is not part of the release archive
(`.gitattributes` export-ignore) and does not run on a Moodle site; findings there are welcome as
ordinary issues unless they affect the CI's secrets or the release process.
