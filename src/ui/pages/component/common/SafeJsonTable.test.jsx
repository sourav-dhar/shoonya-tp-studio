import { render } from "@testing-library/react";
import { JsonTable as UnsafeJsonTable } from "react-json-to-html";
import SafeJsonTable from "./SafeJsonTable";

const HOSTILE = [
  '<img src=x onerror="window.__pwned=1">',
  "<script>window.__pwned=1</script>",
  '"><svg onload=window.__pwned=1>',
  '<a href="javascript:window.__pwned=1">click</a>',
  "</td></tr></table><iframe srcdoc='<script>1</script>'></iframe>",
  '<style>body{display:none}</style><div onclick="1">x</div>',
];

// A sample close to what the OCR screens show as "Parent MetaData".
const metadata = (bad) => ({
  image_url: "https://example.org/page-1.png",
  page: 3,
  note: bad,
  [bad]: "hostile key",
  nested: { inner: bad, deeper: { leaf: bad } },
  list: [bad, "plain"],
  rows: [
    { a: bad, b: "x" },
    { a: "y", b: bad },
  ],
  single: [{ [bad]: bad }],
});

const dangerous = (root) => {
  const found = [];
  for (const el of root.querySelectorAll("*")) {
    const tag = el.tagName.toLowerCase();
    if (["script", "img", "iframe", "svg", "style", "a", "object", "embed", "link"].includes(tag)) {
      found.push(tag);
    }
    for (const attr of el.attributes) {
      if (attr.name.toLowerCase().startsWith("on")) found.push(`${tag}[${attr.name}]`);
    }
  }
  return found;
};

describe("the unsafe library renders markup (control for the tests below)", () => {
  it("creates an img with an inline handler from a metadata value", () => {
    const { container } = render(<UnsafeJsonTable json={{ note: HOSTILE[0] }} />);
    expect(container.querySelector("img[onerror]")).not.toBeNull();
  });
});

describe("SafeJsonTable", () => {
  afterEach(() => {
    delete window.__pwned;
  });

  it.each(HOSTILE)("creates no script, img, link or event handler for %j", (bad) => {
    const { container } = render(<SafeJsonTable json={metadata(bad)} />);
    expect(dangerous(container)).toEqual([]);
    expect(window.__pwned).toBeUndefined();
  });

  it.each(HOSTILE)("shows %j as text in values, keys and nested values", (bad) => {
    const { container } = render(<SafeJsonTable json={metadata(bad)} />);
    const text = container.textContent;
    expect(text).toContain(bad);
    // Only table markup exists: every element is one of these.
    const tags = new Set([...container.querySelectorAll("*")].map((el) => el.tagName.toLowerCase()));
    expect([...tags].sort()).toEqual(["div", "table", "tbody", "td", "tr"]);
  });

  it("renders every value type the way the library did (numbers, booleans, null)", () => {
    const { container } = render(
      <SafeJsonTable json={{ n: 7, t: true, f: false, nothing: null, text: "hello" }} />
    );
    const cells = [...container.querySelectorAll("td")].map((td) => td.textContent.trim());
    expect(cells).toEqual(["n", "7", "t", "true", "f", "false", "nothing", "text", "hello"]);
  });

  it("renders nothing, instead of throwing, for a value that is not an object", () => {
    expect(render(<SafeJsonTable json={null} />).container.firstChild).toBeNull();
    expect(render(<SafeJsonTable json={"text"} />).container.firstChild).toBeNull();
    expect(render(<SafeJsonTable json={[1, 2]} />).container.firstChild).toBeNull();
  });
});

// Visual equivalence: for ordinary data the DOM must match what the library produced.
const describeDom = (node) => {
  if (node.nodeType === 3) {
    // Whitespace between table tags is layout-inert; the library left some there and React leaves none.
    const structural = ["TABLE", "TBODY", "TR"].includes(node.parentNode.tagName);
    return structural && !node.textContent.trim() ? "" : JSON.stringify(node.textContent);
  }
  const style = node.getAttribute("style") ? `{${node.style.cssText}}` : "";
  const attrs = [...node.attributes]
    .filter((a) => a.name !== "style")
    .map((a) => `${a.name}=${a.value}`)
    .sort()
    .join(",");
  const kids = [...node.childNodes].map(describeDom).join("");
  return `<${node.tagName.toLowerCase()} ${attrs} ${style}>${kids}</>`;
};

describe("SafeJsonTable looks like the library's table for ordinary data", () => {
  const samples = {
    flat: { image_url: "https://example.org/a.png", page: 3, title: "Title text" },
    nested: { a: 1, group: { b: 2, c: { d: 3 } }, z: "last" },
    arrayOfStrings: { id: 5, tags: ["x", "y", "z"] },
    singleObjectArray: { id: 1, items: [{ k1: "v1", k2: "v2" }] },
    multiObjectArray: { id: 1, items: [{ k1: "v1", k2: "v2" }, { k1: "w1", k2: "w2" }], tail: "t" },
    emptyAndNull: { empty: [], nothing: null, name: "n" },
    mixed: { a: { b: [{ c: 1 }, { c: 2 }] }, d: ["p", "q"], e: { f: { g: "h" } } },
  };

  it.each(Object.entries(samples))("matches for the %s sample", (_name, json) => {
    const original = render(<UnsafeJsonTable json={json} />).container;
    const safe = render(<SafeJsonTable json={json} />).container;
    expect(describeDom(safe.firstChild)).toBe(describeDom(original.firstChild));
  });
});
