const GMAIL_COMPOSE = "https://mail.google.com/mail/";

// Contact for the "Join a language" panel. The address comes from the build
// environment only; nothing is hard-coded, and an unset or blank value means
// the panel falls back to its invitation-only text with no links.
// gmailHref opens a Gmail compose window, for visitors with no mail app set up.
export const getJoinContact = (env = process.env) => {
  const raw = env && env.REACT_APP_JOIN_EMAIL;
  const email = typeof raw === "string" ? raw.trim() : "";
  if (!email) {
    return { email: null, href: null, gmailHref: null };
  }
  const query = new URLSearchParams({ view: "cm", fs: "1", to: email });
  return {
    email,
    href: `mailto:${email}`,
    gmailHref: `${GMAIL_COMPOSE}?${query}`,
  };
};
