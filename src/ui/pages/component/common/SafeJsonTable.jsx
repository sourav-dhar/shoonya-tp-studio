import React from "react";

// Drop-in replacement for `JsonTable` from `react-json-to-html`, which builds one HTML string out of the
// JSON and renders it with dangerouslySetInnerHTML: every key and value is raw HTML, so dataset metadata
// such as <img src=x onerror=...> ran script in the annotator's session (stored XSS).
//
// This is a line-by-line port of the library's table builder (react-json-to-html 0.0.6, JsonToHtml.js)
// that creates React elements instead of strings, so every key and value ends up as a text node. The
// markup, the inline styles and the indentation are the same as before, so the screens look unchanged.

const CSS = {
  jsonTr: { height: "25px" },
  jsonTd: { padding: "5px", borderSpacing: "2px", borderRadius: "5px" },
  rowSpacer: { height: "2px" },
  rootElement: {
    padding: "5px",
    borderSpacing: "2px",
    backgroundColor: "#BBBBBB",
    fontWeight: "bold",
    fontFamily: "Arial",
    borderRadius: "5px",
  },
  subElement: {
    padding: "5px",
    borderSpacing: "2px",
    backgroundColor: "#DDDDDD",
    fontWeight: "bold",
    fontFamily: "Arial",
    borderRadius: "5px",
  },
  dataCell: {
    borderSpacing: "2px",
    backgroundColor: "#F1F1F1",
    fontFamily: "Arial",
    borderRadius: "5px",
  },
};

const NBSP = "\u00a0";
const SUFFIX = NBSP + NBSP;
const INDENT = 3;
// Some cells of the library ended with two plain spaces before </td>; kept so the DOM text is identical.
const PAD = "  ";

// Value cells get the data-cell look on top of the td look (the library concatenated both style strings).
const VALUE_CELL_STYLE = { ...CSS.jsonTd, ...CSS.dataCell };

const text = (value) => String(value);

function buildRows(root) {
  const rows = [];
  let key = 0;
  const nextKey = () => key++;

  let level = 0;
  let subLevel = 0;
  let componentLevel = 0;
  let rootStyle = CSS.rootElement;

  const indent = (lvl) => NBSP + NBSP.repeat(INDENT).repeat(Math.max(lvl, 0));

  const spacer = () => <tr key={nextKey()} style={CSS.rowSpacer} />;

  const processArray = (arr) => {
    const out = [];
    if (arr.length === 0) return out;

    if (typeof arr[0] === "object") {
      if (arr.length === 1) {
        for (const k in arr[0]) {
          const raw = arr[0][k];
          const value = raw ? text(raw) : "";
          out.push(
            <tr key={nextKey()} style={CSS.jsonTr}>
              <td style={CSS.subElement}>{indent(level) + k + SUFFIX}</td>
              <td style={CSS.dataCell}>{indent(level) + value + SUFFIX}</td>
            </tr>,
            spacer()
          );
        }
      } else {
        const distKeys = [];
        const header = [];
        for (const k in arr[0]) {
          distKeys.push(k);
          header.push(
            <td key={nextKey()} style={CSS.subElement}>
              {indent(level) + k + SUFFIX}
            </td>
          );
        }
        out.push(
          <tr key={nextKey()} style={CSS.jsonTr}>
            {header}
          </tr>,
          spacer()
        );
        for (let i = 0; i < arr.length; i++) {
          out.push(
            <tr key={nextKey()} style={CSS.jsonTr}>
              {distKeys.map((dk) => (
                <td key={nextKey()} style={CSS.dataCell}>
                  {indent(level) + text(arr[i]?.[dk]) + SUFFIX}
                </td>
              ))}
            </tr>,
            spacer()
          );
        }
      }
    }

    if (typeof arr[0] === "string") {
      for (let i = 0; i < arr.length; i++) {
        out.push(
          <tr key={nextKey()} style={CSS.jsonTr}>
            <td style={CSS.dataCell} colSpan={2}>
              {indent(level) + text(arr[i]) + SUFFIX + PAD}
            </td>
          </tr>
        );
      }
    }
    return out;
  };

  const walk = (obj) => {
    let hasArray = false;
    subLevel = level;

    for (const k in obj) {
      if (typeof root[k] !== "undefined") {
        level = 0;
        rootStyle = CSS.rootElement;
      } else {
        rootStyle = CSS.subElement;
      }
      componentLevel = subLevel;

      if (Object.prototype.hasOwnProperty.call(obj, k)) {
        const v = obj[k];
        if (hasArray) level = componentLevel;

        if (typeof v === "object") {
          rows.push(
            <tr key={nextKey()} style={CSS.jsonTr}>
              <td style={rootStyle} colSpan={3}>
                {indent(level) + k + SUFFIX + PAD}
              </td>
            </tr>,
            spacer()
          );
          level += 1;
        } else {
          rows.push(
            <tr key={nextKey()} style={CSS.jsonTr}>
              <td style={rootStyle}>{indent(level) + k + SUFFIX + PAD}</td>
              <td style={VALUE_CELL_STYLE} colSpan={2}>
                {text(v)}
              </td>
            </tr>,
            spacer()
          );
        }

        if (v instanceof Array) {
          rows.push(...processArray(v));
          hasArray = true;
        }

        if (typeof v === "object" && !(v instanceof Array)) {
          walk(v);
          level = subLevel - 1;
        }
      }
    }
  };

  walk(root);
  return rows;
}

const SafeJsonTable = ({ json }) => {
  // The library threw for anything but a plain object; showing nothing is the safer way to fail.
  if (typeof json !== "object" || json === null || Array.isArray(json)) return null;
  return (
    <div>
      <table>
        <tbody>{buildRows(json)}</tbody>
      </table>
    </div>
  );
};

export default SafeJsonTable;
