/**
 * Get Project Domains API
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from '../../../constants';

export default class GetProjectDomainsAPI extends API {
  /** `includeHidden` also asks for the types the list leaves out (CustomAnnotation, card P2-2b). */
  constructor(timeout = 2000, { includeHidden = false } = {}) {
    super("GET", timeout, false);
    this.type = constants.GET_PROJECT_DOMAINS
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}types/${includeHidden ? "?include_hidden=1" : ""}`;
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.domains = res;
    }
  }

  apiEndPoint() {
    return this.endpoint;
  }

  getBody() { }

  getHeaders() {
    this.headers = {
      headers: {
        "Content-Type": "application/json",
        "Authorization": `JWT ${localStorage.getItem('shoonya_access_token')}`
      },
    };
    return this.headers;
  }

  getPayload() {
    return this.domains;
  }
}