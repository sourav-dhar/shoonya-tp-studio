// What is stored, read through the API (no screen shows it), and the uploaded CSV.
"use strict";
const fs = require("node:fs");
const { API } = require("../../support/accounts");
const { apiToken } = require("../../support/login");
const { read } = require("./test");

/** RFC 4180 rows: quoted cells with commas, quotes and line breaks. */
function parseCsv(file) {
  const all = [];
  let row = [""];
  let quoted = false;
  const data = fs.readFileSync(file, "utf8");
  for (let i = 0; i < data.length; i += 1) {
    const c = data[i];
    if (quoted) {
      if (c !== '"') row[row.length - 1] += c;
      else if (data[i + 1] === '"') row[row.length - 1] += data[++i];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push("");
    else if (c === "\n") {
      all.push(row);
      row = [""];
    } else row[row.length - 1] += c;
  }
  if (row.length > 1 || row[0]) all.push(row);
  const [head, ...rest] = all;
  return rest.map((cells) => Object.fromEntries(head.map((name, i) => [name, cells[i]])));
}

const byRecord = (file) => Object.fromEntries(parseCsv(file).map((row) => [row.external_id, row]));

/** The records of a DocumentRecord dataset (at most 100), as the dataset page reads them. */
async function records(datasetId) {
  const response = await fetch(`${API}/data/dataitems/get_data_items/?page=1&records=100`, {
    method: "POST",
    headers: { Authorization: `JWT ${await apiToken("owner")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ instance_ids: [String(datasetId)], dataset_type: "DocumentRecord", search_keys: {} }),
  });
  const body = await response.json();
  return body.results || [];
}

/** external_id -> task id of a project, matched by the record each task was made from. */
async function taskIds(projectId, rows) {
  const { body } = await read("owner", `/task/?project_id=${projectId}&page=1&records=100`);
  const tasks = body.result || body.results || body;
  const byText = Object.fromEntries(Object.values(rows).map((row) => [row.text, row.external_id]));
  return Object.fromEntries(tasks.map((task) => [byText[task.data.f_text], task.id]));
}

const storedRows = async (taskId, key = "owner") => (await read(key, `/task/${taskId}/annotations/`)).body;

module.exports = { parseCsv, byRecord, records, taskIds, storedRows };
