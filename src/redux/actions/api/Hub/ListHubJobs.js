/**
 * The import jobs of one dataset, newest first (GET /hub/imports/?dataset_instance_id=). The list leaves out what a
 * check or a preview found.
 */
import HubJobAPI from "./HubJobAPI";

export default class ListHubJobsAPI extends HubJobAPI {
  constructor(datasetId) {
    super("GET", `?dataset_instance_id=${encodeURIComponent(datasetId)}&records=50`);
  }
}
