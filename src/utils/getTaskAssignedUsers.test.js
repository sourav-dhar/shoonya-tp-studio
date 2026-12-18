import { render, screen } from "@testing-library/react";
import getTaskAssignedUsers from "./getTaskAssignedUsers";

// Since backend wave 6 the profile route gives a colleague only the slim record (no e-mail); the transcription
// screens list who works on a task by user name.
const SLIM = {
  1: { id: 1, username: "asha", first_name: "Asha", last_name: "R" },
  2: { id: 2, username: "bob", first_name: "Bob", last_name: "K" },
  3: { id: 3, username: "carol", first_name: "Carol", last_name: "M" },
};

describe("getTaskAssignedUsers", () => {
  beforeEach(() => {
    localStorage.setItem("shoonya_access_token", "t");
    global.fetch = jest.fn((url) => {
      const id = Number(String(url).match(/account\/(\d+)\/fetch/)[1]);
      return Promise.resolve({ json: () => Promise.resolve(SLIM[id]) });
    });
  });
  afterEach(() => {
    jest.restoreAllMocks();
    localStorage.clear();
  });

  it("lists the three people by user name from slim records, with no 'undefined'", async () => {
    const element = await getTaskAssignedUsers({ annotation_users: [1], review_user: 2, super_check_user: 3 });
    const { container } = render(element);
    for (const name of ["asha", "bob", "carol"]) {
      expect(container).toHaveTextContent(name);
    }
    expect(container).not.toHaveTextContent("undefined");
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it("still lists a person whose record happens to carry an e-mail by user name only", async () => {
    SLIM[1] = { ...SLIM[1], email: "asha@example.org" };
    const { container } = render(await getTaskAssignedUsers({ annotation_users: [1] }));
    expect(container).toHaveTextContent("asha");
    expect(container).not.toHaveTextContent("asha@example.org");
    delete SLIM[1].email;
  });

  it("skips the roles nobody holds", async () => {
    const { container } = render(await getTaskAssignedUsers({ annotation_users: [], review_user: 2 }));
    expect(container).toHaveTextContent("bob");
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });
});
