import { controlNamesFromConfig, fieldContainer, findTarget } from "./target";
import { TRANSLATION_CONFIGS } from "../../../e2e/support/lsfFixtures";

// Spec 3.2. The markup below is what Label Studio 1.4.0 renders (checked on the real screen by
// e2e/voice-lsf-contract.spec.js): shape A is the input, shape B the committed line.
const SHAPE_A = `<form class="ant-form"><div class="ant-form-item-control-input-content">
  <textarea name="output_text" rows="5" label="" class="ant-input is-search"></textarea></div></form>`;
const SHAPE_B = `<div data-testid="textarea-region" class="row--zlvG1">
  <div class="ant-typography ant-typography-edit-content editing--2GJSX" id="TextAreaRegion-abc">
  <textarea class="ant-input input--VOXHQ">পুরনো লেখা</textarea></div></div>`;

let root;
beforeEach(() => {
  root = document.createElement("div");
  document.body.appendChild(root);
});
afterEach(() => root.remove());

const NAMES = ["output_text"];

describe("findTarget", () => {
  it("finds the input by tag name (shape A)", () => {
    root.innerHTML = SHAPE_A;
    const found = findTarget(root, { names: NAMES });
    expect(found.element).toBe(root.querySelector("textarea"));
    expect(found.kind).toBe("input");
    expect(found.name).toBe("output_text");
  });

  it("finds the committed line when the input is gone (shape B)", () => {
    root.innerHTML = SHAPE_B;
    const found = findTarget(root, { names: NAMES });
    expect(found.element).toBe(root.querySelector("textarea"));
    expect(found.kind).toBe("region");
  });

  it("prefers the input when both shapes exist", () => {
    root.innerHTML = SHAPE_A + SHAPE_B;
    expect(findTarget(root, { names: NAMES }).kind).toBe("input");
  });

  it("skips disabled and read-only fields", () => {
    root.innerHTML = SHAPE_A;
    const input = root.querySelector("textarea");
    input.disabled = true;
    expect(findTarget(root, { names: NAMES })).toBeNull();
    input.disabled = false;
    input.readOnly = true;
    expect(findTarget(root, { names: NAMES })).toBeNull();
  });

  it("skips a disabled or read-only committed line", () => {
    root.innerHTML = SHAPE_B;
    const line = root.querySelector("textarea");
    line.readOnly = true;
    expect(findTarget(root, { names: NAMES })).toBeNull();
    line.readOnly = false;
    line.disabled = true;
    expect(findTarget(root, { names: NAMES })).toBeNull();
  });

  it("escapes odd names", () => {
    const odd = 'we"ird]name[0]';
    root.innerHTML = '<textarea class="x"></textarea>';
    root.querySelector("textarea").setAttribute("name", odd);
    const found = findTarget(root, { names: [odd] });
    expect(found.element).toBe(root.querySelector("textarea"));
    expect(found.kind).toBe("input");
  });

  it("does not match another control's input", () => {
    root.innerHTML = '<textarea name="other"></textarea>';
    expect(findTarget(root, { names: NAMES })).toBeNull();
  });

  it("several committed lines: the preferred one, else the last", () => {
    root.innerHTML = SHAPE_B + SHAPE_B;
    const [first, second] = root.querySelectorAll("textarea");
    expect(findTarget(root, { names: NAMES }).element).toBe(second);
    expect(findTarget(root, { names: NAMES, preferred: first }).element).toBe(first);
  });

  it("finds nothing without a TextArea name", () => {
    root.innerHTML = SHAPE_B;
    expect(findTarget(root, { names: [] })).toBeNull();
  });

  // Custom forms can have several text questions: the box the person was last in is the one to write into.
  it("several boxes: the preferred one, else the first", () => {
    root.innerHTML = '<textarea name="q_a"></textarea><textarea name="q_b"></textarea>';
    const [a, b] = root.querySelectorAll("textarea");
    const names = ["q_a", "q_b"];
    expect(findTarget(root, { names }).element).toBe(a);
    expect(findTarget(root, { names, preferred: b }).element).toBe(b);
    expect(findTarget(root, { names, preferred: b }).name).toBe("q_b");
  });

  // Label Studio keeps a question hidden by a condition on the page, with display: none.
  it("skips a box that is not on screen", () => {
    root.innerHTML = '<div style="display: none;"><textarea name="q_a"></textarea></div><textarea name="q_b"></textarea>';
    const [hidden, shown] = root.querySelectorAll("textarea");
    expect(findTarget(root, { names: ["q_a", "q_b"], preferred: hidden }).element).toBe(shown);
  });

  it("finds the question's own block, whichever shape its box has", () => {
    root.innerHTML = `<div id="a"><form><textarea name="q"></textarea></form></div><div id="b"><div>${SHAPE_B}</div></div>`;
    expect(fieldContainer(root.querySelector("#a textarea")).id).toBe("a");
    expect(fieldContainer(root.querySelector("#b textarea")).id).toBe("b");
  });

  it("ignores a preferred element that left the page or became read-only", () => {
    root.innerHTML = SHAPE_A;
    const old = root.querySelector("textarea");
    root.innerHTML = SHAPE_A;
    const now = root.querySelector("textarea");
    expect(findTarget(root, { names: NAMES, preferred: old }).element).toBe(now);
    now.readOnly = true;
    expect(findTarget(root, { names: NAMES, preferred: now })).toBeNull();
  });

  it("never caches: a re-created field is found on the next call", () => {
    root.innerHTML = SHAPE_A;
    const first = findTarget(root, { names: NAMES }).element;
    root.innerHTML = SHAPE_A;
    const second = findTarget(root, { names: NAMES }).element;
    expect(second).not.toBe(first);
    expect(second.isConnected).toBe(true);
  });

  it("returns null without a root", () => {
    expect(findTarget(null, { names: NAMES })).toBeNull();
  });
});

describe("controlNamesFromConfig", () => {
  it("reads TextArea names", () => {
    for (const [type, config] of Object.entries(TRANSLATION_CONFIGS)) {
      expect({ type, names: controlNamesFromConfig(config) }).toEqual({ type, names: ["output_text"] });
    }
  });

  it("returns two names for a question-answer config", () => {
    const qa = `<View>
      <TextArea name="corrected_question" toName="question" rows="3"/>
      <Text name="answer" value="$answer"/>
      <TextArea name="corrected_answer" toName="question" rows="6"/>
    </View>`;
    expect(controlNamesFromConfig(qa)).toEqual(["corrected_question", "corrected_answer"]);
  });

  it("returns an empty list for a config without a TextArea, an empty value or malformed XML", () => {
    expect(controlNamesFromConfig('<View><Choices name="c" toName="t"/></View>')).toEqual([]);
    expect(controlNamesFromConfig("")).toEqual([]);
    expect(controlNamesFromConfig(undefined)).toEqual([]);
    expect(controlNamesFromConfig("<View><TextArea name='x'")).toEqual([]);
  });
});
