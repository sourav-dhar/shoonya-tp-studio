/**
 * What the three routes of an import job share (backend `hub/views.py`). Sent with fetch (`callApi`), not with
 * APITransport, which drops the body of a refusal; the message a person needs is in that body.
 */
import API from "../../../api";

export default class HubJobAPI extends API {
  constructor(method, path, timeout = 2000) {
    super(method, timeout, false);
    this.endpoint = `${super.apiEndPointAuto()}/hub/imports/${path}`;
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
