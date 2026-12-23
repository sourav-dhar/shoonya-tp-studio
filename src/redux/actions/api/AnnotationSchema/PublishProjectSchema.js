/**
 * Publish a draft as the next version of a custom project's questions (POST /projects/<id>/schema/).
 * `expectedVersion` is the version the draft was made from: the server answers 409 when another one is in use. Sent
 * with `callApi`, which keeps the body of a refusal.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

export default class PublishProjectSchemaAPI extends API {
  constructor(projectId, schema, expectedVersion, timeout = 2000) {
    super("POST", timeout, false);
    this.schema = schema;
    this.expectedVersion = expectedVersion;
    this.type = constants.PUBLISH_PROJECT_SCHEMA;
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${encodeURIComponent(projectId)}/schema/`;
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
