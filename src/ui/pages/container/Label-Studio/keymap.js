const keymap ={
    "region:relation": {
    "key": "alt+w",
    "description": "Create relation between regions"
  }
}

// Label Studio 1.4.0 binds Enter to "focus the first focusable region" and takes the key's own action away, on every
// button of the screen too. A custom form has no text box of a region to focus, so there the shortcut moves off Enter.
// It is said for every type: Label Studio keeps one key table, and what one screen sets the next one would inherit.
export const keymapFor = (projectType) => ({
  ...keymap,
  "region:focus": {
    key: projectType === "CustomAnnotation" ? "alt+shift+enter" : "enter",
    description: "Focus first focusable region",
  },
});

export default keymap;
