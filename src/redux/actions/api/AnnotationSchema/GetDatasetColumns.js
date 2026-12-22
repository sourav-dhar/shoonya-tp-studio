/**
 * The columns of a DocumentRecord dataset (GET /data/instances/<id>/columns/): [{key, kinds, samples, present_in}]
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

export default class GetDatasetColumnsAPI extends API {
  constructor(datasetId, timeout = 2000) {
    super("GET", timeout, false);
    this.type = constants.GET_DATASET_COLUMNS;
    // the id comes from the address bar
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getDatasets}instances/${encodeURIComponent(datasetId)}/columns/`;
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.columns = res;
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
    return this.columns;
  }
}
