// Contact for the "Join a language" panel. The address comes from the build
// environment only; nothing is hard-coded, and an unset or blank value means
// the panel falls back to its invitation-only text with no mailto link.
export const getJoinContact = (env = process.env) => {
  const raw = env && env.REACT_APP_JOIN_EMAIL;
  const email = typeof raw === "string" ? raw.trim() : "";
  if (!email) {
    return { email: null, href: null };
  }
  return { email, href: `mailto:${email}` };
};
