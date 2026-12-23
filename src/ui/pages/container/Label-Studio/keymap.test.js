import { keymapFor } from "./keymap";

// Label Studio 1.4.0 binds Enter to "focus the region's text box" and takes its default action away, so Enter pressed
// on any button of the screen (Update, Draft, Back) did nothing. Custom forms have no text box of a region.
test("on a custom project Enter is left to the control that has the focus", () => {
  // nor to Alt+Enter, which is Label Studio's own "skip the task" on a Mac
  expect(keymapFor("CustomAnnotation")["region:focus"].key).toBe("alt+shift+enter");
});

// setKeymap merges into Label Studio's one key table, so the other types must say Enter again after a custom project.
test("every other type keeps Label Studio's Enter", () => {
  for (const type of ["OCRTranscriptionEditing", "TranslationEditing", undefined])
    expect(keymapFor(type)["region:focus"].key).toBe("enter");
  expect(keymapFor("TranslationEditing")["region:relation"].key).toBe("alt+w");
});
