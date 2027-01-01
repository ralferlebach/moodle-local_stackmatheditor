Changes
=======

All notable changes to **local_stackmatheditor**, newest first. The short version is in the
README under *Motivation for this plugin*; this file is the full record, version by version.

Version numbers follow `version.php`: the release name (`1.5.0`) and the build
(`YYYYMMDDNN`).


1.5.0 (2027010101) - stable
----------------------------

Build 2027010101 continues on build 2027010100. It fixes one touch defect found by the full Playwright run (#117, #118)
and settles that run; no PHP, no new string, no table or column, no upgrade step.

* **Touch, vector chooser (#117):** two quick taps on two formula cells counted as a double tap even when another
  element (a toolbar button) was tapped between them. On a 380&nbsp;px touch screen the vector chooser then offered
  "column" where "row" was tapped. A double tap now counts only when the two taps follow one another with nothing
  pressed in between.
* **Browser tests:** two timing faults in the test harness itself (not the plugin) were removed so the full
  Playwright run is stable: the structure tests wait for the MathJax-typeset page to stand still before clicking, and
  the controller tests wait for the drawn frame instead of a fixed delay.
* **Security:** a dynamic penetration test of the plugin on running Moodle 4.5 and 5.3 found no exploitable
  weakness (IDOR, CSRF, privilege escalation, open redirect, XSS, hostile stored config, direct PHP calls, browser
  storage); see the delivered pen-test dossier.


1.5.0 (2027010100) - stable
----------------------------

Build 2027010100 continues on build 2026123100 with the re-audit of 01.01.2027. One new string (`config_busy`), no new table
or column, no upgrade step.

* **Two people save the same settings (#178):** who came second got Moodle's error page and lost what was entered. The
  form stays now, filled as it was, and says that nothing was saved. Nothing was ever written in this case.
* **Controller (#118):** with the keyboard of the device open, the A button wrote the symbol of a key that could not be
  seen. The press brings the keys back now, and the next one writes.
* **Web services (#133, #182):** `db/services.php` names the capability `get_config` asks for, and says why
  `get_subscripts` has none that holds for every call. What the functions check has not changed.
* **Checks without effect removed:** three in the setting for the symbol groups, one in the formatted free-text editor, one
  in the page footer. The same was decided before or after them.
* **README, `docs/INPUT-METHODS.md`:** the browser keeps the name of the input method, not a switch; what uninstalling a
  method does, in contrast to switching it off. The comment of `adaptivequiz_view` names its checks in their order.
* **Release check (#163, #172):** the release workflow refuses a document that is not one of the five that ship; until now only
  the pull request to `main` did. Both ask one script, whose test takes packages with one fault each. The bill of
  materials lists the two input methods with their build.
* **Unit tests (#179):** "could not write to the CAS process", one red cell of ten. Seventeen test classes had not set up the
  CAS and started a Maxima image that Moodle deletes with its test data. Mostly nobody noticed, and the questions of
  those tests had no CAS. All of them use the real one now (`tests/classes/real_cas.php`), and a test watches over it.
* Two comments in the workflows still spoke of an expected skip.


1.5.0 (2026123100) - stable
----------------------------

Build 2026123100 continues on development e6bed8b (build 2026123000). Three faults of the Flick keys and the controller,
found by tests that do more of what a device does; the rest is tests and workflows. No new string, table, column or
upgrade step.

* **Flick keys (#117), first click lost:** with the keys open, a click on "Check" or "Next page" could go nowhere. The
  keys closed while the button of the mouse was down, the page moved by 35 pixels or more, and the click missed. The page
  keeps its form now until the click is through.
* **Flick keys (#117), end of the page:** in a wide window the lowest part of the page could not be scrolled out from
  under the keys, because Moodle gives the page the height of the window.
* **Controller (#118):** a finger that only rests on a trigger (LT, RT) no longer changes the keys. Browsers report an
  analogue trigger as pressed from about an eighth of its way on; now half of the way counts.
* **Controller tests without a controller (#118):** `controller.spec.js` drives Firefox's real Gamepad API with a
  virtual controller.
* **WebKit (#117):** the input methods run in the engine of Safari, as an iPhone, on Moodle 4.5 and 5.3: a new cell of
  `playwright.yml`, required for a release like the others.
* **Recordings from devices:** `tests/device/record.js`, a tool for test sites, notes on a device what went in and what
  came out; a test plays the file and compares. It is not in the release, and the plugin does not know it.
* **Main workflow:** the package check knew four of the five documents that ship; the upgrade jobs expected the
  subplugins in releases that have none. Both failed on the pull request to `main`.
* **Coverage (#133):** Xdebug's "line 0" no longer counts, so the figures are those of the coverage service. The
  report capability of an adaptive quiz that is not installed has a test.
* Test tools: `glob` and `minimatch` in versions without a known advisory.


1.5.0 (2026123000) - stable
----------------------------

Build 2026123000 continues on development b48b656 (build 2026122901) with the re-audit of 30.12.2026: the issues #117,
#118 and #133. No new strings (one hint is shorter), no new table or column, no upgrade step.

* **Undo gave STACK the old number:** in an input of one line, undo and redo between numbers that differ only in their
  last digits (`a*77` and `a*7`) changed the formula and not the answer. MathQuill exchanges such digits without
  reporting it. The same held for a proposed formula. Several lines and equation systems were not affected.
* **Variables with more than one index:** `v_x_y_2` was inserted as `v_x_y2`, and a stored `a_b_c` became `a_bc` as
  soon as the student went on writing (the latter in 1.4, too). Integrals and derivatives know the question's names
  as a whole: `d Kosten` was read as `d K` times `osten`.
* **Flick keys (#117):** "ABC" did nothing when it was touched, because the click that browsers send after a touch hit
  "Flick" at the same place; "done" could press a button of the page in the same way. A touch beside a short formula
  no longer takes the keys away. A finger that moved exactly 18 pixels still taps. A hint above the keys no longer
  moves the field away from the finger that is about to tap again. Where a page exchanges the question, the keys
  of the old one are gone in Firefox, too.
* **Controller (#118):** a button that is held when the field gets the focus, the page becomes visible, the controller is
  connected again or another one takes over no longer writes, deletes or leaves the field. It counts when it is
  pressed anew. What every button and stick does is in `docs/INPUT-METHODS.md`.
* **Plugin overview:** an input method that was switched off in the settings stayed "enabled" there. Its row has a
  link to the setting now.
* **No questions about tables while a page is built:** STACK's tables are there because STACK is required;
  `mod_adaptivequiz` is recognised by its version and its classes. Upgrade, privacy and the command line still look.
* **CodeQL:** the reported line (`js/incomplete-sanitization`) is gone. It was no hole - names consist of letters, digits
  and underscores -, but it was the place of the fault with several indices.
* **Coverage (#133):** the documents say what is measured: for PHP, statements are the executable lines of Xdebug, one
  measurement and not two; for JavaScript the common figure of modules and MathQuill changes counts.
* Four files of 1.4 that had stayed in the repository are gone (`db/removed_files.txt`).


1.5.0 (2026122901) - stable
----------------------------

Build 2026122901 continues on 1.4.0 (build 2026122900). No new table or column. One upgrade step (2026122901): the
site's permission to switch the editor off becomes the list of input methods, on the site and in every stored
configuration; two groups are added to the stored symbol groups. New strings (en, de).

**An update changes nothing for students at first.** The Flick keys are installed and not allowed.

* **Input methods (#117):** the editor is a framework now. What a student types with is a subplugin of type
  `smeinput` in `input/`: `softkeyboard`, the toolbar as before, and `flick`, new. Students choose at the field, or
  work without the editor; site, quiz and question say what may be chosen, and what applies is what all of them
  allow. A method that fails is replaced by the toolbar where that is allowed, else by the STACK input; the answer
  stays. How to write another one: `docs/INPUT-METHODS.md`. New event `stackmatheditor:method`.
* **Flick keys (#117):** a tap writes the symbol in the middle of a key, a flick one of the eight around it,
  holding the key keeps them open to be tapped. Arrangements for a phone upright, a phone on its side and a tablet;
  no symbol lies outside the window. "ABC" gets the keyboard of the device, "Flick" the keys. Everything can be
  done without a flick, with the keyboard and with a screen reader.
* **Controller (#118):** the left stick chooses a key, the right stick a symbol. Only while the field has the focus,
  and only controllers whose buttons the browser knows.
* **Undo and redo** for symbols, structures, lines, equation systems and matrices, with every input method: 100
  steps, Ctrl+Z, Ctrl+Y, Ctrl+Shift+Z. The history is the answer's and is gone with the page.
* **Something selected goes into a symbol:** brackets, fraction, root, power, function and integral take in what is
  selected. Until now the buttons deleted it. A double tap selects, further taps select more, dragging works too.
* **Lines:** up and down go to the next line; commands for new, empty and deleted lines and equations.
* **Variables** per site, quiz and question, up to five and four, for the keys of an input method. A name such as
  `Kosten` goes to STACK as a whole in every variable mode.
* **New symbols:** factorial and binomial coefficient (group "Combinatorics", off by default). The groups
  "Numbers" and "Letters" are for input methods with keys of their own; the toolbar does not show them.
* **Prepared for 1.6 (#119, #120):** an input method can propose a whole formula; the student confirms it first.
* **#182:** of two running attempts at an adaptive quiz the page data follows the one the module itself shows.
* **Coverage minimum (#133):** 95 % of the lines and statements, PHP and JavaScript each, subplugins included
  (1.4: 85 %).
* **Release run:** the smoke test writes STACK's Maxima settings before it imports a question and says why an import
  failed; the tests from the ZIP have the adaptive quiz; the package may contain exactly its own input methods.


1.4.0 (2026122900) - stable
----------------------------

Build 2026122900 continues on development 4be4119 (build 2026122800) with the re-audit of 28.12.2026: the issues
#181, #182, #178 and #179. No new strings, no new table or column.

* **What an operator applies to (#181):** a space that means nothing no longer changes the answer. `6 ÷ ⅔` typed
  with a space after the division sign was sent as `6/(2)/(3)`, which is 1 and not 9; `(⅔)²` with a space before
  the exponent as `2/3²`; roots, powers, factorials and mixed numbers the same way. A search with some 38 000
  generated formulas found more of the kind, without any space: per cent and an absolute value after a division
  sign (`6 ÷ 50 %`, `x ÷ |3|`), a mixed number after a multiplication sign, the factorial of a power, the
  power of an overlined sum. All are sent with the brackets they need.
* **What the editor shows of a stored answer (#181):** `4·½` came back as the mixed number `4½` and was sent as 4.5 when
  the student went on; `2(1+½)`, `(1+½)²` and `√(1+½)` were drawn without their brackets. They are drawn as STACK
  reads them. Free text had the same faults with `6/⅔` and the factorial of a power.
* **Answers already stored are not changed, and grades are not touched.** Every earlier build of 1.4.0 and release
  1.3.0 have faults of this kind. Whether attempts are graded again is for the teacher or the site to decide.
* **Adaptive quiz (#182):** data about a running attempt is put into the attempt page of the user who may continue it,
  and into no other page of the activity. The same check answers the web service `get_subscripts`.
* **#178:** the branch figure of the PHP coverage follows a fixed rule: only loops listed with a reason are left out, and the
  raw figure stands beside it in every report. Tests for ways nobody had taken; both figures rise.
  A setting's markup that closes too many elements is left as it is instead of being cut.
* **#179:** the evaluations of `npm audit` and CodeQL refuse a report that contradicts itself or that they cannot place.


1.4.0 (2026122800) - stable
----------------------------

Build 2026122800 continues on development a323719 (build 2026122700) with the re-audit of 28.12.2026 and
the issues #178 and #179. No new strings, no new table or column.

* **Answers that were read differently from what the formula showed (found with #178):** what stands next to a
  fraction or a root now applies to all of it. `(2/x)³`, written as a fraction with a power, was sent to
  STACK as `(2)/(x)^3`, which is `2/x³`; `6 ÷ ⅔` as `6/(2)/(3)`, which is 1 and not 9; the square of a cube
  root as `x^((1/3)^2)`; a mixed number after `÷` was no mixed number. They are sent with the brackets they
  need. In free text the power of a fraction had the same fault. **Answers already stored are not
  changed.** A stored `(2)/(x)^3` is now shown as what STACK reads, `2/x³`, and stored values such as
  `sin(x)/(2)` or `log(x)/(log(2))`, which the editor could not draw, are shown.
* **Relation systems in a one-line input (found with #178):** the toolbar writes into the row the cursor is in.
  Its buttons did nothing there.
* **#168:** the web service `get_config` follows the quiz attempt exactly.
* **#171:** the upgrade test expects what the change promised: a stored norm function stays, a new site
  follows the vector format. It also upgrades from the tagged 1.4.0 and from a site with a name of its own.
* **#178:** the coverage is measured and enforced per functional domain: sixteen domains and the changes of
  the MathQuill fork, each above 90 % in every figure. The command line scripts are measured as processes of
  their own. Code no supported version could reach is gone instead of being left out of the figures.
* **#179:** CodeQL (advanced setup) analyses JavaScript, Python and the workflows. `CI complete`, `npm audit`,
  `Static rules`, `Workflow lint` and `CodeQL` report on every pull request to `main`, each exactly once and
  never skipped. What CodeQL found is fixed or, once, explained in `.github/codeql/triage.json`.
* **#170:** the browser tests press *Check* only once STACK's validation is typeset as well. The button moved when
  MathJax drew the formula between the press and the release. Every test that clicks *Check* waits the same way now.


1.4.0 (2026122700) - stable
----------------------------

Build 2026122700 continues on development c386ee2 (build 2026122501) with the findings of the self-audit
of 25.12.2026 and its re-audit. No database change, no new strings; 97 unused strings are gone.

* **Requirement (#176):** the plugin now needs **STACK 4.15.0** (build 2026111800). On a site with an older
  STACK Moodle does not install or update the plugin: update STACK and the plugins it depends on
  first. The former minimum had never been tested. The CI checks exactly the declared minimum in a cell
  of its own, and its log names the STACK build of every test site.
* **Security (#168, #169, #175):** what the plugin tells the browser about the questions of an attempt
  follows the quiz's own view: the page shown, the navigation method, questions that depend on the
  previous one, the review options and rights. That holds for the data of the attempt and review pages,
  the configuration links and the web services `get_config` and `get_subscripts`; a request they do not
  answer gets the same empty answer whatever the reason. The configuration page of an activity looks up
  no question. Teachers who prepare, preview or grade a quiz see what they saw before.
* **#171:** the function a norm `‖v‖` is written to follows the vector format on a new site, as the help
  always said: `Length` with vectors as lists, `norm` with vectors as matrices. A site that has a name
  stored keeps it - `norm` too, which earlier builds stored as the default. To switch such a site to the
  automatic choice, empty the setting *Maxima function for a norm*.
* **#174:** the width rule for the formatted free-text editor applies to this plugin's editor only, not
  to other TinyMCE editors in a question. The README says what the plugin keeps in the student's browser,
  where and for how long.
* **#173:** removed what nothing used: 97 language strings, four PHP helpers, one AMD module and the
  geometry part of another. The web service `get_config` stays a supported interface and is documented
  as one.
* **#172:** a release carries a software bill of materials (SBOM, CycloneDX) of exactly its ZIP, with the
  origin and licence of the bundled MathQuill fork; the development tools are listed separately. Without a
  valid one the release workflow stops.
* **#170:** browser tests type only once Moodle's page scripts are done, press *Check* only once STACK's
  validation is in, and check the request that was sent and what is stored.


1.4.0 (2026122501) - stable
----------------------------

Build 2026122501 continues on development 2ca056e (build 2026122500) with two browser tests that acted
before Moodle's page was ready. What a site gets differs from build 2026122500 only in the version
number and this file. No database change, no new strings.

* **#166:** the two tests of the quiz's autosave with the formatted editor wait until the quiz watches
  TinyMCE. The quiz looks for it only every 500 ms; text typed before that starts no autosave.
* The tests of permissions, toolbar layout, JSXGraph and the German keyboard wait until Moodle's page
  scripts are done. Boost moves the focus to the course index button shortly after the page load, and
  keys pressed before that went there instead of into the matrix chooser.


1.4.0 (2026122500) - stable
----------------------------

Build 2026122500 continues on development f3ffc58 after the release attempt of 24.12.2026. It changes
the build and test tools and the documentation; what a site gets differs from build 2026122400 only in
the version number and this file. No database change, no new strings.

* **#163:** the release workflow no longer stops at its own unfinished run, at an earlier attempt or at a
  run of a deleted tag. It asks for the required workflows and the release evidence on the tagged commit,
  as before, and for nothing else. Started by hand on a tag it builds only the tagged commit.
* **#163:** the release evidence certifies only the commit it was started on. An audit that gave no valid
  result (network error, empty or cut-off answer, a lock file left out) is red instead of "no findings",
  and so is evidence that is incomplete or was not uploaded.
* **#164:** no known vulnerability is left in the test and build tools. jsdom 31 with parse5 8.1.1 in the Jest
  tests; Semgrep's scan engine without its Python packages (mcp, wcmatch); glob 15 and minimatch 11 for
  Jest. None of it was ever part of the plugin.
* Updates: semver 7.8.6 (#157), setup-php 2.41.0 and action-gh-release 3.1.1 (#159), Guidepup 0.41.1 and
  its Playwright binding 0.22.0 (#160), Playwright 1.66.1 (#161), Semgrep 1.190.0 (#162). jQuery stays
  3.7.1 in the tests, the version every supported Moodle ships (#158); Dependabot no longer proposes a
  new major version of it.
* A browser test with the editor off waits until STACK listens to its inputs (`structures.spec.js`).


1.4.0 (2026122400) - stable
----------------------------

Build 2026122400 continues on development d841217 (build 2026122303) with the stable re-audit of
24.12.2026: the way back from the STACK input for relation systems (#77). No database change, no
new strings.

* **#77:** a relation system whose editor is running follows what a script writes into its STACK input,
  as the one-line and the multi-line editor do. Before, the rows kept the old answer, and Check wrote
  it over the newer one. Only rows whose part changed are drawn again; the student keeps the place,
  nothing is written back and nothing is validated twice. A value the rows cannot show gives the
  student the STACK input.
* **#77:** Check and the switch no longer write the state of a relation system or a one-line editor over
  a value that was written later without an event.
* A relation system reduced to one row is shown without the brackets it is written with.
* Documentation: the residual risks, the manual acceptance and the note on right-to-left languages
  say what is the case now (Firefox runs on GitHub, no manual acceptance is owed for 1.4.0, an
  automated right-to-left check exists).


1.4.0 (2026122303) - stable
----------------------------

Build 2026122303 continues on development aa23628 (build 2026122302) with the third stable re-audit
of 23.12.2026: the last case of #154. No database change, no new strings.

* **#154:** the STACK input is usable while its editor is being built, so its value can change in that
  moment. The editor now stands for the value the input has when it takes its place. Before, the
  rows of a relation system still came from the old answer, and the next edit of one row wrote the
  other old rows over the new answer; a multi-line input, and a one-line input that was empty, did
  so when the value was written without an event. A new value the editor cannot show keeps the STACK
  input. The same holds when the editor starts switched off and is switched on later.
* **#154:** relation systems and multi-line inputs compare the input with the value their rows were
  read from, no longer with the value at the last switch-off.


1.4.0 (2026122302) - stable
----------------------------

Build 2026122302 continues on development 06b806e (build 2026122301) with the second stable re-audit
of 23.12.2026: the rest of #154. No database change, no new strings.

* **#154:** an editor that starts switched off and is switched on checks that the stored answer is
  visible in it, also when the answer was not changed meanwhile. Before, the check was skipped
  together with the rebuild for relation systems and multi-line inputs, and an incomplete answer
  (`x=2^`) disappeared behind an empty editor. An editor whose answer is unchanged is still not
  rebuilt.
* **#154:** the STACK input is hidden only when the editor has shown what it took over. Before, it was
  hidden as soon as the editor was built, and came back a moment later if the check failed. Until
  then the editor is laid out but invisible; the change is one step. An input that is locked while its
  editor is being built keeps its field, without a notice.
* Tests: what `page_helper` puts into the page comes back unchanged and cannot end its script
  element (end tag, quotes, backslashes, Unicode); every `@package` tag of the plugin names
  the plugin.


1.4.0 (2026122301) - stable
----------------------------

Build 2026122301 continues on development d9c190f (build 2026122300) with the stable re-audit of
23.12.2026: the rest of #153 and #154. No database change, no new strings.

* **#153:** a restored row of which nothing valid is left is not stored. Before, it was restored as an
  empty configuration, and in a backup with two rows for one scope the newer, unusable one could
  replace the valid one. An empty configuration (`{}`, and `[]` of earlier versions) is still a
  configuration: it inherits everything, and the newer one wins.
* **#153:** the writers of `tests/concurrency/concurrent_save.php` store configurations the schema
  allows; with their old invented keys every one of them was refused (main CI, *Concurrent writes*). The
  test now also checks that each row holds, complete, what one writer stored last, and that the write
  path refuses an invalid configuration. `make concurrency` runs it, and `make check` includes it.
* **#154:** MathQuill does not report LaTeX it cannot parse, it stays empty: for a stored `x^`, for
  example. The editor then stood empty in front of the answer, and without the switch the student could
  not reach it. Now the editors of one-line inputs, relation systems and multi-line inputs check that
  what they took over is visible in them, at the start and when they are switched on; if not, the
  STACK input comes back with its value and the notice. A value a script writes later is treated as
  before.
* CI: the Coverage and SAST jobs restore the Composer cache like the other jobs. Without it, one clone
  that GitHub refused (HTTP 403) ended the Coverage job.


1.4.0 (2026122300) - stable
----------------------------

Build 2026122300 continues on development 066fb6c (build 2026122202) with the stable audit of
23.12.2026: #152 to #156. No database change. Two new strings (en, de): `error_invalidconfiguration`,
`mount_failed`.

* **#152, security:** the web service `local_stackmatheditor_get_subscripts` decided about another
  user's attempt by a capability in the course module alone. It now asks the activity: for a quiz
  `quiz_attempt::is_review_allowed()`, so a teacher in separate groups gets nothing about an
  attempt of a group that is not theirs; for an adaptive quiz the rule of its own review page. The
  attempt's owner is answered as before.
* **#153:** one description of a stored configuration (`classes/config_schema.php`) applies when
  it is saved, restored and read. Saving refuses an invalid one and leaves the stored row alone;
  a restore keeps the valid entries and names the others in the restore log; reading leaves
  invalid entries out, so that they inherit. `cli/diagnose_legacy_config.php` lists rows that break
  the contract. The toolbar and the configure links no longer call `hasOwnProperty` on delivered data:
  a key of that name stopped every editor of the page. See `docs/DATA-INTEGRITY.md`.
* **#154:** an editor replaces STACK's input only when it stands (`amd/src/safe_mount.js`). If
  MathQuill, the toolbar, the switch or the drawing of the stored answer fails, everything is
  undone: the native input stays visible and usable with its value, and a short notice above it says
  that the answer is typed as text. This covers the one-line input, the relation system, the
  multi-line input and the free-text bar. Before, a failure half-way left a hidden input. See `docs/INTEROP.md`.
* **#155:** `get_config` and `get_subscripts` refuse lists of more than 1000 entries before any
  database access, and answer a question that is asked for twice once. `get_config` resolves the
  question bank entries in one query instead of one per question. The k6 and JMeter attempt plans ask for
  the ten real questions of the page and check each answer against that question's own
  configuration; `LOAD_QUESTIONS` / `load_questions` is required. The empty list stays as a quick
  functional check, once per user.
* **#156:** the source of the MathQuill bundle ships with it: `thirdparty/mathquill/patches/` holds
  the three patches on the public commit d094d8a4 (moved from `docs/mathquill/`, which did not
  ship). `thirdparty/readme_moodle.txt` gives the commands; a rebuild from a clean clone gives the
  three files byte for byte. Version, cache key and checksums agree in all documents, and
  `documentation_test` compares them. The bundle itself is unchanged.


1.4.0 (2026122202) - stable
----------------------------

Build 2026122202 continues on development 3f9675d (build 2026122201) with the re-audit of
22.12.2026 and the main premerge run 51142051439 (PR #151). No code change of the plugin, no
database change, no new strings.

* #71, main workflow, job "Release artefact contents": its list of the documents under `docs/`
  that may ship still named three (CHANGES, INTEROP, UNICODE). `docs/INPUT-MODES.md` ships since
  build 2026122200, because the README and the admin help of the input mode defaults link it
  (#148 AK03, `.gitattributes`, `tests/jest/docs_package_smoke_125.test.js`), so the job refused
  the archive. The list and its comment now name the four documents; every other file under
  `docs/` and all developer tooling stay forbidden. The job's own steps, run against the archive
  of this build: clean, 317 entries, the four documents in it; with the old list the same archive
  fails as in CI; internal documents added to the list still fail.


1.4.0 (2026122201) - stable
----------------------------

Build 2026122201 continues on development 51cc8d0 (build 2026122200) with the re-audit of
22.12.2026. No code change of the plugin, no database change, no new strings.

* #131, Playwright run 50975117666 (Moodle 4.5, Chromium part 1): the edited case of
  `joins-131.spec.js` waited before Check until STACK had validated the inputs of both questions on
  the page. STACK holds back the Check of a question only while it validates that question's
  inputs; its validation calls hold the session lock while the CAS runs, so they are answered one
  after another. With 16 inputs typed and a cold CAS cache they took longer than the 30 s the test
  allows. The test now waits for the question it checks and for its Check button, with the same
  timeout. A diagnostic run that answers STACK's validations one at a time, 2.5 s each, reproduces
  the failure with the old condition and passes with the new one (Moodle 4.5 and 5.3).
* #132 AK06: `docs/TEST-ARCHITECTURE.md` gives the CI counters of build 2026122200 (run
  50975066153: PHP 2947/3131 lines, 1331/1627 branches) and the public Coveralls build 83865277
  (headline 88.92 % of lines and branches together, lines alone 91.85 %, the flags
  `phpunit-moodle45` 94.12 % and `jest` 87.56 %). The earlier example of 91.6 % was the line rate
  alone, not the headline.
* #71: the 13 executable modes.


1.4.0 (2026122200) - stable
----------------------------

Build 2026122200 continues on development 24a1bfc (build 2026122100) with the consolidated
completion order of the re-audit of 21.12.2026: #148, #131, #149, #132, #147, #71.

No database schema change. New strings (en, de). One upgrade step (2026122200): the two new site
settings get "normal" where the site has not chosen.

### #148: input modes as defaults of the site and the quiz (with #131)

* Two site settings, "Default for textarea inputs" (`inputmode_systems`) and "Default for algebraic
  inputs with a start of a calculation" (`inputmode_chain`), "Normal" on installation and upgrade.
  The configuration page of a quiz or adaptive quiz has a section "Input modes (default for the
  questions of this activity)": inherit from the site, the mode, or "Normal". An input's own setting
  can now also be "Normal" explicitly, besides "Inherit" (nothing stored) and its mode.
* The most specific level that says something wins (input > quiz > site,
  `definitions::resolve_input_mode()`); a mode applies only where the contract of the shown question
  version allows it - never to an algebraic input without a start of a calculation, units, equiv or
  free-text inputs; a start with CAS text as in #150. The configuration page of a question shows per
  input what applies and where it comes from.
* Runtime: the same `slotInputModes` map; an adaptive quiz takes its quiz default for every slot.
  Without an own mode and without a default that is on, no contract is read; with one, the one
  contract query of the page (`query_count_102_test`). Nothing is written when a page loads.
* Data: `_inputModeDefaults` in the quiz's configuration row, `_inputModes` as before (now also
  "normal"); backup/restore and the privacy export carry both; `cli/diagnose_legacy_config.php`
  reports them (`data_maintenance::input_mode_diagnosis()`). `docs/INPUT-MODES.md` ships in the
  release now: the admin help names it.
* Tests: `input_modes_148_test.php` (24 combinations of the levels, contracts, both configuration
  pages, adaptive quiz, maintenance), backup/restore, privacy, query count, settings, upgrade step;
  in the browser the whole #131 matrix of `joins-131.spec.js` once more on "SME Inherit Quiz"
  ("systems" from the quiz default, t8 explicitly "Normal": and/or, nounand/nounor with and without
  spaces, the hint built in castext, untouched and edited, Check, page change, reload, grading), and
  `input-modes-148.spec.js` (the site default in a quiz nobody configured, on and off; the origin on
  the configuration pages). With the inheritance switched off in the runtime, both fail.

### #149: the real entries of the configuration page

* `configure-access.spec.js`: opened from a teacher's preview attempt (Cancel in the question editor,
  Back lands on the same attempt) and from the quiz edit page (Save, Back lands on the edit page); the
  configuration keeps its own return URL in both.
* CI (Playwright 5.3, run 50871248737): the two question-editor cases failed because the fresh 5.x
  site had not run Moodle's ad hoc tasks `mod_qbank\task\transfer_question_categories` and
  `transfer_questions`, and Moodle refuses to edit questions until they have. `seed.php` now runs
  them through `admin/cli/adhoc_task.php` (outside `public/` on 5.x), as cron would, and fails with
  `--strict` if one is left.

### #132: risk-oriented rest paths

* `tiny_configuration.js` and `tiny_plugin.js` tested from `amd/src` (0 % -> 100 % each).
* The fork's branches read arm by arm: IME and Unicode entry, compositions, deletions' input events,
  the fork's options, deletions in a matrix, the matrix insertion API
  (`mathquill_fork_input_132.test.js`). Fork changes 92.06/91.79/66.94 % -> 96.29/96.37/80.99 %.
* `docs/TEST-ARCHITECTURE.md`: the raw counters of builds 2026121801, 2026122100 and 2026122200, the
  arms still not run, and the public (Coveralls) against the internal figures.

### #147: the advisory inventory

* `docs/DEPENDENCY-AUDIT.md`: one inventory of every lock file (npm, PyPI, Composer) with advisory,
  version, path, reachability, fixed version, why not taken and re-check. semver 6.3.1 -> 6.3.2
  (GHSA-rfgr-cjwv-66j6, inside Jest's ranges); `tests/jest` declares the two modules the harness uses
  directly (`babel-plugin-istanbul`, `semver`). The rest (glob, minimatch; mcp, wcmatch of Semgrep) has
  no fix inside the tools' ranges and is not reachable on the CI paths: documented residual risk,
  owner decision.
* The NVDA run on 24a1bfc (Node 24, setup 0.30.0, the new toolbar names): 6/6 passed.

1.4.0 (2026122100) - stable
----------------------------

Build 2026122100 continues on development 81099ad (build 2026121801 as 523db1c and the Dependabot
merges #142, #143, #144, #145) with #150, #149, #147 and #137. No database change, no new strings.

### #150: the mode "chain" with CAS text in the start

* A syntax hint with CAS text (`w = {#p2#} - {#p1#} =`, `z = {@kz_s(kf*vv, ww)@} =`) is filled per
  variant; the field shows STACK's rendering, and the editor compared it with the stored text, never
  found its start and sent the whole chain, which STACK refuses ("chained inequalities", "Found
  LOGICAL expression"). The template is now the hint STACK rendered for that slot of the page's own
  question usage (`output\rendered_hints`, `editor_injector::build_slot_input_modes()` with the
  usage of `resolve_rendered_questions()`); the rendering has to be a start itself. Not applied
  without a usage (the preview), where the slot shows another question than the one the mode was
  checked against, or where the hint still holds CAS text (the owner's patch, same checks). A start
  without CAS text is unchanged and reads no usage (`stack_inputs::has_castext()`).
* PHPUnit with STACK and Maxima (`test_chain_template_with_castext_150`, fixture
  `stack_chain_150.xml`); Playwright on 4.5 and 5.3 (`chain-150.spec.js`, quiz "SME Chain CAS Quiz",
  user `sme_chaincas_student`, `SME_CHAINCAS_CMID`): the rendered start shown, untouched no answer
  (AK03), completed `s = 10` and `w = matrix([2],[1])` with full marks (AK01), the whole calculation
  after Check and after a reload (AK02); editor off: STACK refuses the chain. With the fix switched
  off the spec fails (the untouched start is sent whole).

### #149: "Save changes" returns as well

* Already fixed in build 2026121801. New: `configure-access.spec.js` saves the question in Moodle's
  editor and checks that it returns to the configuration page of the same question with its own
  return URL (AK02, so far only "Cancel" was tested).

### #147: the Dependabot round as one set (#139-#146)

* Babel 8 (#140): `@babel/plugin-transform-modules-amd` 8.1.5 needs `@babel/core` 8; Jest 30 runs on
  Babel 7. Babel 8 is now a package of its own, `tests/jest/amd-transform` (`@babel/core` 8.1.9 and the
  plugin 8.1.5, own lockfile, no advisories). Jest's globalSetup `tests/jest/amd_prepare.js` prepares
  the ES modules of `amd/src` and, for coverage, every source once per run in plain Node (Babel 8 is
  published as ES modules only); `amd_loader.js` reads the result and refuses one made from another
  state of the source. Both lockfiles install with plain `npm ci`, every peer met
  (`babel_toolchain_147.test.js`, which flags 15 unmet peers in the mixed tree of #140). CI: the
  "Install Jest" steps of both workflows install both packages, the npm cache keys on both lockfiles,
  the release evidence audits both. Same coverage scope, same figures (90.53/90.57/83.21 %).
* axe-core 4.14.1 (#143) turns WCAG 2.5.3 "Label in Name" on: toolbar buttons whose accessible
  name did not hold their visible text as words ("Sine (sin)", "Power (xⁿ)", "Fraction" for a⁄b). The
  name is now built by `amd/src/button_name.js`: the tooltip where it already holds the face, else
  the tooltip with its brackets opened ("Sine, sin", "Power, xⁿ"), else the tooltip and the face
  ("Fraction, a⁄b", "Point with two coordinates, P(x|y)"). A face of one character or of symbols
  only keeps the tooltip. The tooltip's word stays first. The `title` is unchanged. `a11y.spec.js`
  passes, no rule disabled; 31 Jest cases.
* Guidepup 0.41.0 (#144) needs Node 24: Node 24 in the Playwright job and in the NVDA workflow,
  `@guidepup/setup` 0.24.1 -> 0.30.0 there (the Guidepup Playwright project's own combination). On
  Node 22 `npm ci` warned EBADENGINE. The NVDA run stays the owner's (#103); since button names
  changed, one targeted run of `a11y-nvda.spec.js` is recommended.
* Dependabot groups (AK05): jest, babel, guidepup, axe; Actions minor and patch together, a major on
  its own; security updates not grouped. Disposition of every PR in `docs/SUPPLY-CHAIN.md`.

### #132: CLI coverage

* `cli/` on development is 95.65 % (22/23 lines; Coveralls build of 81099ad). The one line left is
  `cli_error()`, which ends the process; `tests/security/cli_entries_smoke.sh` runs it in CI. The
  0 % in the report of main is RC1 (build 2026121800), before the entry tests of build 2026121801.

1.4.0 (2026121801) - stable
----------------------------

Build 2026121801 is the round after the re-audit of build 2026121800 (18 December 2026, NO-GO; open:
#71, #96, #106, #132, #135, #136, #137) on the GitHub state c76f9ab, with the dependency updates
Dependabot proposed on 18 December. No database change, no new strings.

### #135/#137: held rows come back exactly (re-audit R1, R2)

* R1: `systemParts()` takes the joins of a state from the top level of the line only. An `and`
  inside a row - letters typed after an integral in a held row, `(x=1)nounand(y=\int and)nounand(z=2)`
  - is that row's content; before, it switched the line to the strict `and` reading and the state
  came back as one row. The negative cases (`x>0 and x<3`, `(x=1) and y=2`, `(x==1) and (y=2)`, an
  `and` inside a Maxima row or a string, `(x)nounand(y)`, unpaired brackets) stay one row.
* R2: `held()` adds its mark (`\,`) also where the LaTeX alone would not come back as typed: one
  that ends in white space - MathQuill's LaTeX space `\ ` at the end, which STACK, a state's rows
  and the lines of a textarea trim - and one that ends in a thin space of its own, which `shown()`
  took for the mark. `shown(held(latex))` is the LaTeX in every case; a held LaTeX with a backslash
  of its own and nothing at its end is still sent as typed. A held value stored by build 2026121800
  that ended in a thin space of its own loses that thin space when shown (no such value is written
  any more; MathQuill writes `\,` as `,` anyway).
* Tests with the real MathQuill keys (`and` after `\int`, `\` and space at the end) through submit,
  reload after STACK's trim, correction and emptying: single-line algebraic and units, the relation
  system, a state row (mode systems), a plain textarea line, an equiv sub-row; `held()`/`shown()`
  round trips (25 cases; 12 of them fail on build 2026121800). Native, Moodle 4.5 and 5.3: a state
  row with `and` after an integral (Check: three rows, refused; reload) and ending in a LaTeX space
  (draft, reload), corrected and graded 1 (`input-modes.spec.js`); an algebraic answer ending in a
  LaTeX space (Check: the LaTeX and the mark, refused; reload as typed; corrected)
  (`integrity-137.spec.js`).

### #131 (owner, 18.12.2026): joins as syntax hints end to end; products keep their star

* The owner's report (a textarea whose syntax hint is a state `(e1) nounand (e2) nounand (e3)`
  shown as one row) is the rule of #135 AK04: the input had no mode. With the author's mode
  "systems" the same hint is three rows - checked in the browser for and / nounand with and without
  spaces, a hint built in castext (`[{@gw_hint@}]`) and or / nounor (one row each), on load, after
  Check, after a page change and after a reload, untouched (sent as STACK rendered it) and edited
  (`tests/playwright/joins-131.spec.js`, quiz "SME Joins Quiz", fixtures
  `stack_joins_textarea_131.xml`, `stack_joins_algebraic_131.xml`; algebraic inputs alongside).
* Found on the way: where STACK inserts no star for an implied product (insertstars 0 "don't
  insert stars", 3 "stars for spaces only"), a stored or hinted `2*x_2` was shown as `2x_{2}` and,
  after any edit of that field, written as `2x_2` - which STACK refuses ("You seem to be missing *
  characters"); the student never touched the product. Such a product is now shown as
  `2\cdot x_{2}` and written with its star. A product the student types without a star is still
  written without one (insertstars stays STACK's decision); with every other insertstars value the
  display is as before. New runtime map `slotInsertStars` (every converted input's insertstars, from
  the same query as `slotSubscripts`), `Subscripts.keepsProductStar()`, `max2tex` option
  `keepNumberStar`.

### #149: "Edit STACK input settings" on the configuration page

* The link to Moodle's question editor passed the configuration page's absolute address as
  `returnurl`; `question/bank/editquestion/question.php` accepts only a path starting with "/" and
  stopped with "returnurl must be a local URL starting with '/'". `stack_inputs::local_return_url()`
  turns an address of this site into its path and drops any other (another site, `//host`,
  `/\host`). On Moodle 5.0+ the editor also requires the course module of the question's bank
  (`cmid`), and the link named the course only ("A required parameter (cmid) was missing"):
  `stack_inputs::question_bank_cmid()` gives the bank of the question's category; a course category
  (Moodle 4.5) keeps `courseid`. PHPUnit and a browser case on 4.5 and 5.3 (open, Cancel returns to
  the configuration).

### #132: the shipped entry points run in the tests

* `tests/unit/cli_entries_test.php`: `cli/diagnose_legacy_config.php` and `cli/repair_config.php`
  run as they are inside the PHPUnit process with real options and rows - the report, the dry run
  that changes nothing (with and without `--orphans`), `--orphans --execute`, the help (`--help`,
  `-h`). The scripts load `config.php` with `require_once` and end without `exit(0)` (the exit
  status stays 0) so that they can; `--help` is the `else` of the repair instead of an early exit.
* `tests/security/cli_entries_smoke.sh`: the same scripts as processes on an installed development
  site - exit status, help, an unknown option (exit status 2, no report), the dry run's write
  protection and the repair of one orphaned row it inserts itself. CI: the existing step "CLI
  scripts on a clean installation" of the quality job runs it.
* `configure.php` is requested through the file itself as well (`configure_controller_test.php`):
  typed `cmid`, question mode with a foreign return URL (dropped), no `cmid`, a student, a foreign
  question.

* Critical paths of the MathQuill fork, tested on purpose (`tests/jest/mathquill_fork_paths_132.test.js`,
  12 cases with the shipped bundle): the matrix parser pads short rows and refuses an unknown
  environment, the five matrix environments round-trip, `text()` and `mathspeak()`, Backspace out of
  an empty row or column, Shift+Enter. Fork alone 92.06/91.79/66.94 % (was 82.71/83.01/53.71 %).
* Figures (local, Moodle 4.5, Jest 30): PHP 93.96 % lines (2757/2934), 81.73 % branches (1222/1495);
  JavaScript 90.50/90.54/83.17 %; with the fork changes 90.62/90.63/82.44 %. Local and CI figures of
  build 2026121800 agree file by file (JavaScript, the fork's counters, PHP, Coveralls 8842/9690 =
  Jest + PHP lines).
* `structures.spec.js` (#130, an unfinished matrix copied with Enter) read the textarea before or
  after the editor's debounced write and expected no "matrix" in it; the held LaTeX (#137) contains
  `bmatrix`. It now waits for the two held lines and checks that no Maxima `matrix(` is sent.

### Dependencies (Dependabot, 18 December 2026)

* Taken over: Jest 30.5.2 with jest-environment-jsdom 30.5.2 (jsdom 26; #139 and #141 only work
  together), Semgrep 1.189.0 (#146), the actions group (#145:
  `actions/checkout` 7.0.1, `actions/setup-node` 7.2.0, `actions/cache` 6.1.0,
  `actions/download-artifact` 8.0.2, `softprops/action-gh-release` 3.0.6,
  `github/codeql-action/upload-sarif` 4.39.7).
* jsdom 26 behaves like a browser in two places two Jest suites relied on: `setSelectionRange()`
  raises its `select` event as a task of its own (the free-text adapter's "Edit formula" follows
  that event; `freetext_regions_107.test.js` raises it where the student's action would), and a
  form's native `submit()` raises no submit event (`freetext_tiny_108.test.js` reads the page's
  value in a jQuery submit handler bound after the editors, which is what the editors' own jQuery
  handler serves). jsdom 26 also reports a submit's `submitter`: one more branch of
  `stack_bridge.js` runs (4277 instead of 4276 of 5144).
* Not taken over: `@babel/plugin-transform-modules-amd` 8.1.5 (#140) needs `@babel/core` 8, which
  Jest 30 does not use (CI: `npm ci` ERESOLVE); `@guidepup/guidepup` 0.41.0 (#144) needs Node 24
  (the NVDA workflow runs Node 22) and `@guidepup/playwright` 0.21.0 (#142) needs guidepup 0.38 or
  later - both only together with a planned NVDA run, not within the accepted #103.
  `@axe-core/playwright` 4.14.1 (#143): axe-core 4.14 turns the rule `label-content-name-mismatch`
  (WCAG 2.5.3 "Label in Name"), experimental in 4.13, on; `a11y.spec.js` then reports the toolbar
  buttons whose accessible name does not contain their visible symbol (e.g. "xⁿ" named "Power").
  A real finding, but its repair changes the buttons' accessible names - what NVDA announces
  (#103) - so it is left to an owner decision and a separate issue; the update stays out.

1.4.0 (2026121800) - stable
----------------------------

Build 2026121800 is the round after the re-audits of builds 2026121700 and 2026121701 (17 December
2026, NO-GO; open: #71, #96, #103, #106, #132, #135, #136 and the new #137, owner: "Ja, innerhalb
von 1.4 fixen!"). One new language string (`system_row_not_equation`), no database change.

### #137: an unfinished edit is never an empty, shortened or earlier answer - in every input

* What the converter cannot write as CAS text yet (an empty matrix cell, an integral without its
  variable, a derivative without its operand, every structure `tex2max` reports) now goes to STACK as
  the editor's LaTeX without any mode as well: the single-line algebraic input, the rows of its
  relation system, the plain textarea and the sub-rows of an equiv step. STACK refuses a backslash in
  every answer, so the answer is invalid - required or optional: no `EMPTYANSWER`, no shortened
  system, no stale value, no PRT. Before: an empty value, an empty line, or the row left out. A
  reload, a saved draft and Check show the edit as typed, rows and sub-rows included.
* New `amd/src/held_latex.js` (`isHeld`, `held`, `shown`, `masked`), used by `input_fields.js`,
  `textarea_fields.js` and `chain_template.js`; the readers of stored values (equiv steps, the
  relation system, the systems mode) read held LaTeX with its commands, `\text{...}` arguments and
  quotes masked.
* An inserted but still empty vector or matrix (toolbar, #128) is such an edit as well: it is held
  as its LaTeX, no longer written as an empty value. The six steps of `structures.spec.js` that
  expected the empty value now check the held value (`expectHeld`: the editor's LaTeX, with a
  backslash, never empty, never the first vector alone, no zeros).
* Tests: the two Jest cases that expected the old behaviour are replaced by integrity regressions;
  `tests/jest/integrity_135_137.test.js` (41 cases); `test_held_latex_in_normal_paths_137` (CAS);
  `tests/playwright/integrity-137.spec.js` with the new quiz "SME Integrity Quiz"
  (`SME_INTEGRITY_CMID`; `tests/fixtures/stack_textarea_137.xml`).

### #135 AK03: a state the editor wrote comes back as the same rows

* In the mode "systems" a row of a multi-row state that is not one equation yet (`y`, `y=2=3`,
  `y<2`, `y=1 or y=2`) is held as LaTeX too (`y\,` where the row has no backslash) and named under
  the row (`system_row_not_equation`): the editor writes only what `systemParts()` reads back as the
  same rows. A held row is a row whatever it holds (`y=\int \text{and}`). Check, draft, reload, copy
  (#130), correction keep the three rows; only an emptied row is left out; unedited lines and the
  author's conjunctions are read as before.

### #136 AK04: draft and undo/redo

* A saved draft (Finish attempt -> summary -> Return to attempt) keeps the held calculation, checked
  in the browser. MathQuill has no history; the editor's only undo is the index rule's Ctrl+Z (#126);
  Ctrl+Z, Ctrl+Y and Ctrl+Shift+Z on a held edit change nothing.

### #132: lines as Istanbul counts them, a validated inventory, a pinned scope

* The fork gate counts lines as the start lines of the scope's statements (524), not every changed
  line a statement owns (778, kept as the diagnostic `ownedlines`); statements and branches keep the
  ownership scope. On the same raw counters of build 2026121700: fork lines 435/524 = 83.01 % (was
  654/778 = 84.06 %), combined 6537/7273 = 89.88 % (was 6756/7527 = 89.75 %).
* The inventory's ranges are validated (whole numbers, inside the bundle, in order, not overlapping,
  adding up to its count); the scope is pinned in `tests/jest/mathquill_fork_scope.json`
  (567 / 524 / 242) - a smaller or larger scope fails. 42 gate tests (16 new).

1.4.0 (2026121701) - stable
----------------------------

Build 2026121701 is build 2026121700 with its two CI findings repaired (Playwright run 50018848031,
NVDA run 50018884596). No plugin code, no database change, no new strings.

* Playwright (all profiles): every job stopped before its tests at `node profiles.js
  --check-manifest` - the two new tests of `input-modes.spec.js` (F8-1, F9-1) were not in
  `tests/playwright/manifest.json`. The manifest is written again (two entries added, nothing
  else); the local gate now checks it as the workflow does.
* NVDA (#103): the quick tunnel worked (the name was in DNS after 5 s) and NVDA ran for the first
  time since the fix; 5 of 6 cases passed. The JSXGraph case (#103 AK13) did not reach the board's
  point: it focused the `<iframe>` by script and let NVDA press Tab four times. In browse mode NVDA
  moves from where its own cursor is, which a focus set by script on a frame need not move; in a
  browser without NVDA one Tab from the frame reaches the point. The case now starts where a
  keyboard user does - on the tab stop before the board (the question's "Flag question"), an
  element of the page as in the editor's case - and Tabs from there; unchanged: four Tabs at most,
  the point must have the focus, carry the author's name and be named by NVDA, the arrow keys move
  it, the bound field holds it, the editor does not take the focus. A failure now says where the
  focus is (page and frame) and what NVDA said on each Tab, in the log itself.

1.4.0 (2026121700) - stable
----------------------------

Build 2026121700 is the round after the re-audit of build 2026121506 (16 December 2026, NO-GO, open:
#71, #96, #103, #106, #132, #135, #136; P0: #135 F8, #136 F9, #132 fork gate). It contains build
2026121507 (the NVDA tunnel, below). No database change, no new strings.

### #135 F8 and #136 F9: nothing unfinished is dropped, emptied or misread

* F8-1/F9-1: a content the converter cannot write yet - an empty matrix cell
  (`matrix_cell_empty`), an integral without its variable (`integral_variable_missing`), a
  derivative without its operand (`derivative_operand_missing`) - was left out of a system
  (`x=1`, an unfinished matrix, `z=2` went to STACK as `(x=1)nounand(z=2)`) or turned a calculation
  into an empty answer (with `allowempty` STACK's `EMPTYANSWER`). With the author's modes such a
  row or result now goes to STACK as the editor's LaTeX, which STACK refuses as invalid (a
  backslash is never allowed in an answer): Check, submit and finish see an invalid answer, never
  an empty, shortened or earlier one. The editor names what is missing as before; a reload shows
  the LaTeX as it was typed; corrected, the answer is written as usual. Only a row the student
  emptied is left out, and only the unchanged start or an emptied editor is no answer.
  `textarea_fields.js` (`heldLatex`, loading of held rows), `input_fields.js` (`chainValue`,
  `prefillShown`), `chain_template.js` (`held`, `isHeld`). Without the modes nothing changes.
* F9-1, the correction path: a space typed before the differential (`\int x\ dx`, MathQuill's
  control space) or after the integral sign no longer ends up in the integrand - the converter wrote
  `integrate(x\,x)`, which STACK refuses (`tex2max.js`, `tests/jest/integral.test.js`).
* F8-2: brackets pair by type and a row has a validated structure. `(x=[1}) and (y=2)`,
  `(x)nounand(y)`, `(x=1)nounand(y==2)`, `(x=1)nounand(y=2=3)` stay one row as written; a nounand
  row is one plain `=` with either side possibly still empty (`(x=)nounand(y=2)` keeps its rows).
  LaTeX the editor holds is read with its commands masked (`\left[0,1\right)`, `\\`, `\{`).
* F9-2: `ChainTemplate.parse()` and `stack_inputs::chain_first_member()` pair brackets by type
  (`w = [1} =`, `w = (a] =` are no templates) and both refuse CR and LF; `toInput('w=a-b=(1]', ...)`
  sends the text as typed. Spellings of a template are compared without spaces except between two
  names or numbers (`w = a b =` is not `w = ab =`; `s` is no start of `sx`).
* Shared cases: `tests/fixtures/input_modes_contracts.json` (26 templates for JavaScript and PHP,
  15 results, 25 system lines). New tests: Jest (fixtures, F8-1/F9-1 lifecycle with reload,
  correction and the back and forth of an undo and redo), PHPUnit
  (`test_chain_first_member_shared`, `test_held_latex_is_invalid_never_empty`: invalid for the
  required and the optional input, no PRT, never `EMPTYANSWER`; the shortened system of build
  2026121506 shown valid as the counter-example), Playwright (`input-modes.spec.js`: F9-1 and F8-1
  through Check, stored step, reload, correction and grade).

### #132: the fork gate fails closed

* `tests/jest/mathquill_fork_coverage.js` instruments the bundle itself
  (`tests/jest/mq_instrument.js`, shared with `mq_coverage_setup.js`) and accepts a report file only
  with that instrumentation's hash, schema and maps and a counter for every statement, function and
  branch arm. No files, a file without the bundle, empty or changed maps, a missing, negative or
  non-numeric counter, another bundle or Istanbul version, an empty scope, an invalid plugin summary:
  exit 2. 0 hits count as 0 % (they were 100 % for an empty scope).
* The scope is every statement and branch a changed line belongs to (a non-blank character of it
  that is no part of something nested), not only those starting on a changed line: bundle lines
  5884-5886 now count with their `if` and both arms. Expected size from bundle and inventory
  (`--print-expected`), compared with every run.
* `--raw` writes the compact raw report of the scope; CI keeps it (`mathquill-fork-raw.json`) with
  the figures and the comparison (`mathquill-fork.json`) in the JavaScript coverage artefact.
* `tests/jest/mathquill_fork_gate_132.test.js`: 26 cases, positive and negative.

1.4.0 (2026121507) - stable
----------------------------

Build 2026121507 is build 2026121506 with the NVDA workflow's quick tunnel repaired (#103); no
plugin code, no database change, no new strings. The P0 findings of the re-audit of build
2026121506 (#135 F8, #136 F9, #132 fork gate) follow in the next build.

### NVDA (#103): the tunnel waits for its name

* NVDA runs 49796468128 and 49892492394 tested nothing: every quick tunnel registered with
  Cloudflare (QUIC, connectivity checks passed), but its trycloudflare.com name was unknown to
  1.1.1.1 and 8.8.8.8 after 90 s, the tunnel was replaced, and after four tunnels the site job gave
  up. Since 15 December 2026 Cloudflare publishes the DNS record of a new quick tunnel minutes after
  the tunnel registered (cloudflare/cloudflared#1835, 4.5 to more than 7.5 minutes); each new
  tunnel started that wait again.
* `.github/quick-tunnel.sh` asks the name servers of trycloudflare.com itself (looked up once per
  run, the public resolvers only when there are none) - no resolver in between can remember "no
  such host" from the minutes before - and gives one tunnel up to 12 minutes
  (`SME_TUNNEL_DNS_WAIT`, 720 s) before a new one; three tunnels at most. The Windows job waits up
  to 50 minutes for the site (was 30). Job timeouts unchanged (75 minutes).
* New `tests/security/quick_tunnel_test.sh` (stand-ins for nslookup, curl, sleep and cloudflared;
  17 checks, in the rules step of both CI workflows): a name that appears after five minutes is
  taken with the first tunnel; the host name is asked at the zone's name servers only; the
  fallback; a name that never appears ends after the wait (exit 2) and after three tunnels (exit
  1); a resolved name whose site does not answer is no reason for a new tunnel. Against the script
  of build 2026121506 eight of the checks fail.

1.4.0 (2026121506) - stable
----------------------------

Build 2026121506 is the round after the re-audit of build 2026121505 (16 December 2026, open:
#71, #96, #103, #106, #132, and the new #135 and #136). It contains build 2026121505 (below). No
database change; new language strings (version bump).

### Input modes chosen by the author (#135, #136)

* The configuration page of a question offers, per STACK input that allows it, "How the editor
  treats this input" (`_inputModes` in the question's configuration). Off unless chosen; only
  what the input allows (`stack_inputs::get_input_contracts()`); the runtime gets a mode only where
  the question version shown in the attempt still allows it (`editor_injector::build_slot_input_modes()`,
  `slotInputModes`, the same question usage rule as #126). Author contract: `docs/INPUT-MODES.md`.
* #135 "Equation systems in lines" (textarea): a line of equations in their own brackets joined
  by `and`/`nounand` - as STACK shows the author's nounand - is one state: one row with a brace and a
  sub-row per equation, written back as one line `(e1)nounand(e2)`. Every other line stays one row
  (`x>0 and x<3`, `x= and y=2`, `(x==1) and (y=2)`, `or`, parts without their own brackets);
  nothing is written at load; "+" copies the whole state; an unfinished nounand state keeps its rows
  after reload. `textarea_fields.splitTopLevelAnd()` keeps nounand alone for equiv.
* #136 "Start of a calculation" (algebraic, syntax hint shown as value, ending with "="): the
  student completes it; STACK gets "first member = result"; the unchanged start is sent as no answer
  (allowempty: STACK's empty answer; otherwise blank); after a reload the whole calculation is shown
  again, rebuilt from the template; anything else - a changed start, a further "=", "==", another
  relation - is sent as typed. No global chain collapse: without the mode, and with the editor off,
  nothing changes. New module `amd/src/chain_template.js`; the same rules in
  `stack_inputs::chain_first_member()`.
* Tests: `tests/jest/input_modes_135_136.test.js` (rules, every counter-example of the re-audit,
  lifecycle), `tests/unit/input_modes_135_136_test.php`, `tests/unit/input_modes_135_136_cas_test.php`
  (STACK and Maxima, fixtures `stack_systems_135.xml` and `stack_chain_136.xml`, their own PRTs),
  `tests/playwright/input-modes.spec.js` (typing, Check, reload, grade, editor-off controls).

### Coverage (#132, CI findings of Dev CI 49796200257)

* PHP: the collector measured nothing in CI - `moodle-plugin-ci`, which starts PHPUnit as a child,
  loaded it too and wrote its own empty data over PHPUnit's when it ended. It now measures only the
  PHPUnit process, keeps the plugin's files only, records the process and never replaces existing
  data; the report refuses data of another process and a run of none of the plugin's files.
  Regression in `coverage_report_test.sh` (collector under a wrapper process; 46 cases).
* Jest: `freetext_tiny_108.test.js` "SME switched off for the slot" failed in CI (an editor in the
  switched-off slot). Cause: the page observer that `init()` started in the preceding test kept that
  test's context and attached the formatted editor 50 ms after each later page change - on a slow
  runner before the next test's check. The test of the message no longer starts the observer, and
  the switched-off test waits past the observer's 50 ms, so a left-over observer fails every time.
* MathQuill fork changes measured: `tools/mathquill_fork_lines.py` (946 lines of the shipped bundle
  changed by the fork against its upstream base), `SME_MQ_COVERAGE=1` in the same Jest run,
  `tests/jest/mathquill_fork_coverage.js`; in CI checked with the plugin's JavaScript as one scope
  (85/85/80).
* New tests for critical paths of the report: the student switch inherited from the quiz (positive
  and negative), absent form fields keep the stored value, get_config's return contract and refusal,
  the scope of a save, a restore without configuration rows (`critical_paths_132_test.php`).
* The quick tunnel of the NVDA workflow asks a second public resolver and prints both answers for a
  name that never resolved (run 49796468128: four tunnels whose names 1.1.1.1 did not know).

1.4.0 (2026121505) - stable
----------------------------

Build 2026121505 is the round after the re-audit of build 2026121504 (16 December 2026, open:
#96, #103, #106, #132, #71). It contains build 2026121504 (below). No database change.

### Coverage (#132)

* Scope: every executable runtime file. PHP - `tests/coverage.php` now names `backup/`,
  `classes/`, `cli/`, `configure.php`, `db/upgrade.php`, `lib.php` and `settings.php` (before:
  `classes/` only); JavaScript - every `amd/src/*.js`. A file no test runs counts at zero.
* Measurement with branches: PHP through Xdebug (`tools/coverage_collect.php`, loaded before
  PHPUnit) and `tools/coverage_report.php` (scope from `tests/coverage.php`, lines and decision
  arms per file, Clover with repository-relative paths, minimum, skipped tests); JavaScript
  through Istanbul in `tests/jest/amd_loader.js` (`npm run coverage`), the ES-module sources
  turned into AMD by Babel as in Moodle's build, `coverage_scope.test.js` keeping every source in
  the report.
* Figures (local, same scope rule): PHP lines 71.05 % -> 92.13 %, branches 65.27 % -> 80.19 %;
  JavaScript statements 86.49 % -> 90.14 %, lines 86.54 % -> 90.17 %, branches 78.59 % -> 82.08 %.
* CI: the dev PHPUnit coverage cell and the main coverage job run with Xdebug and fail below 85 %
  lines or 80 % branches or with more than the one expected skip; the JavaScript jobs run
  `npm run coverage` with the same minimum (`coverageThreshold`). Coveralls gets both, as flags
  `phpunit-moodle45` and `jest` of one build; before the upload `coverage_report.php check-upload`
  stops a report of another commit, under the other flag or malformed.
  `tests/security/coverage_report_test.sh` (35 cases) runs in the coverage cell. The main coverage job installs mod_adaptivequiz and the CAS like the
  PHPUnit matrix.
* New tests (PHPUnit): the configuration page as a whole (`configure_controller_test`), the site
  settings page, both output hooks, the settings navigation, the editor's runtime data per page
  type, quiz_helper's access decisions, definitions, stack_inputs, the repair report, privacy,
  the configure links injector, the subscripts service, the form's dependency notes, config_manager
  and data_maintenance edges. Jest: the editor's bootstrap (`mathquill_init_132`), the configure
  links (`configure_links_132`), the coverage scope, and the TinyMCE commands on the source as on
  the build.

### Code (build 2026121505)

* `configure.php` reads the request and calls `local_stackmatheditor\configure_controller::handle()`,
  which holds the page unchanged (access checks in the same order); the static checks of the page
  read the controller now. `cli/repair_config.php` prints `data_maintenance::repair_report()`.
* `stack_inputs::consolidates_subscripts()` loads STACK's input factory itself: called on its own
  it ended in "Class stack_input_factory not found" (found by the new test).

### NVDA (#103, build 2026121505)

* Run 49729286782 (build 2026121504): the board started (both frame scripts 200 through the
  tunnel - F-103-LOOPBACK fixed), the case failed at "Punkt P" with an empty log. Guidepup records
  only what NVDA says during its own commands; the test had moved the focus by script. The point,
  the editor and the way back are now reached with Tab and Shift+Tab through NVDA, as a keyboard
  user does; the assertions are unchanged.

### Documentation (build 2026121505)

* `docs/TEST-ARCHITECTURE.md` coverage section (scope, tools, branch notion, figures, the
  Clover/Coveralls difference: Coveralls counted 181 method lines), `docs/CLI-SCRIPTS.md`,
  `docs/OPENSSF-PASSING.md` and the owner answers (`test_most`), `docs/RELEASE-CHECKLIST.md`,
  `docs/MANUAL-ACCEPTANCE.md` (where the #106 device rows go), session 016 (development CI, not
  main CI), session 017.


1.4.0 (2026121504) - stable
----------------------------

Build 2026121504 is the closing round of 16 December 2026 (re-audit of build 2026121503, open:
#96, #103, #106, #71; #129 closed by the owner after NVDA run 49712738369). It contains build
2026121503 (below). No change of the editor's own code; no database change.

### CI and release (build 2026121504)

* Release evidence (#96, F-96-SHARD-RELEASE): `.github/required-runs.sh` required the Chromium
  jobs by their names before the default profile was split, so the green Playwright run
  49712715922 of build 2026121503 failed it. It now requires, by exact name, both parts of the
  Chromium default profile and the job that checks them together on each Moodle version, both
  Firefox cells, the legacy STACK cell and the completion job (checked against the real run: the
  old list fails it, the new one passes). `tests/security/required_runs_test.sh` uses those names,
  takes the conclusion of every job into account (a red job is not a green one) and adds the
  negative cases: each part and each union job missing and red, Firefox missing and red, legacy
  missing and cancelled, a run for one branch, one browser or one variant, the names before the
  split, no run on the commit, no completion job, NVDA's Windows job red (32 cases).
* NVDA (#103, F-103-LOOPBACK): the JSXGraph board of run 49712738369 never started on Windows
  because its frame imported `stackjsiframe.min.js` and `stackjsxgraph.min.js` from
  `http://127.0.0.1:8000` (net::ERR_CONNECTION_REFUSED): STACK compiles a question's CASText once
  and keeps the absolute address `stack_cors_link()` gave at that time (`compiledcache`), and the
  seed compiled the questions before the site moved to the tunnel. The site job now clears that
  cache with STACK's own command (`question/type/stack/cli/clearcascache.php --ccc`) after
  changing `wwwroot`, then purges Moodle's caches, so every question compiles again under the
  tunnel's address; it checks that both scripts come through the tunnel as `text/javascript`
  with 200 before it hands the site over, and prints STACK's frame-script requests and every
  answer of 400 or more from the whole server log. Reproduced and fixed locally (site moved from
  127.0.0.1 to localhost: without the step the frame imports from 127.0.0.1, with it from the new
  address and the case passes). No HTML rewrite, routing mock, CORS or CSP change, longer
  timeout or change of the editor.

### Tests (build 2026121504)

* #103 AK13 (`a11y-nvda.spec.js`): before any NVDA step the case requires that the board's
  frame imports STACK's two scripts from the address the browser uses for the site and that both
  answer 200 as scripts. The board's point gets what a question's author gives it - a
  tab stop and a name, both as JSXGraph attributes (`tabindex: 0`, `aria: {label: 'Punkt P'}`) -
  and NVDA has to say that name on the point and again when the focus comes back; the bound field
  has to hold exactly the moved point (`JSON.stringify([X(), Y()])`, STACK's `bind_point`) and
  differ from before. A board that does not start - attempts 1 and 3 of run 49712738369 ended
  there on Windows behind the tunnel - is reported with the frame's scripts as STACK asked for
  them, what the frame loaded, and the browser's errors, failed requests and answers of 400 or
  more.
* Matrix chooser (`a11y-nvda.spec.js`, #129 D02, accepted after run 49712738369): besides the
  dialog and the focus back on the button, the size NVDA said on opening ("1×1 Matrix") is now
  required; the transcript is kept also when the case fails.

### Documentation (build 2026121504)

* `docs/MANUAL-ACCEPTANCE.md` 2a: an evidence form for the owner's device rows a, d, h and k
  (device, OS, browser, keyboard, build and commit, keys, expected and seen editor and raw value,
  validation, reload, Backspace/Enter, deviations, result, date and person).
* `docs/RELEASE-CHECKLIST.md`: the exact job names the release check requires; NVDA is re-run
  with all jobs.
* `docs/INTEROP.md` (#103 AK13): the author's part for a board a screen reader can name
  (JSXGraph's `tabindex` and `aria` attributes, with an example), what the NVDA case requires now,
  and STACK's compiled cache as the cause of F-103-LOOPBACK. `tests/playwright/README.md`: the
  same step for a local NVDA run against a site under a new address.


1.4.0 (2026121503) - stable
----------------------------

Build 2026121503 is the closing round of 15 December 2026 (re-audit with the owner's three
decisions): #129, #130, #126, #106, #103, #104, #96, #71 and the new #131 (F-127-A), with the CI
fixes. It contains build 2026121502 (below). No database change.

### Changed (build 2026121503)

* #131 (F-127-A, owner decision): in an algebraic input the editor's own joins have no spaces -
  an equation system `(x+y=3)nounand(x-y=1)` (cases, and the rows of the system editor) and the
  two alternatives of ± and ∓ `(x=2)nounor(x=-2)`; nested groups keep their brackets. STACK's
  algebraic input refuses the spaced spelling with insertstars 1 or 2 as soon as a later part has
  an implied product ("Illegal spaces"); both spellings parse to the same expression and AlgEquiv
  grades them alike (native probe, docs/INTEROP.md). A student's own `and` and `or` keep their
  spaces; a stored answer with the old spaces reads as before and is not rewritten until it is
  edited. max2tex reads a keyword next to a bracket (`)nounor(`) as a keyword.
* F-96-92 (owner decision): the bracketed derivative is the contract - `d/dx (f(x)*g(x))`, never
  the ambiguous `d/dx f(x)*g(x)`. Nothing in the code changed (the toolbar already writes the
  brackets with the cursor inside, a missing bracket is reported as `derivative_operand_missing`,
  for d and ∂, first, higher and mixed orders); the frozen row 92 is recorded as an authorized
  changed contract (docs/TEST-MIGRATION.md), and Jest pins the toolbar templates and the refusal.

### Fixed (build 2026121503)

* #129 AK02/AK07: a chooser opened on a structure it may not change (larger than its limit) or on
  an ambiguous selection inserts its new structure right after that place - and when the place is
  gone at the confirmation (deleted, the field replaced, another field active), it now inserts
  nothing anywhere and says so next to the editor (`structure_target_gone`, a polite status that
  the next confirmation clears); before, it inserted into whatever field was active. The same
  notice for an edit whose structure is gone. Whether a node is still in its field is now checked
  through its parent's children: MathQuill keeps the parent of a removed node.
* #130 AK01: a copied line gets the focus where the cursor was in its source - the same row of an
  equation system and the same matrix cell - for Enter, the "Add line" button and the row "+";
  "Add line" focused the first row of the copy before. Without a fitting place the cursor goes to
  the end of the row.

### CI (build 2026121503)

* The default Playwright profile runs in two parts per Moodle branch (`SME_SHARD` 1/2 and 2/2,
  `profiles.js`): one run of all of it took 55 minutes on Moodle 4.5 in run 49596411975 and hit
  Playwright's global limit. Part 2 holds the long specs (interop, the frozen Behat scenarios,
  free-text lifecycle, settings, free-text unwritten), part 1 every other spec. Each part is
  checked against its own specs; the new job "Playwright default, both parts" checks the two
  reports together against the whole profile - every test once, none twice. No test was left
  out, skipped or given a longer timeout.
* XKB (#106): the XKB run of Moodle 4.5 waited for an editor the site no longer had - Playwright
  had ended the default run at its time limit inside a test that switches the editor off for the
  site, and the test's finally block never ran. `editor-switch.php` now records the mode it
  switched away from, and the global setup of every run (`global-setup.js`) puts back a switch an
  interrupted run left behind and says so. The XKB run has an account of its own
  (`sme_xkb_student`; `unicode.spec.js` shared one with it), runs first in part 2 on the freshly
  seeded site, and a missing editor is reported with the site's editor mode, the page, the field
  and the browser's errors.
* NVDA (#103): the quick tunnel is checked the way its failure happened in run 49596540339 (the
  tunnel up, its name not yet in DNS, the runner's resolver caching "no such host"): both jobs wait
  for the name in public DNS before they ask their own resolver (flushed first), report curl's own
  error instead of "HTTP 000", and only a name that never resolves or a refused provisioning gets a
  new tunnel (`.github/quick-tunnel.sh`).
* Playwright artefacts: video, trace and screenshot are kept only for the tests that failed (each
  attempt), so a red run uploads the failed tests with their recordings instead of 1.1 GB of
  passed journeys (owner, 15.12.2026); recording quality is unchanged. `SME_MEDIA=all` keeps
  everything for evidence runs.

### Tests (build 2026121503)

* #129 D02/D03 (`structures.spec.js`): the 3 x 4 matrix is filled with 7..12 before it is cut
  to 2 x 2 (eight filled cells asked, Cancel keeps all twelve, confirm keeps the top left 2 x 2); a
  matrix with a negative number, a fraction and an index inside `2*M-y` grown and shrunk in place;
  a vector edited with the keyboard only (focus and ARIA of the chooser) and by touch (380 px).
  Jest: the place-is-gone cases (over the limit, ambiguous selection, field replaced, Escape).
* #130 (`structures.spec.js`, `equiv.spec.js`): the focus of a copy for Enter, "Add line" and the
  row "+" from a cell other than the first and from the second relation of a system; the copy
  paths by touch in a textarea and an equivalence input. Jest `multiline_copy_130`.
* #126 (`adaptivequiz.spec.js`): the adaptive quiz moves on from a question without
  consolidatesubscripts to one with it (a second question in its pool, `seed_adaptivequiz.php`) -
  same usage, next slot, the editor takes the new rule and hint, nothing of the first question.
* #131: `lgs.spec.js` slot 3 (an algebraic ± pair with an implied product, insertstars 1; editor
  on: request, validation, store, reload, grade; editor off: the same, and the spaced spelling
  refused by STACK); Jest `joins_131`; the frozen Behat expectations of the ± scenarios are
  revised explicitly (`behat_semantic_96.test.js`, REVISED).
* #103 AK13 (`a11y-nvda.spec.js`): the JSXGraph board with a focusable point and the editor of its
  field under NVDA - what NVDA says on the point and in the editor, the arrow keys move the point,
  the editor never takes the focus, the native value stays.
* Jest: the shard partition and the union check (`run_summary_profiles`), the derivative
  contract (`derivative`).


1.4.0 (2026121502) - stable
----------------------------

Build 2026121502 completes the closing order of 15 December 2026 (#128, #129, #130, #126 AK10,
F-107-Q, the two CI failures); it contains build 2026121501 (below). The web service
`local_stackmatheditor_get_subscripts` is new; no database change.

### Fixed (build 2026121502)

* #128: the vector chooser. One click or tap on a dimension inserts the vector - also on the
  dimension already highlighted, so two vectors of the same size can follow each other in one
  expression; the orientation changes the preview (pad, highlight, label, `aria-pressed`) and
  inserts nothing. Enter on a button is a click on it. A tap on the pad takes the tapped cell
  (not "one cell" for a gesture without distance); a drag measures the pad's real cell step and
  continues from the cell it started on; a cancelled gesture restores the previous choice; a
  vector has at least two components. The click that follows a tap or a drag no longer reaches
  what lies under the closing chooser (it typed a toolbar symbol on touch screens). The matrix
  grid keeps its starting size until the pointer really moves.
* #129: an existing matrix or vector is recognised with the cursor in any cell or selected as a
  whole, and its chooser changes it: the same size changes nothing, growing adds empty cells at
  the end, shrinking asks before filled cells go, a vector switched between row and column is
  turned with every component (empty ones, fractions, indices) - no truncation. A combined change
  turns first, then resizes. A structure that is gone or a field replaced while the chooser was
  open is left alone; a selection of several things gets a new structure after it, not over it;
  a structure larger than the chooser offers gets a new one to its right, with a note
  (`structure_too_large`).
* #130: a new line of a multi-line input starts as a copy of the line it comes from, in a
  textarea as in an equivalence input (revising #23's empty textarea line): Enter and the "Add
  line" button copy the active step, the row "+" copies its row (textarea: the next list line;
  equiv: a row of the same system). The copy is taken from the editor as shown - every cell,
  empty ones included - and is independent of its source; emptying a copy is the way to an empty
  line.
* #126 AK10: a question fragment swapped into the page later asks its attempt's question usage
  for its index rule (`local_stackmatheditor_get_subscripts`: owner or reviewer only, input names
  and STACK's two options, one query for the slots) and takes it; without an answer it stays
  "off" with the hint.
* F-107-Q (#107, #106): text that reaches a formula field faster than MathQuill reads it - commits
  back to back on a busy page, as right after "Redo question", or a word a soft keyboard commits
  at once, or a character outside the Basic Multilingual Plane - is inserted character by
  character (`text_commit.js`). MathQuill inserted only single characters and selected anything
  longer, so the next character replaced it ("x", "^", "2" became "2"). The browser test commits
  back to back again, without the 40 ms pause.

### CI (build 2026121502)

* `tests/playwright/frozen-config.php` is in the CLI inventory (docs/CLI-SCRIPTS.md,
  `cli_guard_smoke.sh`); the local gate runs the smoke test as step `cli-guard`.
* The JSXGraph frame-removal case accepts Firefox's wording of STACK-JS's postMessage error.
* PHPUnit uses STACK's own optimised Maxima image (linux-optimised, saved by STACK's install in
  the PHPUnit data root): the 5.0/MariaDB cell had run past its 20 minutes.
* `submitAllAndFinish()` (Playwright helper) confirms Moodle's "Submit all and finish" dialog
  only once Moodle's pending JavaScript is empty, as Behat does: a click while the modal was still
  being shown was lost once (GeoGebra case of `interop.spec.js`, 4.5).
* `get_subscripts`: the module of an attempt is read by its instance, the context checked as a
  context (phpstan level 8 and psalm types of the SAST job).

### Tests (build 2026121502)

* `structures.spec.js` (4.5/5.3, Chromium and Firefox profile): the six-question structures quiz
  (`tests/fixtures/structures_128_130/`), every case through the toolbar, the choosers and the
  keyboard, with request, stored step, grade, reload and an editor-off control.
* Jest: `vector_structures_128_129`, `multiline_copy_130`, `text_commit_107`,
  `subscripts_rebind_126`; PHPUnit `get_subscripts_126_test`.
* `stack_input_types_test.php` accepts the numbered choices a checkbox input persists
  (`ans1_1`, ...) and resets the database after itself: with the faster CAS, a type that needs
  the CAS renders there and may write STACK's result cache.
* The multi-line tests and the frozen multiline scenarios (#96) follow the copy contract: each
  Enter is checked for its copy, then the copy is emptied - the frozen expectations of an empty
  new line stay as they were.


1.4.0 (2026121501) - stable
----------------------------

Build 2026121501 completes the follow-up of the re-audit of 15 December 2026 against the full
order; it contains build 2026121500 (below). No database change.

### Tests and evidence (build 2026121501)

* #96: `behat_frozen_96.spec.js` runs the removed Behat scenarios that need a browser from the
  frozen feature files themselves, step by step with their own values: the 18 browser-only
  instances of tex2max, editor_rendering and multiline, and all 14 instances of
  configure_toolbar (teacher, guest, student; `frozen-config.php` for its server-side steps).
* #107/#108: the extractor suite also checks italics, a line break, a list and characters
  Markdown would read in the text editor's Markdown; a formula region whose source is HTML with a
  script marker stays text; and a control with the editor switched off for the site (STACK's
  own textarea, the same text: the same extraction, request, stored step and grade).
* #103: the JSXGraph page on a 390 px touch screen - the editors stay inside their place in the
  question, add no horizontal scrolling, have accessible names, axe (WCAG 2.1 AA) finds nothing.
* #102: the mod_geogebra runs compare Moodle's gradebook with the stored attempt grade.
* #106: the device checklist names the raw value sent, STACK's validation and the reloaded
  state per row.


1.4.0 (2026121500) - stable
----------------------------

Build 2026121500 does the follow-up of the re-audit of 15 December 2026 (#127, #126 and the
twelve open issues); no database change.

### Fixed (build 2026121500)

* **Lines of a textarea input are a list again (#127).** STACK makes every line of a textarea
  input one list element; the editor joined rows that it read as a system into one line
  `(e1) nounand (e2)` - one element, so question code such as `lgs_tomat` said false, and with an
  implied product in a later part STACK refused the line as "Illegal spaces" (the reported
  "forbidden spaces"). The editor now writes one line per row and never joins rows in a textarea;
  two equations are two lines (Enter, or the row's "+", "Add line below"). A line stored as
  `(e1) nounand (e2)` by an earlier version is drawn as one row `(e1) ∧ (e2)` and, while that row
  is not edited, saved back exactly as stored. In an equivalence-reasoning input a system in one
  step is joined without spaces, `(e1)nounand(e2)`, which STACK reads like the typed text. The
  editor says whether its lines are a list (textarea) or steps (equiv). The patch proposed with
  the re-audit (parse textarea lines as systems on reload) was not applied: it would have kept
  the one-element line. Tests: `lgs_textarea_127.test.js` (Jest, real modules and MathQuill),
  `lgs_textarea_127_cas_test.php` (STACK validation and PRT of a copy of the LGS question, editor
  on and off, 4.5 and 5.3), `lgs.spec.js` (Playwright), adapted `multiline.spec.js`,
  `equiv.spec.js`.
* **#126 follow-up.** Insert-stars mode 6 counts among the modes where `x1` and `x_1` read alike
  (probed with STACK on all modes); mode 7 is a single-character mode. A letter, `_`, `\`, `.`
  or `'` right after a fresh index puts its digits back on the line, as `(` did (`x1y`, `a1b2`);
  text an input method or a soft keyboard commits follows the same rules, once per commit. The
  rule is bound to the attempt the page was rendered for (quiz and adaptive quiz): an input the
  page did not render gets no automatic index and the hint "unknown". STACK's escaped strings
  are skipped when stored answers are drawn. Word lists and units checked against STACK's own
  validation for the safe modes.
* **Formula objects in Moodle's text editor (#108).** After a new formula object the caret is
  behind it (after a display formula in the next paragraph); before, TinyMCE left the object
  selected, typing was lost and the next formula button edited that object.

### Tests and evidence (build 2026121500)

* `freetext_extractors.spec.js`: STACK's extractors `lastexpr`, `lastregexremainder`,
  `lastregexmatch`, `laststringremainderwhitespace` on answers written with the bar and with
  Moodle's text editor; two slots, interactive behaviour with Try again and Redo question, a
  forced detach, the Markdown round trip, XSS marker; the input-method path as a labelled
  simulation (#107, #108).
* `interop.spec.js`: JSXGraph under a CSP that refuses frames, and with the keyboard and by touch
  (simulation) (#103 AK12, AK13).
* `subscripts.spec.js`: the input-method path as a labelled simulation (#126).


1.4.0 (2026121400) - stable
----------------------------

1.3.0 (build 2026100700) was published on 7 October 2026. 1.4.0 adds the security, privacy,
lifecycle, backup and data integrity fixes below, found in the reviews of 8 October 2026. A
build 2026100800 with these fixes under the release name 1.3.0 existed for testing only. Build
2026100801 of 1.4.0 was never published; build 2026110200 adds the fixes of the re-audit of
2 November 2026 (#97 - #101); build 2026110201 those of its follow-up (#102 - #104); build
2026110300 only tests and the CI of the re-audit of 3 November 2026 (#105); build 2026120700 the
work of the re-audit of 30 November 2026 (#106) and of the MDL Shield follow-up of 7 December 2026
(#109 - #116); build 2026120800 the work of the re-audit of 8 December 2026 (#71, #96 - #125,
including the formula features #107 and #108); build 2026120801 makes the plugin one component
again and hardens the free-text editors (re-audit "one plugin" of 8 December 2026); build
2026120802 keeps free-text edits that cannot be written and repairs the quality and SAST jobs
(re-audit of 9 December 2026); build 2026121000 does the consolidated rework of 10 December 2026
(17 open issues, five Playwright findings, the SAST diagnostic step); build 2026121400 the
consolidated completion round of 14 December 2026 (twelve open issues) and the index feature
#126. No database change since 2026100801.

### Added (build 2026121400)

* **Indices follow STACK's `consolidatesubscripts` (#126).** The editor reads the input option of
  the question version on the page (one query for the page) and never writes it. Option on: a
  digit typed right after a variable becomes its index, sent as `x_1`; a stored `x1` is drawn as
  an index and not rewritten (reload, editor switch, fragment replacement, Check without change);
  Ctrl+Z right after the index puts the digit back on the line; `f1(x)`, units and allowed words
  keep their digits; in STACK's single-character star modes (2, 5) digits stay on the line.
  Option off or missing: `x1` stays `x1`, `x_1` an index. The configuration page shows the option
  per input, the editor a screen-reader hint. New toolbar group *Variable decorations* (off by
  default) with an index button. Tests: Jest `subscripts_126.test.js`, PHPUnit
  `subscripts_126_test.php` and `subscripts_126_cas_test.php` (real STACK validation over all
  insert-star modes, PRT grading with the editor on and off), Playwright `subscripts.spec.js`
  (default and legacy profiles).

### Changed (build 2026121400)

* An attempt page reads the question bank entries and the question variables of all its
  questions in one query each instead of one per slot (#102 AK10); the attempt and quiz caches of
  `quiz_helper` and the prefetched variables are Moodle request caches, so no PHPUnit test sees
  another test's data. `query_count_102_test.php` measures one and six questions with equal reads.
* `docs/INTEROP.md` and `docs/UNICODE.md` ship in the release archive: the README links them
  (#71, #125).
* Release evidence (`.github/required-runs.sh`) requires every Playwright cell by its job name
  (Chromium and Firefox on 4.5 and 5.3, legacy STACK 4.12, completion job) and the NVDA Windows
  job; before, it looked for branch-only job names that the matrix no longer produces (#96).

### Tests, CI and quality (build 2026121400)

* #96: the removed Behat scenarios are re-executed from the frozen feature files with their own
  values (`behat_semantic_96.test.js`: 44 of 51 conversion instances with 60 assertions, the 16
  CAS contracts by their Maxima; one changed input found and recorded, row 92 of
  docs/TEST-MIGRATION.md); the multi-line Playwright tests check the STACK textarea after every
  step; `tests/security/required_runs_test.sh` (12 cases) in the workflow security job.
* #103: JSXGraph `starts_moved`/`define_group`/untouched point (AK06) and a blocked JSXGraph
  library (AK12) in `interop.spec.js`; the 1.4 binding scope and the 2.x construction mode are
  documented apart (docs/INTEROP.md).
* #121: the SAST jobs write `sast-record.md` (commit, Moodle/STACK release and commit, tool
  versions and levels, plugin files analysed, plugin findings) and fail on zero files or wrong
  levels; Psalm resolves STACK's input classes.
* #124: Scorecard candidate findings triaged (docs/SUPPLY-CHAIN.md), real cache keys, the NVDA
  hand-over and the candidate scan as trust boundaries; workflow inventory 346 entries.
* #125: `docs_package_smoke_125.test.js` (relative links and anchors of every published
  document, shipped documents link only to shipped files, archive content, GPL headers,
  thirdpartylibs.xml against the bundled files); passing matrix evidence refreshed to dev CI
  48683700260; prepared owner answers (docs/OPENSSF-OWNER-ANSWERS.md, generated by
  `tools/openssf_owner_answers.py`); Baseline entries re-read on 14 December 2026.
* `review_2026_10_08_test.php` loads adminlib itself (it failed when run alone).

### CI stabilisation, third pass (11 December 2026, same build 2026121000)

No version change; plugin code unchanged. On 78a3d46 Dev-CI, Playwright (all profiles) and k6
are green; NVDA stopped before its tests:

- NVDA: the Windows image of 7 December 2026 has no `unzip` in Git Bash ("unzip: command not
  found", exit 127, run 48673156937). The site hand-over is downloaded and unpacked with
  `gh run download`. The tunnel, the site check through it and the password mask worked.

### CI stabilisation, second pass (10 December 2026, same build 2026121000)

No version change; plugin code unchanged. From the runs on ef4d79c (Dev-CI green; Playwright and
NVDA red):

- NVDA: Playwright found no test on Windows - absolute spec paths used as glob patterns, whose
  backslashes are glob escapes there. `profiles.testMatch()` gives one regular expression per
  spec for either separator (Jest cases with Windows and Linux paths).
- NVDA: the site hand-over is per run attempt (`nvda-site-<attempt>`, `nvda-done-<attempt>`).
  "Re-run failed jobs" re-ran only the Windows job, which took the closed tunnel of attempt 1
  (HTTP 530); it now stops at once and says to re-run all jobs. The test password is masked
  before it enters the Windows job's environment.
- Firefox, "Script error for core/first" (PW-3): the login landed on the dashboard and the next
  step left it while RequireJS was still loading; Firefox reports the aborted module requests as
  page errors, Chromium does not (reproduced with a delayed `core/first.js`). `loginAs()` waits
  for Moodle's page JavaScript (`M.util.pending_js`), as Behat does.
- visible-value: a mouse Check is pressed, like the keyboard one, only when no validation of
  the question is waiting or loading; the Firefox click had landed where the button had been
  before STACK inserted its validation above it.
- XKB: own report and output directories, so the main run's traces and report survive.
- dimension (15 grid): each keyboard step is checked, and a failure attaches the events that
  reached the grid (a one-off "15 x 1" on 5.3 is not explained yet).

### CI stabilisation (10 December 2026, same build 2026121000)

No version change: the plugin's code is unchanged, the CI and its test harnesses are repaired.

- Scorecard on the candidate (CI-01): the scorecard-action refuses non-default branches; the dev
  CI runs the official Scorecard 5.7.0 CLI instead, checked against its published SHA-256, on the
  checked-out files and through the API at the commit, read-only, nothing published.
- 5.3 / PHP 8.4 / MariaDB 11.4 cell (CI-02): the image's database collation
  utf8mb4_uca1400_ai_ci fails Moodle's unicode check ("!! unicode !!"); the site build creates
  the database in utf8mb4_unicode_ci and prints its defaults. Each job starts only its database;
  the PostgreSQL health checks ask as the site's role.
- Seed hand-over (CI-03): the seeds write JSON (`--json`), `seed-env.php` validates keys, values
  and the required fixtures; nothing of a seed's output is sourced. A quiz needing an input type
  the STACK lacks (free text on 4.12) is not applicable, any other failure fails the seed.
- Manifest (CI-04): one manifest per profile, collected in the profile's own environment; a
  mismatch names each test.
- Run summary (CI-05): completeness and verdict apart; failed, flaky, timed-out and interrupted
  tests, errors outside tests, missing or stale reports fail the summary; XKB runs only on a
  site that was built and seeded.
- NVDA (CI-07): cloudflared pinned (2026.10.7, published SHA-256); a 429 of the quick-tunnel
  service is asked again three times with a pause; the Windows job stops when the site job failed.
- PHPUnit (CI-07): `native_types_contract_test.php` uses STACK's CAS result cache and drops the
  copy of the STACK settings that STACK's connection helper keeps per process (before and after
  the test), so the cache is used in the full suite, too; the four cancelled cells had hit the
  20-minute limit. Full suite locally: about 4 minutes instead of 19.
- visible-value (CI-06): the keyboard Check waits for STACK's own validation to finish (STACK
  disables Check while it validates).

### Changed (build 2026121000)

- Free text (#108, #107, contract 4.3): an edit the answer cannot hold no longer lets the second
  press of the same button through. A user's cancellable submit (Check, Next, "Finish attempt
  ...", the quiz navigation, Enter) is held and a dialog (`hold_dialog`, Moodle's save/cancel
  modal) names each answer concerned, the reason and the last saved answer that would be sent.
  "Back to editing" is focused; "Continue with the last saved answers" approves exactly that
  action and state once and starts it again natively. Pressing the button again asks again.
  Events that cannot be cancelled, locks, removal and replaced fragments are not held. The
  plain-text switch asks the same way. The tab's copy of the edit is bound to site, login,
  attempt and slot, restored only through the Markdown codec; content Markdown cannot hold
  comes back as inert text for copying. When the browser keeps no copy, the student is told.
- Configure links (#115, #96, PW-1): each STACK question of the quiz edit page gets its link in
  its own slot row, found by the exact edit link of that question (URL and id); an ambiguous
  match gets no link. The question bank entry id is no longer taken as a question id.

### Fixed (build 2026121000)

- Typed Unicode (#106): MathQuill 0.10.1-sme.9. A character that arrived as text input
  followed by an IME composition was inserted twice (`x33+y` for `x` and a composed `３＋ｙ`):
  MathQuill took the composition's provisional text before the commit. Composition text is now
  taken only on its commit. Fork commit f7a7ddce, checksums in `thirdparty/readme_moodle.txt`.

### Tests, CI and quality (build 2026121000)

- Playwright profiles (PW-5): `profiles.js` and `manifest.json` name every spec and test per
  profile (default, firefox, legacy, xkb, nvda, plugins); `run-summary.js` fails on a missing,
  unknown or out-of-profile test and on an empty profile. `playwright.yml` runs the XKB profile
  in the Chromium cells, the boundary cells 4.5/PHP 8.2/PostgreSQL and 5.3/PHP 8.4/MariaDB 11.4,
  a legacy cell (STACK v4.12.0), records the site's starting conditions (`env-report.php`,
  sources of every clone) and has a single completion job.
- Dark mode (PW-2): a shipped user tour that covered the colour-mode menu is ended as a student
  would end it; the theme switch itself is unchanged.
- Interop (PW-3, PW-4): page errors are collected with a timestamped log of navigations, failed
  requests with their frame, console errors and the errors' stacks, attached when one counts. A
  JSXGraph drag the object never followed fails as such; the custom-binding board is dragged at
  a point clear of its edges and the value's arrival through STACK-JS is awaited.
- New: `native_types_contract_test.php` (#104 AK13: every installed STACK input type through
  STACK's question engine with the editor on and off - stored data, grade, markup),
  `configure-access.spec.js` Back test (#96 rows 71 - 73), the equivalence trace (#101 DoD 1,
  `visible-value.spec.js`; `attempt-state.php` reports the question version), the legacy
  expectation derived from STACK itself, `test_migration_96.test.js` (the 92 mappings and the 16
  group contracts exist; every row has its review), `docs_openssf_passing.test.js` (the count
  line is the table's), `hold_dialog_108.test.js` and the decision cases of
  `freetext_unwritten_108.test.js`, `configure_links_pw1.test.js`.
- SAST (#121): `tool-versions.sh` runs `composer show` once per package with its exit code and
  output, the loader diagnosis separately; Psalm reports plugin findings as `::error`
  annotations and included Moodle code as one notice; the harness reports a PHAR-only toolchain
  as BLOCKED, not passed. #110: the CLI inventory is checked for completeness.
- Workflows (#124): rule R6 allows job-level write permissions only from an allowlist; the
  dev CI runs Scorecard on the candidate without publishing (`scorecard-candidate`).
- Docs: `OPENSSF-PASSING.md` rows #42, #60, #61 re-checked against run 48373280422 and the
  count line computed; `TEST-MIGRATION.md` has the semantic review of every row;
  `FREETEXT-FORMULAS.md` item 13 is the decision contract.

### Fixed (build 2026120802)

- The formatted free-text editor no longer drops an edit it cannot write (#108, #107): content the
  answer's format cannot hold, or more than its `maxlength`, stays in the editor with the reason
  and is kept for the tab. Check, Next and "Finish attempt ..." are held once and then go on with
  the last saved answer; the edit comes back when the editor starts again on that answer.
  "Edit as plain text" is held once and then shows the edit below the answer; a locked or removed
  editor shows it, too (docs/FREETEXT-FORMULAS.md, item 13). Before, a failed write was treated
  as a flush, and switching to plain text discarded the edit.
- PHPDoc: parameter types are written `mixed[]` / `string[]` instead of `array<...>` generics,
  which Moodle's PHPDoc checker (local_moodlecheck 1.3.2) does not read (19 functions reported in
  5 files; all 25 such tags in 7 files changed;
  dev CI run 48266155421, job Quality).
- Coding style: two inline comments in `tests/playwright/seed.php` start with a capital letter.

### Tests, CI and quality (build 2026120802)

- Psalm (#121): `psalm-bootstrap.php` puts the SAST tools' class loader back in front of Moodle's.
  Moodle's composer loader registered itself first, so Psalm 5 got Moodle's php-parser 5 and
  crashed (dev CI run 48266155421, both SAST cells). The CI logs the tool versions and which file
  the parser class comes from (`psalm-loaders.php`). `run-psalm.sh` makes the report directory
  absolute before it changes directory and removes an older report before every run, so a run
  that writes no report is never judged by an old one. The Psalm exceptions are scoped to the
  files they cover, with their sizes (`psalm-exceptions.xml.inc`, docs/SAST.md);
  `sast_checks_test.sh` has three more cases (relative report directory, an old report next to a
  failing run, the loader order).
- New: `freetext_unwritten_108.test.js` (Jest, 12 cases) and `freetext_unwritten.spec.js`
  (Playwright, 3 cases on 4.5 and 5.3 with a real overlong answer). The load-failure case of
  `freetext_tiny.spec.js` records Moodle's pending markers and sends Check.
- New harnesses: `tests/release/legacy/legacy_smoke.sh` (Moodle 4.5 with STACK 4.12.0, which has
  no free-text input; README states what is tested) and `keyboard-xkb.spec.js` with
  `tests/release/xkb/run-xkb.sh` (typed characters with the German layout under X11: AltGr+2,
  AltGr+3, AltGr+comma, AltGr+Shift+comma).
- `dimension.spec.js` (20 x 3 by pointer drag): the test measures the grid only once the page has
  stopped moving and releases only with "20 × 3" on the label. On 5.3 the document once scrolled
  113 px between measuring and releasing, and the release then really was over row 15; the
  chooser chose what was under the pointer. `freetext_tiny.spec.js` centres the editor without
  animation before double-clicking a formula object: on 5.3 Playwright's scrolling left it under
  the fixed navigation bar or still moving, and no double click was performed (trace).
- Docs: README (STACK versions: declared minimum, tested versions, free text from 4.13.0),
  SECURITY.md (published release line, archive content), INTEROP.md (radians and native Parsons
  drags are covered), OPENSSF-PASSING/-BASELINE-L1 (#42/#60/#61 not met yet, six binaries,
  prepared texts), SUPPLY-CHAIN.md (Scorecard scan historical, Coveralls active), SAST.md
  (dispositions of the Semgrep findings in development code).
- A local quality gate with the CI's own tools and versions runs before every delivery
  (moodle-plugin-ci 4.5.13: phplint, codechecker, phpdoc, savepoints, validate, mustache, grunt
  amd/stylelint/gherkinlint; actionlint, zizmor, the workflow tests, Jest).

### Changed (build 2026120801)

* One installable component (#108). The TinyMCE part of the formatted free-text editor is no
  longer the separate plugin tiny_stackmatheditor: it is this plugin's own AMD modules
  (`amd/src/tiny_plugin.js`, `tiny_commands.js`, `tiny_configuration.js`, `tiny_options.js`,
  `tiny_common.js`) and the class `local_stackmatheditor\output\freetext_tiny`. Moodle's
  `editor_tiny/editor::setupForTarget()` imports a plugin key with a slash as an AMD module, so
  the free-text editor loads `local_stackmatheditor/tiny_plugin` for its own instance only;
  Moodle's other editors and their defaults are untouched. No second `version.php`, no second
  archive, nothing copied into Moodle's editor directories. The formatted editor needs only
  TinyMCE enabled and preferred by the student. Sites that installed the experimental
  tiny_stackmatheditor of build 2026120800 can uninstall it; nothing depends on it.
* One formula contract for both free-text modes (`formula_contract`): opening, saving, the
  LaTeX fallback and the slot's chooser limit are the same in the formula bar of the plain
  textarea and in the dialog of the formatted editor.
* A typed times sign (`\timessign`) becomes `*` in an AsciiMath region only with a number on one
  side; the cross product (`\times`) and an undecided times sign are refused with the reason,
  never turned into a scalar product (#106 contract).

### Fixed (build 2026120801)

* mod_adaptivequiz 2.6 (Moodle 5.0 - 5.3) links whole question banks instead of naming question
  categories (#111). The configuration link, the preview context and the STACK check of an
  adaptive quiz now read its pool from both {adaptivequiz_qbank} and {adaptivequiz_question}; before,
  an adaptive quiz of 2.6 showed no configuration link. CI installs 2.6 (branch MOODLE_500) on the
  Moodle 5.3 PostgreSQL cell, as it installs the master branch on 4.5.

* Formatted editor (#108): a start that is overtaken (mode switch, removed or locked answer)
  never shows an editor; the answer is hidden only after a complete setup; a value set by another
  script - with or without an event - is never overwritten by the editor (shown when the student
  had no edit, handed back visibly as a conflict when both changed); every write is checked to
  project back to what the editor shows and to fit the answer's maxlength; locked or removed
  answers are never written; each editor removes only its own listeners (no shared jQuery
  namespace); submit controls flush through stack_bridge; a formula dialog applies its result only
  to the same editor, the same content and the same object (by identity), one dialog at a time;
  the TinyMCE component's loading can fail without leaving a promise pending.
* Plain free-text editor (#107): MathQuill is created only when a formula is opened; the formula
  editor no longer sets the answer read-only (a lock of STACK's could be undone); one registry
  and one dispose path per answer: a removed or locked answer loses its bar at once (observer on
  removals and on readonly/disabled), an open formula is cancelled without writing; every write
  checks connection, lock, generation and the answer's maxlength.

### Added (build 2026120800)

* Formula regions in STACK free-text answers (#107). A free-text input (`data-stack-input-type=
  "freetext"`) of a slot with the editor gets a bar with "Formula", "Formula block" and "Edit
  formula": the formula editor writes one delimited AsciiMath region (`` `...` `` or a block of
  backtick lines) at the cursor or replaces the region the cursor is in, through the browser's own
  text editing (Undo/Redo included, one input event). Prose is never parsed or rewritten. Only the
  documented AsciiMath subset is written (contract `freetext-asciimath-1`, 39 cases proven with
  STACK's parser and Maxima); anything else is refused with a reason, or written as LaTeX on
  request. Contract: docs/FREETEXT-FORMULAS.md.
* The free-text answer in Moodle's text editor (#108). New setting "Editor for free-text answers"
  (site, quiz, question; default "formatted"). With the optional adapter **tiny_stackmatheditor**
  (its own plugin and ZIP, in `adapters/`; it depends on this plugin, not the other way round -
  since build 2026120801 part of this plugin, see above),
  the answer is edited in TinyMCE with bold, italic, lists and formula objects; SME's formula
  editor opens in a dialog (`formula_dialog`). STACK's textarea stays the answer: the editor works
  on an HTML projection and writes the Markdown back at once (contract `freetext-markdown-1`, one
  writer, no stale flush), only for answers it can show without a change. Plain text, the
  student's own plain-text editor preference, a missing adapter or SME off keep the #107 textarea.
* New AMD modules: asciimath_codec, freetext_regions, freetext_fields, markdown_codec,
  freetext_tiny, formula_dialog.

### Fixed (build 2026120800)

* A pre-fill retry no longer writes a stale value (#112 AK04): before each delayed write the
  editor checks lock, detach and the current value; an outside change is adopted or the retry is
  dropped, without events.
* Existing LaTeX power and index blocks (`x^{2}^{3}`) are no longer merged globally (#106); typed
  Unicode superscripts and subscripts are joined only where they are typed. MathQuill
  0.10.1-sme.8 writes the typed times sign (U+00D7) like the key.
* Multi-line editors no longer take the focus when the page loads (#96): the last one kept a
  blinking cursor, the page never came to rest and scrolled to the last question (WCAG 3.2.1).
* MathJax 4 (the default of Moodle 5.3.2, 4.1.3): the v2 compatibility layer waited only until
  `MathJax.version` was set, which MathJax 4 does before its typesetting API exists, so the Hub
  was never installed (#116). It now waits for the API; only MathJax 2 ends the wait.
* Typed letters stay letters: only non-ASCII glyphs (∫, ∂, ...) start the structure of the
  toolbar button that shows them; "i" and "e" are no longer turned into the constants.
* Psalm findings in configure.php, lib.php, quiz_helper, configure_form, data_maintenance, the
  privacy provider and the restore plugin (#121): explicit types instead of implicit coercion.
* JavaScript sinks reported by Semgrep (#122): toolbar labels as text nodes, configure links
  compared by id and href and redirected only within the site.

### Tests, CI and security (build 2026120801)

* One component in CI and release: no adapter is staged, copied or archived any more; the release
  workflow fails on a second `version.php` in the archive and requires the built TinyMCE modules.
* New browser suite `freetext_lifecycle.spec.js` (two free-text answers and an algebraic input on
  one page, both modes, locks, replaced fields, values set without an event, conflict, a formula
  object replaced while its dialog is open, the quiz's own autosave in both modes);
  `freetext_tiny.spec.js` now also covers TinyMCE off,
  a failing component and Moodle's own editors elsewhere, and requires no second plugin.
* Interop (#102 - #104): Parsons proof and grid moved with real pointer drags in STACK's frame,
  the order sent and stored; a local GeoGebra applet with an angle in radians on two boards and a
  question part removed and put back; STACK's `bind_list_of` with a point, a slider and a point.
* The #101 absent harness also runs StackMathGame's own verified journey (native fields) while this
  plugin is not installed (`SMG_E2E_DIR`).
* Jest: ownership and lifecycle of the formatted editor, the formula dialog race (on the built
  module), storability before every write, the plain editor's lifecycle, the x sign.

### Tests, CI and security (build 2026120800)

* SAST (#121): PHPStan level 8, Psalm errorLevel 2 and a Psalm taint analysis against Moodle 4.5
  and 5.3 with narrow, documented exceptions and fixtures that must be found (`.github/sast`,
  docs/SAST.md), as CI jobs in development and main.
* Semgrep (#122): local, versioned rules with rule tests (SQL, Mustache raw HTML, DOM XSS) and a
  pinned registry snapshot, blocking for shipped code; inventory of nosemgrep annotations.
* Coverage (#123): a plugin-only Clover report from the existing PHPUnit run, a floor
  (`tools/coverage_gate.php`), Coveralls publication (SHA-pinned action) and README badge.
* Supply chain and OpenSSF (#124, #125): Scorecard workflow, Dependabot for pip, workflow
  inventory, actionlint/zizmor, binary and cryptography inventories with tests, SECURITY.md,
  CONTRIBUTING.md, docs/OPENSSF-PASSING.md, docs/OPENSSF-BASELINE-L1.md, docs/SUPPLY-CHAIN.md,
  docs/BINARY-INVENTORY.md.
* mod_adaptivequiz in the Moodle 4.5 PHPUnit cell and the browser suite (#111): its tests fail
  instead of skipping where it is required (`SME_REQUIRE_ADAPTIVEQUIZ`).
* New browser suites: freetext.spec.js (#107), freetext_tiny.spec.js (#108), configure-links
  (#115), capture-flush (#100), mathjax-lifecycle fragment swap (#116), dimension 20 (#113),
  adaptivequiz (#111); the "not installed" journey of #101 (tests/release/absent).
* The TinyMCE adapter is installed, checked (code checker, PHPDoc, validate, ESLint, AMD build)
  and tested (PHPUnit, Playwright) in CI from `adapters/`, and released as its own ZIP.

### Changed (build 2026120700)

* Typed mathematical characters (#106). A character a keyboard layout, a long press, the
  character viewer or an IME commits means what the corresponding key or button means: `1+3·x`
  is `1+3*x`, `x²` is `x^2`, `x¹²` one exponent, `x₁₂` one index, `½` a fraction, fullwidth IME
  forms are their ASCII characters. MathQuill 0.10.1-sme.7 maps them while typing; the converter
  normalises pasted and legacy LaTeX with the same table (amd/src/unicode_map.js). A character
  without a contract is not guessed: it goes to STACK unchanged and the editor says why (`≈`,
  `°`, primes, `ℯ`/`ⅈ`, arrows, anything else). `×` is the cross product only where the question
  offers the vector group, between two numbers always the product. Inventory and decisions:
  docs/UNICODE.md; manual check on real keyboards: docs/MANUAL-ACCEPTANCE.md, section 2a.
* MathQuill 0.10.1-sme.7: fork commit 0df67d6a on top of sme.6 (thirdparty/readme_moodle.txt).
* Matrices and vectors up to 20 (#113). The browser stopped at 10 although the server allowed
  20; the limits now come from the server (`definitions::get_structured_dimension_contract()`,
  exported as `structuredDimension`). The site setting refuses values outside 2 - 20 like the
  configuration form. A structure larger than the chooser allows is not cut down by it; points
  keep their own limit of 10 coordinates. The 20 x 20 grid fits a 360 px screen.
* One MathJax v2 compatibility layer (#116): `mathjax_shim` is the contract, `mathjax_compat`
  forwards to it. A native MathJax 2 Hub is never replaced; on MathJax 3/4 one Hub is installed
  once and kept; one poll per page, ended at once on success; Queue callbacks run after the
  typeset queued before them. MathQuill is loaded once; window.$ is no longer set, window.jQuery
  only where missing (MathQuill's interface 2 needs it).

### Fixed (build 2026120700)

* Names on the configuration page (#109): quiz, adaptive quiz and question names in the
  headings and the form go through `format_string()` with their own context (module, question
  bank category): multilang works, markup is not rendered. Navigation and page heading keep
  getting the stored name, as core formats them itself.
* Developer and test scripts refuse web requests (#110) before they read an argument, include a
  file or touch a file or the database. Inventory: docs/CLI-SCRIPTS.md; smoke test:
  tests/security/cli_guard_smoke.sh (dev CI, job "Quality").
* Question preview (#111): a question id is no longer read as a course module id. Only the
  page's own course module counts, and on the preview only if its quiz uses the question (or its
  adaptive quiz draws from the question's category); else the site defaults apply. The preview
  page itself had no editor: Moodle gives preview.php the page type
  `question-bank-previewquestion-preview`, which the list did not contain; it does now, as the
  README's support table always said.
* Read-only answers (#112): a read-only or disabled equiv/textarea input (the review) gets no
  editor; a textarea locked while its editor is on gets the native field back and nothing is
  written. The relation-system editor no longer writes its own spelling of an untouched answer at
  start, and a value a script writes before the pre-fill is kept.
* Legacy diagnosis (#114): `cli/diagnose_legacy_config.php` reports every duplicate scope (also
  several of one course module, a quiz default as NULL and 0 together), the row the upgrade and
  the repair keep, and whether the schema already enforces one row per scope. Read-only, fixed
  number of queries.
* Configure links (#115): language strings go in as text nodes, ids only as digits into
  selectors; icon links have an explicit accessible name.

### Tests and CI (build 2026120700)

* New: Jest unicode_106, configure_links_115, readonly_init_112, dimension_contract_113,
  mathjax_lifecycle_116; PHPUnit configure_page_test, preview_context_test, dimension_contract_test,
  legacy_diagnosis_test; Playwright unicode, readonly-review, dimension, mathjax-lifecycle; the
  CLI guard smoke test; 13 new math contracts run through STACK and Maxima.
* playwright.yml has a Firefox job (R6) with the suites that do not depend on Chromium-only APIs.
* `interop.spec.js` measures a JSXGraph board again once it exists before dragging (#103): the
  layout above it can still move while it is built, and the drag then missed the point - the
  flaky retry of the 4.5 run.
* Runs with other plugins (R5): `tests/playwright/plugins/` (SME_PLUGINS=1) with a
  mod_geogebra activity journey, editor on and off.
* The main pipeline (full matrix, upgrade, concurrent writes, coverage) can be run by hand on the
  development candidate (workflow_dispatch, #96).
* The seed creates 30 students and a quiz for the dimension cases (SME_DIMENSION_CMID).
* Two harness races found in the full local runs, both independent of the plugin: `loginAs()`
  waits until the login page's own AJAX (the media player's language request, sent with the
  guest session) is done before it submits - otherwise that request could arrive after the login,
  start a new session and replace the cookie ("Your session has timed out"). Finishing an attempt
  goes through `submitAllAndFinish()`, which accepts both Moodle's confirmation dialog and the
  direct submission that happens when the click comes before the dialog module is loaded. The
  right-to-left configuration test waits for Moodle's page JavaScript (`moodleJsReady()`, the
  `M.util.pending_js` check Behat uses) before it opens the preview collapse.

### Tests and CI (build 2026110300)

* The Moodle 5.3 Playwright job of run 41585693053 was ended by the job limit of 35 minutes
  after 93 of 107 tests (#105). `seed.php --reset`, called before each case of `settings.spec.js`
  and `editor-rendering.spec.js`, ran the whole seed with the CAS warm-up of all quizzes every
  time (about 37 s per call on a warm Moodle 5.3); it now ends right after the settings quiz
  (about 3 s). The job limit is 70 minutes; Playwright's own `globalTimeout` (55 minutes in CI)
  ends a run that is still too slow early enough to write its report. On Moodle 5.3 the CI run
  allows no optional skip (`SME_NO_OPTIONAL_SKIPS=1`).
* `interop.spec.js` compares STACK's grading of every question with the editor off and on;
  GeoGebra `set` is proven by building the right answer from the values `set` puts into the applet;
  a GeoGebra that cannot load; JSXGraph fast changes typed and checked at once and a replaced
  question; free text with STACK's `[[ascii]]` extractor and `[[hint]]`; a delayed adapt block;
  Parsons steps chosen by their key; free text with special characters.
* `visible-value.spec.js`: a wrong step in an equivalence chain gets STACK's step marks, not the
  first-line message (#101).

### Fixed (build 2026110201)

* The editor leaves foreign STACK inputs alone (#102, #104). Fields of other STACK input types -
  GeoGebra, string (also the field of a Parsons block or of a JSXGraph custom binding), JSON,
  free text, notes, numerical, single character, matrix, variable matrix, true/false, drop-down,
  or a type a later STACK adds - could get a MathQuill editor when their name ended in `_ansN`:
  the name convention was taken as proof of the type. The explicit `data-stack-input-type` is
  now authoritative: only algebraic and units (one-line) and equiv and textarea (multi-line)
  get an editor. A field without type metadata (STACK before 4.4) gets one only when it is
  positively an algebraic STACK input - a text input with STACK's class `algebraic` in a STACK
  question, named or identified `..._ansN`. Unknown fields are not converted.

### Tests (build 2026110201)

* `tests/jest/foreign_input_types_102_104.test.js`: 13 explicit types x 4 name variants, legacy
  fields with and without the algebraic marker, a mixed page (submit, focus, events, switch).
  24 of its 71 tests fail against build 2026110200.
* `tests/playwright/interop.spec.js`: STACK's own sample questions for JSXGraph bindings,
  GeoGebra (two boards), Parsons proof and grid, reveal, adapt and STACK-JS, and a question with
  an input of every STACK type - each played with the editor off for the whole site and on, with
  the request, the stored step and the reload compared (`docs/INTEROP.md`).
* `tests/playwright/visible-value.spec.js`: equivalence chains with fractions, powers and an
  invalid line through off/on, reload and a revisit; an emptied textarea; a question replaced
  three times.
* `tests/playwright/admin-multiselect.spec.js`: the sized toolbar-group list on the real admin
  page (#98).

### Fixed (build 2026110200)

* The answer that is submitted is the answer the student sees (#100). With the editor switched
  off, the Check and Submit hand-over wrote the stale value of the hidden editor over what the
  student had typed into the visible field - in the one-line, the relation-system and the
  multi-line editor, on pointer, touch, keyboard and native submit. Switched off, the original
  field is now the answer and nothing writes over it. Switched on, an editor writes only what was
  changed in it since it last read the field, so a value typed while the editor was off is not
  rewritten in the editor's spelling either.
* An editor starts from the field's current value, not from its value attribute (#101). A value
  the browser restored after a reload, a script wrote, or the student emptied is kept; the old
  attribute value no longer comes back. The multi-line editor no longer writes its own
  serialisation into the textarea when it is built, so a prescribed first line (STACK's
  `firstline`) and every other line stay exactly as STACK rendered them.
* A question replaced in the page (CAPQuiz, StudentQuiz, StackMathGame) leaves no hand-over behind
  that writes into the removed field, and building an editor again does not make the list of
  hand-overs grow (#100).
* A multi-line question (equiv, textarea) that is replaced in the page or inserted after the
  page loaded gets its editor; until now only single-line inputs were attached again (#101).
* The question version on the configuration page is a number or escaped text (#97).
* The toolbar group setting shows all groups through core's own rendering; the list height is set
  on the select element by its id instead of replacing the text `size="10"` in core's markup
  (#98).

### Release process (build 2026110200)

* No formal release gates (#99): the "Release gate" job of the main CI, the release guard that
  turned hand-made releases into drafts, the sign-off file `docs/RELEASE-SIGNOFF.json` and its
  checker are gone. "CI complete" depends directly on the functional jobs (matrix, Jest, archive
  contents, coverage floor, stale files, upgrade, concurrency); `.github/ci-complete.sh
  --self-test` proves on every run that a failing job is red and that no formal gate is in the
  graph. The release workflow still refuses a tag that does not match the release name, a commit
  whose functional CI is not green and every failure of the archive; the maturity is reported,
  not enforced. The accepted residual risks are recorded in `docs/RESIDUAL-RISKS.md`.

### Fixed

* Security: the configuration page shows and saves only questions of the quiz it is opened for. A
  user who could manage one quiz could open the preview and the input semantics of any STACK
  question on the site by changing the question id in the address (MDL Shield review,
  2026-10-08).
* The configuration link appears in the settings menu of an adaptive quiz whose question
  categories contain a STACK question. The check behind it called a method that did not exist,
  so the link never appeared.
* The diagnostic script `cli/diagnose_legacy_config.php` runs; it stopped at its first line of
  output.
* Deleting a quiz or a course deletes its editor configurations. They used to stay behind with the
  "last modified by" reference, out of reach of privacy requests. Rows left over from earlier
  builds are reported in the user's own context for export and deletion, and
  `cli/repair_config.php` removes them.
* Configuring an adaptive quiz requires `moodle/course:manageactivities`, a write capability. The
  report capability `mod/adaptivequiz:viewreport` used before let a role that may only see reports
  change the configuration. Navigation, edit-page links and the configuration page share one check.
* Backup, restore, import and duplication of a quiz keep its editor configuration, mapped onto the
  new activity and the restored questions. It used to fall back to the defaults.
* The privacy export names the scope of a configuration in the language of the export, next to a
  stable key. The editor switch, the matrix and vector choosers and the resize confirmation have
  no English fallback text any more: their strings come from the language pack only.
* Moodle 5.3 dark colour mode: toolbar, editor fields, switch and choosers take their colours from
  the theme instead of fixed light ones, and the question preview on the configuration page opens
  with Bootstrap 5's attribute. Moodle 4.5 looks as before.
* After a fast drag of a JSXGraph slider the editor shows the value the input ends on. It could
  stay one step behind, because values arriving within the same tick as the previous one were
  ignored.
* A toolbar group that is wider on its own than a very narrow editor breaks inside instead of
  reaching out of the toolbar.
* A toolbar group that fits on a line stays on one line at every editor width. Its separator
  took a few pixels of the line, so at some widths - which ones depended on the fonts - a group
  of five broke apart although its buttons fitted. The separator now sits in the gap between the
  groups and takes no room. A cluster of a large group that is wider than a very narrow toolbar
  breaks inside instead of reaching out of it.
* Right-to-left pages (Hebrew, Arabic, Persian): formula, button symbols and the rows and columns of
  the matrix chooser stay left to right - labels like ∂²/∂x∂y or ∠ABC were rearranged by the
  page direction and the grid was mirrored. The choosers open under their button on the side the
  page reads from, and STACK's hidden input no longer sits outside the window on the right. The
  toolbar itself follows the page.
* A soft keyboard that announces each character with an "Unidentified" key (keyCode 229) no longer
  loses its input. MathQuill 0.10.1-sme.6 ignores only Chrome's Ctrl-Shift-U Unicode entry, which
  the old guard was meant for.
* Two teachers saving the same quiz or question at the same moment no longer leave two
  configurations behind. The database itself now holds one configuration per quiz, question and
  quiz default: the quiz default is stored with question bank entry 0 instead of an empty value,
  and (activity, question bank entry) is a unique index. Writes of one scope are additionally
  serialised by a lock, so a second writer waits instead of failing.
* Conversion (#96): a fraction argument may nest to any depth (`\frac{1}{\sqrt{x_{1}}}` was
  reported as unparsed); the converter's own function names (matrix, determinant, ident,
  transpose, the geometry functions, the norm and the differential operators) are never split
  into single letters; what follows a closed `^{…}` or `_{…}` group is a new factor
  (`x^{2}3` is not `x^23`); max2tex braces every longer exponent and nests power chains
  (`x^y^z` → `x^{y^{z}}`).
* `x^2\frac{1}{2}` is x² times one half. The digits of an exponent, a subscript, a decimal or an
  identifier in front of a fraction were read as the integer part of a mixed number (`x^(2+1/2)`).
* Every template button leaves the cursor in its first slot (fraction, power, roots, overline,
  vector arrow, segment length). Typing after a click went behind the template.
* The norm button writes a norm. It wrote `\left\|…\right\|`, which MathQuill drops without a
  trace; it now writes `\left\lVert…\right\rVert`, and both spellings become the configured norm
  function.
* `rot(F)` reaches STACK as the configured curl. MathQuill keeps `\operatorname{rot}` only as the
  letters "rot"; where the site has a CAS name for curl, those letters applied to a bracket are
  the operator.
* `50%` reaches STACK as `50/100`. STACK has no `%` operator and rejected every answer with a
  percent sign. A typed Maxima constant (`%pi`, `%e`, `%i`, `%phi`, `%gamma`) keeps its sign.

* Leibniz notation with the operand in the numerator is a derivative: `\frac{\partial f}{\partial x}`
  reaches STACK as `diff(f,x)` (also with an order and mixed), not as `(del f)/(del x)` (#46).
* `\nabla` and `\partial` stay one word in the single-letter modes (`nabla`, not `n*a*b*l*a`).
* `mod(7,3)` is a function call in every mode; the explicit modes wrote `mod (7,3)` (#42).
* An equation system is string-stable over TeX → Maxima → TeX → Maxima in stack mode as well:
  the alignment mark left a space behind the relation (`a= 5`) (#42).
* Where the site has no Laplace operator, Δ in front of a bracket is the Greek letter. It was
  reported as an unavailable operator and the answer was emptied, so `Δ(x+1)` could not be
  entered at all (#45).
* A line added with the "Add line" button or with Enter in a multi-line input reaches STACK at
  once, as typing does; before, only when the attempt was submitted (#23).

### Behaviour changes

* The approximately-equal button (≈) is gone. Maxima has no such operator, and STACK rejected
  every answer that contained it. Pasted LaTeX with `\approx` is still converted as before
  (`~=`), and STACK still rejects it.

### For question authors

* The question configuration lists, per STACK input, the function names the enabled buttons write
  that the input does not allow yet (Distance, Angle, the norm function, the configured
  differential operators). STACK accepts them from students only when they are under "Allowed
  words"; without that, every answer that uses such a button is rejected as an unknown function.
* Known limits, pinned in `tests/fixtures/math_contracts.json` so that a fix shows up as a failing
  test: STACK's CAS validation evaluates Distance and Angle with the bare point names the geometry
  templates produce and stops with "expects its arguments to be lists"; the cross product needs
  the vect package, which STACK cannot preload for a student answer; MathQuill turns a pasted thin
  space `\,` into a comma (the toolbar templates do not write one).
* STACK's textarea input drops empty rows when it reads an answer: the editor keeps an empty
  line between two others and the attempt stores it, but after a reload the answer has the lines
  STACK kept (#41, pinned in `tests/playwright/multiline.spec.js`).

### Tests (#96)

* Behat runs 6 scenarios instead of 92 (preflight, one STACK end-to-end smoke, four configuration
  page scenarios) and only in the cells 4.5/8.2/PostgreSQL and 5.3/8.4/MariaDB 11.4. The other
  86 scenario instances moved to Jest, to PHPUnit against a real STACK and Maxima, and to
  Playwright; `docs/TEST-MIGRATION.md` maps every one of them. Locally the Behat run takes
  79 seconds instead of 20 - 33 minutes per cell, without CAS resets or cache purges between the
  scenarios.
* Every Behat run writes per-scenario timings (`SME_BEHAT_TIMINGS`, `.github/behat-timings.py`)
  into the job summary and an artefact.
* New browser tests for the equivalence reasoning input (`equiv.spec.js`, quiz
  `SME_EQUIV_CMID` from `stack_equiv.xml`), systems, the remove buttons and the numbering in the
  multi-line editor, Enter in a single-line editor and keyboard navigation in a matrix.
* `tests/fixtures/math_contracts.json` holds one contract per button and per former CAS scenario;
  it is checked through tex2max, through MathQuill and through STACK's validation and Maxima. The
  CAS part is required in the main CI (`SME_REQUIRE_CAS=1`).

### For administrators

* The upgrade removes configurations of deleted activities and duplicate configurations once,
  converts the quiz defaults to question bank entry 0 and makes the scope index unique. Nothing a
  site shows changes: of duplicates, the configuration every page read before is kept.
* `cli/repair_config.php` reports and removes configurations of deleted activities; on an
  upgraded site it finds no duplicates, the database no longer allows them.
* A restore of a backup made with an earlier version reads its quiz defaults, which carry no
  question bank entry, as the quiz default.


1.3.0 (2026100700) - stable
----------------------------

### New

* Structured matrices and vectors, entered through choosers rather than by writing LaTeX.
* Elementary geometry in school notation: points, distance, angle, length of a segment.
* Determinant, identity matrix, transpose, and a norm that becomes the Maxima function the site
  names.
* Vector differential operators, per-site configurable and package-aware.
* Toolbar groups declare the CAS packages they need. A group whose packages the question does not
  load is not rendered for students; the configuration page says which line to add.
* A typed space reaches STACK as a space.
* Students can switch the editor off and back on; the answer travels with it. Site, quiz and
  question decide whether they may: any level can take the permission away, none can give it back.
* The editor attaches to any editable STACK input the question engine renders.
* A cross product button writes `express(a ~ b)`; the question only has to load `vect`.
* Matrix and vector choosers work with mouse, finger and pen, and with the cursor in an existing
  matrix they change its size. The largest size is configurable per site, quiz and question.
* The toolbar follows the width of the editor rather than the window, and a group of up to five
  buttons is never torn apart.
* A script that writes into the STACK input - a JSXGraph slider, for example - is picked up by the
  editor at once.

### Fixed

* Nested structures survive the conversion in both directions: a root inside a root, a function
  inside itself, absolute values and binomial coefficients within one another, at any depth. What
  cannot be converted is reported instead of being passed on as a plausible-looking but different
  expression.
* Coordinates may be expressions: `P(f(x)|g(x))` reaches STACK as a list, as `P(2|3)` always did.
* With "off by default, can be enabled per quiz or question", a question switched on in a quiz that
  stays off gets its editor. The page used to decide for the whole quiz before the question could.
* A question configuration made in one quiz no longer appears in another quiz using the same
  question; only the explicit global default crosses quizzes.
* On Android Chrome and Opera, a freshly focused field accepts the first soft-keyboard character
  immediately. It used to drop everything until Enter had been pressed once.
* `Umax` reaches STACK as `Umax`, not as `U max`, and `U_max` keeps its whole subscript in both
  directions.
* The external service authorises: the course module has to be a quiz, the user has to be allowed
  to view it, and a question id only answers for questions that quiz actually uses.

### Behaviour changes

* The editor's own setting for implicit multiplication is gone. STACK's "Insert stars" per input
  is the only source; stored values of the old setting are ignored.
* Space no longer moves the cursor out of a fraction or a subscript - that is Tab, Shift-Tab or
  the arrow keys.

### For question authors

* `Distance`, `Angle` and `Length` come from STACK's `geometry.mac` and are always available.
* `grad`, `div`, `rot` and Δ need `load("vect");` in the question variables, and an administrator
  has to name the Maxima function for each of them. Without both, the buttons are not offered.
* A norm is written to the function named in the settings. The default follows the vector
  format: STACK's own `Length` for list vectors, `norm` for matrix vectors - define that one in the
  question variables, for example `norm(v) := sqrt(v . v)`.
* The cross product needs `load("vect");` and nothing else.

### Support matrix

* Moodle 4.5 to 5.3, PHP 8.2 to 8.4, STACK 4.13 or later, Maxima 5.46 or later. Moodle 5.3
  itself needs PHP 8.3, PostgreSQL 17 or MariaDB 11.4.

### Verified on devices

* Android, Chrome and Firefox, in portrait and in landscape: soft-keyboard input, the toolbar and
  the choosers without findings (6 October 2026).

### Everything in 1.3 at a glance

* The toolbar follows the width of the editor rather than of the browser window: opening
  Moodle's navigation drawer rewraps it, closing the drawer expands it again, and a group of up
  to five buttons is never torn apart.
* Android Chrome and Opera: the first characters typed on the soft keyboard no longer disappear
  until Enter has been pressed once.
* Elementary geometry in school notation: `P(2|3)`, `d(A,B)`, `∠ABC` and the length of a segment.
  The coordinate separator is a setting and changes the notation, not the meaning.
* Vector calculus: a chooser for dimension and orientation - one drag decides both, sideways for
  a row and downwards for a column, and the buttons remain for keyboard use - plus arrow, dot
  product and norm.
* Matrix calculus: a grid chooser for rows and columns - drag with mouse, finger or pen, or use
  the arrow keys, and the page does not scroll under an active selection - plus determinant,
  identity and transpose. With the cursor in a matrix the chooser opens on its current size and
  changes it. The largest size on offer is configurable per site, quiz and question.
* Vector differential operators (grad, div, rot, Δ). Each button appears only where an
  administrator has named the Maxima function for it and the question loads the package it needs.
* A typed space reaches STACK as a space - `a b` and `ab` are different answers to a
  space-sensitive input. Space no longer jumps out of a fraction; that is Tab or the arrow keys.
* The original STACK input stays the integration point in both directions: a script that writes
  into it - STACK's JSXGraph sliders, for example - is picked up by the visible editor at once,
  and an edit in the editor still reaches that script.
* Students can switch the editor off and back on. The answer travels with it, in either
  direction, including in the multi-line editor. Whether they may is decided by the site, the
  quiz and the question: any level can take the permission away, none can give it back.
* The editor attaches to any editable STACK input the question engine renders - quiz, adaptive
  quiz, question preview, CAPQuiz, StudentQuiz, embedded questions - and to questions that arrive
  after page load. Read-only inputs keep their plain rendering.

1.2.2 (2026091500) - stable
----------------------------

### Fixed

* Android Chrome and Opera: the first characters typed on the soft keyboard no longer disappear
  until Enter has been pressed once. The vendored MathQuill 0.10.1 carries a one-line patch for
  it; 1.3 has the same fix in its MathQuill fork.


1.2.1 (2026091302) - stable
----------------------------

### Fixed

* Identifiers that contain the name of a function keep their meaning: `Umax` is one variable,
  not `U max`, and `U_max` keeps its whole subscript in both directions.
* `max(x,y)` and `min(x,y)` are recognised as function calls in every implicit-multiplication
  mode.


1.2
---

* Set theory: element, union, intersection, difference, (proper) subset and superset, entered
  visually and handed to STACK in its own set functions.
* Integral calculus: definite and indefinite integrals as a structured template (limits,
  integrand, integration variable).
* Differential calculus: first, higher and mixed partial derivatives as structured templates.


1.1
---

* Support for small and mobile displays by automatic line breaks of long button rows.
* Plus/minus and minus/plus buttons.


1.0
---

* Visual MathQuill editor for STACK answer inputs in quiz attempts, quiz review and question preview.
* Automatic LaTeX → Maxima conversion (tex2max) and Maxima → LaTeX for pre-filling saved answers (max2tex).
* Configurable toolbar groups: basic arithmetic, powers and roots, exponential/logarithm, comparison
  operators, absolute value, logic, brackets, mathematical constants, trigonometry,
  Greek letters (lowercase and uppercase).
* Implicit multiplication is STACK's decision: its "Insert stars" setting per input is the only
  source, and the configuration page shows it read-only with a link into the question.
* Configuration per site, per quiz and per question, including an optional question preview.
* English and German language packs.
