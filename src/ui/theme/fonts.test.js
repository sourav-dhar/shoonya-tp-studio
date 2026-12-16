import fs from "fs";
import path from "path";
import { tokens } from "./tokens";

describe("fonts", () => {
  test("index.html does not load Google Fonts", () => {
    const html = fs.readFileSync(
      path.resolve(__dirname, "../../../public/index.html"),
      "utf8"
    );
    expect(html).not.toContain("fonts.googleapis.com");
    expect(html).not.toContain("fonts.gstatic.com");
  });

  test("font stacks name a Bengali fallback", () => {
    expect(tokens.font.display).toContain("Anek Bangla");
    expect(tokens.font.body).toContain("Anek Bangla");
  });
});
