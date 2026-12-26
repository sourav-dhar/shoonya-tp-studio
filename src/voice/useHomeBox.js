// Where the voice panel sits and which box it writes into. The panel is drawn in one element of our own that is kept
// at the end of a question's block in Label Studio, under its box: the first question's, then whichever question the
// person last clicked in. Label Studio draws its form again after Add and on a new task, so the place is checked
// whenever its part of the page changes.
import { useCallback, useEffect, useRef, useState } from "react";
import { answerFields, fieldContainer, findTarget } from "./lsf/target";

const MODIFIERS = ["Tab", "Shift", "Control", "Alt", "Meta", "Escape"];

export function useHomeBox(rootRef, names) {
  const [host] = useState(() => document.createElement("div"));
  const [found, setFound] = useState(false);
  // Once shown, the panel stays mounted even while Label Studio has no box for a moment.
  const shown = useRef(false);
  const home = useRef(null); // the block of the question the person last clicked in
  const last = useRef(null); // the box the person was last in
  const placed = useRef(new WeakSet()); // boxes where the person put the cursor or selected words

  const place = useCallback(() => {
    const root = rootRef.current;
    const fields = answerFields(root, names).filter(({ element }) => !host.contains(element));
    let block = home.current;
    if (!block || !root?.contains(block) || !fields.some(({ element }) => fieldContainer(element) === block)) {
      block = fields.length ? fieldContainer(fields[0].element) : null;
    }
    // At the end of the block: a line added later must not come after the panel.
    if (block && block.lastElementChild !== host) block.appendChild(host);
    if (!block) host.remove();
    if (block) shown.current = true;
    setFound(Boolean(block));
  }, [rootRef, names, host]);

  useEffect(() => {
    place();
    const root = rootRef.current;
    const observer = new MutationObserver((mutations) => {
      // Our own panel changing is not Label Studio changing.
      if (mutations.some(({ target }) => !host.contains(target))) place();
    });
    if (root) observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "disabled", "readonly"] });

    const remember = (event) => {
      const element = event.target;
      if (!element.matches?.("textarea, input") || host.contains(element) || !rootRef.current?.contains(element)) return;
      // Tab only passes through: the cursor is then wherever the box had it.
      if (event.type === "keyup" && MODIFIERS.includes(event.key)) return;
      // A script that only moves the cursor is not the person selecting words.
      if (event.type === "select" && element.selectionStart === element.selectionEnd) return;
      last.current = element;
      placed.current.add(element);
      // Moved only once the press is over, so that the box does not move under the pointer.
      if (event.type === "click" || event.type === "keyup") {
        home.current = fieldContainer(element);
        place();
      }
    };
    const events = ["pointerdown", "click", "keyup", "select"];
    events.forEach((name) => document.addEventListener(name, remember, true));
    return () => {
      observer.disconnect();
      events.forEach((name) => document.removeEventListener(name, remember, true));
      host.remove();
    };
  }, [rootRef, host, place]);

  const target = useCallback(() => {
    place();
    return findTarget(host.parentElement, { names, preferred: last.current });
  }, [host, names, place]);
  const wasPlaced = useCallback((element) => placed.current.has(element), []);

  return { host, found, shown, target, wasPlaced };
}
