// Opens a Label Studio task screen (annotator, review, super checker, all tasks) over a mock that keeps what was
// saved, so a spec can say which annotation row was written and with what.
const { mockApi } = require("./mockApi");
const { projectOf, taskOf, annotationOf } = require("./lsfFixtures");

const DATA = {
  input_text: "The river is very wide.\nDavid saw it.",
  output_language: "Kokborok",
  machine_translation: "Twima bwkhakotor.",
  text: "Line one.\nLine two.",
  language: "Kokborok",
  image_url: "https://img.test/p.png",
  ocr_prediction_json: [],
};

// Cut down from the backend's label_studio_jsx_files: the same element names and attributes.
const TRANSLATION = `<View>
  <Text name="input_text" value="$input_text"/>
  <TextArea name="output_text" toName="input_text" value="$machine_translation" rows="5" transcription="true" showSubmitButton="true" maxSubmissions="1" editable="false" required="true"/>
</View>`;

const AUDITING = `<View>
  <Text name="text" value="$text"/>
  <TextArea name="corrected_text" toName="text" value="$text" rows="5" transcription="true" showSubmitButton="true" maxSubmissions="1" editable="false" required="true"/>
  <Choices name="issues" toName="text" choice="multiple" required="false">
    <Choice value="Wrong script"/>
    <Choice value="Other"/>
  </Choices>
  <Choices name="verdict" toName="text" choice="single-radio" required="true">
    <Choice value="Pass" selected="true"/>
    <Choice value="Needs fixing"/>
  </Choices>
</View>`;

// Nothing required and nothing preselected, so every answer can be removed.
const TICKS = `<View>
  <Text name="text" value="$text"/>
  <Choices name="issues" toName="text" choice="multiple">
    <Choice value="Wrong script"/>
    <Choice value="Other"/>
  </Choices>
</View>`;

// A box that takes several entries (no maxSubmissions).
const SEVERAL = `<View>
  <Text name="text" value="$text"/>
  <TextArea name="notes_list" toName="text" editable="true" rows="2"/>
  <Choices name="issues" toName="text" choice="multiple">
    <Choice value="Other"/>
  </Choices>
</View>`;

const choices = (from_name, id, picked) => ({
  id,
  from_name,
  to_name: "text",
  type: "choices",
  origin: "manual",
  value: { choices: picked },
});

const textarea = (from_name, id, text, to_name = "text") => ({
  id,
  from_name,
  to_name,
  type: "textarea",
  origin: "manual",
  value: { text },
});

// A saved TextAuditing answer: the issue was ticked first, so it is the first entry of the result.
const audited = () => [
  choices("issues", "i1", ["Other"]),
  choices("verdict", "v1", ["Needs fixing"]),
  textarea("corrected_text", "t1", ["old"]),
];

const userOf = (role) => ({
  id: 1,
  email: "test@example.com",
  first_name: "Test",
  last_name: "User",
  role,
  organization: { id: 1, title: "Test" },
});

/**
 * @param rows annotation rows of task 5; a PATCH changes the stored row, so a reload shows what was saved
 * @returns { writes(), writtenIds(), rows }
 */
async function openScreen(
  page,
  {
    screen = "task",
    type = "TextAuditing",
    config = AUDITING,
    rows,
    role = 1,
    stage = 1,
    task = {},
    data = {},
    predictions = [],
    fixtures: more = {},
    project: projectExtra = {},
    // what an earlier visit to a project's task list left in localStorage.projectData: false for none (a direct load)
    stored,
    // runs once the mock is set up and before the page is opened: a route added here is asked before the mock's
    routes,
  }
) {
  // The task above is a Kokborok one; phonetic typing follows the project's target language, so say it here too.
  const project = projectOf(type, {
    label_config: config,
    project_stage: stage,
    revision_loop_count: 3,
    tgt_language: "Kokborok",
    ...projectExtra,
  });
  const fixtures = {
    "GET /projects/1": project,
    "GET /task/5": taskOf({ ...DATA, ...data }, { revision_loop_count: {}, ...task }),
    "GET /task/5/annotations": () => rows,
    "GET /task/5/predictions": predictions,
    "GET /users/account/me/fetch": userOf(role),
    ...more,
  };
  for (const row of rows) {
    fixtures[`PATCH /annotation/${row.id}`] = (request) => {
      const { result, annotation_status } = request.postDataJSON();
      if (result) row.result = result;
      if (annotation_status) row.annotation_status = annotation_status;
      return row;
    };
  }
  const api = await mockApi(page, { fixtures });
  await page.addInitScript((stored) => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    localStorage.setItem("email_id", "test@example.com");
    if (stored) localStorage.setItem("projectData", JSON.stringify(stored));
  }, stored ?? project);
  await routes?.();
  await page.goto(`/#/projects/1/${screen}/5`);
  await page.locator(".lsf-main-view, .lsf-editor").first().waitFor({ timeout: 20000 });
  // Label Studio draws the controls, then fills them from the row: give it the second half too.
  await page.waitForTimeout(1500);

  const writes = () =>
    api.calls
      .filter((call) => call.method !== "GET" && new URL(call.url).pathname.startsWith("/annotation"))
      .map((call) => ({
        method: call.method,
        path: new URL(call.url).pathname,
        ...JSON.parse(call.body || "{}"),
      }));
  return { writes, writtenIds: () => writes().map((w) => `${w.method} ${w.path}`), rows };
}

// What a save says, by the name of each answer.
const answers = (write) => Object.fromEntries(write.result.map((r) => [r.from_name, r.value.text ?? r.value.choices]));

const button = (page, name) =>
  page.locator("button").filter({ hasText: new RegExp(`^\\s*${name}\\s*$`) }).first();

const tick = (page, label) => page.locator(".ant-checkbox-wrapper").filter({ hasText: label }).click();

// The auto-save of the annotation screens runs as soon as the tab is hidden.
const hideTab = (page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
  });

module.exports = {
  openScreen,
  answers,
  button,
  tick,
  hideTab,
  audited,
  choices,
  textarea,
  annotationOf,
  TRANSLATION,
  AUDITING,
  TICKS,
  SEVERAL,
};
