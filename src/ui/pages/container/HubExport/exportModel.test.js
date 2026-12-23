import { builtOf, jobOf, licensingOf, publicationOf, pushedOf } from "./__fixtures__/exports";
import { creditsOf, isWorking, offeredOf, placeOf, repoNameProblem, standingOf, warningsOf } from "./exportModel";

const NOW = new Date("2026-12-30T00:00:00Z").getTime();

it.each(["kokborok-reviews", "a", "Set_2.v1"])("takes the repository name %s", (name) => {
  expect(repoNameProblem(name)).toBe("");
});

it.each(["", "-a", "a-", ".a", "a..b", "a--b", "a.git", "a b", "a/b", "বাংলা", "a".repeat(97)])(
  "refuses the repository name %p, as the server does",
  (name) => {
    expect(repoNameProblem(name)).not.toBe("");
  }
);

it.each([
  ["queued", jobOf(), "Waiting"],
  ["building", jobOf({ state: "building" }), "Building"],
  ["failed", jobOf({ state: "failed" }), "Failed"],
  ["built, files kept", builtOf({ files_until: "2027-01-05T00:00:00Z" }), "Ready to review"],
  ["built, files gone", builtOf({ files_until: "2026-12-29T00:00:00Z" }), "Files expired"],
  ["pushing", jobOf({ state: "pushing" }), "Sending"],
  ["pushed", jobOf({ state: "pushed" }), "Sent"],
  ["a state this screen does not know", jobOf({ state: "archived" }), "archived"],
])("says where a job stands: %s", (_name, job, word) => {
  expect(standingOf(job, NOW).word).toBe(word);
});

it("names the places of the form's words in words", () => {
  expect(placeOf("title")).toBe("Form title");
  expect(placeOf("instructions")).toBe("Instructions");
  expect(placeOf("fields.text.description")).toBe("Field “text”: description");
  expect(placeOf("questions.keep.title")).toBe("Question “keep”: title");
  expect(placeOf("questions.keep.options.no.label")).toBe("Question “keep”: option “no”, label");
  expect(placeOf("questions.tone.labels.sad.description")).toBe("Question “tone”: label “sad”, description");
  expect(placeOf("questions.score.scale_labels.5")).toBe("Question “score”: scale label 5");
  expect(placeOf("something.new")).toBe("something.new");
});

it("does not repeat in the warnings what is said as out of date", () => {
  const job = builtOf({ stale: ["Build it again."] });
  job.report.warnings = ["Codes and credits together.", "Build it again."];
  expect(warningsOf(job)).toEqual(["Codes and credits together."]);
});

it("reads one credit from each line that has text", () => {
  expect(creditsOf("  Asha Debbarma \n\n Mina Reang\r\n")).toEqual(["Asha Debbarma", "Mina Reang"]);
});

it("keeps the fixtures to the licences the server has", () => {
  expect(licensingOf().choices).toHaveLength(4);
});

it.each([
  ["a publication waiting", pushedOf({ publications: [publicationOf()] }), "Publishing"],
  ["gated", pushedOf({ repository_visibility: "gated" }), "Gated"],
  ["public", pushedOf({ repository_visibility: "public" }), "Public"],
  ["not known", pushedOf({ repository_visibility: "unknown" }), "May be public"],
])("says where a sent job stands: %s", (_name, job, word) => {
  expect(standingOf(job, NOW).word).toBe(word);
});

it("is still being worked on while a publication waits", () => {
  expect(isWorking(jobOf({ state: "pushing" }))).toBe(true);
  expect(isWorking(pushedOf())).toBe(false);
  expect(isWorking(pushedOf({ publications: [publicationOf()] }))).toBe(true);
  expect(isWorking(pushedOf({ publications: [publicationOf({ state: "failed" })] }))).toBe(false);
});

it.each([
  ["private", ["gated", "public"]],
  ["unknown", ["gated", "public"]],
  ["gated", ["public"]],
  ["public", []],
])("offers for a repository that is %s: %j", (visibility, offered) => {
  expect(offeredOf(pushedOf({ repository_visibility: visibility }))).toEqual(offered);
});
