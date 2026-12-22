// The project list as a person uses it. It shows ten rows a page, so a project is looked for with the list's own search
// field, and it is its title cell that counts: the same title also occurs in the (hidden) notifications.
"use strict";

async function searchProjects(page, title) {
  await page.getByPlaceholder("Search").fill(title);
  return page.getByRole("gridcell", { name: title, exact: true });
}

module.exports = { searchProjects };
