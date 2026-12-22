// A text box that holds several entries keeps all of them when the screen saves. A box the config fills from the task
// (`value`) is the exception: Label Studio adds that value again when it reopens a row, and it must not be saved.
const { test, expect } = require("@playwright/test");
const {
  openScreen,
  button,
  tick,
  hideTab,
  choices,
  textarea,
  annotationOf,
  SEVERAL,
  TRANSLATION,
} = require("./support/annotationScreen");

const saved = () => [textarea("notes_list", "t1", ["first entry", "second entry"]), choices("issues", "i1", ["Other"])];
const chain = () => [
  annotationOf(21, { completed_by: 2, result: saved() }),
  annotationOf(22, { completed_by: 1, annotation_type: 2, annotation_status: "draft", parent_annotation: 21, result: saved() }),
  annotationOf(23, { completed_by: 1, annotation_type: 3, annotation_status: "draft", parent_annotation: 22, result: saved() }),
];

const entries = (write) => write.result.find((r) => r.from_name === "notes_list").value.text;

for (const [name, setup] of Object.entries({
  annotator: { screen: "task", role: 1, stage: 1, rows: () => [annotationOf(21, { completed_by: 1, annotation_status: "draft", result: saved() })] },
  reviewer: { screen: "review", role: 2, stage: 2, rows: () => chain().slice(0, 2) },
  "super checker": { screen: "SuperChecker", role: 3, stage: 3, rows: chain },
})) {
  test(`${name}: auto-save and Draft send every entry of a box`, async ({ page }) => {
    const { screen, role, stage, rows } = setup;
    const { writes } = await openScreen(page, { screen, role, stage, rows: rows(), config: SEVERAL });
    await expect(page.getByText("second entry").first()).toBeVisible();
    await hideTab(page);
    await expect.poll(() => writes().length).toBe(1);
    expect(entries(writes()[0])).toEqual(["first entry", "second entry"]);
    await tick(page, "Other");
    await button(page, "Draft").click();
    await expect.poll(() => writes().length).toBe(2);
    expect(entries(writes()[1])).toEqual(["first entry", "second entry"]);
  });
}

test("OCR: a region's text box keeps every entry", async ({ page }) => {
  const region = (from_name, type, value) => ({
    id: "r1",
    from_name,
    to_name: "image_url",
    type,
    origin: "manual",
    image_rotation: 0,
    original_width: 200,
    original_height: 100,
    value: { x: 10, y: 10, width: 50, height: 30, rotation: 0, ...value },
  });
  const result = [
    region("annotation_bboxes", "rectangle", {}),
    region("annotation_labels", "labels", { labels: ["paragraph"] }),
    region("ocr_transcribed_json", "textarea", { text: ["first entry", "second entry"] }),
  ];
  await page.route("https://img.test/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="100"/>',
    })
  );
  const { writes } = await openScreen(page, {
    type: "OCRTranscriptionEditing",
    rows: [annotationOf(21, { completed_by: 1, annotation_status: "draft", result })],
    fixtures: { "POST /data/dataitems/get_data_items": { results: [{}] } },
  });
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0].result.find((r) => r.type === "textarea").value.text).toEqual(["first entry", "second entry"]);
});

test("a box filled from the task, reopened, sends the saved entry and not the fill again", async ({ page }) => {
  const result = [textarea("output_text", "t1", ["my translation"], "input_text")];
  const { writes, rows } = await openScreen(page, {
    type: "TranslationEditing",
    config: TRANSLATION,
    rows: [annotationOf(21, { completed_by: 1, annotation_status: "draft", result })],
  });
  await button(page, "Draft").click();
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0].result[0].value.text).toEqual(["my translation"]);
  expect(rows[0].result[0].value.text).toEqual(["my translation"]);
});

// A short silent WAV.
function silence() {
  const samples = 8000;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + samples * 2, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(samples * 2, 40);
  return wav;
}

test("audio: a segment's text box keeps every entry", async ({ page }) => {
  const config = `<View>
  <Labels name="labels" toName="audio_url"><Label value="Speaker 0"/></Labels>
  <AudioPlus name="audio_url" value="$audio_url"/>
  <TextArea name="transcribed_json" transcription="true" toName="audio_url" rows="2" editable="false" maxSubmissions="1" perRegion="true" required="true"/>
</View>`;
  const segment = (from_name, type, value) => ({
    id: "s1",
    from_name,
    to_name: "audio_url",
    type,
    origin: "manual",
    value: { start: 0.1, end: 0.5, ...value },
  });
  const result = [
    segment("labels", "labels", { labels: ["Speaker 0"] }),
    segment("transcribed_json", "textarea", { text: ["first entry", "second entry"] }),
  ];
  await page.route("https://audio.test/**", (route) =>
    route.fulfill({
      status: 200,
      contentType: "audio/wav",
      headers: { "access-control-allow-origin": "*" },
      body: silence(),
    })
  );
  const { writes } = await openScreen(page, {
    type: "AudioTranscriptionEditing",
    config,
    data: { audio_url: "https://audio.test/a.wav" },
    rows: [annotationOf(21, { completed_by: 1, annotation_status: "draft", result })],
  });
  await hideTab(page);
  await expect.poll(() => writes().length).toBe(1);
  expect(writes()[0].result.find((r) => r.type === "textarea").value.text).toEqual(["first entry", "second entry"]);
});
