# Binary and generated files (#125, OSPS-QA-05.01 / QA-05.02)

## Binary files (QA-05.02)

Every other tracked file is text. `tests/security/binary-inventory.sha256` holds the list with
hashes; `tests/security/binary_inventory_test.sh` (jobs `Workflow security` of development and `Workflow lint` of main)
fails for a binary that is not listed, has changed or has vanished.

| File | sha256 | Size | What it is | How to review it | Origin |
|---|---|---|---|---|---|
| `tests/fixtures/geogebra/activity.ggb` | 5a1b4495…c43ba259 | 456 B | ZIP with one `geogebra.xml` (545 B): a number `grade`, nothing else | `unzip -p activity.ggb geogebra.xml` | written for the GeoGebra interop test (`tests/playwright/plugins/seed-plugins.php`); test data under `tests/fixtures` (shipped with the PHPUnit fixtures, never loaded by the plugin at run time) |
| `tests/fixtures/geogebra/angle.ggb` | f25cd0d1…ae3dd94e | 568 B | ZIP with one `geogebra.xml` (1017 B): points `A`, `B`, the vector `u` and the angle `phi` = Angle(u) in radians | `unzip -p angle.ggb geogebra.xml` | written for #102 AK04; embedded as `ggbBase64` in `tests/fixtures/interop/stack_geogebra_angle.xml` (a local applet, no geogebra.org material); test data under `tests/fixtures`, as above |
| `thirdparty/mathquill/fonts/Symbola.eot` | 4949c0a6…05de38d031 | 403 KB | font (Embedded OpenType) | font tools (`fontTools`, `fc-scan`) | MathQuill `src/fonts`, unchanged since upstream commit 2e119360 (2017); byte-identical in the fork |
| `thirdparty/mathquill/fonts/Symbola.ttf` | add2591d…c0bd6ec | 403 KB | TrueType font | as above | as above |
| `thirdparty/mathquill/fonts/Symbola.woff` | 05e002f3…f3e885e4 | 204 KB | WOFF font | as above | as above |
| `thirdparty/mathquill/fonts/Symbola.woff2` | 4c507403…5bb6c8cc6 | 148 KB | WOFF2 font | as above | as above |

The Symbola font (George Douros, "Unicode Fonts for Ancient Scripts", version 7.21) declares in
its own licence field: "Fonts in this site are free for any use". `Symbola.svg` is an SVG font,
i.e. text, and reviewable as such.

## Generated files in the repository (QA-05.01) - decision

Two kinds of generated files are tracked. Both stay, as a documented deviation from QA-05.01:

| Files | Generated from | Why they are tracked | How they are kept honest |
|---|---|---|---|
| `amd/build/*.min.js(.map)` | `amd/src/*.js` with Moodle's `grunt amd` | Moodle loads AMD modules only from `amd/build`; a plugin installed from git or from the plugins directory has no build step, and Moodle's plugin guidelines require the build output to be committed | CI rebuilds (`moodle-plugin-ci grunt -t amd`) and fails when the result differs from the committed files; Semgrep scans `amd/src`, the source of these files |
| `thirdparty/mathquill/mathquill.{js,min.js,css}` | the fork https://github.com/ralferlebach/mathquill (TypeScript, `make`) | Moodle's third-party library convention (`thirdpartylibs.xml`): the plugin ships the built library | `thirdparty/readme_moodle.txt` names the fork commit and the sha256 of each built file; the fork builds them reproducibly (same hashes), and the patches on top of its published base commit ship in `thirdparty/mathquill/patches/` |

Removing them would make the plugin uninstallable from its repository and from the Moodle
plugins directory's git source; the minified files are not "unreviewable" because their source
and the command that produces them are in the repository and CI verifies the result.
