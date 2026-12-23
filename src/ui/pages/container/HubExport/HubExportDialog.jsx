import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { useSelector } from "react-redux";
import {
  Alert,
  AlertTitle,
  Box,
  Button,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  LinearProgress,
  Tab,
  Tabs,
  Typography,
  useMediaQuery,
  useTheme,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import { tokens } from "../../../theme/tokens";
import Exclusions from "./Exclusions";
import Exports from "./Exports";
import NewExportForm from "./NewExportForm";
import { headingStyle, textStyle } from "./parts";
import { useExportList, useExportOptions } from "./useExports";

const TABS = [
  ["new", "New export"],
  ["exports", "Exports"],
  ["people", "Left-out people"],
];

const tabStyle = {
  minWidth: 0,
  mr: 0,
  px: 0.5,
  fontSize: "0.9375rem",
  fontFamily: tokens.font.label,
  color: tokens.color.ink,
  "&.Mui-selected": { color: tokens.color.forest },
  // the theme sets 1rem for narrow screens, which breaks the three names onto two lines at 360 px
  "@media (max-width:550px)": { fontSize: "0.875rem", mr: 0 },
};

const NewExport = ({ owner, projectId, options, community, listChanges, newName, onCommunity, onBuilt, onUnsure }) => {
  if (!owner) {
    return (
      <Alert severity="info">
        Only the organisation&apos;s owner can build an export, because confirming the contributors&apos; consent is
        theirs. You can see the exports and keep the list of people who are left out.
      </Alert>
    );
  }
  return (
    <>
      {options.error && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button onClick={options.reload}>Try again</Button>}>
          <bdi>{options.error}</bdi>
        </Alert>
      )}
      {!options.data && !options.error && <LinearProgress aria-label="Reading the project" />}
      {options.data &&
        (options.data.namespaces.length ? (
          <NewExportForm
            projectId={projectId}
            options={options}
            community={community}
            listChanges={listChanges}
            newName={newName}
            onCommunity={onCommunity}
            onBuilt={onBuilt}
            onUnsure={onUnsure}
          />
        ) : (
          <Alert severity="warning">
            <AlertTitle>Export to Hugging Face is not switched on</AlertTitle>
            This server has no Hugging Face namespace to export into. Ask the administrator. The exclusion list can be
            kept in the meantime.
          </Alert>
        ))}
    </>
  );
};

NewExport.propTypes = {
  owner: PropTypes.bool.isRequired,
  projectId: PropTypes.string.isRequired,
  options: PropTypes.object.isRequired,
  community: PropTypes.bool.isRequired,
  listChanges: PropTypes.number.isRequired,
  newName: PropTypes.object,
  onCommunity: PropTypes.func.isRequired,
  onBuilt: PropTypes.func.isRequired,
  onUnsure: PropTypes.func.isRequired,
};

/**
 * Export to Hugging Face (cards P5-4a, P5-4b): build the files on this server, read what they hold, send them to a
 * private repository, let the owner make it gated or public, and keep the list of people who are left out.
 */
const HubExportDialog = ({ projectId, projectTitle, organizationId, owner, onClose }) => {
  const theme = useTheme();
  const phone = useMediaQuery(theme.breakpoints.down("sm"));
  const ownOrganization = useSelector((state) => state.fetchLoggedInUserData?.data?.organization?.id);
  const organization = organizationId || ownOrganization;
  const [community, setCommunity] = useState(false);
  const options = useExportOptions(projectId, community);
  const list = useExportList(projectId);
  const [chosen, setTab] = useState(null);
  const [selected, setSelected] = useState(null);
  const [visited, setVisited] = useState(false);
  const [changes, setChanges] = useState(0);
  /** `{ instead }`, a new object each time a new repository name is asked for */
  const [newName, setNewName] = useState(null);

  // the newest export is where the work stands: it is opened first
  useEffect(() => {
    if (chosen !== null || list.jobs === null) return;
    setTab(list.jobs.length ? "exports" : "new");
    if (list.jobs.length) setSelected(list.jobs[0].id);
  }, [chosen, list.jobs]);

  // the tabs share one scrolling part: each starts at its top
  const content = useRef(null);
  useLayoutEffect(() => {
    if (content.current) content.current.scrollTop = 0;
  }, [chosen]);

  const show = (value) => {
    setTab(value);
    if (value === "people") setVisited(true);
  };

  const built = (job) => {
    setSelected(job.id);
    setTab("exports");
    list.reload();
  };

  // the figures, the licences and the open export may all be different now
  const listChanged = () => {
    setChanges((number) => number + 1);
    options.reload();
  };

  const unsure = () => {
    options.reload();
    list.reload();
  };

  const panel = (value, children) => (
    <Box role="tabpanel" id={`hub-export-${value}`} aria-labelledby={`hub-export-tab-${value}`} hidden={chosen !== value}>
      {children}
    </Box>
  );

  return (
    <Dialog
      open
      onClose={onClose}
      fullScreen={phone}
      fullWidth
      maxWidth="md"
      scroll="paper"
      aria-labelledby="hub-export-title"
      PaperProps={{
        sx: {
          bgcolor: tokens.color.paper,
          color: tokens.color.ink,
          borderRadius: phone ? 0 : tokens.radius.md,
          minWidth: 0,
          // the same height on every tab, so that the tabs stay under the pointer
          height: phone ? "100%" : "min(860px, calc(100% - 64px))",
          "& .MuiInputBase-input, & .MuiSelect-select.MuiSelect-select": { fontSize: "1rem" },
        },
      }}
    >
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1, px: { xs: 2, sm: 3 }, pt: 2 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <DialogTitle id="hub-export-title" sx={{ ...headingStyle, fontSize: "1.5rem", fontWeight: 800, p: 0 }}>
            Export to Hugging Face
          </DialogTitle>
          {projectTitle && (
            <Typography variant="body2" sx={{ overflowWrap: "anywhere" }}>
              <bdi>{projectTitle}</bdi>
            </Typography>
          )}
        </Box>
        <IconButton aria-label="Close" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </Box>
      {/* none is selected until it is known where to start, so that a press on any of them counts */}
      <Tabs
        value={chosen || false}
        onChange={(event, value) => show(value)}
        variant="fullWidth"
        aria-label="Export"
        TabIndicatorProps={{ sx: { bgcolor: tokens.color.forest, height: 3 } }}
        sx={{ flex: "none", px: { xs: 2, sm: 3 }, borderBottom: `1px solid ${tokens.color.water}` }}
      >
        {TABS.map(([value, label]) => (
          <Tab
            key={value}
            value={value}
            label={value === "exports" && list.total > 0 ? `${label} (${list.total})` : label}
            id={`hub-export-tab-${value}`}
            aria-controls={`hub-export-${value}`}
            sx={tabStyle}
          />
        ))}
      </Tabs>
      <DialogContent ref={content} sx={{ px: { xs: 2, sm: 3 }, py: 2 }}>
        {/* inside the part that scrolls: on a phone the fixed head stays short */}
        <Typography variant="body2" sx={{ ...textStyle, mb: 2 }}>
          Build the files here and read what they hold. Building sends nothing to Hugging Face. A built version can
          then go to a private repository, and the organisation&apos;s owner can make that gated or public.
        </Typography>
        {chosen === null && <LinearProgress aria-label="Reading the exports" />}
        {panel(
          "new",
          chosen !== null && (
            <NewExport
              owner={owner}
              projectId={projectId}
              options={options}
              community={community}
              listChanges={changes}
              newName={newName}
              onCommunity={setCommunity}
              onBuilt={built}
              onUnsure={unsure}
            />
          )
        )}
        {panel(
          "exports",
          <Exports
            list={list}
            selected={selected}
            onSelect={setSelected}
            changes={changes}
            owner={owner}
            onNewName={(instead) => {
              setNewName({ instead });
              show("new");
            }}
          />
        )}
        {panel(
          "people",
          visited && <Exclusions organizationId={organization} onChanged={listChanged} />
        )}
      </DialogContent>
    </Dialog>
  );
};

HubExportDialog.propTypes = {
  projectId: PropTypes.string.isRequired,
  projectTitle: PropTypes.string,
  organizationId: PropTypes.number,
  owner: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};

export default HubExportDialog;
