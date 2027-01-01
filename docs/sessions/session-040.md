# Session 040 - build 2027010100: the re-audit of 01.01.2027

**Branch:** `development` (working tree on e6bed8b, nothing committed or pushed)
**Date:** 2027-01-01
**Plugin version:** 2027010100 (release 1.5.0)
**Predecessor:** 1.5.0, build 2026123100 (delivered on 31.12.2026, not pushed; contained in this one).
**Order:** the rework order on build 2026123000 with its register, and the log of run 52963439026 (the same as on
31.12.2026).

## 1. The conflict while saving (#178 AK04)

The writer gave up correctly, and nobody had looked at the page: `configure_controller::handle()` passed the exception
on. Now `save()` turns `locktimeout` - and only that - into a message above the filled form. The test with the old
controller ends on Moodle's error page. Both levels, with and without a row before; the other level's row is compared, too.

## 2. "Could not write to the CAS process" (#179)

One cell of ten, one test of 607 (`attempt_view_168_test::test_question_that_depends_on_the_previous_one`). STACK throws this
when the first write into the pipe fails: errno 32, the process has ended.

First finding, and wrong: the cell was rebuilt (Moodle 5.3, PHP 8.4.29, MariaDB 11.4, Maxima 5.46.0), four full runs in the
original order, 30 of the test alone and 6,000 starts of Maxima passed, so it looked like a single failure. Then the same
error came in the same test on Moodle 4.5 while two browser runs kept the machine busy.

Cause: the test did not set up the CAS. The installation of the PHPUnit site stores
`timeout ... <dataroot>/stack/maxima_opt_auto`, and the first reset of the data directory deletes that file. `timeout` ends at once.
PHP is mostly faster with its write, then STACK gets a shell's error message for an answer and the question simply has no CAS; on
a busy machine it is slower, and the test ends. Logged over the whole suite: 85 of 613 starts went to the missing
image, from 4 classes; run one by one, from 17 (STACK keeps the settings of the first call for the whole process, so the
others lived on what an earlier class had set up).

Now `tests/classes/real_cas.php` sets up the CAS of config.php in all 20 classes that let STACK work: 704 starts, none
missing. Eight runs each of the class under load: before 4 red, now none. The dependent question is answered and graded by
STACK in the test, not only closed. `real_cas_test` starts the command and writes after 50 ms, and looks for classes that
start attempts without it. Nothing is repeated, skipped or asserted more loosely. In the plugin itself nothing was wrong.

## 3. Single figures (#178 AK02)

Every branch that no test takes was looked at, file by file. Added where somebody would notice: no method ticked, names that
are none, fields that were not sent, the setting of the site, an uninstalled method, signs and indices on the Flick
keys, clicks with and without a pointer, a whole vector selected, fields and places that are gone. Found on the way: the A
button of a controller while the keyboard of the device is open. Five checks without effect were removed. The rest is listed
with the delivery, for the owner.

## 4. Uninstalling a method (S00.V01)

Done on a site: with the folder still there nothing changes for students and Moodle installs the method again with the next
upgrade; with the folder removed a level that allows only this method leaves the STACK input; every stored list keeps the
name, and with the folder back all is as before. In `docs/INPUT-METHODS.md`.

## 5. The package (#163, #172)

The release workflow never looked at the documents; only the pull request to `main` did. `check-components.sh package` is the one
place now, and `package_components_test.sh` gives it packages with one fault each. The bill of materials lists the input
methods. The jobs of `release-artefact.yml` were replayed with the real ZIP: installation and smoke on 4.5 and 5.3, four
upgrades, the unit tests from the archive.

## 6. Browsers

The whole Chromium profile on 4.5 and 5.3 and the whole Firefox and WebKit profiles on 5.3. One test failed once, on 5.3 under load:
`recording.spec.js` pressed "Finish attempt" where it had been; STACK's feedback had arrived in between and moved the page. The
replay waits for the feedback now. A fault of the test tool.

## 7. Open

Devices (`docs/MANUAL-ACCEPTANCE.md`, section 2b), the runs on GitHub on the commit of this build, and what only a merge, a tag
or a release can show.
