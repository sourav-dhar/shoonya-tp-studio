import jsonCell from "./jsonCell";

// The data tables' JSON cells took every backslash out, so a line break of a record showed as the letter n.
test("a line break stays visible as \\n, and a backslash of the text stays", () => {
  expect(jsonCell({ text: "kotor.\nSecond\tline", path: "a\\b" })).toBe('{"text":"kotor.\\nSecond\\tline","path":"a\\b"}');
});

test("quotes read as quotes, also in JSON held as a string", () => {
  expect(jsonCell({ html: '<a href="x">' })).toBe('{"html":"<a href="x">"}');
  expect(jsonCell({ nested: JSON.stringify({ a: "b" }) })).toBe('{"nested":"{"a":"b"}"}');
});
