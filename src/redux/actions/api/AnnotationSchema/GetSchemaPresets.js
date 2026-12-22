/**
 * Ready-made form schemas (GET /projects/schema/presets/): [{id, title, description, schema}]
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

export default class GetSchemaPresetsAPI extends API {
  constructor(timeout = 2000) {
    super("GET", timeout, false);
    this.type = constants.GET_SCHEMA_PRESETS;
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}schema/presets/`;
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.presets = res;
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
    return this.presets;
  }
}
