import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { Autocomplete, Box, Button, TextField, Typography } from "@mui/material";
import GetCustomProjectsAPI from "../../../../redux/actions/api/AnnotationSchema/GetCustomProjects";
import GetProjectSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/GetProjectSchema";
import ValidateSchemaAPI from "../../../../redux/actions/api/AnnotationSchema/ValidateSchema";
import ProblemSummary from "./ProblemSummary";
import callApi from "./callApi";
import { readFormFile, withoutServerMarks } from "./formFile";

const NOT_LOADED = "This file was not loaded.";
const NOT_READ = "The form of that project could not be read.";

const count = (number, noun) => `${number} removed ${noun}${number === 1 ? "" : "s"}`;

/** What the person is told about the parts that did not come along. */
function leftOut({ questions, options }) {
  const parts = [questions && count(questions, "question"), options && count(options, "option")].filter(Boolean);
  if (!parts.length) return "";
  return ` ${parts.join(" and ")} ${questions + options === 1 ? "was" : "were"} left out.`;
}

/**
 * The person's projects with custom questions, asked for when the list is first opened. `short` says that it is the
 * list for the Admin role, which the usual route refuses.
 */
function useProjects() {
  const [list, setList] = useState({ status: "idle", rows: [] });
  const load = async () => {
    if (list.status === "loading" || list.status === "ready") return;
    setList({ status: "loading", rows: [] });
    let answer = await callApi(new GetCustomProjectsAPI());
    // only for that refusal: after a failure the shorter list would pass for the whole one
    const short = answer.status === 400;
    if (short) answer = await callApi(new GetCustomProjectsAPI({ everyType: true }));
    const rows = answer.ok ? GetCustomProjectsAPI.readResult(answer.data) : null;
    setList(rows ? { status: "ready", rows, short } : { status: "failed", rows: [] });
  };
  return [list, load];
}

/** What the open list says when it has no row to show. */
function emptyText({ status, rows }) {
  if (status === "failed") return "Your projects could not be read. Close this and open it to try again.";
  return rows.length ? "No project matches." : "No project with custom questions.";
}

const projectLabel = (project) =>
  `${project.title} (project ${project.id}${project.archived ? ", archived" : ""})`;

/** The server's judgement of a request body that holds `schema`. */
async function check(schema, body) {
  const { status, data } = await callApi(new ValidateSchemaAPI(schema), { body });
  return ValidateSchemaAPI.readResult(status, data);
}

/**
 * The server's judgement of a file, and the schema it then takes. The file goes first as it is written: the server's
 * parser refuses what JSON.parse lets through (a key twice, a number too large). One with the server's marks is then
 * checked again without them.
 */
async function checkFile({ document, text }) {
  const { document: schema, ...removed } = withoutServerMarks(document);
  try {
    let checked = await check(document, `{"schema":${text}}`);
    const readable = checked.valid || checked.problems.length > 0;
    if (readable && JSON.stringify(schema) !== JSON.stringify(document)) checked = await check(schema);
    return { checked, schema, removed };
  } catch (error) {
    // nested too deeply to be written out again
    return { checked: { valid: false, message: "It is not a form." }, schema, removed };
  }
}

/**
 * Start from another project's form, or from a JSON file (card P2-5). `onStart` says that the person has asked for a
 * form and gives back a function that says whether that is still the latest one asked for. `onForm({name, schema,
 * note})` gets a form to put in the builder: the builder asks before it replaces anything. `formKey` changes when the
 * builder takes a new form.
 */
const ReuseForm = ({ onStart, onForm, note, formKey }) => {
  const [projects, loadProjects] = useProjects();
  const [project, setProject] = useState(null);
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState(null); // {message, problems, more}
  const input = useRef(null);
  // what was said about a file is not about the form that came after it
  useEffect(() => setFailure(null), [formKey]);

  const start = (doing) => {
    const current = onStart();
    setFailure(null);
    setBusy(doing);
    return current;
  };

  const fail = (message, result) => setFailure({ message, problems: result?.problems || [], more: result?.more || 0 });

  const copyProject = async () => {
    const { id, title } = project;
    const current = start("Reading the project's form.");
    const { ok, data } = await callApi(new GetProjectSchemaAPI(id));
    setBusy("");
    if (!current()) return;
    const schema = ok ? GetProjectSchemaAPI.readResult(data) : null;
    if (!schema) {
      const why = data?.message || data?.detail;
      return fail(why ? `${NOT_READ} ${why}` : NOT_READ);
    }
    const { document, ...removed } = withoutServerMarks(schema);
    return onForm({ name: title, schema: document, note: `Loaded the form of “${title}”.${leftOut(removed)}` });
  };

  const loadFile = async (file) => {
    const current = start("Checking the file.");
    const read = await readFormFile(file);
    const result = read.ok ? await checkFile(read) : null;
    setBusy("");
    if (!current()) return;
    if (!result) return fail(`${NOT_LOADED} ${read.message}`);
    const { checked, schema, removed } = result;
    // the numbers in the problems skip what was left out
    if (!checked.valid) return fail(`${NOT_LOADED} ${checked.message}${leftOut(removed)}`, checked);
    // the server has accepted it, so it has the shape the builder reads
    return onForm({ name: file.name, schema, note: `Loaded the file “${file.name}”.${leftOut(removed)}` });
  };

  return (
    <Box>
      <Typography variant="body2" sx={{ mb: 2, maxWidth: "75ch" }}>
        Copy the form of another project, or load one you saved as a file. Questions and options that were removed from
        a running project are left out.
      </Typography>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center" }}>
        <Autocomplete
          id="schema-reuse-project"
          size="small"
          sx={{ width: { xs: "100%", sm: 360 } }}
          options={projects.rows}
          value={project}
          onChange={(event, value) => setProject(value)}
          onOpen={loadProjects}
          loading={projects.status === "loading"}
          loadingText="Reading your projects."
          noOptionsText={emptyText(projects)}
          getOptionLabel={projectLabel}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          renderOption={(props, option) => (
            <li {...props} key={option.id} style={{ overflowWrap: "anywhere" }}>
              {projectLabel(option)}
            </li>
          )}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Project with custom questions"
              helperText={projects.short ? "Your role is shown only published projects that are not archived." : undefined}
            />
          )}
        />
        {/* busy is not `disabled`: that would drop the keyboard focus */}
        <Button
          variant="outlined"
          disabled={!project}
          aria-disabled={busy ? true : undefined}
          onClick={busy ? undefined : copyProject}
        >
          Start from this project&apos;s form
        </Button>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center", mt: 2 }}>
        <Button
          variant="outlined"
          aria-disabled={busy ? true : undefined}
          onClick={busy ? undefined : () => input.current.click()}
        >
          Load a form file
        </Button>
        <Typography variant="body2">A JSON file of at most 64 KB. The server checks it.</Typography>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          data-testid="schema-file"
          hidden
          onChange={(event) => {
            const [file] = event.target.files;
            // so that the same file can be chosen again
            event.target.value = "";
            if (file) loadFile(file);
          }}
        />
      </Box>
      {/* always there, so that what appears in it is announced */}
      <Box role="status" sx={{ overflowWrap: "anywhere" }}>
        {(busy || note) && (
          <Typography variant="body2" sx={{ mt: 2 }}>
            {busy || note}
          </Typography>
        )}
      </Box>
      {failure && (
        <Box sx={{ mt: 2, display: "flex", flexDirection: "column" }}>
          {/* no places to go to: the problems are the file's, not the form's on screen */}
          <ProblemSummary result={failure} schema={{}} places={[]} onGo={() => {}} />
        </Box>
      )}
    </Box>
  );
};

ReuseForm.propTypes = {
  onStart: PropTypes.func.isRequired,
  onForm: PropTypes.func.isRequired,
  note: PropTypes.string.isRequired,
  formKey: PropTypes.object,
};

export default ReuseForm;
