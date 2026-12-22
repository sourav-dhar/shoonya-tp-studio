/**
 * Copy every item of a dataset into a new DocumentRecord dataset (POST /data/instances/<id>/copy_to_document_records/,
 * backend card P1-3). Sent with `callApi`, so that the message of a refusal is kept.
 */
import API from "../../../api";

export default class CopyToDocumentRecordsAPI extends API {
  constructor(datasetId, name, timeout = 2000) {
    super("POST", timeout, false);
    this.name = name;
    this.endpoint = `${super.apiEndPointAuto()}/data/instances/${encodeURIComponent(datasetId)}/copy_to_document_records/`;
  }

  apiEndPoint() {
    return this.endpoint;
  }

  getBody() {
    return { instance_name: this.name };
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
