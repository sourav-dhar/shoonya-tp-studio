/**
 * One import job with what was found (GET /hub/imports/<id>/).
 */
import HubJobAPI from "./HubJobAPI";

export default class GetHubJobAPI extends HubJobAPI {
  constructor(id) {
    super("GET", `${encodeURIComponent(id)}/`);
  }
}
