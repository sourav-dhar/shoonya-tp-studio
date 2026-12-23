/**
 * "Tasks where annotators disagree" on the Answers page (card P8-4): task numbers with links, what they differ on
 * and how many answered, a page at a time. The server reads a bounded number of tasks per request, so a page may
 * be short or empty and still have a next one.
 */
import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Alert, Box, Button, CircularProgress, Typography } from "@mui/material";
import GetSchemaDisagreementsAPI from "../../../../redux/actions/api/AnnotationSchema/GetSchemaDisagreements";
import { dataTable, numberCell } from "./statsLayout";
import callApi from "./callApi";

/** The cursors of the pages opened so far, kept with the history entry: "back" from a task returns to its page. */
const trailOf = (state) => {
  const kept = state?.disagreements;
  return Array.isArray(kept) && kept.length && kept.every(Number.isInteger) ? kept : [0];
};

const failure = (status) =>
  status === 429
    ? "Too many requests for this list. Wait a minute, then try again."
    : "The list of tasks could not be loaded.";

const nothingFound = ({ next, checked }, first) => {
  if (next !== null) return `No disagreement in the ${checked} tasks just checked. There are more to check.`;
  if (!first) return "Nothing more to list.";
  if (!checked) return "No task has answers from two or more annotators yet.";
  return `No disagreement found in ${checked} ${checked === 1 ? "task" : "tasks"} with two or more answers.`;
};

/** For screen readers only. Sizes in px: a bare 1 is 100% to `sx`. */
const hidden = {
  position: "absolute",
  width: "1px",
  height: "1px",
  overflow: "hidden",
  clip: "rect(0 0 0 0)",
  whiteSpace: "nowrap",
};

function TaskTable({ projectId, list }) {
  const titles = Object.fromEntries(list.questions.map((q) => [q.name, q.title]));
  return (
    <Box component="table" aria-labelledby="disagreements" sx={{ ...dataTable, maxWidth: "48rem" }}>
      <thead>
        <tr>
          <th scope="col">Task</th>
          <th scope="col">They differ on</th>
          <Box component="th" scope="col" sx={numberCell}>
            Answers
          </Box>
        </tr>
      </thead>
      <tbody>
        {list.tasks.map((task) => (
          <tr key={task.task_id}>
            <Box component="th" scope="row" sx={{ whiteSpace: "nowrap", width: "1%", pr: "12px !important" }}>
              <Link to={`/projects/${projectId}/Alltask/${task.task_id}`}>Task {task.task_id}</Link>
            </Box>
            <td>
              <Box component="ul" sx={{ m: 0, p: 0, listStyle: "none" }}>
                {task.questions.map((name) => (
                  <li key={name}>{titles[name] || name}</li>
                ))}
              </Box>
            </td>
            <Box component="td" sx={numberCell}>
              {task.annotations}
            </Box>
          </tr>
        ))}
      </tbody>
    </Box>
  );
}

TaskTable.propTypes = { projectId: PropTypes.string.isRequired, list: PropTypes.object.isRequired };

const Disagreements = ({ projectId }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [trail, setTrail] = useState(() => trailOf(location.state));
  const after = trail[trail.length - 1];
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({});
  const heading = useRef(null);

  useEffect(() => {
    let live = true;
    setState({});
    callApi(new GetSchemaDisagreementsAPI(projectId, after)).then((answer) => {
      if (!live) return;
      const list = answer.ok ? GetSchemaDisagreementsAPI.readResult(answer.data) : null;
      setState({ after, list, error: list ? null : failure(answer.status) });
    });
    return () => {
      live = false;
    };
  }, [projectId, after, attempt]);

  // until the effect has run for a new cursor, the old page is not shown
  const { list, error } = state.after === after ? state : {};

  // the pressed button goes while the page is read: the focus moves to the heading, not to nowhere
  const turn = (cursors) => {
    heading.current.focus();
    setTrail(cursors);
    navigate(location.pathname, { replace: true, state: { ...location.state, disagreements: cursors } });
  };
  const tryAgain = () => {
    heading.current.focus();
    setAttempt((n) => n + 1);
    setState({});
  };

  const first = trail.length === 1;
  return (
    <Box
      component="section"
      aria-labelledby="disagreements"
      sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 4, overflowWrap: "anywhere" }}
    >
      <Typography id="disagreements" component="h2" variant="h5" ref={heading} tabIndex={-1} sx={{ fontWeight: 700 }}>
        Tasks where annotators disagree
      </Typography>
      <Typography variant="body2" sx={{ mt: 1, mb: 2, maxWidth: "75ch" }}>
        A task is listed when two or more annotators handed in different answers to a question. Only annotators who
        answered a question are compared; nothing ticked and a pre-filled box left as it was count as answers. Comments
        and removed questions are left out. Open a task to see the answers. If you annotate this project yourself, it
        may show only your own.
      </Typography>
      {/* one element that stays, so that a screen reader hears each page arrive */}
      <Box role="status" sx={{ typography: "body2" }}>
        {!list && !error && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
            <CircularProgress size={20} aria-hidden="true" /> Looking for disagreements.
          </Box>
        )}
        {list && !list.tasks.length && nothingFound(list, first)}
        {list && list.tasks.length > 0 && (
          <Box component="span" sx={hidden}>
            Page {trail.length}: {list.tasks.length} {list.tasks.length === 1 ? "task" : "tasks"} listed.
          </Box>
        )}
      </Box>
      {error && (
        <Box>
          <Alert severity="error">{error}</Alert>
          <Button variant="outlined" onClick={tryAgain} sx={{ mt: 1.5 }}>
            Try again
          </Button>
        </Box>
      )}
      {list && list.tasks.length > 0 && <TaskTable projectId={projectId} list={list} />}
      {(!first || (list && list.next !== null)) && (
        <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, mt: 2 }}>
          {!first && (
            <Button variant="outlined" onClick={() => turn(trail.slice(0, -1))}>
              Previous page
            </Button>
          )}
          {list && list.next !== null && (
            <Button variant="outlined" onClick={() => turn([...trail, list.next])}>
              Next page
            </Button>
          )}
          <Typography variant="body2">Page {trail.length}</Typography>
        </Box>
      )}
    </Box>
  );
};

Disagreements.propTypes = { projectId: PropTypes.string.isRequired };

export default Disagreements;
