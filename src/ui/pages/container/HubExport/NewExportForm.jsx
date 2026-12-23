import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  FormControlLabel,
  LinearProgress,
  MenuItem,
  Radio,
  RadioGroup,
  TextField,
  Typography,
} from "@mui/material";
import { CreateExportAPI } from "../../../../redux/actions/api/Hub/HubExportAPI";
import callApi from "../AnnotationSchema/callApi";
import { count, creditsOf, repoNameProblem } from "./exportModel";
import { Check, Part, textStyle } from "./parts";
import { Why, reachOf } from "./Licensing";
import { PATIENCE, messageOf } from "./useExports";

const radioStyle = { height: "auto", "& .MuiFormControlLabel-label": { fontSize: "0.875rem" } };

/** What the build will take, as far as it can be told before building. */
const Summary = ({ data }) => (
  <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
    <Typography variant="body2" sx={textStyle}>
      {data.finished_tasks === 0
        ? "No finished task with a final answer yet, so there is nothing to export."
        : `${count(data.finished_tasks)} finished ${data.finished_tasks === 1 ? "task has" : "tasks have"} a final answer.`}
      {data.excluded_people > 0 &&
        ` ${count(data.excluded_people)} ${data.excluded_people === 1 ? "person is" : "people are"} on the exclusion list.`}
    </Typography>
    {data.sources.map((source) => (
      <Typography key={`${source.repo_id} ${source.license}`} variant="body2" sx={textStyle}>
        {count(source.records)} from <bdi>{source.repo_id}</bdi>, licence{" "}
        <bdi>{source.license || "not stated"}</bdi>
      </Typography>
    ))}
  </Box>
);

Summary.propTypes = { data: PropTypes.object.isRequired };

/**
 * The questions before a build, and the confirmation of consent the server asks for with each one. Building makes
 * files on this server only.
 */
const NewExportForm = ({ projectId, options, community, listChanges, newName, onCommunity, onBuilt, onUnsure }) => {
  const { data, loading } = options;
  const [repoName, setRepoName] = useState("");
  const [namespace, setNamespace] = useState("");
  const [annotatorCodes, setAnnotatorCodes] = useState(false);
  const [removeContacts, setRemoveContacts] = useState(true);
  const [leaveOutGuidance, setLeaveOutGuidance] = useState(false);
  const [leftOut, setLeftOut] = useState([]);
  const [credits, setCredits] = useState("");
  const [picked, setPicked] = useState(null);
  /** what was ticked: neither a new statement nor a changed exclusion list is confirmed by an old tick */
  const [confirmed, setConfirmed] = useState(null);
  const [nameProblem, setNameProblem] = useState("");
  const [refusal, setRefusal] = useState(null);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const nameField = useRef(null);
  const offered = useRef(false);

  // the repository of the last export: the usual next step is a new version of it
  useEffect(() => {
    if (offered.current) return;
    offered.current = true;
    const [space, name] = (data.repositories[0] || "").split("/");
    if (name && data.namespaces.includes(space)) {
      setNamespace(space);
      setRepoName(name);
    }
  }, [data]);

  // sent here because a repository's history stops it being published: its name is not offered again
  useEffect(() => {
    if (!newName) return;
    setRepoName("");
    setNameProblem("");
    nameField.current.focus();
  }, [newName]);

  const space = data.namespaces.includes(namespace) ? namespace : data.namespaces[0];
  const { licensing, consent } = data;
  const license = licensing.choices.includes(picked) ? picked : licensing.default;
  const statement = `${consent.statement_version}:${listChanges}`;
  const agreed = confirmed === statement;
  // the figures and licences on the screen must be those of what is ticked
  const outOfStep = loading || Boolean(options.error) || options.community !== community;
  const blocked = !agreed || outOfStep || data.finished_tasks === 0;

  const submit = async (event) => {
    event.preventDefault();
    if (blocked || sending.current) return;
    const problem = repoNameProblem(repoName);
    setNameProblem(problem);
    if (problem) {
      nameField.current.focus();
      return;
    }
    sending.current = true;
    setBusy(true);
    setRefusal(null);
    const answer = await callApi(
      new CreateExportAPI({
        project_id: Number(projectId),
        repo_name: repoName,
        namespace: space,
        consent: { confirmed: true, statement_version: consent.statement_version },
        options: {
          annotator_codes: annotatorCodes,
          remove_contacts: removeContacts,
          leave_out_guidance: leaveOutGuidance,
          community_texts: community,
          leave_out_fields: data.fields.map((field) => field.name).filter((name) => leftOut.includes(name)),
          credit_names: creditsOf(credits),
          license,
        },
      }),
      PATIENCE
    );
    sending.current = false;
    setBusy(false);
    if (answer.status === 201 && answer.data?.id) {
      setConfirmed(null);
      onBuilt(answer.data);
      return;
    }
    if ([0, 502, 504].includes(answer.status)) {
      setRefusal({
        title: "It is not known whether the export was started",
        message: `${messageOf(answer)} Look under Exports before asking again.`,
      });
    } else {
      setRefusal({ title: "The export was not started", message: messageOf(answer) });
    }
    // the statement, the lists or the licences may have changed since they were read
    onUnsure();
  };

  const toggleField = (name, on) => setLeftOut((names) => (on ? [...names, name] : names.filter((n) => n !== name)));

  return (
    <Box component="form" noValidate onSubmit={submit}>
      <Summary data={data} />

      <Part title="Where it will go" level="h3">
        <Box sx={{ display: "flex", flexDirection: { xs: "column", sm: "row" }, gap: 2, alignItems: "flex-start" }}>
          {data.namespaces.length > 1 && (
            <TextField
              select
              id="hub-export-namespace"
              size="small"
              label="Namespace"
              value={space}
              onChange={(event) => setNamespace(event.target.value)}
              sx={{ minWidth: 200, width: { xs: "100%", sm: "auto" } }}
            >
              {data.namespaces.map((name) => (
                <MenuItem key={name} value={name}>
                  {name}
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField
            size="small"
            fullWidth
            required
            label="Repository name"
            inputRef={nameField}
            value={repoName}
            onChange={(event) => {
              setRepoName(event.target.value);
              setNameProblem("");
            }}
            error={Boolean(nameProblem)}
            helperText={
              nameProblem ||
              (newName
                ? `It will be ${space}/${repoName || "name"}. Give a name other than ${newName.instead}.`
                : `It will be ${space}/${repoName || "name"}. Use the same name for a new version.`)
            }
            inputProps={{ autoCapitalize: "none", autoCorrect: "off", spellCheck: false }}
          />
        </Box>
      </Part>

      <Part title="What goes into it" level="h3">
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5 }}>
          <Check
            checked={removeContacts}
            onChange={(event) => setRemoveContacts(event.target.checked)}
            label="Take e-mail addresses and phone numbers out of the texts"
            hint="It does not find names, postal addresses or numbers written in words. Read the texts before publishing."
          />
          <Check
            checked={annotatorCodes}
            onChange={(event) => setAnnotatorCodes(event.target.checked)}
            label="Mark who answered with numbered codes (annotator_01, …)"
            hint="Never names. The codes are drawn anew for every export."
          />
          <Check
            checked={leaveOutGuidance}
            onChange={(event) => setLeaveOutGuidance(event.target.checked)}
            label="Leave out the form's instructions, descriptions and placeholders"
          />
          {data.fields.map((field) => (
            <Check
              key={field.name}
              checked={leftOut.includes(field.name)}
              onChange={(event) => toggleField(field.name, event.target.checked)}
              label={
                <>
                  Leave out the column <bdi>{field.title}</bdi>
                </>
              }
            />
          ))}
          <TextField
            multiline
            minRows={2}
            maxRows={6}
            fullWidth
            size="small"
            label="Names to credit (optional)"
            value={credits}
            onChange={(event) => setCredits(event.target.value)}
            helperText="One name on each line, only of people who asked to be named, written as they want it."
            sx={{ mt: 1 }}
          />
        </Box>
      </Part>

      <Part title="Licence and visibility" level="h3">
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, alignItems: "flex-start" }}>
          {data.own_texts > 0 && (
            <Check
              checked={community}
              onChange={(event) => onCommunity(event.target.checked)}
              label={
                data.own_texts === 1
                  ? "Our community wrote the 1 text that is not from Hugging Face"
                  : `Our community wrote the ${count(data.own_texts)} texts that are not from Hugging Face`
              }
              hint="Say so only if it is true: it decides which licence is possible."
            />
          )}
          {licensing.choices.length > 0 ? (
            <RadioGroup aria-label="Licence" value={license} onChange={(event) => setPicked(event.target.value)}>
              {licensing.choices.map((id) => (
                <FormControlLabel key={id} value={id} control={<Radio size="small" />} label={id} sx={radioStyle} />
              ))}
            </RadioGroup>
          ) : (
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              Private only: no licence will be stated.
            </Typography>
          )}
          <Why licensing={licensing} />
          <Typography variant="body2" sx={textStyle}>
            {reachOf(licensing.visibility)}
          </Typography>
        </Box>
      </Part>

      <Part title="Consent" level="h3">
        <Check
          checked={agreed}
          onChange={(event) => setConfirmed(event.target.checked ? statement : null)}
          label={consent.statement}
        />
        <Typography variant="caption" component="p" sx={{ ...textStyle, pl: 4 }}>
          Your name and the time are stored with this export.
        </Typography>
      </Part>

      <Box sx={{ mt: 3, display: "flex", flexDirection: "column", gap: 1.5, alignItems: "flex-start" }}>
        {refusal && (
          <Alert severity="error" sx={{ alignSelf: "stretch" }}>
            <AlertTitle>{refusal.title}</AlertTitle>
            <bdi>{refusal.message}</bdi>
          </Alert>
        )}
        {busy && <LinearProgress aria-label="Asking for the export" sx={{ alignSelf: "stretch" }} />}
        {/* `aria-disabled` and not `disabled`: the button keeps the keyboard's focus */}
        <Button
          type="submit"
          variant="contained"
          aria-disabled={blocked || busy}
          sx={{ width: { xs: "100%", sm: "auto" }, "&[aria-disabled=true]": { opacity: 0.6 } }}
        >
          Build the export
        </Button>
        <Typography variant="body2" sx={textStyle}>
          {!agreed && "Confirm the statement above to build."}
          {agreed && outOfStep && "What is shown above is not up to date yet, so nothing can be built."}
          {agreed && !outOfStep && "This makes the files on this server, for you to read through."}
        </Typography>
      </Box>
    </Box>
  );
};

NewExportForm.propTypes = {
  projectId: PropTypes.string.isRequired,
  options: PropTypes.shape({
    data: PropTypes.object.isRequired,
    loading: PropTypes.bool,
    error: PropTypes.string,
    community: PropTypes.bool,
  }).isRequired,
  community: PropTypes.bool.isRequired,
  /** how often the exclusion list was changed while the window was open */
  listChanges: PropTypes.number.isRequired,
  newName: PropTypes.shape({ instead: PropTypes.string.isRequired }),
  onCommunity: PropTypes.func.isRequired,
  onBuilt: PropTypes.func.isRequired,
  onUnsure: PropTypes.func.isRequired,
};

export default NewExportForm;
