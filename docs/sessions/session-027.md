# Session 027 - build 2026122301: stable re-audit of 23.12.2026 (rest of #153 and #154)

**Branch:** `development` (working tree on d9c190f, nothing committed or pushed)
**Date:** 2026-12-23
**Plugin version:** 2026122301 (release 1.4.0)
**Predecessor:** build 2026122300, committed by the owner as f5b77c8 and d9c190f; tree add4186 equals
the freeze.
**Order:** `SME_1.4_ReAudit_2026122300_Abschlussauftrag_2026-12-23.md` and the log of main run
51279865333: three open issues (#153, #154, #156), one round.

## 1. Decisions

- **#153, restore:** `config_schema::import()` gives nothing to store when an object has problems and
  no valid entry. `{}`, `[]` and an empty text have no problems and stay configurations. No merge of
  two rows was added; the newer usable row wins, as before.
- **#153, concurrency:** the payload got valid, distinguishable values; the schema got no key for the
  test. The payload is a file of its own, so that PHPUnit (dev CI) notices a payload the schema refuses.
- **#154:** the check is on what the student sees (is the field empty although the answer is not?), not
  on MathQuill's parser. It throws inside the mount, so the undo steps are the ones of build 2026122300.
- **#154, limits:** switched off, the editor hides nothing, so it is not given up; the check comes when
  it is switched on. A value a script writes later keeps its own protection (`holdsUnshownValue()`).
- **CI:** the 403 was one refused clone of a public repository; the other jobs of the run had it from the
  Composer cache or cloned it in the same minutes. Coverage and SAST were the jobs without that cache.
  They restore it now. No token, no permission, no retry.

## 2. Findings on the way

- Not only an artificial fault: `x^`, `a\b`, `1+{2` and other incomplete answers leave the bundled
  MathQuill empty without an error.
- The concurrency job had been run locally with the upgrade job, but not for build 2026122300. It is now
  a step of the local gate and of `make check`.

- The full Playwright run had one failure on each site, both from the page moving between measuring and
  pressing: a tap met the toolbar's button K (`equiv.spec.js`, MathJax sets the question's formula
  late), a mouse press met P(x|y) and closed the chooser (`dimension.spec.js`, STACK removes the feedback of an
  emptied field about a second later). Both now wait for that event; no timeout or retry was changed.

## 3. Counter-checks against build 2026122300

- `config_schema_153_test`: 7 of 38 fail, four of them the restore of two rows for one scope.
- `safe_mount_154.test.js`: 14 of 49 fail, all of them the silent failure.
- `safe-mount-154.spec.js`, answer MathQuill cannot draw: fails, the input is one pixel wide.
- `concurrent_save.php` of build 2026122300: all 12 writers refused on both databases, as in the CI.

All full runs of the build: completion matrix.
