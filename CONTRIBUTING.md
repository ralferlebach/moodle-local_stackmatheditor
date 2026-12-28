# Contributing to local_stackmatheditor

Thank you for helping. This file describes how changes get into the plugin and what a change
needs before it can be merged. Security problems are not reported here: see `SECURITY.md`.

## Where things happen

* **Bugs and feature proposals:** GitHub issues,
  https://github.com/ralferlebach/moodle-local_stackmatheditor/issues. Please say which plugin
  version (`version.php`), Moodle version, STACK version and browser you use, and how to
  reproduce the problem.
* **Changes:** pull requests on GitHub against the `development` branch. `main` holds the
  released state and receives changes only through a pull request from `development`.
* **Translations:** in AMOS (https://lang.moodle.org); the maintainer keeps the German pack.
* **MathQuill:** the bundled MathQuill is built from the fork
  https://github.com/ralferlebach/mathquill (`thirdparty/readme_moodle.txt` names the commit).
  Changes to the editor's MathQuill behaviour are made there, not in `thirdparty/`.

## What a change needs

1. **Moodle coding style.** PHP follows the Moodle coding style (`moodle-cs`, checked by
   `moodle-plugin-ci phpcs` and `phpdoc`), JavaScript the Moodle ESLint rules; AMD modules are
   edited in `amd/src` and rebuilt with `grunt amd` - `amd/build` must match the sources (CI
   checks this).
2. **Tests with the change.** New functionality comes with automated tests of that
   functionality, and a fixed bug with a test that fails without the fix:
   * PHP behaviour: PHPUnit in `tests/unit` (`moodle-plugin-ci phpunit`);
   * conversion and JavaScript logic: Jest in `tests/jest` (`npm ci && npx jest` there);
   * what a teacher or student sees in Moodle: Playwright in `tests/playwright` or Behat in
     `tests/behat`.
   A change that cannot be tested automatically says why in the pull request, and
   `docs/MANUAL-ACCEPTANCE.md` gets the manual check.
3. **Green CI.** The pull request runs `moodle-plugin-ci-dev.yml`: syntax, code checker, PHPDoc,
   Mustache, Grunt, PHPUnit on the supported Moodle/PHP/database rows, Behat, Jest, PHPStan,
   Psalm (types and taint analysis), Semgrep, `npm audit`, CodeQL and the workflow checks. A pull
   request to `main` needs `CI complete`, `npm audit`, `Static rules`, `Workflow lint` and `CodeQL`
   green, one to `development` "CI complete (development)"; a red job is fixed, not skipped.
4. **No new risk in the workflows.** Actions are pinned by commit SHA, expressions reach scripts
   only through `env:`, tokens stay read-only (`docs/SUPPLY-CHAIN.md`).
5. **Documentation.** User-visible behaviour is described in `README.md`, changes in
   `docs/CHANGES.md` under the coming version.

How the tests are organised and how to run each suite locally: `tests/README.md` and
`docs/TEST-ARCHITECTURE.md`.

## Licence

The plugin is licensed under the GNU GPL v3 or later (`LICENSE`). By opening a pull request you
confirm that you have the right to contribute the change under that licence.
