/**
 * @jest-environment node
 */
import { createHash } from "crypto";
import { readFileSync } from "fs";
import { join } from "path";

// sha256 of dist/avro-lib-v1.1.4.js as published in avro-phonetic@1.1.5 (also recorded in NOTICE).
const PUBLISHED = "312ed3438ebf0a69f6de38036572ec39cdbafe3ef53f500caa402aaa704c2b32";

const read = (name) => readFileSync(join(__dirname, name), "utf8");

describe("the vendored Avro rules", () => {
  it("are byte for byte the published file between the markers", () => {
    const [, rest] = read("avro-lib.js").split("/* BEGIN avro-lib-v1.1.4.js */\n");
    const [code, after] = rest.split("\n/* END avro-lib-v1.1.4.js */\n");
    expect(createHash("sha256").update(code, "utf8").digest("hex")).toBe(PUBLISHED);
    expect(after).toBe("export default OmicronLab.Avro.Phonetic;\n");
  });

  it("carry the licence, the notice and the source of the MPL code", () => {
    expect(read("MPL-1.1.txt")).toMatch(/MOZILLA PUBLIC LICENSE\s+Version 1\.1/);
    expect(read("NOTICE")).toContain(PUBLISHED);
    // Kept in the built bundle's LICENSE file.
    expect(read("avro-lib.js")).toMatch(/^\/\*! @license jsAvroPhonetic, Mozilla Public License 1\.1/);
    const header = read("avro-lib.js").split("*/")[0];
    expect(header).toContain("https://github.com/dipu-bd/jsAvroPhonetic");
    expect(header).toContain("https://github.com/sourav-dhar/shoonya-tp-studio");
  });
});
