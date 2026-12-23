/**
 * Answer counts, agreement, reviewer changes and median time of a custom project (GET /projects/<id>/schema/stats/,
 * card P3-4b). Aggregates only. For those who may change the project (403 for its annotators), 404 for a project
 * without custom questions or one the person cannot see, 30 requests a minute, kept 5 minutes by the server.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";

export default class GetSchemaStatsAPI extends API {
  constructor(projectId, timeout = 2000) {
    super("GET", timeout, false);
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${encodeURIComponent(projectId)}/schema/stats/`;
  }

  /** The figures, or null when the answer does not hold them. */
  static readResult(data) {
    const usable = Array.isArray(data?.questions) && data.questions.every((q) => q?.name && q.agreement);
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
