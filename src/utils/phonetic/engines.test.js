import { loadEngine } from "./engines";
import { SCRIPTS } from "./scripts";

afterEach(() => jest.restoreAllMocks());

it("loads each engine once", async () => {
  const load = jest.spyOn(SCRIPTS.bengali, "load");
  const [a, b] = await Promise.all([loadEngine("bengali"), loadEngine("bengali")]);
  expect(a).toBe(b);
  expect(load).toHaveBeenCalledTimes(1);
});

it("tries again after a chunk that did not arrive", async () => {
  jest.spyOn(SCRIPTS.devanagari, "load").mockRejectedValueOnce(new Error("offline"));
  await expect(loadEngine("devanagari")).rejects.toThrow("offline");
  await expect(loadEngine("devanagari")).resolves.toHaveProperty("candidates");
});
