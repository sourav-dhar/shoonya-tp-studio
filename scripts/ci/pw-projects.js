#!/usr/bin/env node
// The Playwright projects CI runs and counts, defined once per named list in package.json `config`.
//   node scripts/ci/pw-projects.js flags [mocked|real]   ->  --project=desktop --project=mobile --project=csp
//   node scripts/ci/pw-projects.js csv [mocked|real]     ->  desktop,mobile,csp
// No name means `mocked` (config.pwProjects, which PW_PROJECTS may override outside Actions); `real` is the E2E_REAL=1
// run against the backend (config.pwRealProjects). A project added to a run must be added to its list here, so the
// run, the --list and the count ratchet always agree.
const LISTS = { mocked: "pwProjects", real: "pwRealProjects" };

// The package.json config key of a named list.
function listKey(name = "mocked") {
  if (!Object.prototype.hasOwnProperty.call(LISTS, name)) {
    throw new Error(`unknown Playwright project list ${JSON.stringify(name)} (one of ${Object.keys(LISTS).join(", ")})`);
  }
  return LISTS[name];
}

const split = (raw) => String(raw || "").split(",").map((s) => s.trim()).filter(Boolean);

function projectList(env, pkg, name = "mocked") {
  const key = listKey(name);
  // In GitHub Actions the list comes only from package.json: PW_PROJECTS (set by any step or script a PR runs) is
  // ignored, and the count ratchet compares the list with the base's.
  const override = name !== "mocked" || env.GITHUB_ACTIONS === "true" ? "" : env.PW_PROJECTS;
  const list = split(override || (pkg.config && pkg.config[key]));
  if (!list.length) throw new Error(`no Playwright projects (set config.${key} in package.json)`);
  return list;
}

const flags = (list) => list.map((p) => `--project=${p}`).join(" ");

module.exports = { LISTS, listKey, split, projectList, flags };

if (require.main === module) {
  try {
    const [mode, name, extra] = process.argv.slice(2);
    if ((mode !== "flags" && mode !== "csv") || extra !== undefined) throw new Error("usage: pw-projects.js flags|csv [mocked|real]");
    const list = projectList(process.env, require("../../package.json"), name);
    console.log(mode === "flags" ? flags(list) : list.join(","));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
