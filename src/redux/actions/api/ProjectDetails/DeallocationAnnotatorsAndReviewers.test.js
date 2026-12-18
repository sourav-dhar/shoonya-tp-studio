import { DeallocateTaskById } from "./DeallocationAnnotatorsAndReviewers";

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

  it("sends only whole numbers: spaces are trimmed, stray commas and words are dropped", () => {
    expect(new DeallocateTaskById(1, " 4 , 5,,x, 6.5 ,7", "annotation").getBody().task_ids).toEqual([4, 5, 6, 7]);
    expect(new DeallocateTaskById(1, "", "annotation").getBody().task_ids).toEqual([]);
    expect(new DeallocateTaskById(1, 9, "annotation").getBody().task_ids).toEqual([9]);
  });

  it("sends the access token and JSON", () => {
    localStorage.setItem("shoonya_access_token", "tok");
    const headers = new DeallocateTaskById(1, "1", "annotation").getHeaders();
    expect(headers.Authorization).toBe("JWT tok");
    expect(headers["Content-Type"]).toBe("application/json");
    localStorage.clear();
  });
});
