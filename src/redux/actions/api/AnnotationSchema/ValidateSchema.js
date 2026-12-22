/**
 * Ask the server for the problems of a draft schema (POST /projects/schema/preview/; nothing is stored).
 *
 * A schema with problems is answered with a 400, and APITransport drops the body of a refusal. So call this one with
 * fetch (as AdvancedOperation does) and hand the status and the JSON to `readResult`.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

export default class ValidateSchemaAPI extends API {
  /** `record` says which data the live preview shows: `dataset_instance_id` or `sample_fields` (card P2-2a). */
  constructor(schema, record = {}, timeout = 2000) {
    super("POST", timeout, false);
    this.schema = schema;
    this.record = record;
    this.type = constants.VALIDATE_SCHEMA;
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}schema/preview/`;
  }

  /** `{valid, problems: [{path, code, message}], more, message}`. Only an empty list of problems is valid. */
  static readResult(status, data) {
    const listed = Array.isArray(data?.problems);
    const problems = listed ? data.problems : [];
    if (status === 200 && listed && !problems.length) return { valid: true, problems, more: 0, message: "" };
    return {
      valid: false,
      problems,
      more: data?.more || 0,
      message: data?.message || data?.detail || "The questions could not be checked.",
    };
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.problems = res.problems;
    }
  }

  apiEndPoint() {
    return this.endpoint;
  }

  getBody() {
    return { schema: this.schema, ...this.record };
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

  getPayload() {
    return this.problems;
  }
}
