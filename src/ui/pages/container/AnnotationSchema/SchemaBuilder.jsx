import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useSearchParams } from "react-router-dom";
import { Alert, Box, Button, Card, Typography } from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import GetDatasetColumnsAPI from "../../../../redux/actions/api/AnnotationSchema/GetDatasetColumns";
import GetSchemaPresetsAPI from "../../../../redux/actions/api/AnnotationSchema/GetSchemaPresets";
import ValidateSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/ValidateSchema";
import AskDialog from "./AskDialog";
import { AddButton, CheckedField, ProblemsContext } from "./Checked";
import FieldListEditor from "./FieldListEditor";
import PresetPicker from "./PresetPicker";
import ProblemSummary from "./ProblemSummary";
import QuestionEditor from "./QuestionEditor";
import ReuseForm from "./ReuseForm";
import SchemaPreview from "./SchemaPreview";
import { LockContext, NO_LOCKS } from "./locks";
import callApi from "./callApi";
import { formFileName, formFileText } from "./formFile";
import { ADD_FIELD, ADD_QUESTION, inputId, sectionTitle, tooLong } from "./layout";
import { messageAt, placeProblems, stillThere } from "./problems";
import { emptySchema, schemaReducer, toSchema } from "./schemaModel";

const embeddedStyle = {
  // a stacking level of its own, below the header's: the fields' floating labels scroll under it, not over it
  position: "relative",
  zIndex: 0,
  minWidth: 0,
  // one size in text boxes and lists (the theme gives them 20px and 14px); 16px also keeps a phone from zooming in
  "& .MuiInputBase-input, & .MuiSelect-select.MuiSelect-select": { fontSize: "1rem" },
};
export const pageStyle = {
  ...embeddedStyle,
  boxSizing: "border-box",
  maxWidth: "calc(100vw - 40px)",
  p: { xs: 2, md: 5 },
};

/** Focus a control after the next change of the form: the first of the ids that exists and is enabled. */
function useFocusAfterChange(state) {
  const pending = useRef(null);
  useEffect(() => {
    if (!pending.current) return;
    const found = pending.current.map((id) => document.getElementById(id)).find((el) => el && !el.disabled);
    pending.current = null;
    found?.focus();
  }, [state]);
  return useCallback((...ids) => {
    pending.current = ids;
  }, []);
}

/** The ready-made forms, and a way to ask again when the request failed. `wanted` is false where none are offered. */
function usePresets(wanted) {
  const [presets, setPresets] = useState({ status: "loading", rows: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!wanted) return undefined;
    let live = true;
    setPresets({ status: "loading", rows: [] });
    callApi(new GetSchemaPresetsAPI()).then(({ ok, data }) => {
      if (!live) return;
      setPresets(ok && Array.isArray(data) ? { status: "ready", rows: data } : { status: "failed", rows: [] });
    });
    return () => {
      live = false;
    };
  }, [wanted, attempt]);
  return [presets, () => setAttempt((n) => n + 1)];
}

const NO_DATASET = {
  page: "No dataset is chosen (add ?dataset= and its number to the address), so type the column names by hand.",
  step: "Choose a dataset above to pick its columns. Until then you can type the column names by hand.",
};

/** The same document, whatever the order of its keys. */
const sameDocument = (a, b) => {
  const sorted = (key, value) =>
    value && typeof value === "object" && !Array.isArray(value)
      ? Object.fromEntries(Object.keys(value).sort().map((name) => [name, value[name]]))
      : value;
  return JSON.stringify(a, sorted) === JSON.stringify(b, sorted);
};

/** The columns of the chosen dataset. Without them the column names are typed. */
function useColumns(datasetId, noDataset) {
  const [columns, setColumns] = useState({ rows: [], notice: "" });
  useEffect(() => {
    if (!datasetId) {
      setColumns({ rows: [], notice: noDataset });
      return undefined;
    }
    let live = true;
    setColumns({ rows: [], notice: "Reading the dataset's columns." });
    callApi(new GetDatasetColumnsAPI(datasetId)).then(({ ok, data }) => {
      if (!live) return;
      if (ok && Array.isArray(data)) {
        setColumns({ rows: data, notice: data.length ? "" : `Dataset ${datasetId} has no records yet.` });
      } else {
        const why = data?.message ? ` ${data.message}` : "";
        setColumns({
          rows: [],
          notice: `The columns of dataset ${datasetId} could not be read.${why} You can type the column names by hand.`,
        });
      }
    });
    return () => {
      live = false;
    };
  }, [datasetId, noDataset]);
  return columns;
}

/** Hands `text` to the browser as a file to keep. */
function download(name, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  // not at once: some browsers read the address after the click
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const Section = ({ id, title, children }) => (
  <Box component="section" aria-labelledby={id} sx={{ borderTop: 1, borderColor: "divider", pt: 3, mt: 4 }}>
    <Typography id={id} component="h2" variant="h5" sx={sectionTitle}>
      {title}
    </Typography>
    {children}
  </Box>
);

Section.propTypes = { id: PropTypes.string.isRequired, title: PropTypes.string.isRequired, children: PropTypes.node };

const NO_CHECK = { busy: false, result: null, schema: null, of: null };

/** The builder's first state: empty, or the form that is being changed. */
function firstState({ initial, reserved, locked }) {
  if (!initial) return emptySchema();
  return schemaReducer(emptySchema(), { type: "loadPreset", schema: initial, reserved, locked });
}

/** Which rows are locked: those the form had when it was loaded, if it has annotations. */
function useLockedRows(state, locked) {
  const [had] = useState(() => {
    const rows = [...state.fields, ...state.questions, ...state.questions.flatMap((q) => q.options || q.labels || [])];
    return new Set(rows.map((row) => row.id));
  });
  return useMemo(() => (locked ? { on: true, row: (id) => had.has(id) } : NO_LOCKS), [had, locked]);
}

/**
 * The form builder (card P2-1b): what annotators see and what they answer, edited with form controls only. Nothing is
 * stored here: the server checks the draft. On its own page the dataset is named in the address. `embedded` in the
 * create-project page (card P2-2b) it takes `datasetId`, tells `onCheck` whether the server takes the draft
 * (`{schema, valid, presetId}`), and shows the problems of a refused create (`refusal`).
 *
 * With `mode="evolve"` (card P2-3) it changes the form of a running project: it starts from `initial` (without the
 * server's marks; `reserved` names what was removed), offers no other starting point, locks what annotations have made
 * permanent (`locked`), tells `onDraft` the schema as it is, and ends with the caller's `actions` instead of its own.
 */
const SchemaBuilder = ({
  embedded = false,
  datasetId: chosen,
  onCheck,
  refusal,
  mode,
  initial,
  reserved,
  locked,
  onDraft,
  actions,
}) => {
  const evolve = mode === "evolve";
  const [params] = useSearchParams();
  const datasetId = embedded || evolve ? chosen || null : params.get("dataset");
  const [state, dispatch] = useReducer(schemaReducer, { initial, reserved, locked }, firstState);
  const locks = useLockedRows(state, locked);
  const focus = useFocusAfterChange(state);
  const [presets, retryPresets] = usePresets(!evolve);
  let noDataset = embedded ? NO_DATASET.step : NO_DATASET.page;
  // a running project's columns are only worth a word when there are some to pick
  if (evolve) noDataset = "";
  const columns = useColumns(locked ? null : datasetId, noDataset);
  const [check, setCheck] = useState(NO_CHECK);
  const [ask, setAsk] = useState(null);
  const [loaded, setLoaded] = useState(null); // the preset just loaded, before any change
  const [used, setUsed] = useState(null); // the ready-made form the draft started from
  const loading = useRef(false);
  const checks = useRef(0); // only the answer to the latest check of the form on screen is shown
  const asked = useRef(0); // the latest form asked for, so that a late answer does not take its place
  const [note, setNote] = useState(""); // what was last loaded from a project or a file
  const [saved, setSaved] = useState(null); // {name, of} of the file made, or {refused, of}
  const [arrived, setArrived] = useState(null); // {name, form} from a project or a file, not yet taken up

  useEffect(() => {
    if (loading.current) {
      loading.current = false;
      setLoaded(state);
    }
  }, [state]);

  // the problems of a refused create go beside their controls, if the form is still the one that was sent
  useEffect(() => {
    if (!refusal?.problems.length) {
      // the running project's page has asked again since
      if (evolve) setCheck(NO_CHECK);
      return;
    }
    const schema = toSchema(state);
    if (JSON.stringify(schema) !== refusal.sent) return;
    checks.current += 1;
    const result = { valid: false, problems: refusal.problems, more: refusal.more, message: refusal.message };
    setCheck({ busy: false, result, schema, of: state });
  }, [refusal]); // eslint-disable-line react-hooks/exhaustive-deps

  // tied to the rows of the form that was checked, so that they stay with them when rows move
  const placed = useMemo(() => (check.result ? placeProblems(check.result.problems, check.of) : []), [check]);
  const problemAt = useCallback((slot) => messageAt(placed, slot, state), [placed, state]);

  const changed =
    state !== loaded && Boolean(state.title || state.instructions || state.fields.length || state.questions.length);

  const startForm = () => {
    asked.current += 1;
    const mine = asked.current;
    return () => mine === asked.current;
  };

  /** Puts `form` in the builder: `preset` is the ready-made one it is, if it is one. */
  const loadForm = ({ schema, preset = null, note: said = "" }) => {
    loading.current = true;
    checks.current += 1;
    setAsk(null);
    setCheck(NO_CHECK);
    setSaved(null);
    setNote(said);
    setUsed(preset);
    // a ready-made form taken after a project or file was asked for is the later choice
    if (preset) {
      startForm();
      setArrived(null);
    }
    dispatch({ type: "loadPreset", schema });
  };

  const chooseForm = (name, form) => {
    if (!changed) return loadForm(form);
    return setAsk({
      title: "Replace your form?",
      text: `“${name}” takes the place of the form you have. Your changes are not saved anywhere.`,
      yes: "Replace it",
      no: "Keep my form",
      onYes: () => loadForm(form),
    });
  };

  const choosePreset = (preset) => chooseForm(preset.title, { schema: preset.schema, preset });

  // a form that arrives while a question is open waits for the answer, and is judged against the form as it is then
  useEffect(() => {
    if (!arrived || ask) return;
    setArrived(null);
    chooseForm(arrived.name, arrived.form);
  }, [arrived, ask]); // eslint-disable-line react-hooks/exhaustive-deps

  const removeQuestion = (question, index) => {
    const remove = () => {
      setAsk(null);
      focus(ADD_QUESTION);
      dispatch({ type: "removeQuestion", id: question.id });
    };
    const typed = question.title || (question.options || question.labels || []).some((o) => o.label);
    // their conditions go with it
    const dependents = state.questions.flatMap((q, i) => (q.visible_when?.question === question.id ? [i + 1] : []));
    const answered = locks.row(question.id);
    if (!typed && !dependents.length && !answered) return remove();
    const freed = dependents.length
      ? ` Question${dependents.length > 1 ? "s" : ""} ${dependents.join(", ")} ${dependents.length > 1 ? "are" : "is"} then always shown.`
      : "";
    const name = question.title ? `“${question.title}”` : "This question";
    return setAsk({
      title: `Remove question ${index + 1}?`,
      text: answered
        ? `${name} stops being shown to annotators. Answers already given are kept. Once published, it cannot be put back.${freed}`
        : `${name} and its answers are removed from the form.${freed}`,
      yes: "Remove it",
      no: "Keep it",
      onYes: remove,
    });
  };

  const removeField = (field, index) => {
    const remove = () => {
      setAsk(null);
      focus(ADD_FIELD);
      dispatch({ type: "removeField", id: field.id });
    };
    const numbers = (keys) => state.questions.flatMap((q, i) => (keys.some((key) => q[key] === field.id) ? [i + 1] : []));
    const pointing = numbers(["target", "prefill_field"]);
    const suggested = numbers(["suggestion_field", "suggestion_score_field"]);
    if (!pointing.length && !suggested.length) return remove();
    const named = (list) => `question${list.length > 1 ? "s" : ""} ${list.join(", ")}`;
    const said = [
      pointing.length &&
        `It is used by ${named(pointing)}. Without it they point at the main text and lose any text filled in from it.`,
      suggested.length && `It holds the suggestion or its score of ${named(suggested)}, which lose it.`,
    ];
    return setAsk({
      title: `Remove field ${index + 1}?`,
      text: said.filter(Boolean).join(" "),
      yes: "Remove it",
      no: "Keep it",
      onYes: remove,
    });
  };

  const runCheck = async () => {
    const schema = toSchema(state);
    const of = state;
    checks.current += 1;
    const mine = checks.current;
    setCheck({ busy: true, result: null, schema: null, of: null });
    setSaved(null);
    const { status, data } = await callApi(new ValidateSchemaAPI(schema));
    if (mine !== checks.current) return null;
    const result = ValidateSchemaAPI.readResult(status, data);
    setCheck({ busy: false, result, schema, of });
    return { result, schema, of };
  };

  // only what the server takes is saved, so that every saved file can be loaded again
  const save = async () => {
    const checked = await runCheck();
    if (!checked) return;
    const { result, schema, of } = checked;
    if (!result.valid) {
      const refused = result.problems.length
        ? "The form was not saved: a file is made only from a form without problems."
        : "The form was not saved, because the server did not check it.";
      setSaved({ refused, of });
      return;
    }
    const name = formFileName(schema.title);
    download(name, formFileText(schema));
    setSaved({ name, of });
  };

  const goTo = (ids) => {
    const control = ids.map((id) => document.getElementById(id)).find((el) => el && !el.disabled);
    if (!control) return;
    control.focus({ preventScroll: true });
    // in the middle of the window: at the top it would be behind the shell's header
    control.scrollIntoView?.({ block: "center" });
  };

  const titleError = tooLong(state.title, 120);
  const instructionsError = tooLong(state.instructions, 4000);
  const schema = toSchema(state);
  const draft = JSON.stringify(schema);
  useEffect(() => {
    onDraft?.(draft);
  }, [draft]); // eslint-disable-line react-hooks/exhaustive-deps
  // the server records a preset's id only for a form that is that preset
  const presetId = used && sameDocument(schema, used.schema) ? used.id : undefined;

  const builder = (
    <LockContext.Provider value={locks}>
      <ProblemsContext.Provider value={problemAt}>
      <Box sx={{ maxWidth: 960 }}>
        {!embedded && !evolve && (
          <>
            <Typography component="h1" variant="h3" sx={{ fontWeight: 700, mb: 1 }}>
              Form builder
            </Typography>
            <Typography variant="body2" sx={{ maxWidth: "70ch" }}>
              Choose what annotators see and what they answer, then let the server check it. Nothing is stored on the
              server by this page, but you can save the form as a file. To make a project with your form, open a
              workspace, choose “Add New Annotation Project” and the category “Custom”.
            </Typography>
          </>
        )}

        {!evolve && (
          <>
          <Section id="schema-presets" title="Start from a ready-made form">
            {presets.status === "loading" && (
              <Typography variant="body2" role="status">
                Loading the ready-made forms.
              </Typography>
            )}
            {presets.status === "failed" && (
              <Alert
                severity="warning"
                role="status"
                action={
                  <Button color="inherit" onClick={retryPresets}>
                    Try again
                  </Button>
                }
              >
                The ready-made forms could not be loaded.
              </Alert>
            )}
            {presets.status === "ready" && <PresetPicker presets={presets.rows} onUse={choosePreset} />}
          </Section>

          <Section id="schema-reuse" title="Start from another project or a file">
            <ReuseForm
              onStart={startForm}
              onForm={({ name, ...form }) => setArrived({ name, form })}
              note={note}
              formKey={loaded}
            />
          </Section>
          </>
        )}

        <Section id="schema-about" title="About the form">
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mt: 1 }}>
            <CheckedField
              id="schema-title"
              label="Form title"
              required
              value={state.title}
              hint={titleError}
              onChange={(e) => dispatch({ type: "setDetails", changes: { title: e.target.value } })}
            />
            <CheckedField
              id="schema-instructions"
              label="Instructions (optional)"
              multiline
              minRows={3}
              value={state.instructions}
              hint={instructionsError}
              onChange={(e) => dispatch({ type: "setDetails", changes: { instructions: e.target.value } })}
            />
          </Box>
        </Section>

        <Section id="schema-fields" title="What annotators see">
          {columns.notice && (
            <Typography variant="body2" role="status" sx={{ mb: 2 }}>
              {columns.notice}
            </Typography>
          )}
          <FieldListEditor
            state={state}
            columns={columns.rows}
            dispatch={dispatch}
            focus={focus}
            onRemove={removeField}
          />
        </Section>

        <Section id="schema-questions" title="Questions">
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, mb: 2 }}>
            {state.questions.map((question, index) => (
              <QuestionEditor
                key={question.id}
                state={state}
                question={question}
                index={index}
                dispatch={dispatch}
                focus={focus}
                onRemove={() => removeQuestion(question, index)}
              />
            ))}
          </Box>
          {!state.questions.length && (
            <Typography variant="body2" sx={{ mb: 2 }}>
              No questions yet. A form needs at least one.
            </Typography>
          )}
          <AddButton
            id={ADD_QUESTION}
            startIcon={<AddIcon />}
            onClick={() => {
              focus(inputId({ id: `r${state.nextId}` }));
              dispatch({ type: "addQuestion" });
            }}
          >
            Add question
          </AddButton>
        </Section>

        <Section id="schema-check" title={evolve ? "Publish a new version" : "Check the form"}>
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2, alignItems: "flex-start" }}>
            {/* always there, so that what appears in it is announced; problems announce themselves (role alert) */}
            {/* empty, it is taken out of the column's gaps but stays known to screen readers */}
            <Box role="status" sx={{ alignSelf: "stretch", "&:empty": { position: "absolute" } }}>
              {/* the running project's page says this itself */}
              {!evolve && check.result && check.of !== state && (
                <Typography variant="body2" sx={{ mb: 1 }}>
                  You have changed the form since this check. Check it again.
                </Typography>
              )}
              {check.result?.valid && (
                <Alert severity="success" role="presentation">
                  The server found no problems.
                </Alert>
              )}
            </Box>
            {check.result && !check.result.valid && (
              <ProblemSummary
                result={check.result}
                schema={check.schema}
                places={placed.map((p) => (p.focus && stillThere(p, state) ? p.focus : null))}
                onGo={goTo}
              />
            )}
            {actions || (
              <>
                {/* not `disabled` while busy: that would drop the keyboard focus */}
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2 }}>
                  <Button variant="contained" aria-disabled={check.busy} onClick={check.busy ? undefined : runCheck}>
                    {check.busy ? "Checking…" : "Check the form"}
                  </Button>
                  <Button variant="outlined" aria-disabled={check.busy} onClick={check.busy ? undefined : save}>
                    Save the form as a file
                  </Button>
                </Box>
                <Box role="status" sx={{ overflowWrap: "anywhere", "&:empty": { position: "absolute" } }}>
                  {saved?.name && (
                    <Typography variant="body2">
                      {`Saved as ${saved.name}.`}
                      {saved.of !== state && " Changes made since you pressed Save are not in it."}
                    </Typography>
                  )}
                  {saved?.refused && saved.of === state && <Typography variant="body2">{saved.refused}</Typography>}
                </Box>
              </>
            )}
          </Box>
        </Section>

        <SchemaPreview
          schema={schema}
          datasetId={datasetId}
          alwaysCheck={embedded}
          onCheck={onCheck && ((checked) => onCheck({ ...checked, presetId }))}
        />
      </Box>
      </ProblemsContext.Provider>

      <AskDialog
        open={Boolean(ask)}
        title={ask?.title || ""}
        text={ask?.text || ""}
        yes={ask?.yes || ""}
        no={ask?.no || ""}
        onYes={ask?.onYes || (() => {})}
        onNo={() => setAsk(null)}
      />
    </LockContext.Provider>
  );

  if (embedded || evolve) return <Box sx={embeddedStyle}>{builder}</Box>;
  return (
    // the shell's container is 40px wider than the window (content-box padding), so the card is held to the window
    <Card component="main" sx={pageStyle}>
      {builder}
    </Card>
  );
};

SchemaBuilder.propTypes = {
  embedded: PropTypes.bool,
  datasetId: PropTypes.string,
  onCheck: PropTypes.func,
  refusal: PropTypes.shape({
    message: PropTypes.string,
    problems: PropTypes.array,
    more: PropTypes.number,
    sent: PropTypes.string,
  }),
  mode: PropTypes.oneOf(["evolve"]),
  initial: PropTypes.shape({ fields: PropTypes.array, questions: PropTypes.array }),
  reserved: PropTypes.shape({ questions: PropTypes.array, codes: PropTypes.object }),
  locked: PropTypes.bool,
  onDraft: PropTypes.func,
  actions: PropTypes.node,
};

export default SchemaBuilder;
