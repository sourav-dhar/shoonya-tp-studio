/**
 * The answers of a project with custom questions: GET /projects/<id>/download/?export_type=JSONL|CSV, one row per
 * finished task, with the counts in the X-Export-* headers. The answer is a file, streamed, so it is read with fetch
 * (container/Project/answerDownload.js), not with APITransport. `task_status` is not sent: the server decides what is
 * finished, and it ignores `delivery`, so there is no e-mail here.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";

export default class DownloadCustomProjectAPI extends API {
  constructor(projectId, exportType, timeout = 2000) {
    super("GET", timeout, false);
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${projectId}/download/?export_type=${exportType}`;
  }

  apiEndPoint() {
    return this.endpoint;
  }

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
