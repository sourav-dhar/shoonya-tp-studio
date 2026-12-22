// A custom form whose answers have keys, and its schema, for the specs of the "Guidelines and shortcuts" panel.
const { openCustom } = require("./customScreen");
const { annotationOf } = require("./lsfFixtures");

const HTML = '<img src=x onerror="window.__pwned=1"><script>window.__pwned=1</script>';

const SCHEMA = {
  format: 1,
  title: "Dialect validation",
  instructions:
    "Read the dialect text next to its standard Bengali version.\nWrite the dialect as it is spoken: সিলেটি বানান যেমন বলা হয়।\n" +
    HTML,
  fields: [{ name: "text", title: "Text", type: "text", source: "text", primary: true }],
  questions: [
    {
      name: "verdict",
      title: "Is this the claimed dialect?",
      description: "Judge the words, not the spelling.",
      type: "single_choice",
      options: [
        { code: "yes", label: "Yes", description: "It is the claimed dialect", hotkey: "y" },
        { code: "standard", label: "Standard Bengali", description: "It is not a dialect at all", hotkey: "s" },
        { code: "unsure", label: "Unsure" },
      ],
    },
    {
      name: "naturalness",
      title: "How natural does it sound?",
      type: "rating",
      min: 1,
      max: 5,
      scale_labels: { 1: "Unnatural", 5: "Natural" },
    },
    {
      name: "entities",
      title: "Mark the dialect words",
      type: "span_labels",
      labels: [{ code: "word", label: "Dialect word", description: "Only this dialect says it", hotkey: "d" }],
    },
  ],
};

// The shape the server's generator writes: labels shown, codes stored.
const FORM = `<View>
  <Text name="text" value="$text"/>
  <Choices name="q_verdict" toName="text" choice="single-radio">
    <Choice value="Yes" alias="yes" hotkey="y"/>
    <Choice value="Standard Bengali" alias="standard" hotkey="s"/>
    <Choice value="Unsure" alias="unsure"/>
  </Choices>
  <Labels name="q_entities" toName="text">
    <Label value="Dialect word" alias="word" hotkey="d"/>
  </Labels>
</View>`;

const row = (id, completed_by, annotation_type, annotation_status, parent_annotation) =>
  annotationOf(id, { completed_by, annotation_type, annotation_status, parent_annotation, result: [] });

const SCREENS = {
  annotator: { screen: "task", role: 1, stage: 1, rows: () => [row(21, 1, 1, "draft", null)] },
  reviewer: {
    screen: "review",
    role: 2,
    stage: 2,
    rows: () => [row(21, 2, 1, "labeled", null), row(22, 1, 2, "draft", 21)],
  },
  "super checker": {
    screen: "SuperChecker",
    role: 3,
    stage: 3,
    task: { revision_loop_count: { super_check_count: 0 } },
    rows: () => [row(21, 2, 1, "labeled", null), row(22, 3, 2, "accepted", 21), row(23, 1, 3, "draft", 22)],
  },
  "all tasks": { screen: "Alltask", role: 5, stage: 1, rows: () => [row(21, 1, 1, "draft", null)] },
};

/** Opens `name`'s screen of a custom project. `schema` is what GET /projects/1/schema answers. */
async function openGuided(page, name = "annotator", { schema = SCHEMA, fixtures = {}, ...more } = {}) {
  const { screen, role, stage, task, rows } = SCREENS[name];
  const asked = [];
  page.on("request", (request) => request.url().includes("/schema") && asked.push(new URL(request.url()).pathname));
  const custom = await openCustom(page, {
    xml: FORM,
    data: { text: "A line in the dialect." },
    screen,
    role,
    stage,
    task,
    rows: rows(),
    fixtures: { "GET /projects/1/schema": { active: { version: 1, schema } }, ...fixtures },
    ...more,
  });
  return { ...custom, asked };
}

const toggle = (page) => page.getByRole("button", { name: "Guidelines and shortcuts", exact: true });
const closeButton = (page) => page.getByRole("button", { name: "Close guidelines and shortcuts" });
// Label Studio draws a single choice as radios.
const answer = (page, label) => page.locator(".ant-radio-wrapper, .ant-checkbox-wrapper").filter({ hasText: label });

module.exports = { SCHEMA, FORM, HTML, SCREENS, openGuided, toggle, closeButton, answer };
