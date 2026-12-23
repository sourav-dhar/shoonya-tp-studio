import axiosInstance from "./API_Instance/API_Instance";
import { patchAnnotation, patchReview, patchSuperChecker, postAnnotation, postReview } from "../redux/actions/api/LSFAPI/LSFAPI";
import { keptAdvice } from "./answerAdvice";

jest.mock("./API_Instance/API_Instance", () => ({
  __esModule: true,
  default: { patch: jest.fn(), post: jest.fn() },
}));

const advice = [{ question: "written", code: "wrong_script", message: "Write it: not the usual script." }];
const withAdvice = { status: 200, data: { advice } };
const now = new Date();

beforeEach(() => {
  sessionStorage.clear();
  axiosInstance.patch.mockReset().mockResolvedValue(withAdvice);
  axiosInstance.post.mockReset().mockResolvedValue({ ...withAdvice, status: 201 });
});

const saves = {
  patchAnnotation: (autoSave) => patchAnnotation(5, [], 22, now, 1, "labeled", "", autoSave),
  patchReview: (autoSave) => patchReview(5, 22, now, 1, "accepted", [], 21, "", autoSave),
  patchSuperChecker: (autoSave) => patchSuperChecker(5, 22, now, 1, "validated", [], 21, "", autoSave),
  postAnnotation: () => postAnnotation([], 5, 1, now, 1, "labeled", ""),
  postReview: () => postReview([], 5, 1, 21, now, 1, "accepted", "", ""),
};

it.each(Object.keys(saves))("keeps the advice of %s with its task, across a reload of the page", async (name) => {
  const heard = jest.fn();
  window.addEventListener("answer-advice", heard);
  await saves[name]();
  window.removeEventListener("answer-advice", heard);
  expect(keptAdvice()).toEqual({ task: 5, messages: [advice[0].message] });
  expect(heard).toHaveBeenCalledTimes(1);
});

it.each(["patchAnnotation", "patchReview", "patchSuperChecker"])("%s keeps none on an auto-save", async (name) => {
  await saves[name](true);
  expect(keptAdvice()).toBeNull();
});

it("forgets the advice of a task once it is saved with nothing to say", async () => {
  await saves.patchAnnotation();
  axiosInstance.patch.mockResolvedValue({ status: 200, data: { message: "Success" } });
  await saves.patchAnnotation();
  expect(keptAdvice()).toBeNull();
});

it("keeps the advice of one task while another is saved with nothing to say", async () => {
  await saves.patchAnnotation();
  axiosInstance.patch.mockResolvedValue({ status: 200, data: {} });
  await patchAnnotation(6, [], 23, now, 1, "labeled", "");
  expect(keptAdvice().task).toBe(5);
});

it.each([
  ["a refusal", { status: 400, data: { message: "no", advice } }],
  ["no body", { status: 200 }],
  ["advice that is not a list", { status: 200, data: { advice: "x" } }],
  ["entries without words", { status: 200, data: { advice: [null, {}, { message: 3 }] } }],
])("keeps nothing from %s", async (_, response) => {
  axiosInstance.patch.mockResolvedValue(response);
  await expect(saves.patchAnnotation()).resolves.toBe(response);
  expect(keptAdvice()).toBeNull();
});

it("does not change what a save gives its caller when the browser keeps nothing", async () => {
  const set = jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("quota");
  });
  await expect(saves.patchAnnotation()).resolves.toBe(withAdvice);
  await expect(saves.postReview()).resolves.toBeUndefined();
  set.mockRestore();
});

it("reads nothing from a store that holds something else", () => {
  sessionStorage.setItem("answerAdvice", "{not json");
  expect(keptAdvice()).toBeNull();
  sessionStorage.setItem("answerAdvice", '{"task":5}');
  expect(keptAdvice()).toBeNull();
});
