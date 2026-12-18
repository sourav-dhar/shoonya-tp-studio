import { controlNamesFromConfig, findTarget } from "./target";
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

  it("several committed lines: the focused one, else no target", () => {
    root.innerHTML = SHAPE_B + SHAPE_B;
    const [first, second] = root.querySelectorAll("textarea");
    expect(findTarget(root, { names: NAMES })).toBeNull();
    second.focus();
    expect(findTarget(root, { names: NAMES }).element).toBe(second);
    first.focus();
    expect(findTarget(root, { names: NAMES }).element).toBe(first);
  });

  it("looks for committed lines only when the config has exactly one TextArea", () => {
    root.innerHTML = SHAPE_B;
    expect(findTarget(root, { names: ["corrected_question", "corrected_answer"] })).toBeNull();
    expect(findTarget(root, { names: [] })).toBeNull();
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
