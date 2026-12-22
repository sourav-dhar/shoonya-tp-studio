import axiosInstance from "../../../../utils/API_Instance/API_Instance";
import { patchReview, patchSuperChecker } from "./LSFAPI";

jest.mock("../../../../utils/API_Instance/API_Instance", () => ({
  __esModule: true,
  default: { patch: jest.fn() },
}));

const answers = [{ id: "a", value: { text: ["kept"] } }];
const sent = () => axiosInstance.patch.mock.calls[0][1];

beforeEach(() => axiosInstance.patch.mockReset());

describe.each([
  ["patchReview", patchReview, "review_notes"],
  ["patchSuperChecker", patchSuperChecker, "supercheck_notes"],
])("%s", (_, patch, notes) => {
  const call = (status, result, autoSave) =>
    patch("5", 22, new Date(), 1, status, result, undefined, "the notes", autoSave);

  it("gives the caller the response", async () => {
    axiosInstance.patch.mockResolvedValue({ status: 200 });
    await expect(call("draft", answers)).resolves.toEqual({ status: 200 });
  });

  it("gives the caller the error", async () => {
    const error = new Error("Request failed with status code 500");
    axiosInstance.patch.mockRejectedValue(error);
    await expect(call("draft", answers)).resolves.toBe(error);
  });

  it("sends no answers on Skip, and the notes as notes", async () => {
    await call("skipped", null);
    expect(sent()).not.toHaveProperty("result");
    expect(sent()[notes]).toBe("the notes");
    expect(sent().annotation_status).toBe("skipped");
  });

  it("sends the answers when a skipped row is auto-saved", async () => {
    await call("skipped", answers, true);
    expect(sent()).toMatchObject({ result: answers, auto_save: true });
  });

  it.each(["draft", "accepted", "to_be_revised", "validated", "rejected"])("sends the answers of a %s row", async (status) => {
    await call(status, answers);
    expect(sent().result).toEqual(answers);
  });
});
