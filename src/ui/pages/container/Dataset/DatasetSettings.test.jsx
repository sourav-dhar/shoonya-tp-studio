import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";
import DatasetSettings from "./DatasetSettings";

const renderSettings = () =>
  renderWithProviders(<DatasetSettings />, {
    role: 5,
    route: "/datasets/5/datasetsetting",
    path: "/datasets/:datasetId/datasetsetting",
  });

let http;
beforeEach(() => {
  localStorage.setItem("shoonya_access_token", "t");
  // DeleteDataItems and DeduplicateDataItems read these two lists from localStorage on every render and fail on null.
  localStorage.setItem("DataitemsList", "[]");
  localStorage.setItem("Dataitem", "{}");
  http = mockHttp({
    "GET /data/instances/accepted_filetypes/": { body: ["csv", "json"] },
    // the settings read the dataset's type to decide whether to offer the import from Hugging Face
    "GET /data/instances/5": { body: { instance_id: 5, dataset_type: "SentenceText" } },
  });
});
afterEach(() => {
  http.restore();
  localStorage.clear();
});

test("Upload Data opens the upload dialog and Close closes it", async () => {
  renderSettings();
  await userEvent.click(screen.getByRole("button", { name: "Upload Data" }));
  expect(await screen.findByRole("heading", { name: "Upload Data" })).toBeInTheDocument();
  expect(http.calls.filter((c) => c.key === "GET /data/instances/accepted_filetypes/")).toHaveLength(1);
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("heading", { name: "Upload Data" })).not.toBeInTheDocument());
});

test("the Upload button stays disabled until a file is chosen", async () => {
  renderSettings();
  await userEvent.click(screen.getByRole("button", { name: "Upload Data" }));
  expect(await screen.findByRole("button", { name: "Upload" })).toBeDisabled();
});
