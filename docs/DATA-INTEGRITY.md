# One configuration per scope - decision record (#87)

**Decided:** 2026-10-08, build 2026100801 (1.4.0). **Status:** in force. Replaces the decision of
build 2026100800, which kept the invariant in the application only (see the end).

## The invariant

The table `local_stackmatheditor` holds the toolbar configuration per scope:

| Scope | `cmid` | `questionbankentryid` |
|---|---|---|
| global question default | 0 | the entry |
| quiz default | the activity | `0` (`config_manager::QUIZ_DEFAULT`) |
| question in a quiz | the quiz | the entry |

There is exactly one row per scope.

## How the database enforces it

* `questionbankentryid` is `NOT NULL` with default `0`. The quiz default is stored as `0`; no
  question bank entry has id 0.
* `(cmid, questionbankentryid)` is the unique index `cmid_qbeid_uix`. Every scope - the quiz
  default included - takes part in it, on every database Moodle supports.

With `NULL` for the quiz default the index could not be unique in a portable way: PostgreSQL and
MariaDB never treat two `NULL`s as equal, so any number of quiz defaults would have passed. That
was the reason the previous decision kept the rule in the application; the sentinel `0` removes it.

## What the application adds

`config_manager::upsert_record()` still takes a Moodle lock per scope and reads and writes in one
delegated transaction. The index makes a second row impossible; the lock makes a concurrent second
writer wait and then update the row the first one inserted, instead of failing on the index.

Restore maps a backup's rows onto the new activity. A backup of an earlier version carries the
quiz default without a question bank entry; it is read as `0`. Two rows the restore would put into
one scope - possible only from a backup of a site that still had duplicates - become one: the
newer configuration is kept.

## Existing data

The upgrade to 2026100801 (after the repair of 2026100800, for sites coming from 1.3.0):

1. drops the non-unique index of earlier versions;
2. sets `NULL` to `0` and makes the column `NOT NULL` with default `0`;
3. reduces every scope with more than one row to the row every read returned - newest
   `timemodified`, then highest id - including an activity that had its default both as `NULL`
   and as `0`;
4. creates the unique index.

Each part checks the state first; running the step again changes nothing.

## Evidence

- `tests/unit/config_scope_integrity_test.php`: the schema (NOT NULL, default 0, unique index);
  the database refuses a second row for a question scope, a global default and a quiz default;
  repeated saves keep one row; a held scope lock makes a second writer fail with `locktimeout`.
- What the author sees of such a conflict (#178): `tests/unit/configure_controller_test.php` (the form
  stays filled, an error, no row of any level changes, the same entries are saved once the lock is free)
  and `tests/playwright/save-conflict.spec.js`, where another process holds the lock.
- `tests/unit/upgrade_step_test.php`: puts the table back into the shape of 1.3.0 (nullable
  column, non-unique index), inserts the data 1.3.0 leaves behind - duplicates, an orphan, a
  default both as `NULL` and as `0` - and upgrades: the result has the schema and the rows of a
  fresh install; a second run from either earlier build changes nothing.
- `tests/concurrency/concurrent_save.php`: several PHP processes write the same two scopes at the
  same moment. With the plugin's write path no writer fails and each scope has one row. The
  control run writes without lock and transaction; the database refuses every second row - 8 to 9
  refusals per run locally with 8 writers, on PostgreSQL and MariaDB - and each scope still has
  one row. Every writer and round stores a configuration of its own (`payload.php`, held against the
  schema by `config_schema_153_test`); each row has to be, complete, what one writer stored in its
  last round, and an invalid configuration has to be refused by the same path. Main CI job
  *Concurrent writes* (PostgreSQL, MariaDB) and the release workflow run it; locally `make concurrency`,
  part of `make check`.
- `tests/upgrade/*`: the upgrade from the build the plugins directory published, on PostgreSQL
  and MariaDB, checks the schema and the rows afterwards.

## The structure of one configuration (#153)

A row's `allowed_elements` is a JSON object: what this level says itself, every key optional, an
absent key inherits. `classes/config_schema.php` is the one place that knows its structure:

| Key | Value |
|---|---|
| a toolbar group (`definitions::get_element_groups()`) | true/false; `0`, `1`, `"0"`, `"1"` as earlier versions stored them |
| a group of an earlier version (`hyperbolic`, `analysis_operators`, `constants_nature`, `statistical_operators`) | the same; kept where it is stored, not delivered |
| `_enabled` | true/false, as above |
| `_inputMethods` | list of input methods (`none`, `softkeyboard`, `flick`, ...) this level allows; one that is not installed is kept and passed over |
| `_defaultMethod` | the input method to start with |
| `_variables` | `first`: up to five names, `second`: up to four |
| `_allowStudentToggle` | up to 1.4; read from a backup, stored as `_inputMethods` |
| `_variableMode` | one of the known modes (the runtime uses STACK's own setting) |
| `_maxStructuredDimension` | a whole number from 2 to 20 |
| `_freetextEditor` | `formatted`, `text` |
| `_inputModes` | input name => `systems`, `chain`, `normal` |
| `_inputModeDefaults` | `systems`, `chain` => the mode itself or `normal` |

At most 65535 bytes; anything else - an unknown key, another type, another value - breaks the
contract. What then happens depends on where:

| Boundary | An object that breaks the contract |
|---|---|
| saving (`config_manager::save_config()`, `save_quiz_default()`) | refused with the names of the entries; the stored row stays as it is |
| restore, import, duplication | the valid entries are restored, the others are named in the restore log as a warning; something that is no JSON object, is too long, or has no valid entry left is not restored, and a configuration the scope already has stays |
| reading (pages, browser, web service) | the invalid entries are left out and inherit; the row is not changed |
| `cli/diagnose_legacy_config.php` | the row and its entries are listed; the next save of that level replaces them |

`{}` is a configuration: it inherits everything. A backup of a site that still had two rows for one
scope restores the newer one, `{}` included; a row that is not restored never replaces another.

A dimension above the range is the one value that is not dropped but used at its nearest end, as
every read always did; saving refuses it and a restore names it. A valid configuration is restored
byte for byte. In the browser the toolbar asks only for groups the definitions have, by name, so a
key spelt like a member of JavaScript's `Object` is just an unknown key.

Tests: `tests/unit/config_schema_153_test.php` (the contract, saving, real backups and restores,
reads, diagnosis), `tests/jest/safe_mount_154.test.js` (toolbar), `tests/playwright/safe-mount-154.spec.js`
(a quiz with such a row, and a page that delivers such keys).

## The previous decision (build 2026100800)

It kept `questionbankentryid` nullable and enforced one row per scope with lock, transaction and
a repair after each write, because a unique index on the nullable column would not have caught
duplicate quiz defaults. It was accepted as residual risk R5 and replaced on 8 October 2026 at the
maintainer's request by the enforcement in the database described above.

## Answers in the page: #100, #101 and StackMathGame (#101 DoD 6)

The configuration above is the editor's own data. The student's answer is STACK's: the editor
writes into STACK's own field and never keeps a second copy that is sent (#100). For the
equivalence input (#101) `visible-value.spec.js` traces one question from its installed version
to the stored step - the value STACK serves, the field after the editor started, after switching
it off and on, in the Check request, in the stored step and after the question fragment was
replaced - and runs the same steps with the editor off for the site; both must agree
(`equiv-trace-101.json`, Moodle 4.5 and 5.3, build 2026121000). StackMathGame (local_stackmathgame,
its issue #15) consumes the same STACK fields: it replaces question fragments and reads the
answers through the question engine; the editor's part of that contract is the fragment
replacement and the stored step of the trace above. The joint journey stays StackMathGame's own
test (`docs/RESIDUAL-RISKS.md`, R7); this repository changes nothing in that plugin.
