/**
 * The routes of an export to Hugging Face and of the exclusion list (backend `hub/export_views.py`, cards P5-1b and
 * P5-3b). Sent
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

/** The same export, saying that whoever asks has looked at its report of what was removed: publishing needs that. */
export class AcknowledgeScrubAPI extends HubExportAPI {
  constructor(id) {
    super("GET", `exports/${segment(id)}/?acknowledge_scrub=1`);
  }
}

/** Sends a built export into its private repository. */
export class PushExportAPI extends HubExportAPI {
  constructor(id) {
    super("POST", `exports/${segment(id)}/push/`, {});
  }
}

/** Makes the repository of a sent version gated or public. */
export class PublishExportAPI extends HubExportAPI {
  constructor(id, body) {
    super("POST", `exports/${segment(id)}/publish/`, body);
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
