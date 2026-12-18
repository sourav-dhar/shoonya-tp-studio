import { MAX_BATCH_NUMBERS, parseBatchNumbers } from "./batchNumbers";

describe("parseBatchNumbers", () => {
  it.each([
    ["1", [1]],
    ["12", [12]],
    ["1,2,3", [1, 2, 3]],
    [" 1 , 2 ,3 ", [1, 2, 3]],
    ["3,1,2", [3, 1, 2]],
    ["1,1", [1, 1]],
    ["007", [7]],
    ["0", [0]],
    ["1,", [1]],
    ["1-3", [1, 2, 3]],
    ["1 - 3", [1, 2, 3]],
    ["5-5", [5]],
    ["1-3,7,9-10", [1, 2, 3, 7, 9, 10]],
    ["1,2,\n3", [1, 2, 3]],
  ])("parses %j", (input, expected) => {
    expect(parseBatchNumbers(input)).toEqual(expected);
  });

  it("treats empty input (and the initial empty array state) as an empty list", () => {
    expect(parseBatchNumbers("")).toEqual([]);
    expect(parseBatchNumbers("   ")).toEqual([]);
    expect(parseBatchNumbers([])).toEqual([]);
  });

  it.each([
    "abc",
    "1,a",
    "1;2",
    "1.5",
    "-1",
    "+1",
    "1e3",
    "0x10",
    "1,,2",
    ",1",
    ",",
    "1-",
    "-3",
    "3-1",
    "1-2-3",
    "1--3",
    "1 2",
    "١٢٣",
    "１２３",
    "1_000",
    "NaN",
    "Infinity",
    "[1,2]",
    "(1)",
    "1,[2]",
    "1,2)",
    "99999999999999999999",
    `1-${MAX_BATCH_NUMBERS + 2}`,
  ])("rejects %j", (input) => {
    expect(parseBatchNumbers(input)).toBeNull();
  });

  it("never evaluates its input: hostile text is rejected and nothing runs", () => {
    window.__pwned = 0;
    const hostile = [
      "1);window.__pwned=1;(1",
      "window.__pwned=1",
      "alert(1)",
      "1,(window.__pwned=1)",
      "1,`${window.__pwned=1}`",
      "1,constructor.constructor('window.__pwned=1')()",
      "1,this.constructor.constructor('window.__pwned=1')()",
      "(()=>{window.__pwned=1})()",
      "1/*",
      "1//",
      "1, window.__pwned=1",
      "[...Array(1e9)]",
      "1,{valueOf(){window.__pwned=1}}",
      "'1'",
      "\"1\"",
    ];
    for (const input of hostile) {
      expect(parseBatchNumbers(input)).toBeNull();
    }
    expect(window.__pwned).toBe(0);
    delete window.__pwned;
  });

  it("caps the size of an expanded range", () => {
    expect(parseBatchNumbers(`1-${MAX_BATCH_NUMBERS}`)).toHaveLength(MAX_BATCH_NUMBERS);
    expect(parseBatchNumbers(`1-${MAX_BATCH_NUMBERS},1`)).toBeNull();
    expect(parseBatchNumbers(`1-${MAX_BATCH_NUMBERS + 1}`)).toBeNull();
  });

  it("rejects non-string, non-empty input", () => {
    expect(parseBatchNumbers(null)).toBeNull();
    expect(parseBatchNumbers(undefined)).toBeNull();
    expect(parseBatchNumbers({})).toBeNull();
    expect(parseBatchNumbers(5)).toEqual([5]);
  });
});
