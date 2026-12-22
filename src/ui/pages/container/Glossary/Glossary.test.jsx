import React from "react";
import { screen } from "@testing-library/react";
import Glossary from "./Glossary";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { mockHttp } from "../../../../test-utils/http";

// The task screens mount this panel, hidden, as soon as a task is loaded.
const TASK = {
  id: 5,
  data: { input_text: "The river is very wide.", input_language: "English", output_language: "Kokborok" },
};

let http;
beforeEach(() => {
  http = mockHttp({}, { unmatched: "empty" });
});
afterEach(() => http.restore());

test("a task's source text is not sent anywhere, and the panel says the glossary is off", () => {
  renderWithProviders(<Glossary taskData={TASK} />);
  expect(http.calls).toEqual([]);
  expect(screen.getByRole("status")).toHaveTextContent("The glossary is turned off on this deployment");
  expect(screen.queryByRole("button", { name: "Add Glossary" })).toBeNull();
});

test("the panel stays off while any one of its calls is blocked", () => {
  jest.isolateModules(() => {
    const api = require("../../../../redux/actions/api/Glossary/GlossarySentence").default;
    jest.spyOn(api.prototype, "apiEndPoint").mockReturnValue("https://glossary.example.org/search");
    const Panel = require("./Glossary").default;
    const element = Panel({ taskData: TASK });
    // the search points elsewhere, votes and edits still at AI4Bharat: the notice, not the panel
    expect(element.props.role).toBe("status");
  });
  jest.restoreAllMocks();
});
