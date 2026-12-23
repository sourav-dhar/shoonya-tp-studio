#!/usr/bin/env node
// Changes a few expressions of the installed Label Studio 1.4.0 (its minified bundle), each for a defect of it:
//   - mark offsets: it counts the text before a mark in UTF-16 units and the mark itself in code points, so a mark
//     that follows emoji or Chakma letters on an earlier line, or before an earlier mark, is stored (and highlighted)
//     at the wrong place. Both are code points.
//   - number box: it shows 0 where there is no answer, and reads an emptied box as 0. A box whose text is no number
//     ("1947-") also reports "": it is not emptied, it is marked, and LSFAPI.js refuses to save it.
//   - number and text boxes: they have no accessible name (a question's title is a heading beside its control). The
//     name is the first heading just before the control, else the placeholder, else the control's name.
// It runs after `npm install`, again before every build and start, and as its own step of the release build, which
// installs with --ignore-scripts. Safe to run twice, and on a copy an older version of this script changed. It fails,
// changing nothing, if the installed file is not the one this was written for.
// The second copy of Label Studio (src/ui/pages/container/Label-Studio/lsf-build) is not touched: only the OCR project
// types load it, and custom forms never do.
//   node scripts/patch-label-studio.js [repository root]
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const VERSION = "1.4.0";

// Added to the bundle. `e` is the control; its parent is the View that holds its headings and itself.
const NAME_OF =
  "function shoonyaName(e){const t=(0,Ct.getParent)(e,2),n=t&&t.children;if(n){const t=[...n],r=t.indexOf(e);let o=r;" +
  'for(;o>0&&"header"===t[o-1].type;)o--;if(o<r)return t[o]._value||t[o].value}return e.placeholder||e.name}';

// Each `from` stands once in the file as published; no `to` holds its `from`.
const EDITS = [
  {
    name: "mark offsets are counted in code points",
    from: "let e=null!==(l=s.length)&&void 0!==l?l:1;",
    to: "let e=r?[...s.textContent].length:1;",
  },
  {
    name: "a number box with no answer is empty",
    from: "e.defaultvalue)&&void 0!==n?n:0,step:",
    to: 'e.defaultvalue)&&void 0!==n?n:"",step:',
  },
  {
    name: "an emptied number box removes its answer",
    from: "onChange(t){const n=+t.target.value;isNaN(n)||e.setNumber(n)}",
    // number = null even when the answer is kept: the box is then not written over
    to: 'onChange(t){const s=t.target.value;if(""===s){const r=e.result;e.number=null,r&&!t.target.validity.badInput&&r.area.removeResult(r);return}const n=+s;isNaN(n)||e.setNumber(n)}',
  },
  {
    // onChange is not told when wrong text gives way to an empty box: both report ""
    name: "a number box with wrong text is marked",
    from: "Number(e.defaultvalue),onChange:e.onChange}",
    to: 'Number(e.defaultvalue),onChange:e.onChange,onInput:t=>{const s=t.target;s.validity.badInput?s.setAttribute("aria-invalid","true"):(s.removeAttribute("aria-invalid"),""===s.value&&e.onChange(t))}}',
  },
  {
    name: "the boxes are named by their heading",
    from: 'Mn.addTag("number",RJ,MJ);const AJ=',
    to: `Mn.addTag("number",RJ,MJ);${NAME_OF}const AJ=`,
  },
  {
    name: "the number box has a name",
    from: '{type:"number",name:e.name,',
    to: '{type:"number","aria-label":shoonyaName(e),name:e.name,',
  },
  {
    name: "the box of a new text answer has a name",
    from: "n={name:e.name,value:e._value,rows:e.rows,",
    to: 'n={"aria-label":shoonyaName(e),name:e.name,value:e._value,rows:e.rows,',
  },
  {
    name: "a saved text answer is given its name",
    from: "text:e._value,...n})",
    to: "text:e._value,inputLabel:shoonyaName(r),...n})",
  },
  {
    name: "the box of a saved text answer has a name",
    from: 'onlyEdit:n,...r}=this.props,{height:o,value:a}=this.state,i={className:"ant-input "',
    to: 'onlyEdit:n,inputLabel:l,...r}=this.props,{height:o,value:a}=this.state,i={"aria-label":l,className:"ant-input "',
  },
  {
    name: "a saved text answer shown as text keeps no stray attribute",
    from: "const{onChange:e,onDelete:t,text:n,...r}=this.props;",
    to: "const{onChange:e,onDelete:t,text:n,inputLabel:s,...r}=this.props;",
  },
];

const root = path.resolve(process.argv[2] || path.join(__dirname, ".."));
const modules = path.join(root, "node_modules");
const pkg = path.join(modules, "@heartexlabs", "label-studio");
const main = path.join(pkg, "build", "static", "js", "main.js");

const count = (text, part) => text.split(part).length - 1;

function patch() {
  const { version } = JSON.parse(fs.readFileSync(path.join(pkg, "package.json"), "utf8"));
  if (version !== VERSION) throw new Error(`Label Studio ${version} is installed, the fixes are for ${VERSION}`);
  let source = fs.readFileSync(main, "utf8");
  const done = [];
  for (const { name, from, to } of EDITS) {
    const unfixed = count(source, from);
    const fixed = count(source, to);
    if (unfixed === 0 && fixed === 1) continue;
    if (unfixed !== 1 || fixed !== 0) {
      throw new Error(`${name}: expected the expression once, found it ${unfixed} times unfixed and ${fixed} times fixed`);
    }
    // a function, so that a `$` in the replacement stays a `$`
    source = source.replace(from, () => to);
    done.push(name);
  }
  if (!done.length) return;
  fs.writeFileSync(main, source);
  // webpack's cache takes a package of node_modules as unchanged while its version is
  fs.rmSync(path.join(modules, ".cache"), { recursive: true, force: true });
  console.log(`patch-label-studio: ${done.join("; ")}`);
}

if (require.main === module) {
  try {
    patch();
  } catch (error) {
    console.error(`patch-label-studio: ${error.message}`);
    process.exit(1);
  }
}

module.exports = { EDITS };
