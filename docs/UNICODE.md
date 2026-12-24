# Typed mathematical characters (#106)

Students build their answers in the editor. Keyboard layouts, long presses on a soft keyboard, the
operating system's character viewer and IMEs put Unicode characters into it: on Linux AltGr+Komma
gives `·`, on Windows AltGr+2 gives `²`, Android offers `·`, `²`, `³` and fractions on a long press,
macOS gives `π` with Option+P, an East Asian IME commits fullwidth forms such as `３＋ｘ`. A
typographic variant must not make an answer the student built invalid.

This page is the versioned inventory: every character of the plugin's mathematical space, what it
means, and what happens to characters without a contract. The table itself is
`amd/src/unicode_map.js`; the bundled MathQuill (0.10.1-sme.9) applies the same mapping while the
student types, so the editor shows an exponent, an index, a fraction or a root at once;
`tests/jest/unicode_106.test.js` checks every character both ways (typed into the editor and as a
character in the LaTeX) against the LaTeX the corresponding key or button writes.

## Rules

* A character with a contract means exactly what its key or toolbar button means. No new
  operation is derived from the mere availability of a character.
* No NFKC: it would turn `x²` into `x2`. Superscript and subscript characters are structure:
  typed one after another they are one exponent (`x¹²` → `x^12`, `x⁻¹` → `x^(-1)`) or one index
  (`x₁₂` → `x_12`, the same name as `x_12`, not `x12`). An exponent written with the key directly
  after such a run belongs to it (`x⁻^{1}` → `x^{-1}`). Nothing else is joined: exponents and
  indices that were LaTeX already stay as they are, even when a Unicode character stands
  elsewhere in the expression (`x^{2}^{3}+π` keeps both groups; re-audit 08.12.). ASCII and LaTeX
  input comes back unchanged, and normalising twice gives the same result as once.
* Characters without a contract are not guessed. They go to STACK unchanged, STACK rejects them in
  its own validation, and the editor shows a notice below the field that says why. The answer is
  not emptied, so nothing the student typed is lost.
* The path is the regular input path: keys, AltGr, long press, the character viewer and IME
  commits all reach MathQuill's typed-text handling once. Nothing blocks a commit because no
  keypress preceded it, and nothing inspects length, speed or event type.
* There is no import function: no clipboard processing, no PDF, HTML, MathML or LaTeX import, no
  OCR, no reconstruction of formulas. The converter cannot tell where a character came from, so a
  pasted character is treated like a typed one; that is a side effect, not a supported workflow.

## Characters with a contract

| Character | Code point | LaTeX (key or button) | Example → Maxima |
|---|---|---|---|
| · | U+00B7 | `\cdot` | `a·b` → `a* b` |
| ⋅ | U+22C5 | `\cdot` | `a⋅b` → `a* b` |
| − | U+2212 | `-` | `1−2` → `1-2` |
| ÷ | U+00F7 | `\div` | `a÷b` → `a/ b` |
| ≤ | U+2264 | `\le` | `a≤b` → `a<= b` |
| ≥ | U+2265 | `\ge` | `a≥b` → `a>= b` |
| ≠ | U+2260 | `\ne` | `a≠b` → `a# b` |
| ± | U+00B1 | `\pm` | `x±1` → `(x+1)nounor(x-1)` |
| ∓ | U+2213 | `\mp` | `x∓1` → `(x-1)nounor(x+1)` |
| π | U+03C0 | `\pi` | `π` → `pi` |
| ∞ | U+221E | `\infty` | `∞` → `inf` |
| ∈ | U+2208 | `\in` | `a∈b` → `elementp(a,b)` |
| ∉ | U+2209 | `\notin` | `a∉b` → `not elementp(a,b)` |
| ∪ | U+222A | `\cup` | `a∪b` → `union(a,b)` |
| ∩ | U+2229 | `\cap` | `a∩b` → `intersection(a,b)` |
| ∖ | U+2216 | `\setminus` | `a∖b` → `setdifference(a,b)` |
| ⊂ | U+2282 | `\subset` | `a⊂b` → `(subsetp(a,b) and a#b)` |
| ⊃ | U+2283 | `\supset` | `a⊃b` → `(subsetp(b,a) and b#a)` |
| ⊆ | U+2286 | `\subseteq` | `a⊆b` → `subsetp(a,b)` |
| ⊇ | U+2287 | `\supseteq` | `a⊇b` → `subsetp(b,a)` |
| ⊊ | U+228A | `\subsetneq` | `a⊊b` → `(subsetp(a,b) and a#b)` |
| ⊋ | U+228B | `\supsetneq` | `a⊋b` → `(subsetp(b,a) and b#a)` |
| ¬ | U+00AC | `\neg` | `¬a` → `not a` |
| ∧ | U+2227 | `\wedge` | `a∧b` → `a and b` |
| ∨ | U+2228 | `\vee` | `a∨b` → `a or b` |
| ⇒ | U+21D2 | `\Rightarrow` | `a⇒b` → `a implies b` |
| ⇐ | U+21D0 | `\Leftarrow` | `a⇐b` → `b implies a` |
| ⇔ | U+21D4 | `\Leftrightarrow` | `a⇔b` → `(a implies b) and (b implies a)` |
| ∠ | U+2220 | `\angle` | `∠ABC` → `Angle(A,B,C)` |
| ∂ | U+2202 | `\partial` | `∂` → `del` |
| √ | U+221A | `\sqrt` | `√` → `` |
| ¼ | U+00BC | `\frac{1}{4}` | `¼` → `(1)/(4)` |
| ½ | U+00BD | `\frac{1}{2}` | `½` → `(1)/(2)` |
| ¾ | U+00BE | `\frac{3}{4}` | `¾` → `(3)/(4)` |
| ⅐ | U+2150 | `\frac{1}{7}` | `⅐` → `(1)/(7)` |
| ⅑ | U+2151 | `\frac{1}{9}` | `⅑` → `(1)/(9)` |
| ⅒ | U+2152 | `\frac{1}{10}` | `⅒` → `(1)/(10)` |
| ⅓ | U+2153 | `\frac{1}{3}` | `⅓` → `(1)/(3)` |
| ⅔ | U+2154 | `\frac{2}{3}` | `⅔` → `(2)/(3)` |
| ⅕ | U+2155 | `\frac{1}{5}` | `⅕` → `(1)/(5)` |
| ⅖ | U+2156 | `\frac{2}{5}` | `⅖` → `(2)/(5)` |
| ⅗ | U+2157 | `\frac{3}{5}` | `⅗` → `(3)/(5)` |
| ⅘ | U+2158 | `\frac{4}{5}` | `⅘` → `(4)/(5)` |
| ⅙ | U+2159 | `\frac{1}{6}` | `⅙` → `(1)/(6)` |
| ⅚ | U+215A | `\frac{5}{6}` | `⅚` → `(5)/(6)` |
| ⅛ | U+215B | `\frac{1}{8}` | `⅛` → `(1)/(8)` |
| ⅜ | U+215C | `\frac{3}{8}` | `⅜` → `(3)/(8)` |
| ⅝ | U+215D | `\frac{5}{8}` | `⅝` → `(5)/(8)` |
| ⅞ | U+215E | `\frac{7}{8}` | `⅞` → `(7)/(8)` |
| ⁄ | U+2044 | `/` | `1⁄2` → `1/2` |
| α | U+03B1 | `\alpha` | `α` → `alpha` |
| β | U+03B2 | `\beta` | `β` → `beta` |
| γ | U+03B3 | `\gamma` | `γ` → `gamma` |
| δ | U+03B4 | `\delta` | `δ` → `delta` |
| ε | U+03B5 | `\epsilon` | `ε` → `epsilon` |
| ζ | U+03B6 | `\zeta` | `ζ` → `zeta` |
| η | U+03B7 | `\eta` | `η` → `eta` |
| θ | U+03B8 | `\theta` | `θ` → `theta` |
| ι | U+03B9 | `\iota` | `ι` → `iota` |
| κ | U+03BA | `\kappa` | `κ` → `kappa` |
| λ | U+03BB | `\lambda` | `λ` → `lambda` |
| μ | U+03BC | `\mu` | `μ` → `mu` |
| ν | U+03BD | `\nu` | `ν` → `nu` |
| ξ | U+03BE | `\xi` | `ξ` → `xi` |
| ο | U+03BF | `o` | `ο` → `o` |
| ρ | U+03C1 | `\rho` | `ρ` → `rho` |
| ς | U+03C2 | `\sigma` | `ς` → `sigma` |
| σ | U+03C3 | `\sigma` | `σ` → `sigma` |
| τ | U+03C4 | `\tau` | `τ` → `tau` |
| υ | U+03C5 | `\upsilon` | `υ` → `upsilon` |
| φ | U+03C6 | `\phi` | `φ` → `phi` |
| χ | U+03C7 | `\chi` | `χ` → `chi` |
| ψ | U+03C8 | `\psi` | `ψ` → `psi` |
| ω | U+03C9 | `\omega` | `ω` → `omega` |
| Α | U+0391 | `A` | `Α` → `A` |
| Β | U+0392 | `B` | `Β` → `B` |
| Γ | U+0393 | `\Gamma` | `Γ` → `Gamma` |
| Δ | U+0394 | `\Delta` | `Δ` → `Delta` |
| Ε | U+0395 | `E` | `Ε` → `E` |
| Ζ | U+0396 | `Z` | `Ζ` → `Z` |
| Η | U+0397 | `H` | `Η` → `H` |
| Θ | U+0398 | `\Theta` | `Θ` → `Theta` |
| Ι | U+0399 | `I` | `Ι` → `I` |
| Κ | U+039A | `K` | `Κ` → `K` |
| Λ | U+039B | `\Lambda` | `Λ` → `Lambda` |
| Μ | U+039C | `M` | `Μ` → `M` |
| Ν | U+039D | `N` | `Ν` → `N` |
| Ξ | U+039E | `\Xi` | `Ξ` → `Xi` |
| Ο | U+039F | `O` | `Ο` → `O` |
| Π | U+03A0 | `\Pi` | `Π` → `Pi` |
| Ρ | U+03A1 | `P` | `Ρ` → `P` |
| Σ | U+03A3 | `\Sigma` | `Σ` → `Sigma` |
| Τ | U+03A4 | `T` | `Τ` → `T` |
| Υ | U+03A5 | `\Upsilon` | `Υ` → `Upsilon` |
| Φ | U+03A6 | `\Phi` | `Φ` → `Phi` |
| Χ | U+03A7 | `X` | `Χ` → `X` |
| Ψ | U+03A8 | `\Psi` | `Ψ` → `Psi` |
| Ω | U+03A9 | `\Omega` | `Ω` → `Omega` |
| ϑ | U+03D1 | `\vartheta` | `ϑ` → `theta` |
| ϕ | U+03D5 | `\phi` | `ϕ` → `phi` |
| ϵ | U+03F5 | `\epsilon` | `ϵ` → `epsilon` |
| ϱ | U+03F1 | `\varrho` | `ϱ` → `rho` |
| ϖ | U+03D6 | `\varpi` | `ϖ` → `pi` |
| ϰ | U+03F0 | `\varkappa` | `ϰ` → `kappa` |

**Superscripts** (joined into one exponent): ⁰ (U+2070) 0, ¹ (U+00B9) 1, ² (U+00B2) 2, ³ (U+00B3) 3, ⁴ (U+2074) 4, ⁵ (U+2075) 5, ⁶ (U+2076) 6, ⁷ (U+2077) 7, ⁸ (U+2078) 8, ⁹ (U+2079) 9, ⁺ (U+207A) +, ⁻ (U+207B) -, ⁼ (U+207C) =, ⁽ (U+207D) (, ⁾ (U+207E) ), ⁿ (U+207F) n, ⁱ (U+2071) i.

**Subscripts** (joined into one index): ₊ (U+208A) +, ₋ (U+208B) -, ₌ (U+208C) =, ₍ (U+208D) (, ₎ (U+208E) ), ₐ (U+2090) a, ₑ (U+2091) e, ₒ (U+2092) o, ₓ (U+2093) x, ₕ (U+2095) h, ₖ (U+2096) k, ₗ (U+2097) l, ₘ (U+2098) m, ₙ (U+2099) n, ₚ (U+209A) p, ₛ (U+209B) s, ₜ (U+209C) t, ᵢ (U+1D62) i, ⱼ (U+2C7C) j, ₀ (U+2080) 0, ₁ (U+2081) 1, ₂ (U+2082) 2, ₃ (U+2083) 3, ₄ (U+2084) 4, ₅ (U+2085) 5, ₆ (U+2086) 6, ₇ (U+2087) 7, ₈ (U+2088) 8, ₉ (U+2089) 9.

**Fullwidth forms** U+FF01 - U+FF5E are their ASCII characters (`３＋ｘ` → `3+x`, `（ａ＋１）` →
`(a+1)`), the ideographic space U+3000 is a space. No other compatibility character is folded.

**Structures.** `√` builds a square root, `∛` and `∜` a root with index 3 or 4, with the cursor in
the radicand, exactly as the root buttons do; `∫` builds the integral template; `∂` is the partial
sign the derivative buttons use. Outside the editor (as a bare character in LaTeX) `∛` and `∜` are
not completed into a root - there is no radicand to guess - and carry the notice `unicode_root`.

The integral sign typed (a layout, the character viewer) starts the integral template - limits,
integrand in brackets, `dx`, cursor in the integrand - exactly as the integral button does, and
only where the question offers that button (`toolbar.bindTypedStructures()`). Elsewhere it goes to
MathQuill as before and the converter reports the missing variable (`integral_variable_missing`);
nothing is rebuilt from text typed later. An IME commit cannot be cancelled and is left to
MathQuill. `∂` followed by the slash key builds the derivative fraction (`∂f/∂x` →
`diff(f,x)`); a bare `∂` is the partial sign, as the button's symbol.

**Fraction slash** `⁄` (U+2044) is the slash key: typed, it builds the fraction the slash key
builds, with the operand before it as numerator and nothing further to the left (`a+1⁄2` →
`a+(1)/(2)`); a chain `1⁄2⁄3` is what `1/2/3` with the key gives. As a bare character in the
LaTeX it is `/` with Maxima's precedence (`a+1⁄2` → `a+1/2`).

**Incomplete superscripts** (`x⁻`, `x⁽`) stay editable in the field and are not completed: the
converter writes `x^(-)` or `x^(()`, which STACK's validation rejects - no valid formula is made
up.

## Characters that need a decision

| Character | Decision |
|---|---|
| × U+00D7 | Typed, MathQuill (since 0.10.1-sme.8) writes it as `\timessign`, not as `\times`, which only the cross product button writes. With a number on one side it is the product (`2×3` → `2*3`, `2×a` → `2*a`, `(a+b)×3` → `(a+b)*3`): a number is a scalar. Between other operands it is not decided - also where the question offers the cross product, because offering it is no evidence that the student meant it: the sign goes to STACK as typed and the notice `unicode_times` says to use the × button for the cross product. STACK itself reads `×` as multiplication (`maximaparser/unicode/symbols-stack.json`), which its validation shows. The cross product button (`\times`) is unchanged: `express(a ~ b)`. |
| µ U+00B5 (micro sign, AltGr+M) | In a STACK units input, where it and the letters after it are one whole unit token, the micro prefix (`µm` → `um`, `µm/s` → `um/s`, `µs` → `us`). A prefix match is no evidence: `µms` and `µmax` are the letter mu followed by `ms` and `max`. In every other input it is the letter mu, as the toolbar's mu button writes it. |
| μ U+03BC (Greek mu) | Always the letter mu. |
| Α Β Ε Ζ Η Ι Κ Μ Ν Ο Ρ Τ Χ | The Latin letter, as the toolbar writes them. |
| ϑ ϕ ϵ ϱ ϖ ϰ ς | Their letter (theta, phi, epsilon, rho, pi, kappa, sigma), as for the LaTeX variants. |
| ⊊ ⊋ U+228A/B | The strict subset and superset of `operator_map.js` (upstream MathQuill maps them to "not subset or equal", which is a different relation). |

## Characters without a contract

| Character | Code point | Notice |
|---|---|---|
| ≈ | U+2248 | `unicode_approx` |
| ° | U+00B0 | `unicode_degree` |
| ′ | U+2032 | `unicode_prime` |
| ″ | U+2033 | `unicode_prime` |
| ‴ | U+2034 | `unicode_prime` |
| ℯ | U+212F | `unicode_constant` |
| ⅇ | U+2147 | `unicode_constant` |
| ℹ | U+2139 | `unicode_constant` |
| ⅈ | U+2148 | `unicode_constant` |
| × (no number on either side) | U+00D7 | `unicode_times` |
| ∛ | U+221B | `unicode_root` |
| ∜ | U+221C | `unicode_root` |
| → | U+2192 | `unicode_arrow` |
| any other non-ASCII character | | `unicode_unsupported` |

* `≈`: Maxima has no approximately-equal operator; it is not mapped to `=` or `~=`. The toolbar
  has no such sign (#96).
* `°`: no degree unit and no conversion to radians is implied; nothing is removed.
* `′ ″ ‴`: not a derivative and not part of a name.
* `ℯ ⅇ ℹ ⅈ`: not mapped to `%e` or `%i` - an ordinary `e` or `i` is not turned into a constant
  either.
* `→`: an arrow is no implication (`⇒` is), and there is no limit template.

## Toolbar glyphs (inventory)

Every non-ASCII character on a toolbar button (`classes/definitions.php`), and what typing it does.
"Contract" means the table above; "label only" means the character is part of a button's picture
and has no typed meaning of its own - typed, it goes to STACK with `unicode_unsupported`.

| Glyph | Code point | Button | Typed |
|---|---|---|---|
| ¬ ± · × ÷ − ∓ | | operators | contract (× as above) |
| Α … Ω, α … ω, π | U+0391 - U+03C9 | Greek, constants | contract |
| ⇐ ⇒ ⇔ ∧ ∨ | | logic | contract |
| ∈ ∉ ∖ ∩ ∪ ⊂ ⊃ ⊆ ⊇ | | set theory | contract |
| ≠ ≤ ≥ | | comparators | contract |
| ∞ | U+221E | constants | contract |
| √ | U+221A | square root | structure (MathQuill's root) |
| ∫ | U+222B | integral template | template where the button is offered, see above |
| ∂ | U+2202 | derivative templates (label ∂/∂x) | the partial sign, see above |
| ∠ | U+2220 | angle (geometry) | contract `\angle` |
| ⁿ ² | U+207F, U+00B2 | labels xⁿ, ∂ⁿ/∂xⁿ, ∂²/∂x∂y | superscripts (contract) |
| ᵀ | U+1D40 | label of the transpose button (Aᵀ) | label only: `Aᵀ` could be a power or the transpose, nothing is guessed |
| ‖ | U+2016 | label of the norm button (‖v‖) | label only: the norm needs the configured norm function and is built by the button; two typed bars are not paired |
| ◌⃗ | U+20D7 | label of the vector arrow (v⃗) | label only (combining character) |
| ◌̅ | U+0305 | label of the segment (AB̅) | label only (combining character) |
| ⋮ ▾ | U+22EE, U+25BE | labels of the matrix and vector choosers | label only |

## Evidence and limits

* Jest: `tests/jest/unicode_106.test.js` (every character typed and as LaTeX, named cases,
  notices, idempotence, no compatibility folding) and `tests/jest/unicode_rest_106.test.js` (the
  points of the re-audit of 08.12.: joining only at the place of the characters, mixed
  LaTeX/Unicode, ASCII identity and idempotence, × by operands, µ in units inputs and as a whole
  token, fraction slash, incomplete superscripts, ∠, ∂, the label-only glyphs, the typed integral
  with and without the button and an IME commit; 24 of its 62 cases fail on the build of
  2026120700); 16 contracts `unicode-*` in
  `tests/fixtures/math_contracts.json`, checked against STACK and Maxima by
  `tests/unit/cas_contract_test.php`.
* Browser: `tests/playwright/unicode.spec.js` commits characters with `insertText` (the path a
  layout, a long press or an IME commit takes) into real STACK questions - an algebraic input and
  an equiv input - and compares the request, STACK's validation and the stored answer after
  Check and reload: middle dot, superscript two, superscript one-two, superscript minus one, one
  half, Greek pi, minus and multiplication sign, fullwidth IME forms; `≈` shows the notice
  `unicode_approx` and goes to STACK unchanged. Local runs on 7 December 2026: Moodle 4.5.17 and
  5.3.2, 12 of 12 passed each. One case drives a composition through Chromium's DevTools
  protocol (`Input.imeSetComposition`, then the commit) and is named "simulated"; it exists in
  Chromium runs only. Neither proves a physical key combination.
* Backspace after a typed superscript: the cursor stands after the exponent, as after any
  structure, so the first Backspace steps into it and the second removes the digit; the base is
  never touched (MathQuill's rule for every structure, the same as after the toolbar's x^n).
* MathQuill fork: `test/unit/typedUnicode.test.js` (12 cases) in the fork's Mocha suite, 847/847
  passing with sme.8 (thirdparty/readme_moodle.txt).
* **A real keyboard layout (build 2026120802):** `keyboard-xkb.spec.js`, run by
  `tests/release/xkb/run-xkb.sh`, types through an X server with the German layout (`setxkbmap
  de`, keys sent by xdotool over XTEST) into a visible Chromium: AltGr+2 (`²`), AltGr+3 (`³`),
  AltGr+, (`·`) and AltGr+Shift+, (`×`). Each case records the page's keydown events - the
  character arrives as the key of its key code (`Digit2`, `Comma`) with AltGr held, not composed
  and not as inserted text - then Check: request, stored answer and the field after the reload
  (`x^2+n`, `x^3+n`, `1+3*x+n`, `2*3+n`). Green on Moodle 4.5 and 5.3. This is the X11 path of a
  Linux desktop; the key events are synthesised by the X server (XTEST), not by a hardware
  keyboard.
* Not available in the development environment: Windows (its AltGr+2/3 go through Windows'
  own layout and input stack), an Android device or emulator (no hardware virtualisation for the
  emulator) for the long press and its IME, macOS, and a real East Asian IME. No evidence is
  claimed for them; the CDP composition case stands in for the IME event sequence and is named
  "simulated". They stay on the manual check list in `docs/MANUAL-ACCEPTANCE.md`.
* **Composition after text input (build 2026121000, MathQuill sme.9):** a character that arrives
  as text input (soft keyboard, character viewer) left MathQuill's `typedText` registered, and
  the first event of a following IME composition ran it: it took the one provisional character
  and the commit inserted it again (`x33+y` for `x` and a composed `３＋ｙ`). Found under load in
  the legacy run, then reproduced deterministically: `unicode.spec.js` "text typed right before
  an IME composition" fails on the sme.8 build (`x33+y`) and passes on sme.9 (Moodle 4.5 and 5.3);
  the fork's Mocha suite has the same case. The fix is in the fork (`thirdparty/readme_moodle.txt`).
* **Windows DE and Android (#106, E3) - open, not passed.** The work package: a Windows job
  (`windows-2025`, German layout, AltGr+2/3 and AltGr+Komma as OS key events through `SendInput`
  scan codes into a visible Chromium) against the test site behind the tunnel that
  `a11y-nvda.yml` already builds, with request and reload checked; and an Android emulator job
  (system image with Gboard, long press and IME commit through `adb`, Chrome on the emulator)
  against the same site. Neither job exists yet; no result is claimed for either, and the
  completion matrix lists both as open.
