This plugin includes the following third-party library:

* MathQuill
  - Location: thirdparty/mathquill
  - Version: 0.10.1-sme.8
  - License: MPL-2.0
  - Upstream repository: https://github.com/mathquill/mathquill
  - Fork used here:      https://github.com/ralferlebach/mathquill

Source
------
MathQuill is included here as a build of a fork, not as an upstream release.

  Base:   mathquill/mathquill, branch main, commit bb9974ab
          (the build banner still reads "v0.10.1"; upstream has not tagged a
          release since 2017, so the banner is not a usable version marker.)
  Fork:   ralferlebach/mathquill
  Fork commit: 58052b15751f2a65d99523e46c267380cc563612
          (two commits on top of d094d8a4, sme.6: 0df67d6a = sme.7 and
           58052b15 = sme.8; see "Build provenance" below for how they reach
           the fork repository)
  Change: editable LaTeX matrix environments (matrix, pmatrix, bmatrix,
          Bmatrix, vmatrix, Vmatrix), the public API insertMatrix /
          insertColumnVector / insertRowVector, the configuration option
          autoOperatorNamesOnlyWholeWord, and the browser test automation
          around them.

  sme.8:  writes the times sign typed as a character (U+00D7) as
          \timessign, shown as ×, and keeps \times for the times/cross key and
          for typingAsteriskWritesTimesSymbol (#106, re-audit 08.12.). The
          plugin's converter can then tell a typed sign from the cross product
          key and decides by the operands. One new Mocha case in
          test/unit/typedUnicode.test.js; it fails without the change.

  sme.7:  maps mathematical characters a student types directly (keyboard
          layout, long press, character viewer, IME commit) to the command the
          corresponding key already writes (#106): middle dot and dot operator
          to \cdot, superscript and subscript digits, signs, parentheses and
          letters to one exponent or index, the vulgar fractions to \frac, the
          fraction slash to the slash key, cube and fourth root to \sqrt[3]
          and \sqrt[4], U+21D4 to \iff, and the proper subset and superset
          U+228A/U+228B to \subset and \supset (upstream maps them to
          \not\subseteq, a different relation). Fullwidth forms of an East
          Asian IME (U+FF01-U+FF5E) and the ideographic space are their ASCII
          characters. Characters without a clear mathematical meaning stay
          unchanged; the plugin's converter reports them (docs/UNICODE.md).
          The fork's Mocha suite has a new file test/unit/typedUnicode.test.js
          with eleven cases; ten of them fail without the change.

  sme.6:  keeps soft-keyboard text that follows a keydown with key
          "Unidentified" and keyCode 229 (#72). Android soft keyboards send
          that keydown before every character; the upstream guard against
          Chrome's Ctrl-Shift-U Unicode entry (ChromeOS) dropped the character.
          The guard now matches the Unicode entry only: Ctrl-Shift with
          U/Process/Unidentified, or a bare "Unidentified" without keyCode
          229. The fork's Mocha suite has four new cases (229 input, order,
          both suppressed ChromeOS variants); two of them fail without the
          change.

  sme.5:  adds matrixAtCursor() and resizeMatrix() so that a host application
          can read the matrix under the cursor and change its size, with a dry
          run that reports how many filled cells a shrink would discard (#62).

  sme.4:  makes the input event its own text-entry path (#72). Blink on
          Android delivers soft-keyboard text without a keypress, so the
          shim had never registered its typedText handler and dropped the
          first characters until Enter was pressed. An IME commit is handled
          on compositionend, character by character.

  sme.3:  gives the typed space the class mq-space, so a space the user
          entered can be made visible (#64). Without a class there is no
          stable hook: MathQuill renders it as an unclassed span with a
          non-breaking space.

  sme.2:  adds autoOperatorNamesOnlyWholeWord. With it, MathQuill accepts an
          operator name only when it covers the whole run of letters, so
          typing "Umax" stays one identifier instead of becoming U \max
          (#58, #61). The option defaults to false upstream; this plugin
          switches it on for every editable field.

The version string 0.10.1-sme.8 identifies this build; -sme.N is incremented
whenever a new fork build is imported.

Build provenance of 0.10.1-sme.8
--------------------------------
  Upstream repository: https://github.com/mathquill/mathquill
  Upstream base:       bb9974ab
  Fork repository:     https://github.com/ralferlebach/mathquill
  Fork commit:         58052b15751f2a65d99523e46c267380cc563612
                       ("Write the typed times sign as \timessign, keep \times
                       for the key (sme.8)", parent 0df67d6a = sme.7, whose
                       parent is d094d8a4 = sme.6)
  Delivered as:        the complete fork tree at this commit
                       (mathquill-0.10.1-sme.8.zip, next to the release archive),
                       a git bundle with both commits (mathquill-sme8.bundle) and
                       the two patches in docs/mathquill/. Fetching the bundle
                       keeps the commit ids:
                         git fetch mathquill-sme8.bundle sme-8-typed-times
                         git push origin FETCH_HEAD:refs/heads/sme-8-typed-times
                       (git am of the patches makes new commits with other ids.)
  Built with:          Node 22.23.5, npm 10.9.9
  Build command:       npm ci && make
  Imported:            2026-12-08
  Verified:            58052b15 built gives the three files below byte for byte.
                       The fork's Mocha suite (test/unit.html) in Chromium: 847
                       passing, 0 failing (typedUnicode.test.js: 12 cases).
                       mathquill.css and the fonts are byte-identical to sme.6.
  License:             MPL-2.0

  SHA-256 of the imported runtime files:
    mathquill.js      b3c4465d8f2392648297f51e9f3f583d86bc18be563fe084332fc1f336da6b17
    mathquill.min.js  ea51ae46324784442efb45f86bb8f4270fccca68b5cc4d0021bf980ab9a75f39
    mathquill.css     25af0d2b872ae38cb2024599787d4617dbecfb3a0228301a8b296ed60c59cb78

  Reproduce with:
    git clone https://github.com/ralferlebach/mathquill
    cd mathquill
    git fetch <path>/mathquill-sme8.bundle sme-8-typed-times   # until pushed to the fork
    git checkout 58052b15751f2a65d99523e46c267380cc563612
    npm ci
    make

  Not with "git checkout feature/matrix-environments": a branch name is not a
  release pin, and a later build of it can produce different artefacts.

  The library URLs carry the build as cache key (?v=0.10.1-sme.8, constant
  editor_injector::MATHQUILL_VERSION), so a browser does not keep the previous
  build when only the library changes. Raise it together with the version
  here and in thirdpartylibs.xml.

MPL-2.0 requires modified files to be identifiable as modified. The
modification is not applied to the distributed build by hand: it lives in the
fork's source tree, and the fork's history is the record of what was changed.

Installation / update procedure
-------------------------------
The library is stored in:
local/stackmatheditor/thirdparty/mathquill

To update this library:

1. Check out the fork and build it:

     git clone https://github.com/ralferlebach/mathquill
     cd mathquill
     git checkout <commit to ship>    # never an unpinned branch head
     npm ci && make

2. Note the exact commit you built (git rev-parse HEAD) - it belongs in this
   file. Then copy from the fork's build/ directory into
   local/stackmatheditor/thirdparty/mathquill:

     mathquill.js
     mathquill.min.js
     mathquill.css
     fonts/Symbola.{eot,svg,ttf,woff,woff2}

   The basic build (mathquill-basic.*) and the Symbola-basic fonts are not
   used by this plugin and are not imported.

3. Raise the -sme.N suffix here, in thirdpartylibs.xml and in
   editor_injector::MATHQUILL_VERSION, and update the SHA-256 values above.
4. Run the plugin's own test suites: a MathQuill upgrade changes the DOM the
   Behat and Playwright selectors depend on.

Note on the font directory
--------------------------
The fork's build emits fonts/ (plural); releases up to 0.10.1 used font/.
mathquill.css references fonts/ relatively, so the directory name must not be
changed on import.

Notes
-----
This library is third-party code and is not covered by the plugin copyright,
with the exception of the matrix support contributed by the plugin author to
the fork, which is likewise MPL-2.0.
