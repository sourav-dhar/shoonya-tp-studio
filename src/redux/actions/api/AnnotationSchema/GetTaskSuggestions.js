/**
 * The suggested answers of one task of a custom project (GET /task/<id>/suggestions/, backend card P8-1). Visible to
 * whoever sees the task; 404 for a project without custom questions.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";

export default class GetTaskSuggestionsAPI extends API {
  constructor(taskId, timeout = 2000) {
    super("GET", timeout, false);
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getTasks}${encodeURIComponent(taskId)}/suggestions/`;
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
