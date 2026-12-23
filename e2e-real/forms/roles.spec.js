// The release gate of the custom forms, people (card P7-2, tests M1-10 to M1-13): two annotators on one record, two
// people pulling at once, every role and a second organisation on the new pages and routes, and a form changed before
// and after the first pull.
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { test, expect, read, runId } = require("./support/test");
const { API, manifest } = require("../support/accounts");
const { apiToken } = require("../support/login");
const { createDataset, uploadCsv } = require("./support/owner");
const { createProject, addMember, publish, openSettings, pull, readyToPull } = require("./support/project");
const s = require("./support/annotate");
const { FORM } = require("./support/form");
const { records, byRecord, taskIds, storedRows } = require("./support/data");

const CSV = path.join(__dirname, "fixtures", "review.csv");
const NOT_AVAILABLE = "Not available for your role";

test.describe.configure({ mode: "serial" });
test.setTimeout(240000);

const run = runId();
const rows = byRecord(CSV);
let datasetId;
let projectId; // two annotators per record

const api = async (key, method, url, body) => {
  const response = await fetch(`${API}${url}`, {
    method,
    headers: { Authorization: `JWT ${await apiToken(key)}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
};

const newProject = async (owner, title, extra) =>
  createProject(owner, {
    workspaceId: manifest().workspaces["kok-text"],
    datasetId,
    title: `${title} (${run})`,
    form: FORM,
    ...extra,
  });

test("set up: a project with two annotators per record", async ({ as }) => {
  const owner = await as("owner");
  datasetId = await createDataset(owner, `Gate people records (${run})`, manifest().org.main);
  await uploadCsv(owner, datasetId, CSV);
  await expect.poll(async () => (await records(datasetId)).length, { timeout: 60000 }).toBe(4);
  projectId = await newProject(owner, "Gate two annotators", { annotators: 2 });
  await addMember(owner, projectId, "Annotators", "annotator");
  await addMember(owner, projectId, "Annotators", "photo");
  await addMember(owner, projectId, "Reviewers", "reviewer");
  await publish(owner, projectId);
});

test("M1-10: two annotators agree and disagree, see nothing of each other, and the reviewer decides", async ({ as }) => {
  const first = await as("annotator");
  await pull(first, projectId);
  const tasks = await taskIds(projectId, rows);
  const answer = async (page, id, marker, quality, comment) => {
    await page.goto(`/#/projects/${projectId}/task/${tasks[id]}`);
    await s.ready(page, marker);
    await s.pick(page, "Keep");
    await s.pick(page, quality);
    await s.textBox(page).fill(comment);
    expect((await s.update(page)).status).toBe(200);
    await page.waitForLoadState("load");
    await s.ready(page, marker);
  };
  await answer(first, "s-plain", "kothaono", "4", "first says");
  await answer(first, "s-change", "Ambassa", "5", "first only");

  const second = await as("photo");
  await pull(second, projectId);
  await second.goto(`/#/projects/${projectId}/task/${tasks["s-plain"]}`);
  await s.ready(second, "kothaono");
  await expect(s.screen(second).locator("input:checked")).toHaveCount(0);
  await expect(s.screen(second)).not.toContainText("first says");
  await expect(s.textBox(second)).toHaveValue("");
  const seen = await api("photo", "GET", `/task/${tasks["s-plain"]}/annotations/`);
  expect(seen.status).toBe(200);
  expect(JSON.stringify(seen.body)).not.toContain("first says");
  await answer(second, "s-plain", "kothaono", "4", "first says"); // agreeing
  await answer(second, "s-change", "Ambassa", "1", "the second differs"); // disagreeing

  const owner = await as("owner");
  await openSettings(owner, projectId);
  await owner.getByRole("button", { name: "Download JSONL" }).click();
  // annotated by both and not yet reviewed: there is no final answer to give
  await expect(owner.getByRole("alert")).toContainText("No finished task with a final answer to download.");

  const reviewer = await as("reviewer");
  await pull(reviewer, projectId, "Review Tasks");
  await reviewer.goto(`/#/projects/${projectId}/review/${tasks["s-change"]}`);
  await s.ready(reviewer, "Ambassa");
  await s.pick(reviewer, "3");
  expect((await s.accept(reviewer, "with Major Changes")).status).toBe(200);
  await reviewer.waitForLoadState("load");

  await openSettings(owner, projectId);
  const [file] = await Promise.all([
    owner.waitForEvent("download"),
    owner.getByRole("button", { name: "Download JSONL" }).click(),
  ]);
  const out = fs.readFileSync(await file.path(), "utf8").trim().split("\n").map((line) => JSON.parse(line));
  expect(out.map((row) => [row.external_id, row.stage, row.answers.quality])).toEqual([["s-change", "reviewed", 3]]);
});

test("M1-11: two people pull at the same moment and no record is given beyond its overlap", async ({ as }) => {
  const owner = await as("owner");
  const id = await newProject(owner, "Gate pulls", {});
  await addMember(owner, id, "Annotators", "annotator");
  await addMember(owner, id, "Annotators", "photo");
  await publish(owner, id);
  const first = await as("annotator");
  const second = await as("photo");
  // taskIds lists unassigned tasks: read before the pull
  const ids = await taskIds(id, rows);
  // both screens ready first, so that the two presses are sent together
  const presses = [await readyToPull(first, id), await readyToPull(second, id)];
  const answers = await Promise.all(presses.map((press) => press()));
  const said = await Promise.all(answers.map(async (r) => `${r.status()} ${(await r.json()).message}`));
  test.info().annotations.push({ type: "pulls", description: said.join(" | ") });
  // one of the two may be told to try again, never given the same record
  expect(answers.some((r) => r.status() === 200), said.join(" | ")).toBe(true);
  // who holds a row on each task: what the server stored, not what either screen says
  const taken = { annotator: [], photo: [] };
  for (const task of Object.values(ids)) {
    for (const row of await storedRows(task)) {
      for (const key of Object.keys(taken)) if (row.completed_by === manifest().users[key]) taken[key].push(task);
    }
  }
  const both = taken.annotator.filter((task) => taken.photo.includes(task));
  expect(both, JSON.stringify(taken)).toEqual([]);
  expect(taken.annotator.length + taken.photo.length).toBeGreaterThan(0);
  expect(taken.annotator.length + taken.photo.length).toBeLessThanOrEqual(4);
});

test("M1-12: the new pages open only for the roles that may use them", async ({ as }) => {
  // every new page: who may open it, and something only that page shows
  const pages = {
    "/annotation-schema/new": [[4, 5, 6], (p) => p.getByRole("heading", { name: "Form builder" })],
    [`/create-annotation-project/${manifest().workspaces["kok-text"]}?dataset=${datasetId}`]: [
      [4, 5, 6],
      (p) => p.getByRole("heading", { name: "Custom questions" }),
    ],
    [`/datasets/${datasetId}/import-from-hub`]: [[5, 6], (p) => p.getByRole("heading", { name: "Import from Hugging Face" })],
    [`/projects/${projectId}/projectsetting`]: [[4, 5, 6], (p) => p.getByRole("tab", { name: "Read-only" })],
  };
  const roles = { annotator: 1, reviewer: 2, superchecker: 3, manager: 4, owner_plain: 5, admin: 6 };
  for (const [key, role] of Object.entries(roles)) {
    const page = await as(key);
    for (const [route, [allowed, own]] of Object.entries(pages)) {
      await page.goto("/#/projects");
      await page.goto(`/#${route}`);
      const refusal = page.getByRole("heading", { level: 1, name: NOT_AVAILABLE });
      if (allowed.includes(role)) {
        await expect(own(page), `${key} ${route}`).toBeVisible({ timeout: 30000 });
        await expect(refusal, `${key} ${route}`).toHaveCount(0);
      } else {
        await expect(refusal, `${key} ${route}`).toBeVisible();
        await expect(own(page), `${key} ${route}`).toHaveCount(0);
      }
    }
  }
  // the manager sees the two download buttons, off, and why
  const manager = await as("manager");
  await openSettings(manager, projectId);
  await expect(manager.getByRole("button", { name: "Download JSONL" })).toBeDisabled();
  await expect(manager.getByRole("button", { name: "Export Project into Dataset" })).toBeDisabled();
  await expect(manager.getByText("Only the organisation's owner and admins can download")).toBeVisible();
  const admin = await as("admin");
  await openSettings(admin, projectId);
  const [file] = await Promise.all([
    admin.waitForEvent("download"),
    admin.getByRole("button", { name: "Download CSV" }).click(),
  ]);
  expect(fs.readFileSync(await file.path(), "utf8")).not.toContain("shoonya.invalid");
});

test("M1-12: the new routes answer each role and the other organisation as they should", async () => {
  const tasks = await taskIds(projectId, rows);
  const sample = { schema: null, sample_fields: { text: "x", source: "y" } };
  const { body } = await api("owner", "GET", `/projects/${projectId}/schema/`);
  sample.schema = body.active.schema;
  const activeVersion = async () => (await api("owner", "GET", `/projects/${projectId}/schema/`)).body.active.version;
  const first = body.active.version;
  const answers = {};
  for (const key of ["annotator", "reviewer", "manager", "owner_plain", "admin", "neighbour_owner", "nolang"]) {
    const schema = await api(key, "GET", `/projects/${projectId}/schema/`);
    const current = await activeVersion();
    answers[key] = {
      schema: schema.status,
      history: Boolean(schema.body?.versions),
      presets: (await api(key, "GET", "/projects/schema/presets/")).status,
      preview: (await api(key, "POST", "/projects/schema/preview/", sample)).status,
      columns: (await api(key, "GET", `/data/instances/${datasetId}/columns/`)).status,
      download: (await api(key, "GET", `/projects/${projectId}/download/?export_type=JSONL`)).status,
    };
    const publish = await api(key, "POST", `/projects/${projectId}/schema/`, { schema: sample.schema, expected_version: current });
    if (publish.status === 201) expect(publish.body, key).toEqual({ version: current + 1 });
    // a role that is refused stores nothing
    else expect(await activeVersion(), key).toBe(current);
    Object.assign(answers[key], {
      publish: publish.status,
      task: (await api(key, "GET", `/task/${tasks["s-back"]}/`)).status,
    });
  }
  test.info().annotations.push({ type: "matrix", description: JSON.stringify(answers) });
  // Each status exactly, so that a crash or a wrong address cannot pass for a refusal. The project has annotations: a
  // form that loses nothing (here, the same one) is still published as the next version (M1-13 holds what is refused).
  const row = (schema, history, presets, preview, columns, download, publish, task) =>
    ({ schema, history, presets, preview, columns, download, publish, task });
  expect(answers).toEqual({
    annotator: row(200, false, 403, 403, 403, 403, 403, 200),
    reviewer: row(200, false, 403, 403, 403, 403, 403, 200),
    manager: row(200, true, 200, 200, 404, 403, 201, 200),
    owner_plain: row(200, true, 200, 200, 200, 200, 201, 200),
    admin: row(200, true, 200, 200, 403, 200, 201, 200),
    // the presets and a preview of their own draft are theirs to use; nothing of this project is
    neighbour_owner: row(404, false, 200, 200, 404, 404, 404, 404),
    nolang: row(404, false, 403, 403, 403, 404, 404, 404),
  });
  expect(await activeVersion()).toBe(first + 3);
  // a version that is no longer the active one is not written over
  const stale = await api("owner", "POST", `/projects/${projectId}/schema/`, { schema: sample.schema, expected_version: first });
  expect([stale.status, stale.body.current_version]).toEqual([409, first + 3]);
  const foreign = await api("neighbour_owner", "POST", "/projects/schema/preview/", {
    schema: sample.schema,
    dataset_instance_id: datasetId,
  });
  expect(foreign.status, JSON.stringify(foreign.body)).toBe(404);
  expect(JSON.stringify(foreign.body)).not.toContain("kothaono");
});

test("M1-12: the other organisation's owner sees nothing of this project in the screens", async ({ as }) => {
  const tasks = await taskIds(projectId, rows);
  // what the owner is shown at each address, so that its absence for the neighbour means something
  const routes = {
    [`/projects/${projectId}`]: "Gate two annotators",
    [`/projects/${projectId}/projectsetting`]: null,
    [`/projects/${projectId}/task/${tasks["s-back"]}`]: "Frank Vadia",
    [`/datasets/${datasetId}`]: "Gate people records",
    [`/datasets/${datasetId}/import-from-hub`]: null,
  };
  const at = async (page, route) => {
    await page.goto("/#/projects");
    await page.goto(`/#${route}`);
  };
  const owner = await as("owner");
  for (const [route, secret] of Object.entries(routes)) {
    if (!secret) continue;
    await at(owner, route);
    await expect(owner.locator("body"), route).toContainText(secret, { timeout: 30000 });
  }
  const neighbour = await as("neighbour_owner");
  for (const route of Object.keys(routes)) {
    await at(neighbour, route);
    await neighbour.waitForTimeout(3000);
    const shown = await neighbour.locator("body").innerText();
    expect(shown.length, `${route} drew a page`).toBeGreaterThan(0);
    for (const secret of ["Gate two annotators", "Gate people records", "Frank Vadia", "kothaono"])
      expect(shown, `${route} shows ${secret}`).not.toContain(secret);
  }
});

test("M1-13: the form may change before the first pull; after annotations only what keeps every answer", async ({ as }) => {
  const owner = await as("owner");
  const id = await newProject(owner, "Gate form change", {});
  await addMember(owner, id, "Annotators", "annotator");
  await publish(owner, id);
  const { body } = await api("owner", "GET", `/projects/${id}/schema/`);
  const changed = (title) => ({
    schema: {
      ...body.active.schema,
      questions: body.active.schema.questions.map((q) => (q.name === "meaning" ? { ...q, title } : q)),
    },
  });
  const send = (schema, expected_version) =>
    api("owner", "POST", `/projects/${id}/schema/`, { ...schema, expected_version });
  const before = await send(changed("Changed before"), 1);
  expect([before.status, before.body]).toEqual([201, { version: 2 }]);

  const annotator = await as("annotator");
  await pull(annotator, id);
  const tasks = await taskIds(id, rows);
  const task = `/#/projects/${id}/task/${tasks["s-plain"]}`;
  await annotator.goto(task);
  await s.ready(annotator, "kothaono");
  await expect(s.screen(annotator)).toContainText("Changed before");
  await s.pick(annotator, "Keep");
  await s.pick(annotator, "3");
  expect((await s.update(annotator)).status).toBe(200);
  const answered = async () => (await storedRows(tasks["s-plain"])).map((row) => [row.annotation_status, row.result]);
  const kept = await answered();
  expect(kept.map(([status]) => status)).toEqual(["labeled"]);

  // a new title loses nothing: published, and the answer is as it was
  const allowed = await send(changed("Changed after"), 2);
  expect([allowed.status, allowed.body]).toEqual([201, { version: 3 }]);
  // taking a column away would lose what the tasks hold: refused, by name, and nothing is stored
  const { schema } = changed("Changed after");
  const refused = await send({ schema: { ...schema, fields: schema.fields.filter((f) => f.name !== "source") } }, 3);
  expect(refused.status, JSON.stringify(refused.body)).toBe(409);
  expect(refused.body.message).toBe("Some of these changes cannot be made now that there are annotations.");
  expect(refused.body.changes.map((c) => [c.kind, c.path, c.allowed])).toEqual([["field_removed", "fields.source", false]]);
  expect((await api("owner", "GET", `/projects/${id}/schema/`)).body.active.version).toBe(3);
  expect(await answered()).toEqual(kept);

  // the annotator's screen: the new title, the old answers
  await annotator.goto("/#/projects");
  await annotator.goto(task);
  await s.ready(annotator, "kothaono");
  await expect(s.screen(annotator)).toContainText("Changed after");
  await expect(s.option(annotator, "Keep").locator("input")).toBeChecked();
  await expect(s.option(annotator, "3").locator("input")).toBeChecked();
});
