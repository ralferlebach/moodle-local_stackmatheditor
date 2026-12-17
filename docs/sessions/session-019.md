# Session 019 - build 2026121700: NVDA tunnel (#103), P0 of the re-audit of 2026121506 (#135, #136, #132)

**Branch:** `development` (working tree on 65f0c4f, nothing committed or pushed)
**Date:** 2026-12-16/17
**Plugin version:** 2026121701 (release 1.4.0); contains the interim build 2026121507 and build 2026121700
**Predecessor:** build 2026121506 (committed by the owner as 65f0c4f, GitHub tree ddaa74f1, the 13
executable modes missing on GitHub)
**Order:** `SME_1.4_ReAudit_2026121506_Abschlussauftrag_2026-12-16.md` (NO-GO; P0: #135 F8-1/F8-2,
#136 F9-1/F9-2, #132 fork gate fail-open; #103 NVDA; #106, #96, #71 owner), the logs of NVDA run
49892492394; "Neue Version bitte tagesaktuelle Versionsnummer"

## 1. NVDA (#103, build 2026121507)

Runs 49796468128 and 49892492394 tested nothing: every quick tunnel registered with Cloudflare, but
its trycloudflare.com name was unknown to 1.1.1.1 and 8.8.8.8 after 90 s; the script replaced the
tunnel, and after four tunnels the site job gave up. Cause outside this repository: since
15 December 2026 Cloudflare publishes the DNS record of a new quick tunnel minutes late
(cloudflare/cloudflared#1835, 4.5 to more than 7.5 minutes). `.github/quick-tunnel.sh` now asks the
zone's own name servers (looked up once; the public resolvers only as fallback - their negative
cache could outlast the record) and waits up to 12 minutes per tunnel, three tunnels at most; the
Windows job waits up to 50 minutes for the site. New `tests/security/quick_tunnel_test.sh` (17
checks with stand-ins; it found that the name-server lookup ran in a subshell and was repeated on
every poll - fixed). Delivered at once as build 2026121507 so that one NVDA run can be made while
the P0 work went on.

## 2. #135 F8 and #136 F9

* F8-1/F9-1: with the author's modes, a content the converter cannot write yet (empty matrix cell,
  integral without variable, derivative without operand) goes to STACK as the editor's LaTeX.
  STACK refuses a backslash in any answer (`illegalcaschars`), so the answer is invalid - never
  empty (`EMPTYANSWER` with allowempty), never shortened, never an earlier value. Reload shows it as
  typed; corrected, it is written as usual. Only an emptied row / editor and the unchanged start are
  no answer. Measured natively: invalid for the required and the optional input, no PRT evaluated;
  the shortened system of 2026121506 is valid and graded (the counter-example).
* Found on the way and fixed (F9-1 correction path): `\int x\ dx` (a space typed before `dx`) gave
  `integrate(x\,x)`, invalid in STACK. The integrand no longer keeps surrounding LaTeX spaces.
* F8-2/F9-2: brackets pair by type in `chain_template.js`, `textarea_fields.js` and
  `stack_inputs::chain_first_member()`; PHP refuses CR as JavaScript does; a nounand row is one plain
  `=` (either side possibly empty) or held LaTeX; template spellings compared without spaces except
  between two names or numbers. Shared cases: `tests/fixtures/input_modes_contracts.json`.
* Tests against the modules of 2026121506: 42 of 232 Jest cases fail there, 5 of 26 PHP fixture
  cases.

Not changed (outside the re-audit's scope, for the owner): without the modes, an unfinished
structure in a single-line input, a plain textarea or an equiv step is still no CAS text (empty
line, empty input or left-out sub-row), as since #127; the same rule could apply there.

## 3. #132 fork gate

`mathquill_fork_coverage.js` fails closed: own instrumentation of the bundle (`mq_instrument.js`,
shared with the run), every report file checked for hash, schema, maps and complete counters; 0 hits
are 0 %; empty scope, invalid plugin summary, another bundle or version: exit 2. Scope by ownership
of changed lines (statements and branches a changed line belongs to), not by start line; compact raw
report (`--raw`) and figures with the comparison in the CI artefact. 26 tests. The re-audit's
reproduction (empty maps): 2026121506 reports 100 % and exit 0, 2026121700 exit 2.

## 4. Results (local, this tree)

See the round's matrix (`SME_1.4_Abschlussmatrix-2026121700.md`).

## 5. Open after this round (owner)

* Commit with the 13 executable modes; Dev CI on the new SHA; Main CI premerge on development;
  Playwright all/all; one NVDA run on the new SHA.
* #106 device rows a, d, h, k (g in the same flow).
* Decision: the rule of F8-1/F9-1 also without the modes (section 2).

## 6. Build 2026121701 (17.12., CI of 2026121700)

* Playwright run 50018848031: all jobs stopped at the manifest check - the two new tests of
  `input-modes.spec.js` were not in `tests/playwright/manifest.json`. Written again; the local gate
  has the check now (`pw-manifest`), so a new test without its manifest entry fails there first.
* NVDA run 50018884596: tunnel fine (in DNS after 5 s), 5 of 6 cases passed. The JSXGraph case
  started on the `<iframe>`, focused by script; four NVDA Tabs did not reach the point (locally,
  without NVDA, one Tab from the frame or from the tab stop before it does). It now starts on the
  tab stop before the board, an element of the page, as the editor's case does; its assertions are
  unchanged, a failure names where the focus is and what NVDA said. Not verifiable here (no
  Windows/NVDA): the next NVDA run decides.
