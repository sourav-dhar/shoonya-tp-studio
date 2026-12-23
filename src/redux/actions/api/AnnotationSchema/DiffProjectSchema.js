/**
 * What publishing a draft of a custom project's questions would change (POST /projects/<id>/schema/diff/). Nothing is
 * stored. The answer to a refusal is in its body, so it is sent with `callApi`, not APITransport.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

export default class DiffProjectSchemaAPI extends API {
  constructor(projectId, schema, expectedVersion, timeout = 2000) {
    super("POST", timeout, false);
    this.schema = schema;
    this.expectedVersion = expectedVersion;
    this.type = constants.DIFF_PROJECT_SCHEMA;
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${encodeURIComponent(projectId)}/schema/diff/`;
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.answer = res;
    }
  }

  apiEndPoint() {
    return this.endpoint;
  }

  getBody() {
    return { schema: this.schema, expected_version: this.expectedVersion };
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

  getPayload() {
    return this.answer;
  }
}
