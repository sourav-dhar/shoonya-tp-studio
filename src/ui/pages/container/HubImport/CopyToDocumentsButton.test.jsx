import React from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImportFromHubButton from "./ImportFromHubButton";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";

// The card's second button: a dataset of another type is copied into a DocumentRecord dataset (backend P1-3).

let http;
beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(() => {
  http.restore();
  localStorage.clear();
});

const COPY = "POST /data/instances/7/copy_to_document_records/";
const open = ({ role = 5, dataset_type = "SentenceText", copy } = {}) => {
  http = mockHttp({
    "GET /data/instances/7": { body: { instance_id: 7, instance_name: "Old sentences", dataset_type } },
    [COPY]: copy || { status: 201, body: { message: "Copying SentenceText data.", instance_id: 31 } },
  });
  return renderWithProviders(<ImportFromHubButton datasetId="7" />, { role });
};

const button = () => screen.queryByRole("button", { name: "Copy into a document dataset" });
const openDialog = async () => {
  await userEvent.click(await screen.findByRole("button", { name: "Copy into a document dataset" }));
  return screen.getByRole("textbox", { name: /Name of the new dataset/ });
};
const posts = () => http.calls.filter((call) => call.method === "POST");

it.each([5, 6])("role %i gets it for another type, with a name already filled in", async (role) => {
  open({ role });
  expect(await openDialog()).toHaveValue("Old sentences (documents)");
  expect(screen.queryByRole("button", { name: "Import from Hugging Face" })).toBeNull();
});

it("is not offered for a DocumentRecord dataset", async () => {
  open({ dataset_type: "DocumentRecord" });
  expect(await screen.findByRole("button", { name: "Import from Hugging Face" })).toBeInTheDocument();
  expect(button()).toBeNull();
});

it.each([1, 4])("role %i does not get it", (role) => {
  open({ role });
  expect(button()).toBeNull();
});

it("copies under the name given, then leads to the new dataset", async () => {
  const { getLocation } = open();
  const name = await openDialog();
  await userEvent.clear(name);
  await userEvent.type(name, "  Sentences for questions ");
  await userEvent.click(screen.getByRole("button", { name: "Copy" }));
  expect(await screen.findByText("Copying SentenceText data.")).toBeInTheDocument();
  expect(posts().map((call) => call.body)).toEqual([{ instance_name: "Sentences for questions" }]);
  await userEvent.click(screen.getByRole("link", { name: "Open the new dataset" }));
  expect(getLocation().pathname).toBe("/datasets/31");
});

it("asks for a name before it sends anything", async () => {
  open();
  await userEvent.clear(await openDialog());
  await userEvent.click(screen.getByRole("button", { name: "Copy" }));
  expect(screen.getByText("Give the new dataset a name of 1 to 200 characters.")).toBeInTheDocument();
  expect(posts()).toHaveLength(0);
});

it.each([
  [400, { message: "This dataset has no items to copy." }, "This dataset has no items to copy."],
  [403, { message: "You do not have enough permissions." }, "You do not have enough permissions."],
])("shows the refusal of status %s and keeps the name", async (status, body, text) => {
  open({ copy: { status, body } });
  const name = await openDialog();
  await userEvent.click(screen.getByRole("button", { name: "Copy" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(name).toHaveValue("Old sentences (documents)");
});

it("closes and gives the focus back to the button", async () => {
  open();
  await openDialog();
  await userEvent.click(screen.getByRole("button", { name: "Close" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(button()).toHaveFocus();
});
