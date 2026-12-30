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

In this repository a new method is also added to the list in `.github/check-components.sh`; the release stops at
a component that is not on it.
