#!/usr/bin/env node
// The Playwright projects CI runs and counts, defined once (package.json `config.pwProjects`; PW_PROJECTS overrides).
//   node scripts/ci/pw-projects.js flags   ->  --project=desktop --project=mobile --project=csp
//   node scripts/ci/pw-projects.js csv     ->  desktop,mobile,csp
// A project added to a run must be added here, so the run, the --list and the count ratchet always agree.
function projectList(env, pkg) {
  // In GitHub Actions the list comes only from package.json: PW_PROJECTS (set by any step or script a PR runs) is
  // ignored, and the count ratchet compares the list with the base's.
  const override = env.GITHUB_ACTIONS === "true" ? "" : env.PW_PROJECTS;
  const raw = override || (pkg.config && pkg.config.pwProjects) || "";
  const list = raw.split(",").map((s) => s.trim()).filter(Boolean);
  if (!list.length) throw new Error("no Playwright projects (set config.pwProjects in package.json)");
  return list;
}

const flags = (list) => list.map((p) => `--project=${p}`).join(" ");

module.exports = { projectList, flags };

if (require.main === module) {
  try {
    const list = projectList(process.env, require("../../package.json"));
    const mode = process.argv[2];
    if (mode === "flags") console.log(flags(list));
    else if (mode === "csv") console.log(list.join(","));
    else throw new Error("usage: pw-projects.js flags|csv");
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
}
