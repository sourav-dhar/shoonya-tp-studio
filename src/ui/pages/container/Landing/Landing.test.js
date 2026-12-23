/* eslint-disable testing-library/no-node-access -- structural assertions (DOM attributes and shared markup) have no accessible-role equivalent */
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import axios from "axios";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import Landing from "./Landing";

// After login the sheet dispatches the logged-in-user fetch through axios. Keep
// it pending so the tests never touch the network.
jest.mock("axios", () => ({ get: jest.fn() }));

const HEADLINE = "Every language of Tripura, on one map.";
const BENGALI = "Bengali, as Tripura speaks it";

// renderWithProviders makes a fresh store for every render, so a signed-in user is passed in, never dispatched.
const renderLanding = (options) =>
  renderWithProviders(
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/projects" element={<p>Projects probe</p>} />
    </Routes>,
    options
  );

describe("Landing", () => {
  const originalJoinEmail = process.env.REACT_APP_JOIN_EMAIL;

  beforeEach(() => {
    localStorage.clear();
    global.fetch = jest.fn();
    axios.get.mockReturnValue(new Promise(() => {}));
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (originalJoinEmail === undefined) {
      delete process.env.REACT_APP_JOIN_EMAIL;
    } else {
      process.env.REACT_APP_JOIN_EMAIL = originalJoinEmail;
    }
  });

  it("shows the headline and the 15 language plots", () => {
    renderLanding();

    expect(
      screen.getByRole("heading", { level: 1, name: HEADLINE })
    ).toBeInTheDocument();
    const group = screen.getByRole("group", { name: "Languages" });
    expect(within(group).getAllByRole("button")).toHaveLength(15);
  });

  it("renders exactly one plot field", () => {
    renderLanding();

    expect(document.querySelectorAll('[role="group"][aria-label="Languages"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-plot-code="trp"]')).toHaveLength(1);
  });

  it("selects Kokborok by default and shows its real counts without taking focus", () => {
    renderLanding();

    const detail = screen.getByRole("region", { name: "Kokborok" });
    expect(within(detail).getByText("2,514")).toBeInTheDocument();
    expect(within(detail).getByText("4,210")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Kokborok, 6,724 items/ })
    ).toHaveAttribute("aria-pressed", "true");
    // The default panel must not pull focus on page load.
    expect(document.body).toHaveFocus();
  });

  it("keeps a sensible heading outline: h1, then sections, then the detail", () => {
    renderLanding();

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    const languages = screen.getByRole("heading", { level: 2, name: "The languages" });
    expect(screen.getAllByRole("heading", { level: 2 }).length).toBeGreaterThanOrEqual(2);
    const section = languages.closest("section");
    const detailHeading = within(section).getByRole("heading", { level: 3 });
    expect(section).toContainElement(detailHeading);
    expect(section).toContainElement(screen.getByRole("group", { name: "Languages" }));
  });

  it("has a researcher and funder section with only the confirmed facts", () => {
    renderLanding();

    const heading = screen.getByRole("heading", { level: 2, name: "What the platform does" });
    const section = heading.closest("section");
    expect(within(section).getByText(/Question-answer pairs/)).toBeInTheDocument();
    expect(within(section).getByText(/Summaries/)).toBeInTheDocument();
    expect(within(section).getByText(/Translation pairs/)).toBeInTheDocument();
    expect(within(section).getByText(/mixed scripts, digits and junk glyphs/)).toBeInTheDocument();
    // The real Kokborok counts, read from the same data as the detail panel.
    expect(within(section).getByText("2,514")).toBeInTheDocument();
    expect(within(section).getByText("4,210")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Bengali, as Tripura speaks it",
      "The languages",
      "Tripura's languages, place by place",
      "How to take part",
      "What the platform does",
    ]);
  });

  it("puts the dialect map in its own band, directly below the first screen", () => {
    renderLanding();

    const band = screen.getByRole("region", { name: "Tripura's languages, place by place" });
    const hero = document.querySelector("[data-hero]");
    expect(hero).not.toContainElement(band);
    expect(hero.nextElementSibling).toContainElement(band);
    expect(
      band.compareDocumentPosition(screen.getByRole("heading", { name: "How to take part" }))
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("describes empty languages as an invitation, never as a gap", () => {
    renderLanding();

    expect(screen.queryByText(/no data yet/i)).not.toBeInTheDocument();
    expect(screen.getAllByText("Be the first")).toHaveLength(19);
    expect(screen.getByText("Waiting for its first annotators")).toBeInTheDocument();
  });

  it("Log in opens the login sheet", async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole("button", { name: "Log in" }));

    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByRole("heading", { name: "Log in" })
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Email")).toBeInTheDocument();
  });

  it("login still works from the landing page", async () => {
    global.fetch.mockResolvedValue({
      ok: true,
      json: async () => ({ access: "a", refresh: "r" }),
    });
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole("button", { name: "Log in" }));
    const dialog = await screen.findByRole("dialog");
    await user.type(within(dialog).getByLabelText("Email"), "Test@Example.com");
    await user.type(within(dialog).getByLabelText("Password"), "pw");
    await user.click(within(dialog).getByRole("button", { name: "Log in" }));

    await waitFor(() =>
      expect(localStorage.getItem("shoonya_access_token")).toBe("a")
    );
    expect(localStorage.getItem("shoonya_refresh_token")).toBe("r");
    expect(localStorage.getItem("email_id")).toBe("test@example.com");
  });

  it("Join a language shows the invitation-only text and no mailto link when no address is configured", async () => {
    delete process.env.REACT_APP_JOIN_EMAIL;
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole("button", { name: "Join a language" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/by invitation only/i)).toBeInTheDocument();
    // No dead end: it names who to ask and says the contact line is unconfigured.
    expect(
      within(dialog).getByText(/ask the person who invited you, or the project owner/i)
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText(/contact address .* is not set up yet/i)
    ).toBeInTheDocument();
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("button", { name: "Copy address" })
    ).not.toBeInTheDocument();
    expect(document.querySelector('a[href^="mailto:"]')).toBeNull();
  });

  const openJoinPanel = async () => {
    process.env.REACT_APP_JOIN_EMAIL = "team@example.org";
    const user = userEvent.setup();
    renderLanding();
    await user.click(screen.getByRole("button", { name: "Join a language" }));
    return { user, dialog: await screen.findByRole("dialog") };
  };

  it("Join a language shows the address as text, with Gmail and mail-app links", async () => {
    const { dialog } = await openJoinPanel();

    expect(within(dialog).getByText("team@example.org")).toBeInTheDocument();
    expect(
      within(dialog).getByRole("link", { name: "Open in mail app" })
    ).toHaveAttribute("href", "mailto:team@example.org");
    const gmail = within(dialog).getByRole("link", {
      name: "Open in Gmail (opens in a new tab)",
    });
    expect(gmail).toHaveAttribute(
      "href",
      "https://mail.google.com/mail/?view=cm&fs=1&to=team%40example.org"
    );
    expect(gmail).toHaveAttribute("target", "_blank");
    expect(gmail).toHaveAttribute("rel", "noopener noreferrer");
    expect(within(dialog).getByText(/tell the project team/i)).toBeInTheDocument();
    expect(within(dialog).queryByText(/not set up yet/i)).not.toBeInTheDocument();
  });

  it("Copy address writes the address to the clipboard and confirms", async () => {
    const { user, dialog } = await openJoinPanel();
    const writeText = jest.spyOn(navigator.clipboard, "writeText");
    // The live region is there before the press, so the change is announced.
    expect(within(dialog).getByRole("status")).toBeEmptyDOMElement();

    await user.click(within(dialog).getByRole("button", { name: "Copy address" }));

    expect(writeText).toHaveBeenCalledWith("team@example.org");
    expect(await within(dialog).findByText("Address copied.")).toBeInTheDocument();
    expect(within(dialog).getByRole("status")).toHaveTextContent("Address copied.");
  });

  it("says how to copy by hand, with the address selected, when the clipboard refuses", async () => {
    const { user, dialog } = await openJoinPanel();
    jest
      .spyOn(navigator.clipboard, "writeText")
      .mockRejectedValue(new Error("denied"));

    await user.click(within(dialog).getByRole("button", { name: "Copy address" }));

    expect(
      await within(dialog).findByText(/could not copy/i)
    ).toBeInTheDocument();
    expect(window.getSelection().toString()).toBe("team@example.org");
    expect(within(dialog).queryByText("Address copied.")).not.toBeInTheDocument();
  });

  it("still copies where there is no clipboard API, using the selection", async () => {
    const { user, dialog } = await openJoinPanel();
    const original = navigator.clipboard;
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    let copied;
    document.execCommand = jest.fn(() => {
      copied = window.getSelection().toString();
      return true;
    });
    try {
      await user.click(within(dialog).getByRole("button", { name: "Copy address" }));

      expect(document.execCommand).toHaveBeenCalledWith("copy");
      expect(copied).toBe("team@example.org");
      expect(await within(dialog).findByText("Address copied.")).toBeInTheDocument();
    } finally {
      delete document.execCommand;
      Object.defineProperty(navigator, "clipboard", { value: original, configurable: true });
    }
  });

  it("forgets the copy confirmation when the panel is opened again", async () => {
    const { user, dialog } = await openJoinPanel();
    await user.click(within(dialog).getByRole("button", { name: "Copy address" }));
    await within(dialog).findByText("Address copied.");

    await user.click(within(dialog).getByRole("button", { name: "Close" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    await user.click(screen.getByRole("button", { name: "Join a language" }));

    expect(screen.queryByText("Address copied.")).not.toBeInTheDocument();
  });

  it("shows Bengali and its five dialects as their own labelled group", () => {
    renderLanding();

    const section = screen.getByRole("region", { name: BENGALI });
    expect(
      within(section).getByText(/written in Bengali script/)
    ).toHaveTextContent(/standard written Bengali/);
    const group = within(section).getByRole("group", { name: "Bengali dialects" });
    expect(
      within(group)
        .getAllByRole("button")
        .map((button) => button.getAttribute("aria-label"))
    ).toEqual(
      [
        "Khas Bangla",
        "Sylheti",
        "Noakhali",
        "Chittagonian",
        "Cumilla",
      ].map((name) => `${name}, open for the first annotators`)
    );
    expect(within(group).getAllByText("Be the first")).toHaveLength(5);
    // Dialects of Bangladesh are not on a page about Tripura.
    expect(document.body).not.toHaveTextContent(/Dhakaiya|Mymensingh|seven/i);
    // Not mixed into the languages.
    const languages = screen.getByRole("group", { name: "Languages" });
    expect(within(languages).queryByText("Sylheti")).not.toBeInTheDocument();
    // Khas Bangla is open on arrival and marked in the same colour as Kokborok, without taking focus.
    const first = within(section).getByRole("region", { name: "Khas Bangla" });
    expect(first).not.toHaveFocus();
    expect(first).toHaveTextContent("Waiting for its first annotators");
    expect(within(group).getByRole("button", { name: /Khas Bangla/ })).toHaveAttribute("data-territory", "data");
  });

  it("selecting a dialect shows its waiting state beside the dialects and leaves the language detail", async () => {
    const user = userEvent.setup();
    renderLanding();
    const section = screen.getByRole("region", { name: BENGALI });
    const plot = within(section).getByRole("button", { name: /Sylheti/ });

    await user.click(plot);

    // Switching from the card that is open keeps focus on the pressed plot, as among the languages.
    const detail = within(section).getByRole("region", { name: "Sylheti" });
    expect(plot).toHaveFocus();
    expect(detail).toHaveTextContent(
      "Waiting for its first annotators. Nothing is annotated in this dialect yet, so you could be the first."
    );
    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("region", { name: "Sylheti" })).not.toBeInTheDocument();
    expect(plot).toHaveFocus();
  });

  it("puts Bengali beside the other languages, ahead of them in reading order", () => {
    renderLanding();

    const bengali = screen.getByRole("region", { name: BENGALI });
    const languages = screen.getByRole("region", { name: "The languages" });
    expect(
      bengali.compareDocumentPosition(languages) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    // In the hero, with the headline and Join, not down the page.
    const hero = screen.getByRole("heading", { level: 1 }).closest("[data-hero]");
    expect(hero).toContainElement(bengali);
    expect(hero).toContainElement(languages);
  });

  it("calls the page a map, not a sheet, and quotes shares only in the map band, from the census", () => {
    renderLanding();

    expect(screen.getByText("Tripura language map")).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/sheet/i);
    const band = screen.getByRole("region", { name: "Tripura's languages, place by place" });
    expect(band).toHaveTextContent(/2011 Census/);
    const rest = document.body.cloneNode(true);
    rest.querySelector('[aria-labelledby="dialect-map-heading"]').remove();
    expect(rest).not.toHaveTextContent(/%|per ?cent/i);
  });

  it("names Bengali wherever the copy named only languages", () => {
    renderLanding();

    expect(
      screen.getByText(/for Bengali as Tripura speaks it, for Kokborok/)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/every Bengali dialect, is waiting/)
    ).toBeInTheDocument();
    // Nobody has annotated a dialect yet: the copy says what people can do.
    expect(
      screen.getByText(/Invited annotators can review, edit and verify/)
    ).toBeInTheDocument();
    expect(
      screen.getByRole("list", { name: "Steps to take part" })
    ).toHaveTextContent(/Bengali dialect/);
  });

  it("onboarding lists three ordered steps", () => {
    renderLanding();

    const list = screen.getByRole("list", { name: "Steps to take part" });
    expect(list.tagName).toBe("OL");
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Get invited");
    expect(items[1]).toHaveTextContent("Pick a language");
    expect(items[2]).toHaveTextContent("Do your first task");
  });

  it("selecting Chakma shows its empty state", async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole("button", { name: /Chakma, open for the first annotators/ }));

    const detail = screen.getByRole("region", { name: "Chakma" });
    expect(within(detail).getByText(/Waiting for its first annotators/)).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Kokborok" })).not.toBeInTheDocument();
  });

  it("a second press on the selected plot closes the detail panel", async () => {
    const user = userEvent.setup();
    renderLanding();
    const plot = screen.getByRole("button", { name: /Kokborok, 6,724 items/ });

    await user.click(plot);

    expect(screen.queryByRole("region", { name: "Kokborok" })).not.toBeInTheDocument();
    expect(plot).toHaveAttribute("aria-pressed", "false");

    // Pressing it again opens it once more and moves focus into the panel.
    await user.click(plot);
    expect(screen.getByRole("region", { name: "Kokborok" })).toHaveFocus();
  });

  it("Escape in the open login sheet closes the sheet and leaves the detail open", async () => {
    const user = userEvent.setup();
    renderLanding();
    await user.click(screen.getByRole("button", { name: "Log in" }));
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();
  });

  it("Escape in the join panel closes the panel and leaves the detail open", async () => {
    const user = userEvent.setup();
    renderLanding();
    await user.click(screen.getByRole("button", { name: "Join a language" }));
    await screen.findByRole("dialog");

    await user.keyboard("{Escape}");

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
    );
    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();
  });

  it("credits upstream with a link to the Shoonya repository", () => {
    renderLanding();

    expect(
      screen.getByRole("link", { name: "Built on Shoonya by AI4Bharat" })
    ).toHaveAttribute("href", "https://github.com/AI4Bharat/Shoonya");
  });

  it("has one banner, one main and one contentinfo landmark, in the right places", () => {
    renderLanding();

    const banner = screen.getByRole("banner");
    const main = screen.getByRole("main");
    const footer = screen.getByRole("contentinfo");
    expect(within(banner).getByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(
      within(footer).getByRole("link", { name: "Built on Shoonya by AI4Bharat" })
    ).toBeInTheDocument();
    expect(main).not.toContainElement(banner);
    expect(main).not.toContainElement(footer);
    expect(main).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(main).toContainElement(screen.getByRole("list", { name: "Steps to take part" }));
  });

  it("closing the detail leaves a hint in its place", async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(screen.getByRole("button", { name: /Kokborok, 6,724 items/ }));

    expect(screen.queryByRole("region", { name: "Kokborok" })).not.toBeInTheDocument();
    expect(screen.getByText("Press a language to see its data.")).toBeInTheDocument();
  });

  it("Escape with focus on Log in leaves the detail open and focus on Log in", async () => {
    const user = userEvent.setup();
    renderLanding();
    const login = screen.getByRole("button", { name: "Log in" });
    login.focus();

    await user.keyboard("{Escape}");

    expect(screen.getByRole("region", { name: "Kokborok" })).toBeInTheDocument();
    expect(login).toHaveFocus();
  });

  it("Escape with focus inside the detail closes it and returns focus to the plot", async () => {
    const user = userEvent.setup();
    renderLanding();
    // Close the default detail, then press Chakma: opening moves focus into it.
    await user.click(screen.getByRole("button", { name: /Kokborok, 6,724 items/ }));
    await user.click(screen.getByRole("button", { name: /Chakma, open for the first annotators/ }));
    const detail = screen.getByRole("region", { name: "Chakma" });
    expect(detail).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("region", { name: "Chakma" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Chakma, open for the first annotators/ })).toHaveFocus();
  });

  it("Escape on a focused plot closes the detail and keeps focus on that plot", async () => {
    const user = userEvent.setup();
    renderLanding();
    const plot = screen.getByRole("button", { name: /Chakma, open for the first annotators/ });
    await user.click(plot);
    expect(screen.getByRole("region", { name: "Chakma" })).toBeInTheDocument();
    expect(plot).toHaveFocus();

    await user.keyboard("{Escape}");

    expect(screen.queryByRole("region", { name: "Chakma" })).not.toBeInTheDocument();
    expect(plot).toHaveFocus();
  });

  it("redirects to /projects when already logged in", async () => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    renderLanding({ user: { id: 1, role: 1 } });

    expect(await screen.findByText("Projects probe")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });
});

describe("Landing after an expired session", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    global.fetch = jest.fn();
    axios.get.mockReturnValue(new Promise(() => {}));
    jest.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("tells the visitor once that the session expired", async () => {
    sessionStorage.setItem("shoonya_session_expired", "1");
    renderLanding();

    expect(
      await screen.findByText("Your session expired, please log in again.")
    ).toBeInTheDocument();
    expect(sessionStorage.getItem("shoonya_session_expired")).toBeNull();
  });

  it("shows no notice for an ordinary visit", () => {
    renderLanding();
    expect(screen.queryByText(/session expired/i)).not.toBeInTheDocument();
  });
});
