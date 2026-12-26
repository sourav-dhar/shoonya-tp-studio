// Voice typing on a task screen: a microphone button above Label Studio. The browser turns speech into text (Chrome
// sends the voice to Google for that); the text waits as a draft outside the form until the person presses Insert,
// which writes it into the box the way typing would, so that it is saved with the annotation.
// Nothing is recorded or uploaded by this app. Mounted only in builds with REACT_APP_VOICE_LAB=1.
import PropTypes from "prop-types";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Box, Button, IconButton, TextField, Typography } from "@mui/material";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import StopIcon from "@mui/icons-material/Stop";
import { tokens } from "../ui/theme/tokens";
import { COPY } from "./copy";
import { createWebSpeechEngine } from "./engine/webSpeech";
import { languageName, recognizerFor } from "./language";
import { insertDictation } from "./lsf/insert";
import { controlNamesFromConfig, findTarget } from "./lsf/target";

const TIME_LIMIT_MS = 5 * 60 * 1000;
const MODIFIERS = ["Tab", "Shift", "Control", "Alt", "Meta", "Escape"];

const offeredFor = (projectType) =>
  typeof projectType === "string" && (projectType.includes("Translation") || projectType === "CustomAnnotation");

const hasRecognition = () => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

const join = (...parts) => parts.filter(Boolean).join(" ");

/** The box the person was last in, and the boxes where they put the cursor themselves. */
function useOwnCursor(rootRef) {
  const last = useRef(null);
  const placed = useRef(new WeakSet());
  useEffect(() => {
    // Listened on the document: the Label Studio element may be drawn after this one.
    const remember = (event) => {
      const element = event.target;
      if (!element.matches?.("textarea, input") || !rootRef.current?.contains(element)) return;
      // Tab only passes through: the cursor is then wherever the box had it.
      if (event.type === "keyup" && MODIFIERS.includes(event.key)) return;
      // A script that only moves the cursor is not the person selecting words.
      if (event.type === "select" && element.selectionStart === element.selectionEnd) return;
      last.current = element;
      placed.current.add(element);
    };
    const events = ["pointerdown", "keyup", "select"];
    events.forEach((name) => document.addEventListener(name, remember, true));
    return () => events.forEach((name) => document.removeEventListener(name, remember, true));
  }, [rootRef]);
  return { last, placed };
}

const VoicePanel = ({ rootRef, names, language }) => {
  const lang = recognizerFor(language);
  const name = languageName(language);
  const supported = hasRecognition();
  let unavailable = null;
  if (!name) unavailable = COPY.noLanguage;
  else if (!lang) unavailable = COPY.notForLanguage(name);
  else if (!supported) unavailable = COPY.noBrowser;

  const [phase, setPhase] = useState("idle"); // idle | starting | listening | stopping
  const [heard, setHeard] = useState("");
  const [interim, setInterim] = useState("");
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState(null); // the text being edited, or null
  const [status, setStatus] = useState({ text: "", problem: false });

  const session = useRef(null);
  const micRef = useRef(null);
  const titleId = useId();
  const statusId = useId();
  const { last, placed } = useOwnCursor(rootRef);

  const say = (text, problem = false) => setStatus({ text, problem });

  const stop = (reason) => {
    const current = session.current;
    if (!current || current.stopping) return;
    current.stopping = true;
    current.reason = reason ?? current.reason;
    setPhase("stopping");
    say(COPY.stopping);
    current.engine.stop();
  };

  const finish = (current) => {
    if (current.done) return;
    current.done = true;
    clearTimeout(current.timer);
    session.current = null;
    const text = join(...current.words, current.interim);
    setHeard("");
    setInterim("");
    setPhase("idle");
    if (text) setDraft((before) => join(before, text));
    if (current.problem) say(current.problem, true);
    else if (current.reason === "limit") say(COPY.timeLimit);
    else if (text) say(COPY.ready);
    else say(COPY.noSpeech, true);
  };

  const start = () => {
    if (window.navigator.onLine === false) {
      say(COPY.offline, true);
      return;
    }
    const engine = createWebSpeechEngine();
    const current = { engine, words: [], interim: "", silences: 0, problem: null, reason: null };
    session.current = current;
    engine.on("state", ({ state }) => {
      if (state === "stopped") finish(current);
      else if (state === "listening" && !current.stopping) {
        setPhase("listening");
        say(COPY.listening);
      }
    });
    engine.on("interim", ({ text }) => {
      current.interim = text;
      setInterim(text);
    });
    engine.on("final", ({ text }) => {
      current.words.push(text);
      current.interim = "";
      setHeard(join(...current.words));
      setInterim("");
    });
    engine.on("error", ({ code }) => {
      if (code === "aborted") return;
      if (code === "no-speech") {
        current.silences += 1;
        if (current.silences < 2) return;
        if (current.words.length === 0) current.problem = COPY.noSpeech;
        stop();
        return;
      }
      const message = COPY.errors[code] ?? COPY.errors.unknown;
      current.problem = typeof message === "function" ? message(name) : message;
    });
    setEditing(null);
    setPhase("starting");
    say(COPY.starting);
    current.timer = setTimeout(() => stop("limit"), TIME_LIMIT_MS);
    engine.start({ lang });
  };

  // What the listeners below call: always the newest render's functions.
  const stopRef = useRef(stop);
  stopRef.current = stop;

  useEffect(() => {
    const onHidden = () => {
      if (document.visibilityState === "hidden") stopRef.current();
    };
    document.addEventListener("visibilitychange", onHidden);
    return () => {
      document.removeEventListener("visibilitychange", onHidden);
      const current = session.current;
      if (!current) return;
      current.done = true;
      clearTimeout(current.timer);
      current.engine.abort();
    };
  }, []);

  const busy = phase !== "idle";

  const press = () => {
    if (unavailable) return;
    if (busy) stop();
    else start();
  };

  const onKeyDown = (event) => {
    // Label Studio listens for its shortcuts on the document, and takes Enter away from buttons.
    event.stopPropagation();
    if (event.key === "Escape" && busy) stop();
  };

  const insert = () => {
    const text = (editing ?? draft).trim();
    if (!text) return;
    const target = findTarget(rootRef.current, { names, preferred: last.current });
    if (!target) {
      say(COPY.chooseBox, true);
      return;
    }
    insertDictation(target.element, text, { useSelection: placed.current.has(target.element) });
    setDraft("");
    setEditing(null);
    say(COPY.inserted);
  };

  const discard = () => {
    setDraft("");
    setEditing(null);
    say("");
    micRef.current?.focus();
  };

  const listening = phase === "starting" || phase === "listening";
  let label = COPY.start(name);
  if (unavailable) label = COPY.startUnavailable;
  else if (busy) label = COPY.stop;
  let Icon = MicIcon;
  if (unavailable) Icon = MicOffIcon;
  else if (busy) Icon = StopIcon;
  const spoken = join(heard, interim);
  const visible = unavailable ?? (status.text || COPY.idle(name));

  return (
    <Box
      role="region"
      aria-label={COPY.region}
      data-testid="voice-bar"
      onKeyDown={onKeyDown}
      // Positioned, with a background: on a phone the screen's own buttons can overflow into the space below them.
      sx={{ position: "relative", zIndex: 1, bgcolor: tokens.color.paper, color: tokens.color.ink, px: 1, py: 1 }}
    >
      <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
        <IconButton
          ref={micRef}
          onClick={press}
          aria-label={label}
          aria-pressed={unavailable ? undefined : busy}
          aria-disabled={unavailable ? true : undefined}
          aria-describedby={statusId}
          disableRipple={Boolean(unavailable)}
          sx={{
            flexShrink: 0,
            width: 48,
            height: 48,
            color: unavailable ? tokens.field.placeholder : tokens.color.white,
            bgcolor: unavailable ? "transparent" : busy ? tokens.field.error : tokens.color.forest,
            border: unavailable ? `1px solid ${tokens.field.border}` : "none",
            cursor: unavailable ? "default" : "pointer",
            "&:hover": {
              bgcolor: unavailable ? "transparent" : busy ? tokens.field.error : tokens.color.forestDeep,
            },
          }}
        >
          <Icon />
        </IconButton>
        <Box sx={{ minWidth: 0 }}>
          <Typography id={statusId} role="status" variant="body1" sx={{ color: status.problem ? tokens.field.error : "inherit" }}>
            {visible}
          </Typography>
          {!unavailable && (
            <Typography variant="body2" sx={{ color: tokens.field.placeholder }}>
              {COPY.privacy}
            </Typography>
          )}
        </Box>
      </Box>

      {listening && spoken && (
        <Typography data-testid="voice-interim" aria-hidden="true" lang={lang} dir="auto" sx={{ mt: 1, fontStyle: "italic", color: tokens.field.placeholder }}>
          {spoken}
        </Typography>
      )}

      {draft && !busy && (
        <Box
          role="group"
          aria-labelledby={titleId}
          sx={{ mt: 1, p: 1.5, border: `1.5px dashed ${tokens.field.border}`, borderRadius: tokens.radius.sm, bgcolor: tokens.color.white }}
        >
          <Typography id={titleId} variant="subtitle2" component="h2">
            {COPY.draftTitle}
          </Typography>
          {editing === null ? (
            <Typography data-testid="voice-draft" lang={lang ?? undefined} dir="auto" sx={{ my: 1, fontSize: "1.125rem", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
              {draft}
            </Typography>
          ) : (
            <TextField
              fullWidth
              multiline
              minRows={2}
              autoFocus
              value={editing}
              onChange={(event) => setEditing(event.target.value)}
              inputProps={{ "aria-label": COPY.draftField, lang: lang ?? undefined, dir: "auto" }}
              sx={{ my: 1 }}
            />
          )}
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
            <Button variant="contained" onClick={insert}>
              {COPY.insert}
            </Button>
            {editing === null ? (
              <Button variant="outlined" onClick={() => setEditing(draft)}>
                {COPY.edit}
              </Button>
            ) : (
              <Button variant="outlined" onClick={() => setEditing(null)}>
                {COPY.cancel}
              </Button>
            )}
            <Button variant="text" onClick={discard}>
              {COPY.discard}
            </Button>
          </Box>
          <Typography variant="body2" sx={{ mt: 0.5, color: tokens.field.placeholder }}>
            {COPY.draftHelp}
          </Typography>
        </Box>
      )}
    </Box>
  );
};

VoicePanel.propTypes = {
  rootRef: PropTypes.shape({ current: PropTypes.any }).isRequired,
  names: PropTypes.arrayOf(PropTypes.string).isRequired,
  language: PropTypes.string,
};

const VoiceTyping = ({ rootRef, labelConfig, projectType, language, disabled }) => {
  const names = useMemo(() => controlNamesFromConfig(labelConfig), [labelConfig]);
  if (disabled || !offeredFor(projectType) || names.length === 0) return null;
  return <VoicePanel rootRef={rootRef} names={names} language={language} />;
};

VoiceTyping.propTypes = {
  /** The element Label Studio draws the task in. */
  rootRef: PropTypes.shape({ current: PropTypes.any }).isRequired,
  /** The Label Studio XML of the screen: it names the text boxes. */
  labelConfig: PropTypes.string,
  projectType: PropTypes.string,
  /** The language the answer is written in, as a name or a code. */
  language: PropTypes.string,
  /** The screen is read-only. */
  disabled: PropTypes.bool,
};

export default VoiceTyping;
