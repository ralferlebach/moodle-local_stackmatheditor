# Session 039 - build 2026123100: device tests as far as they can be automatic

**Branch:** `development` (working tree on e6bed8b, nothing committed or pushed)
**Date:** 2026-12-31
**Plugin version:** 2026123100 (release 1.5.0)
**Predecessor:** 1.5.0, build 2026123000.
**Order:** the owner cannot test on devices in the next days: automate the controller first of all; say whether a recording of
the input is needed. And the red run of the pull request to `main`.

## 1. The red run

| Job | Cause | Now |
|---|---|---|
| Release artefact | `INPUT-METHODS.md` ships and was not in the workflow's list | In the list; `docs_package_smoke_125` runs the step's own patterns against the archive |
| Three upgrade jobs | `check-components.sh` expected three `version.php` in releases that have one | Releases before the subplugins have one |
| npm audit | `glob`, `minimatch` in the test tools | Updated |
| PHPUnit, one cell | STACK's Maxima process ended at its start (`could not write to the CAS process`) | Not of the plugin; the cell has to run again |

The jobs were replayed with the workflow's own scripts: archive, and the three upgrades on Moodle 4.5 (PostgreSQL from
2026122400 and 2026122900, MariaDB from 2026122900 with a stored `betrag`).

## 2. Devices

- `controller.spec.js`: Firefox has a test service that adds a controller below the page. Until now
  `navigator.getGamepads` was replaced. Found: a browser calls a trigger pressed from an eighth of its way on.
- WebKit profile: 6 specs as an iPhone.
- The replay clicks where the device clicked, and the click on "Next page" went nowhere: closing the keys moved the page
  between mouse down and mouse up. `method.js` waits with that until the click is through. The first test for it could
  not reach the button in a wide window at all: `padding-bottom` of a body with a fixed height makes no room. The
  helper `toSummary()` had taken the focus away before every click, so no test had seen either.
- Firefox on Moodle 5.3 had never run. Two tests were wrong there: Moodle's own drawer is 4 pixels too wide (WebKit,
  too), and a tap on a page that is still scrolling is a "stop" for the browser.
- `tests/device/record.js` and `recording.spec.js`: record on a device, play here. No debug option in the plugin: it
  would be code for every student that only a test needs.

Not possible here: Safari itself, the keyboards and gestures of iOS and Android, the driver of a real controller.

## 3. Open

- `docs/MANUAL-ACCEPTANCE.md`, section 2b, on devices, by the owner.
- The runs on GitHub on the commit of this build.
