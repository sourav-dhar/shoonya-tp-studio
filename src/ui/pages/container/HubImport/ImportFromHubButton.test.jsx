import React from "react";
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import ImportFromHubButton from "./ImportFromHubButton";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";

let http;
beforeEach(() => localStorage.setItem("shoonya_access_token", "tok"));
afterEach(() => {
  http.restore();
  localStorage.clear();
});

const open = (role, dataset_type = "DocumentRecord") => {
  http = mockHttp({ "GET /data/instances/7": { body: { instance_id: 7, dataset_type } } });
  return renderWithProviders(<ImportFromHubButton datasetId="7" />, { role });
};

const button = () => screen.queryByRole("button", { name: "Import from Hugging Face" });

describe("the button shows only for DocumentRecord datasets and owner/Admin roles", () => {
  it.each([5, 6])("role %i of a DocumentRecord dataset gets it, and it opens the wizard", async (role) => {
    const { getLocation } = open(role);
    await userEvent.click(await screen.findByRole("button", { name: "Import from Hugging Face" }));
    expect(getLocation().pathname).toBe("/datasets/7/import-from-hub");
  });

  it.each([1, 2, 3, 4])("role %i does not, and nothing is asked", (role) => {
    open(role);
    expect(button()).toBeNull();
    expect(http.calls).toHaveLength(0);
  });

  it("a dataset of another type does not", async () => {
    open(5, "SentenceText");
    await waitFor(() => expect(http.calls).toHaveLength(1));
    // let the answer arrive
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(button()).toBeNull();
  });
});
