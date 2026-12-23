/**
 * The tasks of a custom project whose annotators answered differently (GET /projects/<id>/schema/disagreements/,
 * card P8-4): task numbers and question names, no answers and no people. `after` is the server's cursor: the next
 * page starts after that task. Same people as the statistics; 30 requests a minute.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";

export default class GetSchemaDisagreementsAPI extends API {
  constructor(projectId, after = 0, timeout = 2000) {
    super("GET", timeout, false);
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${encodeURIComponent(
      projectId
    )}/schema/disagreements/?after=${encodeURIComponent(after)}`;
  }

  /** The page, or null when the answer does not hold one. */
  static readResult(data) {
    const usable =
      Array.isArray(data?.questions) &&
      Array.isArray(data.tasks) &&
      data.tasks.every((t) => Number.isInteger(t?.task_id) && Array.isArray(t.questions));
    return usable ? data : null;
  }

  apiEndPoint() {
    return this.endpoint;
  }

  getBody() {}

  getHeaders() {
    this.headers = {
      headers: {
        "Content-Type": "application/json",
        "Authorization": `JWT ${localStorage.getItem("shoonya_access_token")}`,
      },
    };
    return this.headers;
  }
}
