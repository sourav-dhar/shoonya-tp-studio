/* eslint-disable testing-library/no-node-access -- structural assertions (the map is one picture, its lit places are attributes) */
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import axios from "axios";
import renderWithProviders from "../../../../test-utils/renderWithProviders";
import { resetViewport } from "../../../../test-utils/viewport";
import Landing from "./Landing";
import { GROUPS } from "./mapView";

// After login the sheet dispatches the logged-in-user fetch through axios. Keep
// it pending so the tests never touch the network.
jest.mock("axios", () => ({ get: jest.fn() }));

const HEADLINE = "Every language of Tripura, on one map.";
const STOPS = GROUPS.flatMap((group) => group.stops.map((stop) => ({ group, stop })));

// renderWithProviders makes a fresh store for every render, so a signed-in user is passed in, never dispatched.
const renderLanding = (options) =>
  renderWithProviders(
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/projects" element={<p>Projects probe</p>} />
    </Routes>,
    options
  );

const firstJoin = () => screen.getAllByRole("button", { name: "Join a language" })[0];
// The parts of the map and card are read with selectors, not by role: the tour test looks at them hundreds of times,
// and a role query walks the whole page each time.
const tabs = () => [...document.querySelectorAll('[role="tab"]')];
const tab = (name) => tabs().find((t) => t.textContent.startsWith(name));
const panel = () => document.querySelector('[role="tabpanel"]');
const card = () => document.querySelector("[data-card]");
const cardName = () => card().querySelector("h2").textContent;
const map = () => document.querySelector('svg[role="img"]');
const lit = (how = "on") => [
  ...new Set([...map().querySelectorAll(`[data-glow][data-lit="${how}"]`)].map((n) => n.dataset.glow)),
];
const current = () => [...document.querySelectorAll('[aria-current="true"]')].map((n) => n.textContent);

/** Card, highlighted name, selected tab and map all say the same stop. */
const expectInStep = ({ group, stop }) => {
  expect(cardName()).toBe(stop.name);
  expect(tabs().map((t) => t.getAttribute("aria-selected"))).toEqual(GROUPS.map((g) => String(g === group)));
  expect(panel()).toHaveAttribute("aria-labelledby", tab(group.name).id);
  expect(current()).toEqual(group.stops.length > 1 ? [stop.name] : []);
  expect(map()).toHaveAttribute("data-stop", stop.code);
  expect(lit()).toEqual(stop.whole || stop.glows.length ? [stop.code] : []);
};

/** Before the zoom arrives: the card waits on Kokborok, and nothing is lit or highlighted. */
const expectWaiting = () => {
  expect(cardName()).toBe("Kokborok");
  expect(tabs()[0]).toHaveAttribute("aria-selected", "true");
  expect(current()).toEqual([]);
  expect(lit()).toEqual([]);
};

// An IntersectionObserver that the test drives. Without one (jsdom has none) the page is still, as with reduced motion.
let see;
const fakeObserver = () => {
  window.IntersectionObserver = class {
    constructor(callback) {
      see = (ratio) => act(() => callback([{ isIntersecting: ratio > 0, intersectionRatio: ratio }]));
    }
    observe() {}
    disconnect() {}
  };
};

// Fake time, a step at a time, so that each timer's render is flushed before the next is due.
const pass = (ms) => {
  for (let passed = 0; passed < ms; passed += 100) act(() => jest.advanceTimersByTime(100));
};
// From the start of the tour to its first stop: a rest on India, then the zoom.
const ARRIVAL = 3700;

const reduceMotion = () => {
  window.matchMedia = (query) => ({
    matches: query === "(prefers-reduced-motion: reduce)",
    media: query,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
  });
};

const setUp = () => {
  localStorage.clear();
  sessionStorage.clear();
  global.fetch = jest.fn();
  axios.get.mockReturnValue(new Promise(() => {}));
  jest.spyOn(console, "log").mockImplementation(() => {});
};

const originalMatchMedia = window.matchMedia;
const originalObserver = window.IntersectionObserver;
const tearDown = () => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  resetViewport();
  window.matchMedia = originalMatchMedia;
  window.IntersectionObserver = originalObserver;
};

describe("Landing", () => {
  const originalJoinEmail = process.env.REACT_APP_JOIN_EMAIL;

  beforeEach(setUp);
  afterEach(() => {
    tearDown();
    if (originalJoinEmail === undefined) {
      delete process.env.REACT_APP_JOIN_EMAIL;
    } else {
      process.env.REACT_APP_JOIN_EMAIL = originalJoinEmail;
    }
  });

  it("says what the page is, with Join, and nothing about a language it cannot show", () => {
    renderLanding();

    expect(screen.getByRole("heading", { level: 1, name: HEADLINE })).toBeInTheDocument();
    expect(screen.getByText(/verified datasets for Kokborok, for Bengali as Tripura speaks it/)).toBeInTheDocument();
    expect(screen.getByText("Sign-up is by invitation.")).toBeInTheDocument();
    expect(firstJoin()).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/Dhakaiya|Mymensingh|sheet/i);
  });

  it("offers three tabs in the owner's order, each with its figure", () => {
    renderLanding();

    const list = screen.getByRole("tablist", { name: "Languages" });
    expect(within(list).getAllByRole("tab").map((t) => t.textContent)).toEqual([
      "Kokborok 24.2%",
      "Bengali 63.4%",
      "Other languages 14 languages",
    ]);
    tabs().forEach((t) => expect(t).toHaveAttribute("aria-controls", panel().id));
  });

  it("opens on Kokborok, with its share and its real counts, without taking focus", () => {
    renderLanding();

    expect(cardName()).toBe("Kokborok");
    expect(card()).toHaveTextContent("24.2% of the state’s people, 2011 Census");
    expect(card()).toHaveTextContent("2,514 Question-answer items");
    expect(card()).toHaveTextContent("4,210 English–Kokborok word pairs");
    expect(within(panel()).getByText("The data produced so far is all in Kokborok.")).toBeInTheDocument();
    expect(within(panel()).queryByRole("list", { name: /dialects|Other/ })).not.toBeInTheDocument();
    expect(document.body).toHaveFocus();
  });

  it("draws the map on a stage that has a size, from the first render", () => {
    jest.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1440);
    jest.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(900);
    renderLanding();

    expect(map()).toHaveAttribute("viewBox", "0 0 1440 900");
    expect(map()).toHaveAttribute("data-view", "tripura");
    expect(map().querySelector("g[transform]")).not.toBeNull();
  });

  it("is still with no way to watch the screen: the final picture, and no tour control", () => {
    delete window.IntersectionObserver;
    renderLanding();

    expectInStep(STOPS[0]);
    expect(screen.queryByRole("button", { name: /the tour/ })).not.toBeInTheDocument();
    expect(map().closest("[data-state]")).toHaveAttribute("data-state", "still");
  });

  it("with reduced motion nothing moves by itself, and every stop can still be chosen", async () => {
    jest.useFakeTimers();
    fakeObserver();
    reduceMotion();
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    renderLanding();
    pass(30000);

    expectInStep(STOPS[0]);
    expect(screen.queryByRole("button", { name: /the tour/ })).not.toBeInTheDocument();

    await user.click(tab("Bengali"));
    pass(10000);
    expectInStep(STOPS[1]);
  });

  it("keeps card, name, tab and map in step for every stop the visitor chooses", async () => {
    const user = userEvent.setup();
    renderLanding();

    for (const entry of STOPS) {
      await user.click(tab(entry.group.name));
      if (entry.group.stops.length > 1)
        await user.click(within(panel()).getByRole("button", { name: entry.stop.name }));
      expectInStep(entry);
    }
  });

  it("gives each stop its own words, and its share only where the census has one", async () => {
    const user = userEvent.setup();
    renderLanding();

    for (const { group, stop } of STOPS) {
      await user.click(tab(group.name));
      if (group.stops.length > 1) await user.click(within(panel()).getByRole("button", { name: stop.name }));
      const live = card().textContent;
      expect(live).toContain(stop.area);
      expect(live.includes("2011 Census")).toBe(Boolean(stop.share));
    }
  });

  it("keeps the Bengali dialects already passed lit dimly, and only those", async () => {
    const user = userEvent.setup();
    renderLanding();

    await user.click(tab("Bengali"));
    await user.click(within(panel()).getByRole("button", { name: "Noakhali" }));
    expect(lit()).toEqual(["oak"]);
    expect(lit("seen")).toEqual(["syl", "bn-x-agartala"]);

    await user.click(tab("Other languages"));
    await user.click(within(panel()).getByRole("button", { name: "Chakma" }));
    expect(lit("seen")).toEqual([]);
  });

  it("names each list of languages, also where a browser drops the role of a list without markers", async () => {
    const user = userEvent.setup();
    renderLanding();
    await user.click(tab("Bengali"));
    expect(screen.getByRole("list", { name: "Bengali dialects" })).toHaveAttribute("role", "list");
    await user.click(tab("Other languages"));
    expect(screen.getByRole("list", { name: "Other languages" })).toHaveAttribute("role", "list");
  });

  it("moves between tabs with the arrow keys, Home and End, one tab stop for all three", async () => {
    const user = userEvent.setup();
    renderLanding();
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    act(() => tab("Kokborok").focus());

    await user.keyboard("{ArrowRight}");
    expect(tab("Bengali")).toHaveFocus();
    expectInStep(STOPS[1]);
    expect(tabs().map((t) => t.tabIndex)).toEqual([-1, 0, -1]);

    await user.keyboard("{End}");
    expect(tab("Other languages")).toHaveFocus();
    await user.keyboard("{ArrowRight}");
    expect(tab("Kokborok")).toHaveFocus();
    await user.keyboard("{ArrowLeft}");
    expect(tab("Other languages")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(tab("Kokborok")).toHaveFocus();
  });

  it("chooses a name from the keyboard, and announces it", async () => {
    const user = userEvent.setup();
    renderLanding();
    await user.click(tab("Other languages"));

    act(() => within(panel()).getByRole("button", { name: "Manipuri" }).focus());
    await user.keyboard("{Enter}");

    expect(cardName()).toBe("Manipuri");
    expect(card()).toHaveAttribute("aria-live", "polite");
  });

  it("draws one picture with words for it, and says the places are not borders", () => {
    renderLanding();

    expect(screen.getAllByRole("img", { name: /Map of India, then Tripura/ })).toHaveLength(1);
    expect(screen.getByText("Places are approximate, and they are not borders.")).toBeInTheDocument();
  });

  it("says how to take part in three ordered steps and four kinds of task, with a second Join", () => {
    renderLanding();

    const list = screen.getByRole("list", { name: "Steps to take part" });
    expect(list.tagName).toBe("OL");
    const items = within(list).getAllByRole("listitem");
    expect(items.map((li) => li.textContent)).toEqual([
      expect.stringContaining("Get invited"),
      expect.stringContaining("Pick a language"),
      expect.stringContaining("Do your first task"),
    ]);
    expect(list).toHaveTextContent(/Bengali dialect/);
    const section = screen.getByRole("region", { name: "How to take part" });
    ["question-answer pairs", "summaries", "translation pairs", "text audit"].forEach((kind) =>
      expect(within(section).getByText(kind)).toBeInTheDocument()
    );
    expect(within(section).getByRole("button", { name: "Join a language" })).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Join a language" })).toHaveLength(2);
  });

  it("explains the percentages and credits upstream in the footer", () => {
    renderLanding();

    const footer = screen.getByRole("contentinfo");
    expect(footer).toHaveTextContent(/2011 Census, which does not count the Bengali dialects separately/);
    expect(footer).toHaveTextContent(/Natural Earth/);
    expect(within(footer).getByRole("link", { name: "Built on Shoonya by AI4Bharat" })).toHaveAttribute(
      "href",
      "https://github.com/AI4Bharat/Shoonya"
    );
  });

  it("has one banner, one main and one contentinfo landmark, in the right places", () => {
    renderLanding();

    const banner = screen.getByRole("banner");
    const main = screen.getByRole("main");
    expect(within(banner).getByRole("button", { name: "Log in" })).toBeInTheDocument();
    expect(main).not.toContainElement(banner);
    expect(main).not.toContainElement(screen.getByRole("contentinfo"));
    expect(main).toContainElement(screen.getByRole("heading", { level: 1 }));
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Kokborok",
      "How to take part",
    ]);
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

    await user.click(firstJoin());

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
    await user.click(firstJoin());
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
    await user.click(firstJoin());

    expect(screen.queryByText("Address copied.")).not.toBeInTheDocument();
  });

  it("redirects to /projects when already logged in", async () => {
    localStorage.setItem("shoonya_access_token", "a");
    localStorage.setItem("shoonya_refresh_token", "r");
    renderLanding({ user: { id: 1, role: 1 } });

    expect(await screen.findByText("Projects probe")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
  });
});

describe("Landing's tour", () => {
  beforeEach(() => {
    setUp();
    jest.useFakeTimers();
    fakeObserver();
  });
  afterEach(tearDown);

  const state = () => map().closest("[data-state]").getAttribute("data-state");
  const control = () => document.querySelector('button[aria-label*="the tour"]');

  it("waits on India until the map is in view, then visits all twenty stops in order, in step at every moment", () => {
    renderLanding();
    pass(10000);
    expect(map()).not.toHaveAttribute("data-stop");
    expect(lit()).toEqual([]);

    see(1);
    const seen = [];
    for (let passed = 0; state() !== "done"; passed += 100) {
      expect(passed).toBeLessThan(60000);
      act(() => jest.advanceTimersByTime(100));
      const code = map().getAttribute("data-stop");
      if (!code) {
        expectWaiting();
        continue;
      }
      expectInStep(STOPS.find((entry) => entry.stop.code === code));
      if (seen[seen.length - 1] !== code) seen.push(code);
    }
    expect(seen).toEqual(STOPS.map((entry) => entry.stop.code));
    expect(control()).toHaveAccessibleName("Replay the tour from India");
  });

  it("is silent to screen readers while it plays, and speaks when it holds", () => {
    renderLanding();
    see(1);
    pass(ARRIVAL);
    expect(card()).toHaveAttribute("aria-live", "off");

    fireEvent.click(control());
    expect(card()).toHaveAttribute("aria-live", "polite");
  });

  it("pauses, plays on from the same stop, and replays from India", () => {
    renderLanding();
    see(1);
    pass(ARRIVAL + 6600);
    expectInStep(STOPS[1]);

    expect(control()).toHaveTextContent("Pause");
    fireEvent.click(control());
    expect(control()).toHaveAccessibleName("Play the tour");
    pass(20000);
    expectInStep(STOPS[1]);

    fireEvent.click(control());
    pass(2000);
    expectInStep(STOPS[2]);

    fireEvent.click(tab("Other languages"));
    pass(25000);
    expect(state()).toBe("done");
    fireEvent.click(control());
    expect(state()).toBe("playing");
    expect(map()).not.toHaveAttribute("data-stop");
    expect(cardName()).toBe("Kokborok");
    pass(ARRIVAL);
    expectInStep(STOPS[0]);
  });

  it("holds while the map is out of view or the tab is hidden", () => {
    renderLanding();
    see(1);
    pass(ARRIVAL);
    see(0);
    pass(20000);
    expectInStep(STOPS[0]);

    see(1);
    const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    pass(20000);
    expectInStep(STOPS[0]);

    hidden.mockReturnValue(false);
    fireEvent(document, new Event("visibilitychange"));
    pass(6600);
    expectInStep(STOPS[1]);
  });

  it("goes to a chosen name and stays there; a chosen tab is shown from its first place and carries on", () => {
    renderLanding();
    see(1);

    fireEvent.click(tab("Bengali"));
    expectInStep(STOPS[1]);
    pass(2000);
    expectInStep(STOPS[2]);

    fireEvent.click(within(panel()).getByRole("button", { name: "Chittagonian" }));
    pass(20000);
    expect(cardName()).toBe("Chittagonian");
    expect(state()).toBe("paused");
  });

  it("moves from the tab that has focus, even when the tour has moved the selection on", () => {
    renderLanding();
    see(1);
    pass(ARRIVAL);
    act(() => tab("Kokborok").focus());
    pass(6600);
    expect(tab("Bengali")).toHaveAttribute("aria-selected", "true");

    fireEvent.keyDown(tab("Kokborok"), { key: "ArrowRight" });

    expect(tab("Bengali")).toHaveFocus();
    expectInStep(STOPS[1]);
  });

  it("plays on when the card is pressed with a pointer, and pauses when the keyboard reaches the panel", () => {
    renderLanding();
    see(1);
    pass(ARRIVAL);

    // What a browser does for a press on plain words inside the panel: the panel takes focus between down and up.
    fireEvent.mouseDown(card());
    act(() => panel().focus());
    fireEvent.mouseUp(card());
    expect(state()).toBe("playing");

    act(() => panel().blur());
    act(() => panel().focus());
    expect(state()).toBe("paused");
  });

  it("pauses when focus goes into the panel, so that a name is not taken from under the keyboard", () => {
    renderLanding();
    see(1);
    fireEvent.click(tab("Bengali"));

    act(() => within(panel()).getByRole("button", { name: "Cumilla" }).focus());

    expect(state()).toBe("paused");
    pass(30000);
    expect(within(panel()).getByRole("button", { name: "Cumilla" })).toHaveFocus();
    expectInStep(STOPS[1]);
  });
});

describe("Landing after an expired session", () => {
  beforeEach(setUp);
  afterEach(tearDown);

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
