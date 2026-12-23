// "Suggested: Drop, 0.93, from <column>" beside each question of a custom form that has a suggestion (card P8-2), on
// the annotator's, reviewer's and super checker's screens. Shown only: it never touches the answer, and there is
// nothing to press. It is drawn into the places `markForm` puts into the form, so Label Studio hides it with its
// question. A request that fails changes nothing on the screen but one line saying so.
import PropTypes from "prop-types";
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GlobalStyles, Typography } from "@mui/material";
import GetTaskSuggestionsAPI from "../../../../redux/actions/api/AnnotationSchema/GetTaskSuggestions";
import { DETAIL, PLACE, hiddenDetails, readSuggestions, suggestedText } from "../../../../utils/suggestions";
import { tokens } from "../../../theme/tokens";
import callApi from "../../container/AnnotationSchema/callApi";

const TIMEOUT_MS = 15000;

/** `{found: [[question, entry]], whole, failed}` for the task on screen; nothing until its own answer is in. */
const useSuggestions = (taskId) => {
  const [state, setState] = useState(null);
  useEffect(() => {
    setState(null);
    if (taskId === null) return undefined;
    let left = false;
    callApi(new GetTaskSuggestionsAPI(taskId), { timeoutMs: TIMEOUT_MS }).then(({ status, ok, data }) => {
      const found = ok ? readSuggestions(data) : null;
      // 404: the project has no custom questions, or the server is from before suggestions
      // whole: the server left no value of any column out
      if (!left) setState({ taskId, found: found || [], whole: data?.ignored === 0, failed: !found && status !== 404 });
    });
    return () => {
      left = true;
    };
  }, [taskId]);
  // the last task's answer stays in the state until the effect runs
  return state?.taskId === taskId ? state : null;
};

// Label Studio keeps a hidden conditional question's views and gives the outermost `display: none`
const onScreen = (node, root) => {
  for (let at = node; at && at !== root; at = at.parentElement) if (at.style.display === "none") return false;
  return true;
};

const same = (a, b) =>
  a.length === b.length &&
  a.every((place, i) => place.node === b[i].node && place.entry === b[i].entry && place.shown === b[i].shown);

// Label Studio draws the form itself and draws it again when a question appears or goes: the places are looked up
// again on every change under its root.
const usePlaces = (rootRef, found) => {
  const [places, setPlaces] = useState([]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root || !found?.length) {
      setPlaces((now) => (now.length ? [] : now));
      return undefined;
    }
    const look = () => {
      const next = found.flatMap(([name, entry]) => {
        const node = root.querySelector(`.${PLACE}${name}`);
        return node ? [{ name, entry, node, shown: onScreen(node, root) }] : [];
      });
      setPlaces((now) => (same(now, next) ? now : next));
    };
    look();
    const observer = new MutationObserver(look);
    observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "style"] });
    return () => observer.disconnect();
  }, [rootRef, found]);
  return found?.length ? places : [];
};

const look = {
  m: 0,
  mb: 1,
  pl: 1,
  borderLeft: `3px solid ${tokens.color.water}`,
  color: tokens.color.ink,
  fontSize: "0.875rem",
  overflowWrap: "anywhere",
};

/** `taskId`: the custom task Label Studio holds, else null. `rootRef`: the element it draws into. */
const Suggestions = ({ taskId, rootRef }) => {
  const current = useSuggestions(taskId);
  const places = usePlaces(rootRef, current?.found);
  // a detail line is left out only while all it says is on screen as a suggestion: not while the question is hidden,
  // and not when the server left a value out
  const shown = current?.whole ? places.filter((place) => place.shown) : [];
  const hidden = Object.fromEntries(
    hiddenDetails(shown.map(({ name, entry }) => [name, entry])).map((field) => [`.${DETAIL}${field}`, { display: "none" }])
  );
  return (
    <>
      <GlobalStyles styles={hidden} />
      {current?.failed && (
        <Typography role="status" variant="body2" sx={{ mb: 1, color: "text.secondary" }}>
          Suggestions could not be loaded. You can label as usual.
        </Typography>
      )}
      {places.map(({ name, entry, node }) =>
        createPortal(
          <Typography variant="body2" dir="auto" sx={look}>
            {suggestedText(entry)}
          </Typography>,
          node,
          name
        )
      )}
    </>
  );
};

Suggestions.propTypes = {
  taskId: PropTypes.number,
  rootRef: PropTypes.shape({ current: PropTypes.any }).isRequired,
};

export default Suggestions;
