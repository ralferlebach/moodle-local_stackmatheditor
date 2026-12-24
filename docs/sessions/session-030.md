# Session 030 - build 2026122400: stable re-audit of 24.12.2026 (#77, running relation system)

**Branch:** `development` (working tree on d841217, nothing committed or pushed)
**Date:** 2026-12-24
**Plugin version:** 2026122400 (release 1.4.0)
**Predecessor:** build 2026122303, committed by the owner as d841217; tree d27acbb equals the freeze.
**Order:** `SME_1.4_ReAudit_2026122303_Abschlussauftrag_2026-12-24.md` with the register of single
criteria: #77 reopened for the running relation system, and corrections of the documentation.

## 1. Finding

The builder of a relation system returned before the listener for `input` and `change` was registered,
so a running system never heard of a value a script wrote. Its flush asked only whether the rows had
been changed, not whether the input was newer: after an edit by the student, Check wrote the old rows
over the script's answer. Reproduced in Jest and in a real attempt on Moodle 4.5.

Probing the neighbours showed the second half in the one-line editor too, for a value written without
an event. The multi-line editor was right.

## 2. Decisions

- **One record of agreement:** `rows.source` is the value the rows were read from or written as last. A
  different value in the input is somebody else's and newer. The listener, the flush, the switch and the
  last step of the mount all ask that one question. The echo of the editor's own write is recognised by
  it, so no timing is involved.
- **Rows are changed in place.** A row that shows its part already is not touched; fields are added or
  removed at the end. This replaces the rebuild for the switch and the mount as well.
- **An answer from inside the editor's own event** (a script normalising what was typed) is shown one
  tick later, when MathQuill is through with the edit.
- **A value that cannot be shown** ends the editor through the way back of #154.
- **Without an event** nothing tells the editor; it does not poll. The value in the input is kept.

## 3. Counter-checks against build 2026122303

- `safe_mount_154.test.js`: 15 of 144 fail, all of them new.
- `safe-mount-154.spec.js`, the running relation system: fails, the rows show `x+y=31` while the input
  holds `x+y=5`.

The browser test runs the same answers a second time without the editor's scripts: what is sent, stored
and graded is the same at every step.

All full runs of the build: completion matrix.
