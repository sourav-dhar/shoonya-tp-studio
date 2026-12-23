import React, { useRef, useState } from "react";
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

/** The person's projects with custom questions, asked for when the list is first opened. */
function useProjects() {
  const [list, setList] = useState({ status: "idle", rows: [] });
  const load = async () => {
    if (list.status === "loading" || list.status === "ready") return;
    setList({ status: "loading", rows: [] });
    let answer = await callApi(new GetCustomProjectsAPI());
    if (!answer.ok) answer = await callApi(new GetCustomProjectsAPI({ everyType: true }));
    const rows = answer.ok ? GetCustomProjectsAPI.readResult(answer.data) : null;
    setList(rows ? { status: "ready", rows } : { status: "failed", rows: [] });
  };
  return [list, load];
}

const EMPTY = {
  failed: "Your projects could not be read. Close this and open it to try again.",
  ready: "No project with custom questions.",
};

const projectLabel = (project) =>
  `${project.title} (project ${project.id}${project.archived ? ", archived" : ""})`;

/**
 * Start from another project's form, or from a JSON file (card P2-5). `onStart` says that the person has asked for a
 * form and gives back a function that says whether that is still the latest one asked for. `onForm({name, schema,
 * note})` gets a form to put in the builder: the builder asks before it replaces anything.
 */
const ReuseForm = ({ onStart, onForm, note }) => {
  const [projects, loadProjects] = useProjects();
  const [project, setProject] = useState(null);
  const [busy, setBusy] = useState("");
  const [failure, setFailure] = useState(null); // {message, problems, more}
  const input = useRef(null);
  // the builder's state has moved on by the time an answer arrives
  const give = useRef(onForm);
  give.current = onForm;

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
    return give.current({ name: title, schema: document, note: `Loaded the form of “${title}”.${leftOut(removed)}` });
  };

  const loadFile = async (file) => {
    const current = start("Checking the file.");
    const read = await readFormFile(file);
    let checked = null;
    let taken = null;
    if (read.ok) {
      try {
        taken = withoutServerMarks(read.document);
        const { status, data } = await callApi(new ValidateSchemaAPI(taken.document));
        checked = ValidateSchemaAPI.readResult(status, data);
      } catch (error) {
        // nested too deeply to be written out again
        checked = { valid: false, message: "It is not a form." };
      }
    }
    setBusy("");
    if (!current()) return;
    if (!read.ok) return fail(`${NOT_LOADED} ${read.message}`);
    if (!checked.valid) return fail(`${NOT_LOADED} ${checked.message}`, checked);
    // the server has accepted it, so it has the shape the builder reads
    const { document, ...removed } = taken;
    return give.current({ name: file.name, schema: document, note: `Loaded the file “${file.name}”.${leftOut(removed)}` });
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
          noOptionsText={EMPTY[projects.status] || EMPTY.ready}
          getOptionLabel={projectLabel}
          isOptionEqualToValue={(a, b) => a.id === b.id}
          renderOption={(props, option) => (
            <li {...props} key={option.id} style={{ overflowWrap: "anywhere" }}>
              {projectLabel(option)}
            </li>
          )}
          renderInput={(params) => <TextField {...params} label="Project with custom questions" />}
        />
        <Button variant="outlined" disabled={!project || Boolean(busy)} onClick={copyProject}>
          Start from this project&apos;s form
        </Button>
      </Box>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 2, alignItems: "center", mt: 2 }}>
        <Button variant="outlined" disabled={Boolean(busy)} onClick={() => input.current.click()}>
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
};

export default ReuseForm;
