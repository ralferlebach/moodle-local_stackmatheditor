# Recordings from real devices

What a test cannot do is hold a phone. It can do again what was done on one: `record.js` notes on the device what went in
(fingers, controller, keyboard, the choice of the method) and what came out (the values of STACK's inputs);
`tests/playwright/recording.spec.js` plays the file with the same input and compares the values. When they agree, the
plugin did on the device what it does here. When they do not, the file shows where the device goes another way.

It is a tool for a test site. It is not in the release, the plugin has no code for it, it changes nothing on the page
and sends nothing anywhere: the recording stays in the browser tab until it is saved as a file.

## Record

1. A test site with the whole repository installed (not the release archive), reached by `https://` - without it
   browsers hand out no controller.
2. *Site administration > Appearance > Additional HTML > Before BODY is closed*:

   ```html
   <script src="/local/stackmatheditor/tests/device/record.js"></script>
   ```

   With Moodle in a folder, put the folder in front.
3. A quiz with the questions `stack_algebraic.xml`, `stack_textarea.xml` and `stack_equiv.xml` from `tests/fixtures`, in
   this order on one page; Flick keys allowed; first variables `a b x`, second `Kosten`. That is the quiz the replay uses.
   With another quiz the recording is still worth reading, but it cannot be played.
4. As a student start a new attempt on the device. At the top left stands "Recording" with a number. Do the steps of
   `docs/MANUAL-ACCEPTANCE.md`, section 2b. Tapping the panel shows the controller as the browser sees it - name,
   mapping, axes, buttons - and the last entries.
5. "Save" hands over a JSON file, by the device's own sharing where there is one. One recording per topic is easier to
   read than one for everything; "Start again" begins a new one, best with a new attempt.
6. Take the line out of *Additional HTML* again.

The file holds the name of browser and system, the size of the screen, the name of the controller, what was typed into the
formula fields and the answers. No name, no address, no session.

## Play

```bash
cd tests/playwright
SME_RECORDING=/path/to/sme-recording.json npx playwright test recording.spec.js
```

A file that is to stay goes into `recordings/`: every file there runs with the Chromium suites. A value counts when it has
been at rest for 0.3 seconds. The replay keeps the pauses, those above 1.5 seconds are cut. It plays the start page of the
attempt and what follows by the buttons of the question and of the quiz; other links are not followed.

`simulated-controller-firefox.json` is no recording of a device: `controller.spec.js` made it with Firefox's virtual
controller (`SME_RECORDING_OUT=/path/file.json`), to have one file that shows the way works.
