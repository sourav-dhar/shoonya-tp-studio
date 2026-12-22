import CancelHubJobAPI from "./CancelHubJob";
import CreateHubJobAPI from "./CreateHubJob";
import GetHubJobAPI from "./GetHubJob";

// Contract: backend hub/views.py (cards P4-1a and P4-2a).

beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(() => localStorage.clear());

const headers = { "Content-Type": "application/json", Authorization: "JWT tok" };

it("creates a job with the body it was given", () => {
  const body = { dataset_instance_id: 7, kind: "inspect", repo_id: "a/b" };
  const api = new CreateHubJobAPI(body);
  expect(api.method).toBe("POST");
  expect(api.apiEndPoint()).toMatch(/\/hub\/imports\/$/);
  expect(api.getBody()).toEqual(body);
  expect(api.getHeaders().headers).toEqual(headers);
});

it("reads a job", () => {
  const api = new GetHubJobAPI(11);
  expect(api.method).toBe("GET");
  expect(api.apiEndPoint()).toMatch(/\/hub\/imports\/11\/$/);
  expect(api.getBody()).toBeUndefined();
  expect(api.getHeaders().headers).toEqual(headers);
});

it("cancels a job", () => {
  const api = new CancelHubJobAPI(11);
  expect(api.method).toBe("POST");
  expect(api.apiEndPoint()).toMatch(/\/hub\/imports\/11\/cancel\/$/);
  expect(api.getBody()).toEqual({});
  expect(api.getHeaders().headers).toEqual(headers);
});

it("keeps an id from an answer inside its own path segment", () => {
  expect(new GetHubJobAPI("1/../../users").apiEndPoint()).toMatch(/\/hub\/imports\/1%2F..%2F..%2Fusers\/$/);
  expect(new CancelHubJobAPI("1?x").apiEndPoint()).toMatch(/\/hub\/imports\/1%3Fx\/cancel\/$/);
});
