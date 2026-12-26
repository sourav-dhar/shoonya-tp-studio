// Voice typing on a task screen: a microphone button under the text box. The browser turns speech into text (Chrome
// sends the voice to Google for that); the text waits as a draft outside the form until the person presses Insert,
// which writes it into the box the way typing would, so that it is saved with the annotation.
// Nothing is recorded or uploaded by this app. Mounted only in builds with REACT_APP_VOICE_LAB=1.
import PropTypes from "prop-types";
import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Box, Button, IconButton, TextField, Typography } from "@mui/material";
import MicIcon from "@mui/icons-material/Mic";
import MicOffIcon from "@mui/icons-material/MicOff";
import StopIcon from "@mui/icons-material/Stop";
import { tokens } from "../ui/theme/tokens";
import { COPY } from "./copy";
import { createWebSpeechEngine } from "./engine/webSpeech";
import { languageName, recognizerFor } from "./language";
import { insertDictation } from "./lsf/insert";
import { controlNamesFromConfig } from "./lsf/target";
import { useHomeBox } from "./useHomeBox";

const TIME_LIMIT_MS = 5 * 60 * 1000;

const offeredFor = (projectType) =>
  typeof projectType === "string" && (projectType.includes("Translation") || projectType === "CustomAnnotation");

const hasRecognition = () => Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

const join = (...parts) => parts.filter(Boolean).join(" ");

const VoicePanel = ({ host, found, target, wasPlaced, language }) => {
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
      current.silences = 0; // only silences with nothing heard between them end the session
      current.interim = text;
      setInterim(text);
    });
    engine.on("final", ({ text }) => {
      current.silences = 0;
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
    // A correction made in the draft is kept: the new words are added after it.
    if (editing !== null) setDraft(editing.trim());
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

  // With no box on screen the panel, and its Stop button, are gone: the microphone must not stay on.
  useEffect(() => {
    if (!found) stopRef.current();
  }, [found]);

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
    const box = target();
    if (!box) return;
    insertDictation(box.element, text, { useSelection: wasPlaced(box.element) });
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

  return createPortal(
    <Box
      role="region"
      aria-label={COPY.region}
      data-testid="voice-bar"
      onKeyDown={onKeyDown}
      // Under the text box, inside Label Studio's block for the question, whose own styles are not wanted here.
      sx={{
        position: "relative",
        zIndex: 1,
        mt: 1,
        p: 1,
        fontSize: "1rem",
        lineHeight: 1.4,
        borderRadius: tokens.radius.sm,
        bgcolor: tokens.color.paper,
        color: tokens.color.ink,
      }}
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
          <Typography id={statusId} role="status" variant="body2" sx={{ color: status.problem ? tokens.field.error : "inherit" }}>
            {visible}
          </Typography>
          {!unavailable && (
            <Typography variant="caption" component="p" sx={{ color: tokens.field.placeholder }}>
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
    </Box>,
    host
  );
};

VoicePanel.propTypes = {
  /** The element the panel is drawn in: useHomeBox keeps it under the box. */
  host: PropTypes.object.isRequired,
  /** Whether there is a box on screen to sit under. */
  found: PropTypes.bool.isRequired,
  /** The box Insert writes into, as findTarget returns it, or null. */
  target: PropTypes.func.isRequired,
  /** Whether the person put the cursor in that box themselves. */
  wasPlaced: PropTypes.func.isRequired,
  language: PropTypes.string,
};

const Placed = ({ rootRef, names, language }) => {
  const { host, found, shown, target, wasPlaced } = useHomeBox(rootRef, names);
  // Kept mounted while there is no box, so that a draft survives Label Studio drawing the form again.
  if (!shown.current) return null;
  return <VoicePanel host={host} found={found} target={target} wasPlaced={wasPlaced} language={language} />;
};

Placed.propTypes = {
  rootRef: PropTypes.shape({ current: PropTypes.any }).isRequired,
  names: PropTypes.arrayOf(PropTypes.string).isRequired,
  language: PropTypes.string,
};

const VoiceTyping = ({ rootRef, labelConfig, projectType, language, disabled }) => {
  const names = useMemo(() => controlNamesFromConfig(labelConfig), [labelConfig]);
  if (disabled || !offeredFor(projectType) || names.length === 0) return null;
  return <Placed rootRef={rootRef} names={names} language={language} />;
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
