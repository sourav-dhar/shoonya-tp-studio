// The server's advice on an answer it has saved (custom projects, card P8-3): copied text, another script, an odd
// length. It never holds a save back. It is kept for the tab, because the labelling screens reload or move on as soon
// as a save is done.

const KEY = "answerAdvice";
export const ADVICE_EVENT = "answer-advice";

// { task, messages } or null.
export const keptAdvice = () => {
  try {
    const kept = JSON.parse(sessionStorage.getItem(KEY));
    return Array.isArray(kept?.messages) ? kept : null;
  } catch {
    return null;
  }
};

// Also on the way out of a session: the next person at this tab is not to see it.
export const forgetAdvice = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // nothing is kept where the browser keeps nothing
  }
  window.dispatchEvent(new Event(ADVICE_EVENT));
};

// Called with the answer to every save the user asked for. A later save of the same task replaces its advice.
export const keepAdvice = (task, response) => {
  if (!(response?.status >= 200 && response.status < 300)) return;
  const advice = response.data?.advice;
  const messages = (Array.isArray(advice) ? advice : [])
    .map((entry) => entry?.message)
    .filter((message) => typeof message === "string" && message);
  if (messages.length) {
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ task, messages }));
    } catch {
      return;
    }
  } else {
    if (String(keptAdvice()?.task) === String(task)) forgetAdvice();
    return;
  }
  window.dispatchEvent(new Event(ADVICE_EVENT));
};
