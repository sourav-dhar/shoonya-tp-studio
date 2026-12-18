import { DeallocateTaskById, parseTaskIds } from "./DeallocationAnnotatorsAndReviewers";

// The Advanced Operation screen "deallocate by task ids": the request names tasks and nobody else. A project owner or
// manager then deallocates whoever holds them (backend wave 6); anybody else gives back their own tasks.
describe("DeallocateTaskById", () => {
  it("posts whole task ids to the unassign route of the chosen stage and names no person", () => {
    const routes = {
      annotation: "unassign_tasks/",
      review: "unassign_review_tasks/",
      superChecker: "unassign_supercheck_tasks/",
    };
    for (const [stage, route] of Object.entries(routes)) {
      const api = new DeallocateTaskById(7, "11,12", stage);
      expect(api.apiEndPoint()).toMatch(new RegExp(`/projects/7/${route}$`));
      expect(api.apiEndPoint()).not.toMatch(/annotator_id|reviewer_id|superchecker_id|_status/);
      expect(api.getBody()).toEqual({ task_ids: [11, 12] });
    }
  });

  it("accepts whole numbers separated by commas, with spaces around them", () => {
    expect(new DeallocateTaskById(1, " 4 , 5,6 ,7", "annotation").getBody().task_ids).toEqual([4, 5, 6, 7]);
    expect(new DeallocateTaskById(1, 9, "annotation").getBody().task_ids).toEqual([9]);
    expect(new DeallocateTaskById(1, "007", "annotation").getBody().task_ids).toEqual([7]);
    expect(new DeallocateTaskById(1, "4,5", "annotation").error).toBeNull();
  });

  // wave 7, M-6: parseInt read "6.5" as 6, "1e3" as 1, "0x1F" as 0 and "12 34" as 12 and sent them to the path of the
  // project manager, who deallocates whoever holds those tasks. A token that is not plain digits refuses the whole input.
  it("refuses the whole input when any token is not plain digits", () => {
    for (const text of ["6.5", "1e3", "0x1F", "12 34", "4,x,6", "4,6.5", "-3", "+5", "4,,5", "4,5,", ",4", "١٢", "１２", "4;5", "[4]", "NaN", "Infinity"]) {
      const api = new DeallocateTaskById(1, text, "annotation");
      expect(api.error).toEqual(expect.stringContaining("whole numbers"));
      expect(api.getBody().task_ids).toEqual([]);
    }
  });

  it("refuses nothing-at-all and numbers too large to be exact", () => {
    for (const text of ["", "   ", undefined, null, "9007199254740993"]) {
      expect(new DeallocateTaskById(1, text, "annotation").error).toBeTruthy();
      expect(new DeallocateTaskById(1, text, "annotation").getBody().task_ids).toEqual([]);
    }
  });

  it("parseTaskIds names the token that is wrong", () => {
    expect(parseTaskIds("4, 6.5").error).toContain('"6.5"');
    expect(parseTaskIds("4, 5")).toEqual({ ids: [4, 5], error: null });
  });

  it("sends the access token and JSON", () => {
    localStorage.setItem("shoonya_access_token", "tok");
    const headers = new DeallocateTaskById(1, "1", "annotation").getHeaders();
    expect(headers.Authorization).toBe("JWT tok");
    expect(headers["Content-Type"]).toBe("application/json");
    localStorage.clear();
  });
});
