/**
 * The routes of an export to Hugging Face and of the exclusion list (backend `hub/export_views.py`, card P5-1b). Sent
 * with fetch (`callApi`), as the import's: the message a person needs is in the body of a refusal.
 */
import API from "../../../api";

class HubExportAPI extends API {
  constructor(method, path, body) {
    super(method, 2000, false);
    this.endpoint = `${super.apiEndPointAuto()}/hub/${path}`;
    this.body = body;
  }

  apiEndPoint() {
    return this.endpoint;
  }

  getBody() {
    return this.body;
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

const segment = encodeURIComponent;

/** What the form needs before an export is asked for. */
export class GetExportOptionsAPI extends HubExportAPI {
  constructor(projectId, communityTexts) {
    super("GET", `exports/options/?project_id=${segment(projectId)}${communityTexts ? "&community_texts=true" : ""}`);
  }
}

/** A project's exports, newest first, ten to a page, without their reports. */
export class ListExportsAPI extends HubExportAPI {
  constructor(projectId, page = 1) {
    super("GET", `exports/?project_id=${segment(projectId)}&records=10&page=${segment(page)}`);
  }
}

export class GetExportAPI extends HubExportAPI {
  constructor(id) {
    super("GET", `exports/${segment(id)}/`);
  }
}

export class CreateExportAPI extends HubExportAPI {
  constructor(body) {
    super("POST", "exports/", body);
  }
}

/** Who wrote what, with names, as gzipped JSON lines: for the organisation's owner only. */
export class PrivateCopyAPI extends HubExportAPI {
  constructor(id) {
    super("GET", `exports/${segment(id)}/private_copy/`);
  }
}

export class ListExclusionsAPI extends HubExportAPI {
  constructor(page = 1) {
    super("GET", `exclusions/?records=200&page=${segment(page)}`);
  }
}

export class AddExclusionAPI extends HubExportAPI {
  constructor(body) {
    super("POST", "exclusions/", body);
  }
}

export class RemoveExclusionAPI extends HubExportAPI {
  constructor(id) {
    super("DELETE", `exclusions/${segment(id)}/`);
  }
}
