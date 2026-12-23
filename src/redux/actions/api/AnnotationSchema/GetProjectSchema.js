/**
 * The questions of a custom project (GET /projects/<id>/schema/): {active: {version, schema}}. The server answers 404
 * for a project the person cannot see.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

export default class GetProjectSchemaAPI extends API {
  constructor(projectId, timeout = 2000) {
    super("GET", timeout, false);
    this.type = constants.GET_PROJECT_SCHEMA;
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${encodeURIComponent(projectId)}/schema/`;
  }

  /** The active schema, or null when the answer does not hold a form. */
  static readResult(data) {
    const schema = data?.active?.schema;
    return Array.isArray(schema?.fields) && Array.isArray(schema?.questions) ? schema : null;
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.schema = res;
    }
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

  getPayload() {
    return this.schema;
  }
}
