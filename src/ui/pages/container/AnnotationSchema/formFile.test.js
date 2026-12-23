import { MAX_FORM_BYTES, formFileName, formFileText, readFormFile, withoutServerMarks } from "./formFile";

// Card P2-5: a form as a JSON file, and the server's marks on a copied form.

const fileOf = (text, name = "a.form.json") => new File([text], name, { type: "application/json" });
const bytes = (text) => new Blob([text]).size;

const stored = () => ({
  format: 1,
  title: "A form",
  fields: [{ name: "text", title: "Text", type: "text" }],
  questions: [
    {
      name: "decision",
      title: "Keep?",
      type: "single_choice",
      options: [
        { code: "keep", label: "Keep" },
        { code: "old", label: "Old", deprecated: true },
        { code: "drop", label: "Drop", deprecated: false },
      ],
    },
    { name: "gone", title: "Gone", type: "text", retired: true },
    {
      name: "marks",
      title: "Marks",
      type: "span_labels",
      retired: false,
      labels: [{ code: "a", label: "A", deprecated: true }, { code: "b", label: "B" }],
    },
  ],
});

describe("withoutServerMarks", () => {
  test("leaves out retired questions and deprecated options, and every mark", () => {
    const { document, questions, options } = withoutServerMarks(stored());
    expect(questions).toBe(1);
    expect(options).toBe(2);
    expect(document.questions.map((q) => q.name)).toEqual(["decision", "marks"]);
    expect(document.questions[0].options).toEqual([
      { code: "keep", label: "Keep" },
      { code: "drop", label: "Drop" },
    ]);
    expect(document.questions[1].labels).toEqual([{ code: "b", label: "B" }]);
    expect(JSON.stringify(document)).not.toMatch(/retired|deprecated/);
  });

  test("does not change what it was given", () => {
    const given = stored();
    withoutServerMarks(given);
    expect(given).toEqual(stored());
  });

  test("leaves a mark that is not true or false for the server to refuse", () => {
    const { document } = withoutServerMarks({ questions: [{ name: "q", retired: "yes" }] });
    expect(document.questions).toEqual([{ name: "q", retired: "yes" }]);
  });

  test.each([null, 3, "text", [], [1, 2]])("passes %j on as it is", (value) => {
    expect(withoutServerMarks(value).document).toEqual(value);
  });

  test("passes on anything that is not the shape of a form", () => {
    const odd = { questions: [null, 7, "x", { options: "no", labels: { deprecated: true } }], fields: 4 };
    expect(withoutServerMarks(odd).document).toEqual(odd);
    expect(withoutServerMarks({ questions: "no" }).document).toEqual({ questions: "no" });
  });

  test("a __proto__ key stays an ordinary key and changes no object", () => {
    const hostile = JSON.parse(
      '{"__proto__":{"polluted":1},"questions":[{"__proto__":{"polluted":2},"retired":false,' +
        '"options":[{"__proto__":{"retired":true},"deprecated":false}]}]}'
    );
    const { document, questions } = withoutServerMarks(hostile);
    expect({}.polluted).toBeUndefined();
    expect(questions).toBe(0);
    expect(document.questions[0].polluted).toBeUndefined();
    expect(Object.getPrototypeOf(document.questions[0])).toBe(Object.prototype);
    // still there, so that the server sees it and refuses it
    expect(JSON.stringify(document).match(/__proto__/g)).toHaveLength(3);
  });
});

describe("formFileText", () => {
  test("is readable JSON of the schema", () => {
    const text = formFileText({ format: 1, title: "A" });
    expect(text).toBe('{\n  "format": 1,\n  "title": "A"\n}\n');
  });

  test("leaves room for the words the request puts around it", () => {
    // indented, this is within the file limit but over the request limit once it is wrapped
    const filler = "a".repeat(MAX_FORM_BYTES - 20);
    const schema = { title: filler };
    const indented = bytes(`${JSON.stringify(schema, null, 2)}\n`);
    expect(indented).toBeLessThanOrEqual(MAX_FORM_BYTES);
    expect(indented).toBeGreaterThan(MAX_FORM_BYTES - '{"schema":}'.length);
    expect(formFileText(schema)).toBe(JSON.stringify(schema));
  });

  test("is written without spaces when spaces would take it over the limit", () => {
    const schema = { title: "x", list: Array.from({ length: 4000 }, () => ({ a: 1 })) };
    expect(bytes(JSON.stringify(schema, null, 2))).toBeGreaterThan(MAX_FORM_BYTES);
    const text = formFileText(schema);
    expect(bytes(text)).toBeLessThanOrEqual(MAX_FORM_BYTES);
    expect(JSON.parse(text)).toEqual(schema);
  });
});

describe("formFileName", () => {
  test.each([
    ["Keep or drop?", "Keep-or-drop.form.json"],
    ["বাংলা ফর্ম", "বাংলা-ফর্ম.form.json"],
    ["../../etc/passwd", "etc-passwd.form.json"],
    ['a<b>:"c"|*', "a-b-c.form.json"],
    ["", "form.form.json"],
    [undefined, "form.form.json"],
    ["...", "form.form.json"],
  ])("%j becomes %j", (title, name) => expect(formFileName(title)).toBe(name));

  test("is cut at 60 characters", () => {
    expect(formFileName("é".repeat(100))).toBe(`${"é".repeat(60)}.form.json`);
  });
});

describe("readFormFile", () => {
  test("gives the document of a JSON file, with or without a byte order mark", async () => {
    await expect(readFormFile(fileOf('{"title":"A"}'))).resolves.toEqual({
      ok: true,
      document: { title: "A" },
      text: '{"title":"A"}',
    });
    await expect(readFormFile(fileOf('\uFEFF{"title":"ব"}'))).resolves.toEqual({
      ok: true,
      document: { title: "ব" },
      text: '{"title":"ব"}',
    });
  });

  test("refuses a file over 64 KB without reading it", async () => {
    const read = jest.spyOn(FileReader.prototype, "readAsText");
    const answer = await readFormFile(fileOf(" ".repeat(MAX_FORM_BYTES + 1)));
    expect(answer).toEqual({ ok: false, message: "This file is larger than 64 KB, the most a form may be." });
    expect(read).not.toHaveBeenCalled();
    read.mockRestore();
  });

  test.each(["", "not json", "<View></View>", '{"title":'])("refuses %j", async (text) => {
    await expect(readFormFile(fileOf(text))).resolves.toEqual({ ok: false, message: "This file is not a JSON file." });
  });

  test("answers, and does not throw, for a very deeply nested file", async () => {
    const deep = `${"[".repeat(30000)}${"]".repeat(30000)}`;
    const answer = await readFormFile(fileOf(deep));
    expect(typeof answer.ok).toBe("boolean");
  });
});
