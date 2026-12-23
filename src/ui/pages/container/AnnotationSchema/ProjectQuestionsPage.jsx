import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useParams } from "react-router-dom";
import { Alert, Box, Button, Card, Typography } from "@mui/material";
import DiffProjectSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/DiffProjectSchema";
import PublishProjectSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/PublishProjectSchema";
import AskDialog from "./AskDialog";
import ChangeList from "./ChangeList";
import SchemaBuilder, { pageStyle } from "./SchemaBuilder";
import VersionHistory from "./VersionHistory";
import callApi from "./callApi";
import { describeChange, removalsOf } from "./changeWords";
import { LockNote } from "./locks";
import useProjectForm from "./useProjectForm";

const NOTHING_TO_SHOW = {
  none: "This project has no custom questions.",
  forbidden: "Only people who can change this project can edit its questions.",
};
const NO_ANSWER_TO_PUBLISH =
  "The server did not answer, so it is not known whether the version was published. Reload the latest version to see.";

const why = (data, otherwise) => data?.message || data?.detail || otherwise;

/** What the dry run found, in one sentence. */
function summary({ changes }, version) {
  if (!changes.length) return `There is nothing to publish: the form is the same as version ${version}.`;
  const total = `${changes.length} change${changes.length === 1 ? "" : "s"}`;
  const refused = changes.filter((c) => !c.allowed).length;
  if (refused) return `${refused} of ${total} ${refused === 1 ? "is" : "are"} refused. Undo what is refused, then check again.`;
  const warnings = changes.filter((c) => c.warning).length;
  return `${total}, ${warnings ? `${warnings} with a warning` : "all allowed"}.`;
}

/** The two buttons, what the server said about the draft, and what happened to the last publish. */
const Publishing = ({ projectId, form, draft, onDiscard, onReload, onPublished, onProblems }) => {
  const { active, annotated, unchanged } = form;
  const version = active.version;
  const [check, setCheck] = useState(null); // {of: draft, result} or {of, message}
  const [busy, setBusy] = useState("");
  const [stale, setStale] = useState("");
  const [ask, setAsk] = useState(null);
  const [notRead, setNotRead] = useState(false);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const current = check?.of === draft;
  const result = check?.result;
  const dirty = draft !== null && draft !== unchanged;
  const mayPublish = Boolean(current && result?.allowed && result.changes.length && !stale && !busy);

  const staleWith = (number) =>
    setStale(
      `The questions were changed in the meantime${number ? `: version ${number} is in use now` : ""}. Your changes are still on this page, but they cannot be published over it.`
    );

  /** The server's refusals that both routes share. */
  const refused = (of, status, data, otherwise) => {
    if (status === 400 && data?.problems?.length) {
      setCheck(null);
      onProblems({ sent: of, problems: data.problems, more: data.more || 0, message: why(data, otherwise) });
    } else if (status === 409) staleWith(data?.current_version);
    else setCheck({ of, message: why(data, otherwise) });
  };

  const runCheck = async () => {
    const of = draft;
    setNotRead(false);
    setBusy("check");
    setCheck(null);
    onProblems(null);
    const { status, data } = await callApi(new DiffProjectSchemaAPI(projectId, JSON.parse(of), version));
    if (!mounted.current) return;
    setBusy("");
    if (status === 200 && Array.isArray(data?.changes)) setCheck({ of, result: data });
    else refused(of, status, data, "The changes could not be checked.");
  };

  const publish = async () => {
    const of = draft;
    setAsk(null);
    setBusy("publish");
    const { status, data } = await callApi(new PublishProjectSchemaAPI(projectId, JSON.parse(of), version));
    if (!mounted.current) return;
    if (status === 201) {
      const after = JSON.parse(of);
      const said = result.changes.map((change) => describeChange(change, form.schema, after, result).title);
      onPublished({ version: data.version, changes: said });
      // the page starts again from the new version, which takes this part with it: not over what was typed since
      const shown = await onReload(() => latestDraft.current === of);
      if (shown || !mounted.current) return;
      setBusy("");
      setCheck(null);
      setStale(
        latestDraft.current === of
          ? `Version ${data.version} is published, but it could not be read back. Reload the latest version before changing more.`
          : `Version ${data.version} is published. What you changed after you pressed Publish is not in it. Reload the latest version before changing more.`
      );
      return;
    }
    setBusy("");
    if (status === 409 && Array.isArray(data?.changes)) {
      // refused changes mean there are annotations now; the counts of the dry run were made without them
      const late = result.has_annotations ? {} : { has_annotations: true, usage: {}, answers: {} };
      setCheck({ of, result: { ...result, ...late, allowed: false, changes: data.changes }, message: data.message });
    } else if (status === 0) setStale(NO_ANSWER_TO_PUBLISH);
    else refused(of, status, data, "The version was not published.");
  };

  const confirmPublish = () => {
    const removals = removalsOf(result.changes);
    if (!removals) return publish();
    return setAsk({
      title: `Publish version ${version + 1}?`,
      text: `This removes ${removals} from the form. Answers already given are kept, but what is removed cannot be put back.`,
      yes: "Publish",
      no: "Not yet",
      onYes: publish,
    });
  };

  const discard = () =>
    setAsk({
      title: "Discard your changes?",
      text: `The form goes back to version ${version}. Nothing of your changes is kept.`,
      yes: "Discard",
      no: "Keep my changes",
      onYes: onDiscard,
    });

  const reload = () => {
    const go = async () => {
      setAsk(null);
      setNotRead(false);
      const shown = await onReload();
      if (!shown && mounted.current) setNotRead(true);
    };
    if (!dirty) return go();
    return setAsk({
      title: "Reload the latest version?",
      text: "Your changes on this page are lost.",
      yes: "Reload",
      no: "Keep my changes",
      onYes: go,
    });
  };

  let said = "";
  if (check && !current) said = "You have changed the form since this check. Check it again.";
  else if (result && !check.message) said = summary(result, version);
  // saved by somebody while the page was open: what is locked here is out of date
  const nowAnnotated = !annotated && result?.has_annotations;

  return (
    <>
      <Box role="status" sx={{ alignSelf: "stretch", "&:empty": { position: "absolute" } }}>
        {said && <Typography variant="body2">{said}</Typography>}
      </Box>
      {stale && (
        <Alert severity="warning" sx={{ alignSelf: "stretch" }}>
          {stale}
          <Box sx={{ mt: 1 }}>
            <Button variant="outlined" color="inherit" onClick={reload}>
              Reload the latest version
            </Button>
          </Box>
        </Alert>
      )}
      {notRead && (
        <Alert severity="error" sx={{ alignSelf: "stretch" }}>
          The latest version could not be loaded. Try again.
        </Alert>
      )}
      {check?.message && (
        <Alert severity="error" sx={{ alignSelf: "stretch" }}>
          {check.message}
        </Alert>
      )}
      {nowAnnotated && (
        <Alert severity="info" sx={{ alignSelf: "stretch" }}>
          Annotations have been saved since this page was loaded, so fewer changes are possible. Reload to see what is
          locked.
          <Box sx={{ mt: 1 }}>
            <Button variant="outlined" color="inherit" onClick={reload}>
              Reload
            </Button>
          </Box>
        </Alert>
      )}
      {result?.changes.length > 0 && <ChangeList result={result} before={form.schema} after={JSON.parse(check.of)} />}
      {result?.changes.length > 0 && result.has_annotations && (
        <Typography variant="caption">Counts are of annotations, including drafts, reviews and super checks.</Typography>
      )}
      {/* not `disabled` while busy: that would drop the keyboard focus */}
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
        <Button variant="outlined" aria-disabled={Boolean(busy)} onClick={busy || draft === null ? undefined : runCheck}>
          {busy === "check" ? "Checking…" : "Check changes"}
        </Button>
        <Button
          variant="contained"
          disabled={!mayPublish && busy !== "publish"}
          aria-disabled={!mayPublish}
          aria-describedby="schema-publish-help"
          onClick={mayPublish ? confirmPublish : undefined}
        >
          {busy === "publish" ? "Publishing…" : `Publish version ${version + 1}`}
        </Button>
        {dirty && !busy && (
          <Button variant="text" onClick={discard}>
            Discard my changes
          </Button>
        )}
      </Box>
      <Typography id="schema-publish-help" variant="body2">
        Publishing opens once “Check changes” finds only changes that are allowed. Annotators see the new version from
        the next task they open.
      </Typography>
      <AskDialog
        open={Boolean(ask)}
        title={ask?.title || ""}
        text={ask?.text || ""}
        yes={ask?.yes || ""}
        no={ask?.no || ""}
        onYes={ask?.onYes || (() => {})}
        onNo={() => setAsk(null)}
      />
    </>
  );
};

Publishing.propTypes = {
  projectId: PropTypes.string.isRequired,
  form: PropTypes.shape({
    active: PropTypes.shape({ version: PropTypes.number.isRequired }).isRequired,
    annotated: PropTypes.bool.isRequired,
    schema: PropTypes.object.isRequired,
    unchanged: PropTypes.string.isRequired,
  }).isRequired,
  draft: PropTypes.string,
  onDiscard: PropTypes.func.isRequired,
  onReload: PropTypes.func.isRequired,
  onPublished: PropTypes.func.isRequired,
  onProblems: PropTypes.func.isRequired,
};

/** What the last publish did; it takes the focus, which was on a button that is gone. */
const Published = ({ published }) => {
  const box = useRef(null);
  useEffect(() => {
    box.current?.focus();
  }, [published]);
  return (
    <Alert severity="success" ref={box} tabIndex={-1} sx={{ mt: 2, maxWidth: 960, "& .MuiAlert-message": { minWidth: 0 } }}>
      <Box component="p" sx={{ m: 0, fontWeight: 700 }}>{`Version ${published.version} is published.`}</Box>
      <Box component="ul" sx={{ mt: 1, mb: 0, pl: 2.5, overflowWrap: "anywhere" }}>
        {published.changes.map((change) => (
          <li key={change}>{change}</li>
        ))}
      </Box>
    </Alert>
  );
};

Published.propTypes = {
  published: PropTypes.shape({ version: PropTypes.number, changes: PropTypes.array }).isRequired,
};

/** The page of one project; it is made anew for another one. */
const Questions = ({ id }) => {
  const [form, reload, retry] = useProjectForm(id);
  const [draft, setDraft] = useState(null); // the builder's schema as JSON
  const [problems, setProblems] = useState(null);
  const [published, setPublished] = useState(null);
  const [discards, setDiscards] = useState(0);
  const heading = useRef(null);
  const ready = form.status === "ready";

  // the button that was pressed is gone with the old form
  useEffect(() => {
    if (discards) heading.current.focus();
  }, [discards]);

  const startAgain = () => {
    setDraft(null);
    setProblems(null);
  };

  /** Resolves to whether the page shows the version just read. */
  const onReload = async (wanted) => {
    const shown = await reload(wanted);
    if (shown) {
      startAgain();
      // after a publish the success message stays, and has the focus
      if (!wanted) {
        setPublished(null);
        heading.current.focus();
      }
    }
    return shown;
  };

  return (
    <Card component="main" sx={pageStyle}>
      <Box sx={{ maxWidth: 960 }}>
        <Typography component="h1" variant="h3" ref={heading} tabIndex={-1} sx={{ fontWeight: 700, mb: 1 }}>
          Questions
        </Typography>
        {form.status === "loading" && (
          <Typography variant="body2" role="status">
            Loading the questions.
          </Typography>
        )}
        {NOTHING_TO_SHOW[form.status] && <Alert severity="info">{NOTHING_TO_SHOW[form.status]}</Alert>}
        {form.status === "failed" && (
          <Alert
            severity="warning"
            action={
              <Button color="inherit" onClick={retry}>
                Try again
              </Button>
            }
          >
            The questions could not be loaded.
          </Alert>
        )}
        {ready && (
          <>
            <Typography variant="body2" sx={{ overflowWrap: "anywhere", mb: 2 }}>
              {`${form.title ? `${form.title}. ` : ""}Version ${form.active.version} is in use.`}
            </Typography>
            {form.archived && <Alert severity="info">This project is archived, so its questions cannot be changed.</Alert>}
            {!form.archived && form.annotated && (
              <LockNote>
                This project has annotations, so parts of the form are locked. A question or option you remove is no
                longer shown, and the answers already given are kept. Once published, a removal cannot be undone.
              </LockNote>
            )}
          </>
        )}
        {published && <Published published={published} />}
      </Box>
      {ready && !form.archived && (
        <SchemaBuilder
          key={`${form.load} ${discards}`}
          mode="evolve"
          initial={form.schema}
          reserved={form.reserved}
          locked={form.annotated}
          datasetId={form.datasetId}
          onDraft={setDraft}
          refusal={problems}
          actions={
            <Publishing
              key={`${form.load} ${discards}`}
              projectId={id}
              form={form}
              draft={draft}
              onProblems={setProblems}
              onReload={onReload}
              onPublished={setPublished}
              onDiscard={() => {
                startAgain();
                setDiscards((n) => n + 1);
              }}
            />
          }
        />
      )}
      {ready && <VersionHistory versions={form.versions} active={form.active} />}
    </Card>
  );
};

Questions.propTypes = { id: PropTypes.string.isRequired };

/**
 * The "Questions" page of a running custom project (card P2-3, design spec B.11): change the form in the builder,
 * check the effect with the server's dry run, publish the next version, and see the versions there have been.
 */
const ProjectQuestionsPage = () => {
  const { id } = useParams();
  return <Questions key={id} id={id} />;
};

export default ProjectQuestionsPage;
