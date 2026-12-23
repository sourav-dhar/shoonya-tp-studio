import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import React from "react";
import { keepAdvice, keptAdvice } from "../../../../utils/answerAdvice";
import AnswerAdvice from "./AnswerAdvice";

const save = (task, ...messages) =>
  keepAdvice(task, { status: 200, data: { advice: messages.map((message) => ({ message })) } });

beforeEach(() => sessionStorage.clear());

it("shows nothing until there is advice", () => {
  render(<AnswerAdvice />);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("shows the advice of a save, says the answer is saved, and names the task", () => {
  render(<AnswerAdvice />);
  act(() => save(5, "Write it: not the usual script.", "Write it: much shorter."));
  const alert = screen.getByRole("alert");
  expect(alert).toHaveTextContent("Task 5 is saved. Please check:");
  expect(alert).toHaveTextContent("Write it: not the usual script.");
  expect(alert).toHaveTextContent("Write it: much shorter.");
});

it("shows it again on the page that loads after the save", () => {
  save(5, "Write it: not the usual script.");
  render(
    <React.StrictMode>
      <AnswerAdvice />
    </React.StrictMode>
  );
  expect(screen.getByRole("alert")).toHaveTextContent("Write it: not the usual script.");
});

it("is gone once closed, and stays gone", async () => {
  save(5, "Write it: not the usual script.");
  const { unmount } = render(<AnswerAdvice />);
  await userEvent.click(screen.getByRole("button", { name: /close/i }));
  expect(keptAdvice()).toBeNull();
  unmount();
  render(<AnswerAdvice />);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("shows words from the server as text", () => {
  save(5, "<img src=x onerror=alert(1)>: odd");
  render(<AnswerAdvice />);
  expect(screen.getByRole("alert")).toHaveTextContent("<img src=x onerror=alert(1)>: odd");
  expect(screen.queryByRole("img", { hidden: true })).not.toBeInTheDocument();
});

it("leaves the page alone when a click lands elsewhere", async () => {
  save(5, "Write it: much shorter.");
  render(
    <>
      <AnswerAdvice />
      <p>elsewhere</p>
    </>
  );
  await userEvent.click(screen.getByText("elsewhere"));
  expect(screen.getByRole("alert")).toBeInTheDocument();
});
