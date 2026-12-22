/**
 * Ask for a job to stop (POST /hub/imports/<id>/cancel/).
 */
import HubJobAPI from "./HubJobAPI";

export default class CancelHubJobAPI extends HubJobAPI {
  constructor(id) {
    super("POST", `${encodeURIComponent(id)}/cancel/`);
  }

  getBody() {
    return {};
  }
}
