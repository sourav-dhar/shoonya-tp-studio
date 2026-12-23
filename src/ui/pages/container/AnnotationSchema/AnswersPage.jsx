/**
 * The "Answers" page of a project with custom questions (card P3-5b), read only: per question the counts and shares,
 * how far annotators agree, how often reviewers changed the answer, and the downloads. All figures come from the
 * server's statistics route; the form is read only for the options' colours and the project for its title, and the
 * page does without either. At the end, the tasks where annotators disagree (card P8-4, `Disagreements.jsx`).
 */
import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useSelector } from "react-redux";
import { useParams } from "react-router-dom";
import { Alert, Box, Button, Card, Chip, CircularProgress, Typography } from "@mui/material";
import GetSchemaStatsAPI from "../../../../redux/actions/api/AnnotationSchema/GetSchemaStats";
import GetProjectSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/GetProjectSchema";
import GetProjectDetailsAPI from "../../../../redux/actions/api/ProjectDetails/GetProjectDetails";
import { DownloadAnswers } from "../Project/CustomAnswers";
import AgreementBadge from "./AgreementBadge";
import Disagreements from "./Disagreements";
import QuestionStatsTable, { share } from "./QuestionStatsTable";
import callApi from "./callApi";

const TYPE_NAMES = {
  single_choice: "One choice",
  multi_choice: "Several choices",
  rating: "Rating",
  number: "Number",
  text: "Text",
  span_labels: "Marked text",
};

// the shell's container is 40px wider than the window (content-box padding), so the card is held to the window
const pageStyle = { boxSizing: "border-box", width: "100%", maxWidth: "calc(100vw - 40px)", p: { xs: 2, md: 5 } };
const sectionStyle = { borderTop: 1, borderColor: "divider", pt: 3, mt: 4, overflowWrap: "anywhere" };
const heading = { fontWeight: 700 };

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const duration = (seconds) => {
  if (typeof seconds !== "number") return "Not recorded";
  const whole = Math.round(seconds);
  if (whole < 60) return `${whole} s`;
  if (whole < 3600) return `${Math.floor(whole / 60)} min ${whole % 60} s`;
  return `${Math.floor(whole / 3600)} h ${Math.floor((whole % 3600) / 60)} min`;
};

const when = (iso) => {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
};

/** Why there are no figures, and whether trying again can help. */
function refusalOf({ status, data }) {
  if (status === 403) {
    return { text: "Only the organisation's owner, admins and the workspace's manager can see these figures." };
  }
  if (status === 404) {
    return { text: data?.message || "This project was not found, or you cannot see it." };
  }
  if (status === 429) {
    return { text: "Too many requests for these figures. Wait a minute, then try again.", again: true };
  }
  const said = data?.message || (status === 0 ? "The server could not be reached." : "");
  return { text: `The figures could not be loaded.${said ? ` ${said}` : ""}`, again: true };
}

/** `[state, retry]`: what the server answered for the project `id`. */
function useAnswers(id) {
  const [state, setState] = useState({ id, loading: true });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    const put = (change) => live && setState((before) => ({ ...before, ...change }));
    setState({ id, loading: true });
    callApi(new GetSchemaStatsAPI(id)).then((answer) => {
      const stats = answer.ok ? GetSchemaStatsAPI.readResult(answer.data) : null;
      put({ loading: false, stats, refusal: stats ? null : refusalOf(answer) });
      if (!stats) return;
      callApi(new GetProjectDetailsAPI(id)).then(({ ok, data }) => ok && put({ title: data?.title }));
      callApi(new GetProjectSchemaAPI(id)).then(({ ok, data }) => {
        const schema = ok ? GetProjectSchemaAPI.readResult(data) : null;
        if (schema) put({ colours: coloursOf(schema) });
      });
    });
    return () => {
      live = false;
    };
  }, [id, attempt]);

  // until the effect has run for a new address, the old project's figures are not shown
  return [state.id === id ? state : { loading: true }, () => setAttempt((n) => n + 1)];
}

const coloursOf = (schema) =>
  Object.fromEntries(
    schema.questions.map((q) => [
      q.name,
      Object.fromEntries((q.options || []).filter((o) => o.colour).map((o) => [o.code, o.colour])),
    ])
  );

function Summary({ stats }) {
  const figures = [
    ["Tasks with answers", stats.tasks],
    ["Answers handed in", stats.annotations],
    ["Reviews accepted", stats.reviews],
    ["Median time per answer", duration(stats.median_seconds_per_task)],
  ];
  return (
    <Box role="group" aria-label="Summary" sx={{ mt: 3 }}>
      <Box
        component="dl"
        sx={{ display: "grid", gridTemplateColumns: { xs: "1fr 1fr", md: "repeat(4, 1fr)" }, gap: 2, m: 0 }}
      >
        {figures.map(([name, value]) => (
          <Box key={name} sx={{ borderTop: 3, borderColor: "primary.main", pt: 1 }}>
            <Box component="dt" sx={{ typography: "body2" }}>
              {name}
            </Box>
            <Box
              component="dd"
              sx={{ m: 0, fontSize: "1.75rem", fontWeight: 700, fontFamily: "h3.fontFamily", lineHeight: 1.3 }}
            >
              {value}
            </Box>
          </Box>
        ))}
      </Box>
    </Box>
  );
}

Summary.propTypes = { stats: PropTypes.object.isRequired };

function reviewSentence(review) {
  if (!review) return "Not measured for a removed question.";
  if (!review.compared) return "No reviewed answers yet.";
  return `Reviewers changed ${review.changed} of ${plural(review.compared, "reviewed answer")} (${share(
    review.changed,
    review.compared
  )}).`;
}

function Question({ question, colours, minTasks }) {
  const id = `answers-${question.name}`;
  return (
    <Box component="section" aria-labelledby={id} sx={sectionStyle}>
      <Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1 }}>
        <Typography id={id} component="h2" variant="h5" sx={heading}>
          {question.title}
        </Typography>
        {question.retired && <Chip size="small" label="Removed from the form" />}
      </Box>
      <Typography variant="body2" sx={{ mb: 2 }}>
        {TYPE_NAMES[question.type] || question.type} · {plural(question.answers, "answer")} ·{" "}
        {plural(question.tasks_with_two_or_more, "task")} answered by two or more
      </Typography>
      <Box
        sx={{ display: "grid", gap: 4, gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "minmax(0, 1fr) minmax(0, 1fr)" } }}
      >
        <Box>
          <QuestionStatsTable question={question} colours={colours} />
        </Box>
        <Box>
          <Typography component="h3" variant="body2" sx={{ ...heading, mb: 1 }}>
            Agreement between annotators
          </Typography>
          <AgreementBadge question={question} minTasks={minTasks} />
          <Typography component="h3" variant="body2" sx={{ ...heading, mt: 2, mb: 0.5 }}>
            Changes in review
          </Typography>
          <Typography variant="body2">{reviewSentence(question.review)}</Typography>
          {question.review?.compared > 0 && (
            <Typography variant="body2">
              Counts what differed when a review was accepted. Corrections made after work was sent back are not counted.
            </Typography>
          )}
        </Box>
      </Box>
    </Box>
  );
}

Question.propTypes = {
  question: PropTypes.object.isRequired,
  colours: PropTypes.object,
  minTasks: PropTypes.number.isRequired,
};

function Figures({ stats, colours }) {
  const worked = when(stats.generated_at);
  const nothingToCompare =
    stats.required_annotators_per_task < 2 && stats.questions.every((q) => !q.tasks_with_two_or_more);
  return (
    <>
      {!stats.complete && (
        <Alert severity="warning" sx={{ mt: 3 }}>
          These figures are not complete. The server stopped at its size or time limit, so they may cover only part of
          the project ({plural(stats.tasks, "task")}), and some agreement values may be left out.
        </Alert>
      )}
      <Summary stats={stats} />
      {worked && (
        <Typography variant="body2" sx={{ mt: 1 }}>
          Worked out on {worked}. The server keeps these figures for 5 minutes.
        </Typography>
      )}
      <Typography variant="body2" sx={{ mt: 2, maxWidth: "75ch" }}>
        Counts and agreement use the answers annotators handed in. An answer sent back in review and handed in again
        counts as corrected, so it is not independent of the reviewer. Agreement compares different annotators&apos;
        answers to the same task, and is shown from {stats.min_tasks_for_agreement} tasks with two or more answers.
        {nothingToCompare && " This project asks for one annotator per task, so there is nothing to compare."}
      </Typography>
      {stats.questions.map((question) => (
        <Question
          key={question.name}
          question={question}
          colours={colours?.[question.name]}
          minTasks={stats.min_tasks_for_agreement}
        />
      ))}
    </>
  );
}

Figures.propTypes = { stats: PropTypes.object.isRequired, colours: PropTypes.object };

const AnswersPage = () => {
  const { id } = useParams();
  const role = useSelector((state) => state.fetchLoggedInUserData.data?.role);
  const [{ loading, stats, refusal, title, colours }, retry] = useAnswers(id);
  const heading1 = useRef(null);
  // the button goes while the figures are read again: the focus moves to the heading, not to nowhere
  const tryAgain = () => {
    heading1.current.focus();
    retry();
  };

  return (
    <Card component="main" sx={pageStyle}>
      <Typography component="h1" variant="h3" ref={heading1} tabIndex={-1} sx={heading}>
        Answers
      </Typography>
      {title && (
        <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
          {title}
        </Typography>
      )}
      {loading && (
        <Box role="status" sx={{ display: "flex", alignItems: "center", gap: 1.5, mt: 3, typography: "body2" }}>
          <CircularProgress size={20} aria-hidden="true" /> Reading the answers.
        </Box>
      )}
      {refusal && (
        <Box sx={{ mt: 3 }}>
          <Alert severity="error">{refusal.text}</Alert>
          {refusal.again && (
            <Button variant="outlined" onClick={tryAgain} sx={{ mt: 1.5 }}>
              Try again
            </Button>
          )}
        </Box>
      )}
      {stats && (
        <>
          <Box sx={{ mt: 3, maxWidth: "32rem" }}>
            <DownloadAnswers key={id} projectId={id} role={role} />
          </Box>
          <Figures stats={stats} colours={colours} />
          <Disagreements key={id} projectId={id} />
        </>
      )}
    </Card>
  );
};

export default AnswersPage;
