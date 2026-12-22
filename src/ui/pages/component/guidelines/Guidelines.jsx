// The button and panel "Guidelines and shortcuts" of the four labelling screens (card P2-4): the instructions, what the
// options mean and the keys of a custom form, from GET /projects/<id>/schema/. A panel beside the task on wide
// screens, a bottom sheet on phones. Nothing here is drawn, listened for or asked of the server for a fixed project
// type. All of the form's text is drawn as text.
//
// Label Studio hears its keys on `document`, so every key pressed inside the panel stops here: none of them may answer
// the form, submit it or delete a mark.
import PropTypes from "prop-types";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Box, Button, Drawer, GlobalStyles, IconButton, Typography, useMediaQuery } from "@mui/material";
import { useTheme } from "@mui/material/styles";
import { useParams } from "react-router-dom";
import ArrowDropDownIcon from "@mui/icons-material/ArrowDropDown";
import ArrowRightIcon from "@mui/icons-material/ArrowRight";
import CloseIcon from "@mui/icons-material/Close";
import axiosInstance from "../../../../utils/API_Instance/API_Instance";
import { readGuidelines } from "../../../../utils/guidelines";
import { tokens } from "../../../theme/tokens";

const STORE = "shoonya.guidelines.open";
const wasOpen = () => {
  try {
    return localStorage.getItem(STORE) === "1";
  } catch (error) {
    return false;
  }
};
const remember = (open) => {
  try {
    localStorage.setItem(STORE, open ? "1" : "0");
  } catch (error) {
    // storage is refused: the panel is then closed again on the next visit
  }
};

const NAME = "Guidelines and shortcuts";
const TITLE_ID = "guidelines-title";
const PANEL_ID = "guidelines-panel";
const WIDTH = "clamp(280px, 30vw, 380px)";

// `{status: "loading" | "failed" | "none" | "ready", read}`; "none" is a project without questions. Read again for each
// task, as the screen reads the project's form again: the owner may have changed the questions.
const useGuidelines = (projectId, taskId) => {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({ status: "loading" });
  useEffect(() => {
    let left = false;
    // what is shown stays until the next answer is in, and stays if that one fails
    setState((now) => (now.status === "ready" ? now : { status: "loading" }));
    const settle = (next) =>
      !left && setState((now) => (next.status === "failed" && now.status === "ready" ? now : next));
    axiosInstance.get(`/projects/${projectId}/schema/`).then(
      ({ status, data }) => {
        if (status === 404) settle({ status: "none" });
        else if (status === 200 && data?.active?.schema) settle({ status: "ready", read: readGuidelines(data.active.schema) });
        else settle({ status: "failed" });
      },
      () => settle({ status: "failed" })
    );
    return () => {
      left = true;
    };
  }, [projectId, taskId, attempt]);
  return [state, () => setAttempt((n) => n + 1)];
};

// The app's header is fixed to the top: the panel starts below it.
const useHeaderHeight = (measure) => {
  const [height, setHeight] = useState(0);
  useEffect(() => {
    if (!measure) return undefined;
    const read = () => setHeight(document.querySelector("header.MuiAppBar-positionFixed")?.offsetHeight ?? 0);
    read();
    window.addEventListener("resize", read);
    return () => window.removeEventListener("resize", read);
  }, [measure]);
  return height;
};

const asWritten = { whiteSpace: "pre-wrap", overflowWrap: "anywhere", m: 0 };
const heading = { fontFamily: tokens.font.display, fontWeight: 700, color: tokens.color.ink };

const Section = ({ title, children }) => (
  <Box component="section" sx={{ mt: 3 }}>
    <Typography component="h3" sx={{ ...heading, fontSize: "1.125rem", mb: 1 }}>
      {title}
    </Typography>
    {children}
  </Box>
);
Section.propTypes = { title: PropTypes.string.isRequired, children: PropTypes.node.isRequired };

// Keys on the left, what they do on the right.
const Keys = ({ rows }) => (
  <Box component="dl" sx={{ display: "grid", gridTemplateColumns: "max-content 1fr", gap: 1, m: 0, alignItems: "baseline" }}>
    {rows.map(([key, does], index) => (
      <React.Fragment key={index}>
        <Box component="dt">
          <Box
            component="kbd"
            sx={{ border: `1px solid ${tokens.field.border}`, borderRadius: "4px", px: 0.75, py: 0.25, fontSize: "0.875rem" }}
          >
            {key}
          </Box>
        </Box>
        <Typography component="dd" variant="body2" dir="auto" sx={asWritten}>
          {does}
        </Typography>
      </React.Fragment>
    ))}
  </Box>
);
Keys.propTypes = { rows: PropTypes.arrayOf(PropTypes.array).isRequired };

const Content = ({ read, screen }) => {
  const editing = [
    ["Ctrl+Z", "Undo"],
    ["Ctrl+Shift+Z", "Redo"],
    ...(read.marks
      ? [
          ["Backspace", "Delete the selected mark"],
          ["U or Escape", "Unselect the mark"],
        ]
      : []),
    // on the other screens a save is a choice between several buttons
    ...(screen === "annotate" ? [["Ctrl+Enter", "Submit or update your answer"]] : []),
  ];
  return (
    <>
      <Section title="Instructions">
        <Typography variant="body1" dir="auto" sx={{ ...asWritten, fontSize: "1rem" }}>
          {read.instructions || "This project has no written instructions."}
        </Typography>
      </Section>
      {read.help.length > 0 && (
        <Section title="Help with the answers">
          {read.help.map((question) => (
            <Box key={question.name || question.title} sx={{ mb: 2 }}>
              <Typography component="h4" variant="body2" dir="auto" sx={{ ...asWritten, fontSize: "1rem", fontWeight: 700 }}>
                {question.title}
              </Typography>
              {question.description && (
                <Typography variant="body2" dir="auto" sx={asWritten}>
                  {question.description}
                </Typography>
              )}
              {question.options.length > 0 && (
                <Box component="dl" sx={{ m: 0, mt: 0.5, pl: 1.5, borderLeft: `2px solid ${tokens.color.water}` }}>
                  {question.options.map((option, index) => (
                    <Box key={index} sx={{ mb: 0.5 }}>
                      <Typography component="dt" variant="body2" dir="auto" sx={{ ...asWritten, fontWeight: 700 }}>
                        {option.label}
                      </Typography>
                      <Typography component="dd" variant="body2" dir="auto" sx={asWritten}>
                        {option.description}
                      </Typography>
                    </Box>
                  ))}
                </Box>
              )}
            </Box>
          ))}
        </Section>
      )}
      <Section title="Keyboard shortcuts">
        {read.keys.length > 0 && (
          <Box sx={{ mb: 2 }}>
            <Keys
              rows={read.keys.map(({ key, question, option }) => [
                key,
                <>
                  {option}
                  <Box component="span" sx={{ display: "block", color: "text.secondary" }}>
                    {question}
                  </Box>
                </>,
              ])}
            />
          </Box>
        )}
        <Typography variant="body2" sx={{ mb: 2 }}>
          The form may give other choices and labels a key too. It is shown beside them, except in a drop-down list.
        </Typography>
        <Keys rows={editing} />
        <Typography variant="body2" sx={{ mt: 2 }}>
          On a Mac, use ⌘ for Ctrl. Keys do not act while you type in a box, or while you are in this panel.
        </Typography>
      </Section>
    </>
  );
};
Content.propTypes = { read: PropTypes.object.isRequired, screen: PropTypes.string.isRequired };

const Panel = ({ projectId, screen, sx }) => {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("md"), { noSsr: true });
  const [open, setOpen] = useState(wasOpen);
  const { taskId } = useParams();
  const [schema, retry] = useGuidelines(projectId, taskId);
  const toggle = useRef(null);
  const paper = useRef(null);
  // opened by a press just now, not left open: only then does the panel take the focus
  const byHand = useRef(false);
  const top = useHeaderHeight(open && !phone);

  useEffect(() => {
    if (open && byHand.current && !phone) paper.current?.focus();
    byHand.current = false;
  }, [open, phone]);

  if (schema.status === "none") return null;

  const show = (next) => {
    byHand.current = next;
    remember(next);
    setOpen(next);
  };
  const close = () => {
    show(false);
    // the bottom sheet gives the focus back by itself
    if (!phone) toggle.current?.focus();
  };
  const keepKeys = (event) => {
    event.stopPropagation();
    if (!phone && event.key === "Escape") close();
  };
  // Label Studio takes Enter's own action away from whatever has the focus, this button included.
  const keepEnter = (event) => {
    if (event.key === "Enter" && !event.ctrlKey && !event.metaKey && !event.altKey) event.stopPropagation();
  };

  const body = (
    <>
      <Box
        sx={{
          position: "sticky",
          top: 0,
          zIndex: 1,
          bgcolor: "background.paper",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 1,
          py: 1.5,
          borderBottom: `1px solid ${tokens.color.water}`,
        }}
      >
        <Typography id={TITLE_ID} component="h2" sx={{ ...heading, fontSize: "1.375rem", lineHeight: 1.2 }}>
          {NAME}
        </Typography>
        <IconButton aria-label="Close guidelines and shortcuts" onClick={close}>
          <CloseIcon />
        </IconButton>
      </Box>
      {schema.status === "loading" && (
        <Typography role="status" variant="body2" sx={{ mt: 2 }}>
          Loading the guidelines...
        </Typography>
      )}
      {schema.status === "failed" && (
        <Alert
          severity="warning"
          sx={{ mt: 2 }}
          action={
            <Button
              color="inherit"
              size="small"
              onClick={() => {
                // this button goes away: the focus must not fall to the page, where the keys answer the form
                paper.current?.focus();
                retry();
              }}
            >
              Try again
            </Button>
          }
        >
          The guidelines could not be loaded.
        </Alert>
      )}
      {schema.status === "ready" && <Content read={schema.read} screen={screen} />}
    </>
  );

  const paperProps = {
    id: PANEL_ID,
    ref: paper,
    tabIndex: -1,
    "aria-labelledby": TITLE_ID,
  };

  return (
    <>
      <Button
        ref={toggle}
        variant="contained"
        // beside the Notes and Glossary buttons; on a narrow phone it wraps under them, and must not touch them
        sx={{ ml: { xs: 0, sm: "10px" }, px: { xs: 1.5, sm: 2 }, my: "4px", ...sx }}
        endIcon={open ? <ArrowRightIcon /> : <ArrowDropDownIcon />}
        aria-expanded={open}
        aria-controls={open ? PANEL_ID : undefined}
        onClick={() => show(!open)}
        onKeyDown={keepEnter}
      >
        {NAME}
      </Button>
      {phone ? (
        <Drawer
          anchor="bottom"
          open={open}
          onClose={() => show(false)}
          onKeyDown={keepKeys}
          PaperProps={{
            ...paperProps,
            role: "dialog",
            "aria-modal": true,
            sx: { maxHeight: "75vh", px: 2, pb: 3, borderRadius: "12px 12px 0 0" },
          }}
        >
          {body}
        </Drawer>
      ) : (
        open && (
          <>
            {/* room beside the task, so the panel covers none of it */}
            <GlobalStyles styles={{ body: { paddingRight: WIDTH } }} />
            <Drawer
              variant="persistent"
              anchor="right"
              open
              onKeyDown={keepKeys}
              PaperProps={{
                ...paperProps,
                role: "complementary",
                sx: { width: WIDTH, top, height: `calc(100% - ${top}px)`, px: 2, pb: 3 },
              }}
            >
              {body}
            </Drawer>
          </>
        )
      )}
    </>
  );
};
Panel.propTypes = { projectId: PropTypes.string.isRequired, screen: PropTypes.string.isRequired, sx: PropTypes.object };

/**
 * `guidedProject` is the id of the project on screen when it has custom questions, as the screen's own load said it
 * (the project in the store may be another screen's), else null. `screen` is "annotate", "review", "supercheck" or
 * "all".
 */
const Guidelines = ({ guidedProject, projectId, screen, sx }) =>
  guidedProject !== null && String(guidedProject) === String(projectId) ? (
    <Panel key={projectId} projectId={String(projectId)} screen={screen} sx={sx} />
  ) : null;
Guidelines.propTypes = {
  guidedProject: PropTypes.number,
  projectId: PropTypes.string.isRequired,
  screen: PropTypes.string.isRequired,
  sx: PropTypes.object,
};

export default Guidelines;
