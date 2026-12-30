# local_stackmatheditor — Playwright browser tests

Smoke-level end-to-end tests that run against a **live Moodle site**. They cannot run inside the
static moodle-plugin-ci pipeline and have their own workflow (`.github/workflows/playwright.yml`).

| Suite | Checks |
|---|---|
| `smoke.spec.js` | the site answers, the settings page opens, `requirejs.php` serves the built `tex2max` |
| `settings.spec.js` | level (admin, quiz, question, inheritance chain) × setting (on/off, toolbar groups, implicit multiplication), changed through the real UI and verified in a student attempt, with screenshots |
| `performance.spec.js` | ten STACK editors on one page: ready in time, exactly one editor and toolbar per question, also after reloading |
| `dark-mode.spec.js` | Moodle 5.3+: switches to Boost's dark colour mode through its menu, then axe and measured contrast for toolbar, editor fields, typed text, switch, matrix chooser and the configuration page with its preview opened through Bootstrap's collapse. Skips, as an allowed optional skip, on a Moodle without colour modes (4.5); the workflow's 5.3 job sets `SME_NO_OPTIONAL_SKIPS=1`, so there it has to run |
| `flick.spec.js` | #117/#118: the Flick keys and the controller: write, undo, submit, graded; every symbol in the window for five sizes; axe; keyboard alone; a method that cannot be loaded |
| `toolbar_layout.spec.js` | the toolbar follows the width of its container, not of the window: drawer open and closed, a container narrowed to 420 px, and a sweep from 700 down to 300 px in 4 px steps - at no width is a button outside the toolbar, and no group of up to five buttons and no cluster of a larger group breaks while it fits on a line |
| `rtl.spec.js` | a right-to-left page (the seed writes a minimal `he` language pack with `thisdirection = rtl` into the dataroot): the toolbar follows the page and its keyboard order runs right to left, while formula, button symbols and the matrix grid stay left to right; matrix and vector choosers open under their button and stay in the window; no editor element outside the viewport; the switch turns the editor off and on with the answer; typed `(x-1)*2` reaches STACK unchanged; axe on editor and configuration page |
| `a11y.spec.js` | axe-core (WCAG 2.0/2.1 A/AA) on editors, toolbars and the configuration page; every toolbar button named from the language pack; keyboard input |
| `conversion-browser.spec.js` | #96: tex2max in a real attempt - LaTeX written through MathQuill arrives in the STACK input as Maxima, identifiers and functions typed on the keyboard stay what was typed, a value written into the STACK input from outside reaches the editor and back without drift, `pi`/`%pi`, a nested root survives saving and reloading; #181 (quiz `SME_OPERANDS_CMID`): eight calculations with the value 4, typed, graded by STACK, reloaded, continued and graded again |
| `editor-rendering.spec.js` | #96: editor and toolbar appear and the original input is hidden, typing fills the hidden input, a stored answer is restored (reload, next page and back), every template button leaves the cursor in its first slot, Enter in a single-line editor adds nothing and changes nothing (#23, #43), the cells of a matrix are reached with arrow keys and Tab (#40), no editor in mode 0 or for a question disabled in mode 3 |
| `multiline.spec.js` | #96, #41, #23: multi-line editor for STACK textarea inputs - clearing, Backspace and Delete on empty lines, the last line is never removed, an emptied denominator does not survive, Enter and Backspace keep the line order, the "Add line" button syncs at once, a system row is added, edited and removed when its sub-row is emptied, empty lines leave a system alone, the remove buttons and the numbering with the mouse, and after saving and reloading the lines are the ones STACK kept (STACK drops empty rows) |
| `equiv.spec.js` | #23: STACK equiv input (quiz `SME_EQUIV_CMID`) - Enter copies the current step and the copy is edited, Enter in a system copies every relation, "Add line" copies the active step and syncs at once |
| `visible-value.spec.js` | #100/#101 (quiz `SME_VISIBLE_CMID`): switch clicked, visible field typed into, Check clicked, tapped or pressed; compares the request (form data), the stored question-engine step (`attempt-state.php`, read-only) and the page after the reload - editor off, editor on, both toggle orders, two inputs, the STACK equiv chain `1+2*3^3 … 55` with `firstline` and `mustverify` (validated, then graded), a deliberately omitted first line (STACK's first-line message, nothing restored), a textarea, a question replaced in the page (also three times: one flush per field, the stored value shown); equiv chains with fractions, powers and an invalid line through off/on, Check by keyboard, reload and a revisit; an emptied equiv textarea; a wrong step (STACK's step marks, not the first-line message) |
| `interop.spec.js` | #102/#103/#104 (quizzes `SME_INTEROP_*_CMID`, fixtures in `tests/fixtures/interop`): every STACK input type; JSXGraph `bind_point`, `bind_slider`, `bind_point_dual/_relative/_direction`, `bind_list_of`, `define_group`, `custom_bind` by mouse drag, two-way through the editor, fast drags and typing right before the Check, a replaced question; GeoGebra `set`/`watch`/`remember` on two boards (needs geogebra.org) and with geogebra.org blocked; Parsons proof and grid, reveal, adapt (button and delay), STACK-JS, free text with `[[ascii]]` and `[[hint]]` - each with the editor off for the site (`editor-switch.php`) and on, comparing request, stored step, reload, the widget values and STACK's grading after "Submit all and finish"; see `docs/INTEROP.md` |
| `admin-multiselect.spec.js` | #98: the toolbar-group list on the admin page - size equals the number of options, labelled list box, keyboard selection, saved and reloaded, original selection restored |

`seed.php` (idempotent, disposable test sites only) creates course `SMETEST`, a teacher, 20
students and the test quizzes (settings, load, JSXGraph, units, equivalence reasoning) from the
Moodle XML fixtures in `tests/fixtures`, and hands the `SME_*` variables over in a JSON file
(`--json=FILE`; `--strict` fails when a quiz this STACK can offer could not be built, a quiz that
needs an input type this STACK lacks is reported in `SME_SEED_NA_TYPES` instead).
`seed-env.php FILE [--require=KEY,...]` validates that file - keys `SME_*`, values without shell
or line-break characters, the required fixtures present - and prints `KEY=value` lines; nothing of
a seed's output is sourced or evaluated (CI-03). `php seed.php --reset` removes the quiz/question
configuration of the settings quiz (used between the matrix tests).

## Run locally

```bash
make playwright SME_ADMIN_PASS='<admin password>'   # from the plugin root; installs Playwright on first run
# or manually:
cd tests/playwright
npm ci && npx playwright install --with-deps chromium
php seed.php --strict --json=/tmp/sme-seed.json > /tmp/sme-seed.log 2>&1
while IFS= read -r line; do export "$line"; done < <(php seed-env.php /tmp/sme-seed.json --require=SME_BASE_URL)
SME_ADMIN_PASS='<admin password>' npm test
```

| Variable | Default | Purpose |
|---|---|---|
| `SME_BASE_URL` | from `seed.php` (`$CFG->wwwroot`) | site under test |
| `SME_ADMIN_USER` | `admin` | site administrator |
| `SME_ADMIN_PASS` | — (required) | password; a missing value fails the test instead of skipping it |
| `SME_NO_OPTIONAL_SKIPS` | unset (CI, Moodle 5.3 job: `1`) | an optional skip (dark colour mode on a Moodle without it) fails instead: the run has to execute every test |
| `SME_STRICT_FIXTURES` | unset (CI: `1`) | a fixture the seed promises (JSXGraph quiz, units quiz, multi-line input, student switch, matrix chooser) fails the test when missing instead of skipping it |

### Moodle 5.1 and later

`.github/build-test-site.sh` and `seed.php` handle both layouts: on 5.1+ the site needs
`composer install` (the routed API, which saves for example the colour mode, needs its libraries),
and questions live in a question bank module of the course instead of the course bank. Moodle 5.3
requires PostgreSQL 17; the Playwright workflow uses it for every branch.

### Required paths cannot skip (#89)

In CI every fixture is required: `helpers.requireFixture()` fails the test when one is missing.
Locally, against a site seeded by hand, the same call skips with the reason. A skip that is
legitimate in every run goes through `helpers.optionalSkip()`, which annotates it.

`run-summary.js` writes the job summary and, with `SME_STRICT_FIXTURES=1`, is a gate: it exits
with 1 when a spec file of the run collected no test, when a test was skipped without the
`optional-skip` annotation, or when a test is marked `fixme`. Playwright's own exit code says that
nothing failed; the gate says that everything that should run did run.

Reports land in `playwright-report/` (HTML) and `test-results/` (videos, traces, screenshots of
the tests that failed; `SME_MEDIA=all` keeps them for every test). Open a trace with
`npx playwright show-trace test-results/<test>/trace.zip`.

The default profile can run in its two CI parts: `SME_SHARD=1/2` or `SME_SHARD=2/2` (see
`profiles.js`); without it a run executes the whole profile. `node run-summary.js --merge <title>
<part 1 report> <part 2 report>` checks two JSON reports together against the whole profile.
Every run first puts back an editor switch an interrupted run left behind (`global-setup.js`).

## Screen reader evidence (NVDA)

Same site, same seed, same accounts - only the browser runs on Windows with NVDA listening
(#69). `a11y-nvda.spec.js` is not part of the default run; it needs a visible browser and a
worker of its own.

Once, on the Windows side:

```powershell
cd tests\playwright
npx -y @guidepup/setup@0.30.0 setup         # the foreground-window lock relaxed (Node >= 24)
npm install
npx playwright install chromium
npx -y @guidepup/setup@0.30.0 install nvda  # the NVDA build the installed Guidepup expects
```

The three Guidepup parts have to fit: the library in `package.json` (pinned), the setup tool, and
the NVDA build the setup tool fetches for that library. Change one and re-run `install nvda`.

Then, against the Moodle you already develop on - from Windows, a site in WSL is reachable at
localhost:

```powershell
$env:SME_BASE_URL  = "http://localhost/moodle45_aliseadele"
$env:SME_LOAD_CMID = "..."        # from seed.php, as for every other spec
$env:SME_USER_PASS = "..."
$env:SME_NVDA      = "1"
npx playwright test --project=nvda
```

`seed.php` is the same one the other specs use; run it in WSL and take the values it prints.

The JSXGraph case (#103 AK13) needs `SME_INTEROP_JSX_CMID` too, and a board whose frame can
reach the site: STACK compiles a question once and keeps the absolute address of its frame
scripts from that moment. If Windows reaches the site under another address than the one it was
seeded under (a tunnel, `localhost` instead of `127.0.0.1`), set `wwwroot` to that address and
recompile with STACK's own command first -
`php question/type/stack/cli/clearcascache.php --ccc`, then `php admin/cli/purge_caches.php` -
as `a11y-nvda.yml` does. The case checks both imports before its first NVDA step.

NVDA does not speak during an automated run - its output goes to the speech viewer, and from
there into `transcripts/`, one file per flow with the commit and the time at the top. Those
files are the sample the release checklist asks for.

What the run settles: the editor announces itself as a named editable field, the switch says it
is a switch and says its state when it flips, toolbar buttons are read as words, the matrix
chooser announces itself and returns the focus. What it cannot settle: whether any of that is
*understandable*, in what order it comes, whether something is read twice. Read the transcripts
and answer those yourself.

`a11y-zoom.spec.js` needs no screen reader and runs in the normal suite: 200 and 400 per cent zoom
without horizontal scrolling, a 380 pixel viewport with no button outside its toolbar and none
below 24 by 24 pixels, the keyboard reaching editor and toolbar, a visible focus everywhere.

