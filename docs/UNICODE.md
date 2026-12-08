# Typed mathematical characters (#106)

Students build their answers in the editor. Keyboard layouts, long presses on a soft keyboard, the
operating system's character viewer and IMEs put Unicode characters into it: on Linux AltGr+Komma
gives `·`, on Windows AltGr+2 gives `²`, Android offers `·`, `²`, `³` and fractions on a long press,
macOS gives `π` with Option+P, an East Asian IME commits fullwidth forms such as `３＋ｘ`. A
typographic variant must not make an answer the student built invalid.

This page is the versioned inventory: every character of the plugin's mathematical space, what it
means, and what happens to characters without a contract. The table itself is
`amd/src/unicode_map.js`; the bundled MathQuill (0.10.1-sme.7) applies the same mapping while the
student types, so the editor shows an exponent, an index, a fraction or a root at once;
`tests/jest/unicode_106.test.js` checks every character both ways (typed into the editor and as a
character in the LaTeX) against the LaTeX the corresponding key or button writes.

## Rules

* A character with a contract means exactly what its key or toolbar button means. No new
  operation is derived from the mere availability of a character.
* No NFKC: it would turn `x²` into `x2`. Superscript and subscript characters are structure:
  typed one after another they are one exponent (`x¹²` → `x^12`, `x⁻¹` → `x^(-1)`) or one index
  (`x₁₂` → `x_12`, the same name as `x_12`, not `x12`).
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
| ± | U+00B1 | `\pm` | `x±1` → `(x+1) nounor (x-1)` |
| × | U+00D7 | `\times` | `a×b` → `see ×` |
| ∓ | U+2213 | `\mp` | `x∓1` → `(x-1) nounor (x+1)` |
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

## Characters that need a decision

| Character | Decision |
|---|---|
| × U+00D7 | Between two numbers it is the product (`2×3` → `2*3`). Elsewhere it is the cross product only where the question offers it (the vector products toolbar group, which needs `load("vect")`), exactly as the cross product button; otherwise it is not guessed - it stays, STACK rejects it, the notice `unicode_times` asks for `·`. |
| µ U+00B5 (micro sign, AltGr+M) | Before a unit name with a micro prefix it is that prefix (`µm` → `um`, `µs` → `us`); otherwise the letter mu, as the toolbar's mu button writes it. |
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
| × | U+00D7 | `unicode_times` |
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

## Evidence and limits

* Jest: `tests/jest/unicode_106.test.js` (every character typed and as LaTeX, named cases,
  notices, idempotence, no compatibility folding); 13 contracts `unicode-*` in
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
* MathQuill fork: `test/unit/typedUnicode.test.js` (11 cases) in the fork's Mocha suite, 846/846
  passing with the change; ten of the eleven fail without it (thirdparty/readme_moodle.txt).
* Physical keyboards and devices (Windows DE AltGr+2/3, Linux DE AltGr+Komma, Android long press,
  macOS, a real IME) were not available here: no device evidence is claimed. They are listed for a
  manual check in `docs/MANUAL-ACCEPTANCE.md`.
