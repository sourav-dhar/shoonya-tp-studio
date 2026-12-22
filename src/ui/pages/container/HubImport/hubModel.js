/**
 * The rules of the import screens that need no React. The patterns are those of the server
 * (backend `hub-contract.json`, repeated in `hub/payload.py`); the server checks every one again.
 */

const NAME_PART = "[A-Za-z0-9][A-Za-z0-9._-]{0,95}";
const REPO_ID = new RegExp(`^${NAME_PART}/${NAME_PART}$`);
const REVISION = /^(?![\s\S]*\.\.)[A-Za-z0-9_][A-Za-z0-9._-]*(\/[A-Za-z0-9_][A-Za-z0-9._-]*)*$/;

export const repoIdOk = (value) => REPO_ID.test(value);
export const revisionOk = (value) => value.length <= 100 && REVISION.test(value);

/** The splits of a check by config name. A Map: a config may be called `__proto__`. */
export function configsOf(splits) {
  const configs = new Map();
  (splits || []).forEach((entry) => {
    if (!configs.has(entry.config)) configs.set(entry.config, []);
    configs.get(entry.config).push(entry);
  });
  return configs;
}

/** What is chosen now: what was picked, else the only one there is (or the `train` split). */
export function choiceOf(configs, picked) {
  const config = configs.has(picked.config) ? picked.config : configs.size === 1 ? configs.keys().next().value : "";
  const splits = configs.get(config) || [];
  const find = (name) => splits.find((entry) => entry.split === name);
  const entry = find(picked.split) || find("train") || (splits.length === 1 ? splits[0] : null);
  return { config, split: entry ? entry.split : "", entry };
}

export const count = (number) => number.toLocaleString("en-US");

/** How many rows of a split can be read. The viewer converts only the start of a large one. */
export function rowsText({ num_rows: rows, partial, estimated_num_rows: estimate }) {
  const known = typeof rows === "number";
  if (partial) {
    if (!known) return "Only part of this split can be read.";
    if (typeof estimate === "number") {
      return `Only the first ${count(rows)} rows can be read, of about ${count(estimate)}.`;
    }
    return `${count(rows)} rows can be read; the split is larger.`;
  }
  if (!known) return "The number of rows is not known.";
  return `${count(rows)} ${rows === 1 ? "row" : "rows"}.`;
}

export const licenceUnknown = (license) => !license || String(license).toLowerCase() === "unknown";
