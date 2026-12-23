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

// Choosing a file sends nothing: the upload dialog must not say it has (K-p7-1-9).
test("a chosen file is named as not sent yet", async () => {
  renderSettings();
  await userEvent.click(screen.getByRole("button", { name: "Upload Data" }));
  const dialog = await screen.findByRole("presentation");
  expect(dialog).toHaveTextContent("Choose a file or drop it here");
  // the dialog is drawn outside the render container, and the box hides its input from the pointer
  const chooser = userEvent.setup({ pointerEventsCheck: 0 });
  // a file input has no role, and the library gives it no label to find it by
  // eslint-disable-next-line testing-library/no-node-access
  await chooser.upload(document.querySelector('input[type="file"]'), new File(["a,b"], "records.csv"));
  expect(dialog).toHaveTextContent("records.csv is chosen. Press Upload to send it.");
  expect(dialog).not.toHaveTextContent(/uploaded/i);
  expect(http.calls.filter((c) => c.method === "POST")).toEqual([]);
  expect(screen.getByRole("button", { name: "Upload" })).toBeEnabled();
});
