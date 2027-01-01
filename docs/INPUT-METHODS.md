# Input methods (1.5)

An input method is what a student types a formula with. The editor - the field, the conversion to Maxima,
undo, submission - is the same for all of them; a method is only a surface that sends commands. Two are
part of this package: `softkeyboard` (the toolbar) and `flick` (the Flick keys, with a controller). Each is a
Moodle subplugin of type `smeinput` in `input/NAME`.

## What a student may choose

| Level | Where | Says |
|---|---|---|
| Site | *Input methods for students* (`allowedmethods`) | what is allowed at all; `none` is the plain STACK input |
| Quiz, question | configuration page (`_inputMethods`) | what is allowed here; can only take away |

What applies is what every level allows. If nothing is left, or only `none`, the student has the STACK input
without the editor. The start is the student's last choice in this browser if it is allowed, else the most
specific *Input method to start with*, else the first method allowed. The choice is kept in the browser
(`localStorage`, key `local_stackmatheditor_input_method`) and is never sent to the server.

Backups carry the settings. A method the target site does not have is passed over, not reported. A setting of
1.4 or earlier (`_allowStudentToggle`) is translated when it is restored: "no" becomes `["softkeyboard"]`.

## Switching off is not uninstalling

Switching a method off, in the settings or in Moodle's plugin overview, withdraws it from the choice and keeps
everything else. Moodle also offers to uninstall a method, because it is a plugin of its own:

| State | What students get | What is kept |
|---|---|---|
| switched off | the other methods the levels allow | the method and every setting |
| uninstalled, folder still on the server | as before: the method is part of this plugin's folder, and Moodle installs it again with its next upgrade | every setting |
| uninstalled, folder removed | the other methods the levels allow; where a level allows only this one, the STACK input without the editor | the site's list, the levels' lists and the students' choices, all with its name |
| folder back, upgrade run | as before | |

Every release of this plugin contains both methods, so an update of the plugin brings a removed one back. To do
without a method for good, switch it off.

## When a method fails

A method whose module cannot be loaded, or that throws, is taken down completely. The toolbar takes over where
the student may use it, otherwise the STACK input comes back. The answer is not touched, and a sentence above
the field says what happened.

## Writing one

Files in `input/NAME` (letters and digits only):

| File | Content |
|---|---|
| `version.php` | component `smeinput_NAME`, dependency on `local_stackmatheditor` |
| `classes/method.php` | `\smeinput_NAME\method extends \local_stackmatheditor\input_method` |
| `classes/privacy/provider.php` | a null provider |
| `lang/en/smeinput_NAME.php` | `pluginname`, `methodname` (the entry in the choice), its own texts |
| `amd/src/method.js` | the surface |
| `styles.css` | if needed |

`method.php` gives the place in the choice (`get_order()`), the kinds of answer it can be used for
(`supports()`: `line`, `lines`, `freetext`), and what the browser needs (`get_js_config()`, `get_js_strings()`).

`amd/src/method.js` exports `create(host)`. It is called once per field and returns an object with any of

| Function | Called |
|---|---|
| `attach()` | the field got the focus |
| `update(state)` | something changed: `{locked, selection, undo, redo, paste, lines, equations, deleteline, deleteequation}` |
| `detach()` | the focus is gone, or the field cannot be changed any more |
| `destroy()` | another method was chosen; remove everything |

The host is all a surface gets:

| Member | Meaning |
|---|---|
| `groups` | the symbols this question offers: `[{key, label, keyboard, elements: [{id, face, html, tooltip, label, opens, glyph, wraps, text}]}]`. Groups with `keyboard` are digits and letters |
| `variables` | `{first, second}`: names for STACK; `variableLabel(name)` gives `{base, index}` to show |
| `comma` | the decimal mark of this question is a comma |
| `strings`, `config`, `name` | what `method.php` exports |
| `place` | an element of the editor to draw into |
| `state()` | as in `update()` |
| `execute(command)` | change the formula; returns `{ok, reason}` with the reasons `locked`, `nothing`, `unknown`, `failed` |
| `propose(latex, sure)` | a whole formula, e.g. from handwriting. The student sees it, may change it, and confirms or discards it |
| `keyboard(on)` | ask for the keyboard of the device, or keep it away |
| `box()`, `focus()` | where the field is in the window; give it the focus |

Commands (`amd/src/editor_commands.js`):

| Command | Does |
|---|---|
| `{type: 'insert', id, anchor}` | a symbol of `groups`; what is selected goes into it. A chooser opens at `anchor`. `variables: ['t']` makes a derivative or an integral one for t |
| `{type: 'text', text}` | characters, as if typed |
| `{type: 'variable', name}` | a variable |
| `{type: 'matrix', rows, columns}` | a matrix; with one column a vector |
| `{type: 'move', to}` | `left`, `right`, `up`, `down`, `start`, `end`; up and down go to the next line too |
| `{type: 'select', to}` | `left`, `right`, `more`, `all`, `none` |
| `{type: 'edit', action}` | `delete`, `copy`, `paste`, `undo`, `redo` |
| `{type: 'row', action}` | `new`, `above`, `below`, `delete`, `equation`, `deleteequation` |
| `{type: 'sequence', commands}` | several as one step of the history |
| `{type: 'done'}` | the student is finished with the field |

A surface must not touch MathQuill, the STACK input or the converters, and must not listen to keys of the whole
page; `tests/jest/input_method_contract_150.test.js` refuses it. An element outside `place` that may take the
focus needs the class `sme-method-keep`, or the field counts as left.

`detach` often comes in the middle of a click: the student presses a button of the page, and the field loses the focus.
Whatever closes then must not move the page before the button of the mouse is up, or the click misses
(`input/flick/amd/src/method.js`, `settle()`).

## Fingers, keys and the controller

What a finger or a controller does is the method's own business; for the Flick keys it is this. The tests hold the
sources to it (`flick_150`, `flick-answer.spec.js`).

**Finger, pen and mouse** (`input/flick/amd/src/gesture.js`), distances in CSS pixels from where the pointer went down:

| Distance | Means |
|---|---|
| up to 18, 18 included | a tap: the symbol in the middle |
| above 18, up to 150, 150 included | a flick: one of eight directions, the four main ones wider than the corners |
| above 150 | nothing, the student changed their mind |
| held for 450 ms without moving away | the places stay open and are tapped one by one; a touch beside them closes them |

A second pointer, `pointercancel` (the system took the finger) and a page that loses the pointer write nothing. A key
has done its work when the finger leaves it: the click browsers send after a touch is prevented on the keys, or it
would hit what lies there by then.

**Controller** (`input/flick/amd/src/gamepad.js`), standard mapping of the Gamepad API only:

| Control | Number | Does |
|---|---|---|
| Left stick | axes 0, 1 | marks one of the nine keys of the page; with RT one of the seven keys below |
| Right stick | axes 2, 3 | shows one of the eight places of that key; letting go writes it |
| A | 0 | writes the middle of the marked key |
| B | 1 | deletes; while a place is pointed at it takes that back and writes nothing |
| X, Y | 2, 3 | new line, or a new equation where there are only equations; first variable |
| LB, RB | 4, 5 | page before, page after |
| LT, RT (held) | 6, 7 | the sticks work the operations, the keys below |
| Back, Start | 8, 9 | undo; done, the field is left |
| Directions | 12 to 15 | move the cursor; with RT they select |

A stick points from 0.6 of its way on and rests below 0.35; in between it keeps what it had. An analogue trigger is
held from half of its way on: browsers report it as pressed much earlier, when a finger only rests on it.

**Who has the controller:**

- It is read only while the field has the focus and the page is visible, once per frame. A page such as a game that
  reads the same controller has to stop while a field of the editor has the focus (`focusin` on
  `.sme-input-wrap`, `stackmatheditor:method`), and starts again when the focus is gone.
- What is held at the moment of taking over - the focus comes, the page becomes visible, the controller is connected
  again, another controller is used - was not meant for the formula. The first look only notes it. A button counts
  when it was let go and is pressed anew, and then once; the right stick when it has been in its middle.
- When the focus goes, the page is hidden or the controller is gone, an open place is closed and not written. Nothing
  is written later.
- Of several controllers the one that is used is read.
- A controller without the standard mapping is reported once and not guessed at; a browser without the API, or a page
  that may not ask for it, has the keys, the keyboard and the mouse.

In this repository a new method is also added to the list in `.github/check-components.sh`; the release stops at
a component that is not on it.
