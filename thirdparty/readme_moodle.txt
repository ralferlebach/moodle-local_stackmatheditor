This plugin includes the following third-party library:

* MathQuill
  - Location: thirdparty/mathquill
  - Version: 0.10.1-sme.9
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
  Fork commit: f7a7ddce (sme.9, see "Build provenance" below for the full id)
          (three commits on top of d094d8a4 = sme.6, which the fork repository
           publishes: 0df67d6a = sme.7, 58052b15 = sme.8, f7a7ddce = sme.9.
           The three are the patches in thirdparty/mathquill/patches/ of this
           package; "Reproduce with" below makes exactly these commits.)
  Change: editable LaTeX matrix environments (matrix, pmatrix, bmatrix,
          Bmatrix, vmatrix, Vmatrix), the public API insertMatrix /
          insertColumnVector / insertRowVector, the configuration option
          autoOperatorNamesOnlyWholeWord, and the browser test automation
          around them.

  sme.9:  takes no text from the textarea while an IME composes (#106,
          10.12.). The last input event leaves typedText registered and the
          next event triggers it; inside a composition it inserted the one
          provisional character and the commit inserted it again (x then a
          composed "３＋ｙ" gave x33+y). compositionstart now sets a flag that
          keeps typedText and the textarea reselect out until compositionend
          commits. New Mocha case in test/unit/androidInput.test.js.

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

The version string 0.10.1-sme.9 identifies this build; -sme.N is incremented
whenever a new fork build is imported.

Build provenance of 0.10.1-sme.9
--------------------------------
  Upstream repository: https://github.com/mathquill/mathquill
  Upstream base:       bb9974ab
  Fork repository:     https://github.com/ralferlebach/mathquill
  Fork commit:         f7a7ddceb62eaf22ef75b3a8dac054823caf27c4
                       ("Take no text from the textarea while an IME composes
                       (sme.9)", parent 58052b15 = sme.8, whose parent is
                       0df67d6a = sme.7, whose parent is d094d8a4 = sme.6)
  Source of the build: the public fork commit
                       d094d8a418696ab8b3e4201a2cace40e3f5ce2c6 (sme.6) and the
                       three patches in thirdparty/mathquill/patches/, which
                       ship with this plugin:
                         mathquill-0002-typed-unicode-characters.patch  sme.7
                         mathquill-0003-typed-times-sign.patch          sme.8
                         mathquill-0004-composition.patch               sme.9
                       The commit f7a7ddce itself is not in the fork repository
                       (its branch main carries sme.7 as another commit). With
                       the author and the date of each patch, "git am" gives the
                       same commit ids, so the checkout can be verified.
  Built with:          Node 22.23.5, npm 10.9.9
  Build command:       npm ci && make
  Imported:            2026-12-10
  Verified:            2026-12-23, "Reproduce with" below in an empty directory,
                       from the public repository, the npm registry and the
                       patches of this package only: HEAD is f7a7ddce..., and the
                       three files below and the five Symbola fonts are byte for
                       byte the shipped ones (Node 22.23.5, npm 10.9.9).
                       The fork's Mocha suite (test/unit.html) in Chromium: 848
                       passing, 0 failing; on the sources of sme.8 the new case
                       fails (847 passing, 1 failing).
                       mathquill.css and the fonts are byte-identical to sme.6.
  License:             MPL-2.0

  SHA-256 of the imported runtime files:
    mathquill.js      f17375449245ac63e6d369d4c510edc98469095decce1d82af1191a549143e55
    mathquill.min.js  23a4459015ded837b79493af4a2e3655d39487a1168f4f4bc69f5b701ddd0776
    mathquill.css     25af0d2b872ae38cb2024599787d4617dbecfb3a0228301a8b296ed60c59cb78

  Reproduce with (PLUGIN is the directory of this plugin):
    git clone https://github.com/ralferlebach/mathquill
    cd mathquill
    git checkout -b sme-9 d094d8a418696ab8b3e4201a2cace40e3f5ce2c6
    git -c user.name=Claude -c user.email=noreply@anthropic.com \
        am --committer-date-is-author-date PLUGIN/thirdparty/mathquill/patches/*.patch
    git rev-parse HEAD      # f7a7ddceb62eaf22ef75b3a8dac054823caf27c4
    npm ci
    make
    sha256sum build/mathquill.js build/mathquill.min.js build/mathquill.css

  (The name and address are those of the patches' author: git computes a commit
  id from them. With others the ids differ, the built files do not.)

  Not with "git checkout feature/matrix-environments": a branch name is not a
  release pin, and a later build of it can produce different artefacts.

  The library URLs carry the build as cache key (?v=0.10.1-sme.9, constant
  editor_injector::MATHQUILL_VERSION), so a browser does not keep the previous
  build when only the library changes. Raise it together with the version
  here and in thirdpartylibs.xml.

MPL-2.0 requires modified files to be identifiable as modified. The
modification is not applied to the distributed build by hand: it lives in the
fork's source tree and in thirdparty/mathquill/patches/, and they are the record
of what was changed. License text: https://mozilla.org/MPL/2.0/.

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

   The Symbola font (George Douros, version 7.21) is not covered by
   MathQuill's licence. Its own licence field reads: "Fonts in this site are
   free for any use" (docs/BINARY-INVENTORY.md in the repository).

   The basic build (mathquill-basic.*) and the Symbola-basic fonts are not
   used by this plugin and are not imported.

3. Where the commit is not in the fork repository, put its patches on top of
   a published commit into thirdparty/mathquill/patches/ and follow "Reproduce
   with" once in an empty directory: whoever receives the plugin must be able
   to get the source of the shipped build (MPL-2.0, section 3.2).
4. Raise the -sme.N suffix here, in thirdpartylibs.xml and in
   editor_injector::MATHQUILL_VERSION, and update the SHA-256 values above.
5. Run the plugin's own test suites: a MathQuill upgrade changes the DOM the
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
