import CancelHubJobAPI from "./CancelHubJob";
import CreateHubJobAPI from "./CreateHubJob";
import GetHubJobAPI from "./GetHubJob";
import ListHubJobsAPI from "./ListHubJobs";
import CopyToDocumentRecordsAPI from "../Dataset/CopyToDocumentRecords";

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

it("lists a dataset's jobs, newest first", () => {
  const api = new ListHubJobsAPI("7&records=1");
  expect(api.method).toBe("GET");
  expect(api.apiEndPoint()).toMatch(/\/hub\/imports\/\?dataset_instance_id=7%26records%3D1&records=50$/);
  expect(api.getBody()).toBeUndefined();
});

it("copies a dataset into document records under a name", () => {
  const api = new CopyToDocumentRecordsAPI("7/../8", "A name");
  expect(api.method).toBe("POST");
  expect(api.apiEndPoint()).toMatch(/\/data\/instances\/7%2F..%2F8\/copy_to_document_records\/$/);
  expect(api.getBody()).toEqual({ instance_name: "A name" });
  expect(api.getHeaders().headers).toEqual(headers);
});
