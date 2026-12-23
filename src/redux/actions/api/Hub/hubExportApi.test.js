import {
  AcknowledgeScrubAPI,
  AddExclusionAPI,
  CreateExportAPI,
  GetExportAPI,
  GetExportOptionsAPI,
  ListExclusionsAPI,
  ListExportsAPI,
  PrivateCopyAPI,
  PublishExportAPI,
  PushExportAPI,
  RemoveExclusionAPI,
} from "./HubExportAPI";

// Contract: backend hub/export_views.py (card P5-1b).

beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(() => localStorage.clear());

const headers = { "Content-Type": "application/json", Authorization: "JWT tok" };

it.each([
  ["the options of a project", new GetExportOptionsAPI(9, false), "GET", /\/hub\/exports\/options\/\?project_id=9$/],
  ["the options with community texts", new GetExportOptionsAPI(9, true), "GET", /\/hub\/exports\/options\/\?project_id=9&community_texts=true$/],
  ["a project's exports", new ListExportsAPI(9, 2), "GET", /\/hub\/exports\/\?project_id=9&records=10&page=2$/],
  ["one export", new GetExportAPI(5), "GET", /\/hub\/exports\/5\/$/],
  ["one export, saying its scrub report was seen", new AcknowledgeScrubAPI(5), "GET", /\/hub\/exports\/5\/\?acknowledge_scrub=1$/],
  ["the private copy", new PrivateCopyAPI(5), "GET", /\/hub\/exports\/5\/private_copy\/$/],
  ["the exclusion list", new ListExclusionsAPI(3), "GET", /\/hub\/exclusions\/\?records=200&page=3$/],
  ["a removal from the list", new RemoveExclusionAPI(3), "DELETE", /\/hub\/exclusions\/3\/$/],
])("asks for %s", (_name, api, method, endpoint) => {
  expect(api.method).toBe(method);
  expect(api.apiEndPoint()).toMatch(endpoint);
  expect(api.getHeaders().headers).toEqual(headers);
});

it("asks for an export and an exclusion with the body it was given", () => {
  const made = new CreateExportAPI({ project_id: 9 });
  expect([made.method, made.getBody()]).toEqual(["POST", { project_id: 9 }]);
  expect(made.apiEndPoint()).toMatch(/\/hub\/exports\/$/);
  const added = new AddExclusionAPI({ user_id: 21, reason: "said no" });
  expect([added.method, added.getBody()]).toEqual(["POST", { user_id: 21, reason: "said no" }]);
  expect(added.apiEndPoint()).toMatch(/\/hub\/exclusions\/$/);
});

it("asks for a push with no values and for a publication with the body it was given", () => {
  const push = new PushExportAPI(5);
  expect([push.method, push.getBody()]).toEqual(["POST", {}]);
  expect(push.apiEndPoint()).toMatch(/\/hub\/exports\/5\/push\/$/);
  const publish = new PublishExportAPI(5, { visibility: "gated" });
  expect([publish.method, publish.getBody()]).toEqual(["POST", { visibility: "gated" }]);
  expect(publish.apiEndPoint()).toMatch(/\/hub\/exports\/5\/publish\/$/);
});

it("keeps an id from an answer inside its own path segment", () => {
  expect(new GetExportAPI("1/../../users").apiEndPoint()).toMatch(/\/hub\/exports\/1%2F..%2F..%2Fusers\/$/);
  expect(new RemoveExclusionAPI("1?x").apiEndPoint()).toMatch(/\/hub\/exclusions\/1%3Fx\/$/);
});
