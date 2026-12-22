/**
 * Check a repository or preview its first rows (POST /hub/imports/). The body names the dataset, the kind and the
 * repository; the server refuses any key it does not know.
 */
import HubJobAPI from "./HubJobAPI";

export default class CreateHubJobAPI extends HubJobAPI {
  constructor(body) {
    super("POST", "");
    this.body = body;
  }

  getBody() {
    return this.body;
  }
}
