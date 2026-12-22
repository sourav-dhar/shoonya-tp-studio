// The annotator's choice (on or off, which script), remembered in this browser per target language, shared by the
// toolbar, the fields and the older per-screen "Transliteration" switches.
import { useCallback, useSyncExternalStore } from "react";
import { languageKey, scriptFor } from "./languages";

const STORAGE_KEY = "shoonya.phonetic";

const read = () => {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return stored && typeof stored === "object" ? stored : {};
  } catch (error) {
    return {};
  }
};

let preferences = null;
let version = 0;
let failed = false;
let undoLastUsed = null;
const listeners = new Set();

const changed = () => {
  version += 1;
  listeners.forEach((listener) => listener());
};

/** @returns {{ available: boolean, enabled: boolean, script: string|null, failed: boolean }} */
export function phoneticSettings(language) {
  preferences = preferences || read();
  const fallback = scriptFor(language);
  const chosen = preferences[languageKey(language)] || {};
  if (!fallback.available) return { available: false, enabled: false, script: null, failed };
  return {
    available: true,
    enabled: typeof chosen.on === "boolean" ? chosen.on : fallback.onByDefault,
    script: chosen.script === "bengali" || chosen.script === "devanagari" ? chosen.script : fallback.script,
    failed,
  };
}

export function setPhonetic(language, patch) {
  preferences = preferences || read();
  const key = languageKey(language);
  preferences = { ...preferences, [key]: { ...preferences[key], ...patch } };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch (error) {
    // storage full or unavailable: the choice lasts until the page is closed
  }
  changed();
}

/** Whether `el` is a box that is typing phonetically now: shortcuts made of capital letters leave such a box alone. */
export const typesPhonetically = (el, language) =>
  Boolean(el?.matches?.("textarea, input") && el.closest("[data-phonetic-scope]")) && phoneticSettings(language).enabled;

export const togglePhonetic = (language) => setPhonetic(language, { on: !phoneticSettings(language).enabled });

/** Whether an engine could not be loaded: the toolbar says so instead of leaving Roman text unexplained. */
export function setPhoneticFailed(value) {
  if (failed === value) return;
  failed = value;
  changed();
}

// The toolbar's "Undo spelling" acts on the field used last, wherever its controller is.
export const setLastUsed = (undo) => {
  undoLastUsed = undo;
};
export const undoSpelling = () => Boolean(undoLastUsed?.());

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export function usePhonetic(language) {
  useSyncExternalStore(subscribe, () => version);
  const settings = phoneticSettings(language);
  const setEnabled = useCallback((on) => setPhonetic(language, { on }), [language]);
  return { ...settings, setEnabled };
}

export function resetPhoneticForTests() {
  preferences = null;
  failed = false;
  undoLastUsed = null;
  changed();
}
