/**
 * The projects with custom questions that the person can see, to start a form from one of them.
 *
 * `GET /projects/projects_list/optimized/` answers 400 for the Admin role (the backend's view has no branch for it),
 * so `everyType` asks `GET /projects/` instead, which lists published projects of every type.
 */
import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

const CUSTOM_TYPE = "CustomAnnotation";

export default class GetCustomProjectsAPI extends API {
  constructor({ everyType = false } = {}, timeout = 2000) {
    super("GET", timeout, false);
    this.type = constants.GET_CUSTOM_PROJECTS;
    const route = everyType ? "" : `projects_list/optimized/?project_type=${CUSTOM_TYPE}`;
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${route}`;
  }

  /** `[{id, title, archived}]` of the custom ones, or null when the answer is not a list. */
  static readResult(data) {
    if (!Array.isArray(data)) return null;
    return data
      .filter((project) => project?.project_type === CUSTOM_TYPE)
      .map((project) => ({ id: project.id, title: String(project.title ?? ""), archived: Boolean(project.is_archived) }));
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.projects = res;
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
    return this.projects;
  }
}
