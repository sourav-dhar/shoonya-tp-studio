import API from "../../../api";
import ENDPOINTS from "../../../../config/apiendpoint";
import constants from "../../../constants";

/**
 * The task ids typed on the Advanced Operation screen: whole numbers separated by commas. Every token must be plain
 * ASCII digits; one that is not ("6.5", "1e3", "0x1F", "12 34", "-3", an empty piece) refuses the WHOLE input, because
 * the request goes to the project-manager path of the backend and a number read from half a token ("6.5" read as 6)
 * would deallocate a task nobody named. Returns { ids, error }; `error` is a message for the person, null when fine.
 */
export const parseTaskIds = (text) => {
  const raw = String(text ?? "").trim();
  if (raw === "") {
    return { ids: [], error: "Enter at least one task id." };
  }
  const ids = [];
  for (const piece of raw.split(",")) {
    const token = piece.trim();
    if (!/^\d+$/.test(token) || !Number.isSafeInteger(Number(token))) {
      return {
        ids: [],
        error: `Task ids must be whole numbers separated by commas. "${token}" is not a task id, nothing was sent.`,
      };
    }
    ids.push(Number(token));
  }
  return { ids, error: null };
};

export class DeallocateTaskById extends API {
  constructor(projectId, taskId, selectedUser, timeout = 2000) {
    super("POST", timeout, false);
    this.projectId = projectId;

    // The caller names no person: for a project owner or manager the backend deallocates the tasks of whoever holds
    // them, anybody else gives back their own. Input that is not a clean list of whole numbers is never sent (see
    // `parseTaskIds`): `this.error` holds the message and the screen shows it.
    const { ids, error } = parseTaskIds(taskId);
    this.error = error;
    this.payload = { task_ids: ids };
    const baseEndpoint = `${super.apiEndPointAuto()}/${ENDPOINTS.getProjects}${projectId}/`;

    const endpointMap = {
      annotation: 'unassign_tasks/',
      review: `unassign_review_tasks/`,
      superChecker: 'unassign_supercheck_tasks/',
    };
    
    const selectedUserEndpoint = endpointMap[selectedUser];
    
    if (selectedUserEndpoint) {
      this.endpoint = baseEndpoint + selectedUserEndpoint;
    } else {
      console.error('Invalid selectedUser:', selectedUser);
    }
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
      this.deallocateTaskById = res;
    }
  }
  apiEndPoint() {
    return this.endpoint;
  }
  getBody() {
    return this.payload;
  }
  getHeaders() {
    return {
      "Content-Type": "application/json",
      Authorization: `JWT ${localStorage.getItem("shoonya_access_token")}`,
    };
  }
  getPayload() {
    return this.deallocateTaskById;
  }
}

export default class DeallocationAnnotatorsAndReviewersAPI extends API {
  constructor(projectId,radiobutton,annotatorsUser,reviewerssUser,annotationStatus,reviewStatus,superCheckUser,SuperCheckStatus,projectObj, timeout = 2000) {
   super("POST", timeout, false);
    this.projectObj = projectObj;
    const queryString = radiobutton === "annotation" ? `unassign_tasks/?annotator_id=${annotatorsUser}&annotation_status=["${annotationStatus}"]` : radiobutton === "review"? `unassign_review_tasks/?reviewer_id=${reviewerssUser}&review_status=["${reviewStatus}"]`:`unassign_supercheck_tasks/?superchecker_id=${superCheckUser}&supercheck_status=["${SuperCheckStatus}"]`;
    this.endpoint = `${super.apiEndPointAuto()}${ENDPOINTS.getProjects}${projectId}/${queryString}`;
  }

  processResponse(res) {
    super.processResponse(res);
    if (res) {
        this.deallocationAnnotatorsAndReviewers= res;
    }
}

  apiEndPoint() {
    return this.endpoint;
  }
  getBody() {
   return this.projectObj;
 }

  getHeaders() {
    this.headers = {
      headers: {
       "Content-Type": "application/json", 
        "Authorization":`JWT ${localStorage.getItem('shoonya_access_token')}`
      },
    };
    return this.headers;
  }

  getPayload() {
    return this.deallocationAnnotatorsAndReviewers 
  }
}
