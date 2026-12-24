# Session 026 - build 2026122300: stable audit of 23.12.2026 (#152 to #156)

**Branch:** `development` (working tree on 066fb6c, nothing committed or pushed)
**Date:** 2026-12-23
**Plugin version:** 2026122300 (release 1.4.0)
**Predecessor:** build 2026122202, committed by the owner as 066fb6c. Its tree 26b4632 equals the
freeze, including the 13 executable modes.
**Order:** the audit `SME_1.4_ReAudit_2026122202_Stable-Pruefung_2026-12-23.md`: five stable
blockers in one round.

## 1. Decisions

- **#152:** the quiz's own rule is asked (`quiz_attempt::is_review_allowed()`), not copied. For the
  adaptive quiz its review page checks `mod/adaptivequiz:viewreport` and no group; groups only
  filter its lists. The service does the same: a stricter rule here would refuse a page the
  activity itself shows.
- **#153:** three behaviours for one contract. Saving is strict, because the caller can correct
  it. A restore is tolerant and says so, because a whole course must not fail over one entry.
  Reading is tolerant and silent; the diagnosis lists the rows. A dimension above the range stays
  usable at the nearest end, as before.
- Groups of earlier versions are kept where they are stored and never delivered.
- **#154:** a failed input is not tried again on the same element; a newly rendered one is.
- **#155:** the limit is 1000 entries, far above any real page (one entry per question). It is
  checked before the first database access.
- **#156:** `thirdparty/mathquill/patches/` instead of `docs/mathquill/`: documentation for
  developers does not ship, the source of a shipped bundle must. `git am
  --committer-date-is-author-date` with the author's identity gives exactly the commit f7a7ddce
  the bundle was built from.

## 2. Findings on the way

- The marker of a finished editor ("1") on a cloned page fragment must not block a new editor
  (#107); only the marker of a failed one does.
- The former load plans measured `get_config` with an empty list, which resolves nothing. The
  figures of earlier runs say nothing about the configuration lookup.
- `attempt_access_152_test` starts real STACK attempts and runs before `cas_contract_test`. STACK keeps
  its connection settings per PHP process, so two older CAS tests then got no CAS, in the full
  suite only. They now reset those settings, as the other four CAS tests do.
- The load plans have a quiz of their own ("SME Load Plan Quiz"). In the first full Playwright run their
  configuration was on "SME Load Quiz"; the inheritance case of `permissions.spec.js` (#76) uses that
  quiz and failed on both sites.
- Tests that stored an invented key to recognise a row now use a valid value.

## 3. Counter-checks

- The services of 066fb6c against the new PHPUnit tests: 10 of 22 fail (other group, limits, one query per question).
- The editor modules of 066fb6c against the new Jest file: 24 of 33 fail; against the new
  Playwright file: the first test fails, the input of the failed editor is left without its state.
- All full runs of the build: completion matrix.

## 4. Open

- Owner: commit including the removal of `docs/mathquill/*.patch` (listed in
  `db/removed_files.txt`); Playwright, NVDA, k6 and JMeter on the new SHA.
- Not part of this order (audit, section 5): time budget of the orphan clean-up in the observer,
  `privacy:scope_*` keys, texts of the CLI scripts, history in comments.
