import React, { useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  Alert,
  Autocomplete,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  LinearProgress,
  TextField,
  Typography,
} from "@mui/material";
import {
  AddExclusionAPI,
  ListExclusionsAPI,
  RemoveExclusionAPI,
} from "../../../../redux/actions/api/Hub/HubExportAPI";
import GetOragnizationUsersAPI from "../../../../redux/actions/api/Organization/GetOragnizationUsers";
import { tokens } from "../../../theme/tokens";
import callApi from "../AnnotationSchema/callApi";
import { when } from "./exportModel";
import { headingStyle, textStyle } from "./parts";
import { PATIENCE, messageOf } from "./useExports";

export const REVEALS =
  "Publishing a new version after this list changes can reveal who it was: comparing the two versions shows which " +
  "rows went or came back, and Hugging Face keeps earlier versions in its history.";

const nameOf = (person) => person?.name || person?.email || "A deleted account";
const memberName = (member) =>
  `${member.first_name || ""} ${member.last_name || ""}`.trim() || member.username || member.email;

/** The whole list, page by page (200 a page). */
async function readAll() {
  const found = [];
  for (let page = 1; ; page += 1) {
    const answer = await callApi(new ListExclusionsAPI(page), PATIENCE);
    if (answer.status !== 200 || !answer.data?.results) return { error: messageOf(answer) };
    found.push(...answer.data.results);
    if (!answer.data.next) return { found };
  }
}

/** The people whose work never leaves in an export of the organisation (owner decision D3). */
const Exclusions = ({ organizationId, onChanged }) => {
  const [list, setList] = useState({ entries: null, error: "" });
  const [members, setMembers] = useState({ found: [], error: "" });
  const [person, setPerson] = useState(null);
  const [reason, setReason] = useState("");
  const [result, setResult] = useState(null);
  /** `entry` stays while the window fades out, so that its words do not change; `taken` is its one answer */
  const [asking, setAsking] = useState({ open: false, entry: null });
  const taken = useRef(true);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const live = useRef(true);
  const heading = useRef(null);

  const read = useCallback(async () => {
    const { found, error } = await readAll();
    if (!live.current) return;
    if (error) {
      setList((before) => ({ entries: before.entries, error }));
    } else {
      // a superuser is sent every organisation's list
      const own = found.filter((entry) => !organizationId || entry.organization_id === organizationId);
      setList({ entries: own, error: "" });
    }
  }, [organizationId]);

  const readMembers = useCallback(async () => {
    if (!organizationId) return;
    const answer = await callApi(new GetOragnizationUsersAPI(organizationId), PATIENCE);
    if (!live.current) return;
    if (answer.ok && Array.isArray(answer.data)) setMembers({ found: answer.data, error: "" });
    else setMembers({ found: [], error: messageOf(answer) });
  }, [organizationId]);

  useEffect(() => {
    live.current = true;
    read();
    readMembers();
    return () => {
      live.current = false;
    };
  }, [read, readMembers]);

  /** One change at a time; the list is read again from the server after it. */
  const change = async (api, done) => {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    setResult(null);
    const answer = await callApi(api, PATIENCE);
    sending.current = false;
    if (!live.current) return false;
    setBusy(false);
    const ok = [200, 201, 204].includes(answer.status);
    setResult(ok ? { severity: "success", message: done } : { severity: "error", message: messageOf(answer) });
    // also after a refusal: the change may have been made all the same
    await read();
    onChanged();
    return ok;
  };

  const add = async (event) => {
    event.preventDefault();
    if (!person) return;
    const ok = await change(
      new AddExclusionAPI({ user_id: person.id, reason: reason.trim() }),
      `${memberName(person)} was added to the list.`
    );
    if (ok) {
      setPerson(null);
      setReason("");
    }
  };

  const ask = (entry) => {
    // one change at a time: a removal asked for during another would be dropped
    if (sending.current) return;
    taken.current = false;
    setAsking({ open: true, entry });
  };
  const keep = () => setAsking((before) => ({ ...before, open: false }));

  const remove = async () => {
    if (taken.current) return;
    taken.current = true;
    const { entry } = asking;
    keep();
    const ok = await change(new RemoveExclusionAPI(entry.id), `${nameOf(entry.user)} was taken off the list.`);
    // the button that asked is gone with its line
    if (ok) heading.current?.focus();
  };

  const listed = new Set((list.entries || []).map((entry) => entry.user?.id));
  const offered = members.found.filter((member) => !listed.has(member.id));

  return (
    <>
      <Typography variant="body2" sx={textStyle}>
        For people who said no. The list is for your whole organisation, not only this project: a task that someone on
        it worked on, as annotator, reviewer or super checker, is left out of every export.
      </Typography>
      <Alert severity="warning" sx={{ mt: 1.5 }}>
        {REVEALS}
      </Alert>

      <Box component="form" noValidate onSubmit={add} sx={{ mt: 2, display: "flex", flexDirection: "column", gap: 1.5 }}>
        <Autocomplete
          size="small"
          options={offered}
          value={person}
          onChange={(event, value) => setPerson(value)}
          isOptionEqualToValue={(option, value) => option.id === value.id}
          getOptionLabel={(member) => `${memberName(member)} (${member.email})`}
          renderInput={(params) => (
            <TextField
              {...params}
              label="Person"
              helperText="Members of your organisation. For someone who has left, ask the server's administrator."
            />
          )}
        />
        {members.error && (
          <Alert severity="error" action={<Button onClick={readMembers}>Read the members again</Button>}>
            The members could not be read, so nobody can be picked. <bdi>{members.error}</bdi>
          </Alert>
        )}
        <TextField
          size="small"
          label="Reason (optional)"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          inputProps={{ maxLength: 500 }}
        />
        <Button
          type="submit"
          variant="contained"
          aria-disabled={!person || busy}
          sx={{ alignSelf: { xs: "stretch", sm: "flex-start" }, "&[aria-disabled=true]": { opacity: 0.6 } }}
        >
          Add to the list
        </Button>
      </Box>

      <Box role="status" sx={{ mt: 1.5 }}>
        {result?.severity === "success" && (
          <Typography variant="body2" sx={{ ...textStyle, fontWeight: 700 }}>
            <bdi>{result.message}</bdi>
          </Typography>
        )}
      </Box>
      {result?.severity === "error" && (
        <Alert severity="error">
          <bdi>{result.message}</bdi>
        </Alert>
      )}

      <Typography
        ref={heading}
        tabIndex={-1}
        component="h3"
        id="hub-excluded-title"
        sx={{ ...headingStyle, fontSize: "1.125rem", mt: 3, mb: 1 }}
      >
        People left out of every export
      </Typography>
      {list.error && (
        <Alert severity="error" action={<Button onClick={read}>Try again</Button>}>
          <bdi>{list.error}</bdi>
        </Alert>
      )}
      {list.entries === null && !list.error && <LinearProgress aria-label="Reading the list" />}
      {list.entries?.length === 0 && <Typography variant="body2">Nobody is on the list.</Typography>}
      {list.entries?.length > 0 && (
        <Box component="ul" aria-labelledby="hub-excluded-title" sx={{ listStyle: "none", m: 0, p: 0 }}>
          {list.entries.map((entry) => (
            <Box
              component="li"
              key={entry.id}
              sx={{
                display: "flex",
                flexWrap: "wrap",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 1,
                py: 1,
                borderTop: `1px solid ${tokens.color.water}`,
              }}
            >
              <Box sx={{ minWidth: 0, flex: "1 1 14rem" }}>
                <Typography variant="body2" sx={{ ...textStyle, fontWeight: 700 }}>
                  <bdi>{nameOf(entry.user)}</bdi>
                </Typography>
                <Typography variant="body2" sx={textStyle}>
                  <bdi>{entry.user?.email}</bdi> · added {when(entry.created_at)}
                  {entry.reason && (
                    <>
                      {" · "}
                      <bdi>{entry.reason}</bdi>
                    </>
                  )}
                </Typography>
              </Box>
              <Button
                variant="outlined"
                aria-label={`Remove ${nameOf(entry.user)}`}
                aria-disabled={busy}
                onClick={() => ask(entry)}
              >
                Remove
              </Button>
            </Box>
          ))}
        </Box>
      )}

      <Dialog open={asking.open} onClose={keep} aria-labelledby="hub-remove-title">
        <DialogTitle id="hub-remove-title" sx={{ ...headingStyle, overflowWrap: "anywhere" }}>
          Take <bdi>{nameOf(asking.entry?.user)}</bdi> off the list?
        </DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ ...textStyle, mb: 1.5 }}>
            Their work can go out again in later exports. Do this only if they have agreed.
          </Typography>
          <Typography variant="body2" sx={textStyle}>
            {REVEALS}
          </Typography>
        </DialogContent>
        <DialogActions sx={{ flexWrap: "wrap", gap: 1 }}>
          <Button autoFocus onClick={keep}>
            Keep on the list
          </Button>
          <Button variant="contained" color="error" onClick={remove}>
            Take off the list
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

Exclusions.propTypes = { organizationId: PropTypes.number, onChanged: PropTypes.func.isRequired };

export default Exclusions;
