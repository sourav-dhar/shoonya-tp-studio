import generateLabelConfig from "./ConversationTranslation";
import conversationVerificationLabelConfig from "./ConversationVerification";

// The payload from the security review: it closes the value attribute, adds a HyperText whose value
// carries an <img onerror>, and re-opens an attribute so the rest of the template still parses.
const REVIEW_PAYLOAD =
  'hi" /><HyperText name="pwn" value="&lt;img src=x onerror=alert(1)&gt;" /><Text name="z" value="';

const HOSTILE = [
  REVIEW_PAYLOAD,
  `"><Style>body{display:none}</Style><View x="`,
  `' onload='alert(1)`,
  `</Text><HyperText name="p" value="x"/>`,
  `<![CDATA[ ]]> & &amp; &#x3C; &lt;script&gt;`,
  `line one\nline two\ttabbed`,
  `$image_url`,
];

// Tabs and line breaks inside an attribute value come out as single spaces (what the XML parser always did).
const asAttribute = (text) => text.replace(/\r\n|[\t\n\r]/g, " ");

const parse = (xml) => new DOMParser().parseFromString(xml, "text/xml");

const elementNames = (doc) =>
  [...new Set([...doc.getElementsByTagName("*")].map((el) => el.tagName))].sort();

const attributeNamesByElement = (doc) => {
  const seen = {};
  for (const el of doc.getElementsByTagName("*")) {
    seen[el.tagName] = seen[el.tagName] || new Set();
    for (const attr of el.attributes) seen[el.tagName].add(attr.name);
  }
  return Object.fromEntries(
    Object.entries(seen).map(([tag, attrs]) => [tag, [...attrs].sort()])
  );
};

const byName = (doc, tag, name) =>
  [...doc.getElementsByTagName(tag)].filter((el) => el.getAttribute("name") === name);

const noEventHandlers = (doc) => {
  for (const el of doc.getElementsByTagName("*")) {
    for (const attr of el.attributes) {
      expect(attr.name.toLowerCase().startsWith("on")).toBe(false);
    }
  }
};

describe("ConversationTranslation label config", () => {
  const taskFor = (bad) => ({
    conversation_json: [
      { speaker_id: 1, sentences: [bad, "second sentence"] },
      { speaker_id: 2, sentences: ["third"] },
    ],
    speakers_json: [
      { speaker_id: 1, name: bad, gender: bad },
      { speaker_id: 2, name: "Bob", gender: "M" },
    ],
    machine_translated_conversation_json: [
      { sentences: [bad, "mt two"] },
      { sentences: ["mt three"] },
    ],
    language: bad,
    [bad]: "value for a hostile key",
    domain: "plain",
  });

  const EXPECTED_ELEMENTS = ["Header", "Text", "TextArea", "View"];
  const EXPECTED_ATTRIBUTES = {
    Header: ["size", "value"],
    Text: ["name", "value"],
    TextArea: [
      "editable", "maxSubmissions", "name", "required", "rows",
      "showSubmitButton", "toName", "transcription", "value",
    ],
    View: ["style"],
  };

  it.each(HOSTILE)("produces only the intended elements and attributes for %j", (bad) => {
    const doc = parse(generateLabelConfig(taskFor(bad)));
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(elementNames(doc)).toEqual(EXPECTED_ELEMENTS);
    expect(attributeNamesByElement(doc)).toEqual(EXPECTED_ATTRIBUTES);
    expect(doc.getElementsByTagName("HyperText")).toHaveLength(0);
    expect(doc.getElementsByTagName("Style")).toHaveLength(0);
    noEventHandlers(doc);
  });

  it.each(HOSTILE)("keeps %j as plain text in every value", (bad) => {
    const doc = parse(generateLabelConfig(taskFor(bad)));
    expect(byName(doc, "Text", "dialog_0_0")[0].getAttribute("value")).toBe(asAttribute(bad));
    expect(byName(doc, "Text", "speaker_0")[0].getAttribute("value")).toBe(asAttribute(`${bad} (${bad})`));
    expect(byName(doc, "Text", "output_speaker_0")[0].getAttribute("value")).toBe(asAttribute(`${bad} (${bad})`));
    expect(byName(doc, "TextArea", "output_0_0")[0].getAttribute("value")).toBe(asAttribute(bad));
    expect(byName(doc, "Text", "language")[0].getAttribute("value")).toBe(asAttribute(bad));
    // A hostile data key (a dataset column name) is data as well: it ends up in name attributes.
    expect(byName(doc, "Text", asAttribute(bad))[0].getAttribute("value")).toBe("value for a hostile key");
    expect(byName(doc, "Text", asAttribute(`${bad}_label`))).toHaveLength(1);
  });

  it("keeps the element count the data implies (no injected extras)", () => {
    const doc = parse(generateLabelConfig(taskFor(REVIEW_PAYLOAD)));
    // 2 speaker names + 3 sentences on the source side, 2 + 3 on the output side, 3 metadata keys x 2.
    expect(doc.getElementsByTagName("Text")).toHaveLength(2 + 3 + 2 + 6);
    expect(doc.getElementsByTagName("TextArea")).toHaveLength(3);
  });

  it("is unchanged for ordinary data", () => {
    const xml = generateLabelConfig({
      conversation_json: [{ speaker_id: 1, sentences: ["Hello there"] }],
      speakers_json: [{ speaker_id: 1, name: "Asha", gender: "F" }],
      machine_translated_conversation_json: null,
      domain: "travel",
    });
    const doc = parse(xml);
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(byName(doc, "Text", "speaker_0")[0].getAttribute("value")).toBe("Asha (F)");
    expect(byName(doc, "Text", "dialog_0_0")[0].getAttribute("value")).toBe("Hello there");
    expect(byName(doc, "TextArea", "output_0_0")[0].getAttribute("value")).toBe("-");
    expect(byName(doc, "Text", "domain_label")[0].getAttribute("value")).toBe("Domain:");
    expect(byName(doc, "Text", "domain")[0].getAttribute("value")).toBe("travel");
  });

  it("works from source_conversation_json too", () => {
    const doc = parse(
      generateLabelConfig({
        source_conversation_json: [{ speaker_id: 1, sentences: [REVIEW_PAYLOAD] }],
        speakers_json: [{ speaker_id: 1, name: "A", gender: "F" }],
      })
    );
    expect(doc.getElementsByTagName("HyperText")).toHaveLength(0);
    expect(byName(doc, "Text", "dialog_0_0")[0].getAttribute("value")).toBe(REVIEW_PAYLOAD);
  });
});

describe("ConversationVerification label config", () => {
  const taskFor = (bad) => ({
    unverified_conversation_json: [
      { speaker_id: 1, sentences: [bad, "second"] },
      { speaker_id: 2, sentences: ["third"] },
    ],
    speakers_json: [
      { speaker_id: 1, name: bad, gender: bad },
      { speaker_id: 2, name: "Bob", gender: "M" },
    ],
    language: bad,
    [bad]: "value for a hostile key",
    domain: "plain",
  });

  const EXPECTED_ELEMENTS = ["Choice", "Choices", "Header", "Text", "TextArea", "View"];
  const EXPECTED_ATTRIBUTES = {
    Choice: ["alias", "value"],
    Choices: ["choice", "name", "required", "showInLine", "toName"],
    Header: ["size", "value"],
    Text: ["name", "value"],
    TextArea: [
      "editable", "maxSubmissions", "name", "required", "rows",
      "showSubmitButton", "toName", "transcription", "value",
    ],
    View: ["style"],
  };

  let logSpy;
  beforeEach(() => {
    logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => logSpy.mockRestore());

  it.each(HOSTILE)("produces only the intended elements and attributes for %j", (bad) => {
    const doc = parse(conversationVerificationLabelConfig(taskFor(bad)));
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(elementNames(doc)).toEqual(EXPECTED_ELEMENTS);
    expect(attributeNamesByElement(doc)).toEqual(EXPECTED_ATTRIBUTES);
    expect(doc.getElementsByTagName("HyperText")).toHaveLength(0);
    expect(doc.getElementsByTagName("Style")).toHaveLength(0);
    noEventHandlers(doc);
  });

  it.each(HOSTILE)("keeps %j as plain text in every value", (bad) => {
    const doc = parse(conversationVerificationLabelConfig(taskFor(bad)));
    expect(byName(doc, "Text", "dialog_0_0")[0].getAttribute("value")).toBe(asAttribute(bad));
    expect(byName(doc, "Text", "speaker_0")[0].getAttribute("value")).toBe(asAttribute(`${bad} (${bad})`));
    expect(byName(doc, "Text", "output_speaker_0")[0].getAttribute("value")).toBe(asAttribute(`${bad} (${bad})`));
    expect(byName(doc, "TextArea", "output_0_0")[0].getAttribute("value")).toBe(asAttribute(bad));
    expect(byName(doc, "Text", "language")[0].getAttribute("value")).toBe(asAttribute(bad));
    expect(byName(doc, "Text", asAttribute(bad))[0].getAttribute("value")).toBe("value for a hostile key");
  });

  it("is unchanged for ordinary data", () => {
    const doc = parse(
      conversationVerificationLabelConfig({
        unverified_conversation_json: [{ speaker_id: 1, sentences: ["Hello there"] }],
        speakers_json: [{ speaker_id: 1, name: "Asha", gender: "F" }],
        domain: "travel",
      })
    );
    expect(doc.getElementsByTagName("parsererror")).toHaveLength(0);
    expect(byName(doc, "Text", "speaker_0")[0].getAttribute("value")).toBe("Asha (F)");
    expect(byName(doc, "TextArea", "output_0_0")[0].getAttribute("value")).toBe("Hello there");
    expect(doc.getElementsByTagName("Choice")).toHaveLength(2);
  });
});
