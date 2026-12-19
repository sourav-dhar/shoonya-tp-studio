// A fixed set of MUI components rendered under a theme, and the CSS they produce, for the theme pins of 3a-2b.
// The CSS is what reaches the browser: a theme key that no component reads (a dead slot, the v4-shaped copy of a
// duplicate key) changes nothing here, and a live one does. That is what "no visible change" means for a theme edit.
import React from "react";
import { render, act, fireEvent } from "@testing-library/react";
import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";
import { ThemeProvider, createTheme } from "@mui/material/styles";
import {
  AppBar,
  Autocomplete,
  Avatar,
  Box,
  Button,
  CircularProgress,
  Dialog,
  FormControl,
  FormControlLabel,
  Grid,
  IconButton,
  InputLabel,
  List,
  ListItem,
  Menu,
  MenuItem,
  Paper,
  Popover,
  Select,
  Tab,
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableRow,
  Tabs,
  TextField,
  Toolbar,
  Typography,
  Checkbox,
} from "@mui/material";
import MUIDataTable from "mui-datatables";

const noop = () => {};

function Gallery() {
  return (
    <div>
      {["h1", "h2", "h3", "h4", "h5", "h6", "subtitle1", "subtitle2", "body1", "body2", "caption", "lightText"].map((v) => (
        <Typography key={v} variant={v} component="p">
          {v}
        </Typography>
      ))}
      <Box>box</Box>
      <Grid container>
        <Grid item xs={6}>
          grid item
        </Grid>
      </Grid>
      {[
        ["contained", "small", "primary"],
        ["contained", "medium", "primary"],
        ["contained", "large", "primary"],
        ["outlined", "medium", "primary"],
        ["text", "small", "primary"],
        ["contained", "medium", "secondary"],
      ].map(([variant, size, color]) => (
        <Button key={`${variant}${size}${color}`} variant={variant} size={size} color={color}>
          {`${variant} ${size} ${color}`}
        </Button>
      ))}
      <Button variant="contained" startIcon={<CircularProgress color="secondary" size={16} />}>
        loading
      </Button>
      <CircularProgress color="secondary" />
      <IconButton aria-label="icon">i</IconButton>
      <Avatar>A</Avatar>
      <Tabs value={0}>
        <Tab label="selected" />
        <Tab label="other" />
      </Tabs>
      <Tabs value={0} textColor="inherit">
        <Tab label="inherit selected" />
        <Tab label="inherit other" />
      </Tabs>
      <Paper>paper</Paper>
      <Paper elevation={0} variant="outlined">
        outlined
      </Paper>
      <AppBar position="static">
        <Toolbar>bar</Toolbar>
      </AppBar>
      <Table>
        <TableHead>
          <TableRow>
            <TableCell>head</TableCell>
            <TableCell align="right">head</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {[1, 2, 3, 4].map((n) => (
            <TableRow key={n} hover>
              <TableCell>{`row ${n}`}</TableCell>
              <TableCell align="right">cell</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter>
          <TableRow>
            <TableCell>footer</TableCell>
          </TableRow>
        </TableFooter>
      </Table>
      <FormControl size="small">
        <InputLabel size="small" id="g-sel">
          select
        </InputLabel>
        <Select labelId="g-sel" value="a" label="select" size="small" onChange={noop}>
          <MenuItem value="a">a</MenuItem>
        </Select>
      </FormControl>
      <TextField label="field" size="small" placeholder="placeholder" />
      <TextField label="error" error helperText="help" />
      <Autocomplete options={["x", "y"]} renderInput={(params) => <TextField {...params} label="auto" />} />
      <FormControlLabel control={<Checkbox />} label="check label" />
      <List>
        <ListItem>item</ListItem>
      </List>
    </div>
  );
}

function Overlays() {
  return (
    <>
      <Dialog open>
        <Typography>dialog</Typography>
      </Dialog>
      <Menu open anchorEl={document.body}>
        <MenuItem>menu item</MenuItem>
      </Menu>
      <Popover open anchorEl={document.body}>
        popover
      </Popover>
    </>
  );
}

const COLUMNS = ["Name", "Email"];
const DATA = [
  ["ada", "ada@preview.shoonya.invalid"],
  ["bo", "bo@preview.shoonya.invalid"],
];

function DataTable() {
  return (
    <MUIDataTable
      title="data table"
      data={DATA}
      columns={COLUMNS}
      options={{ selectableRows: "none", download: false, print: false, viewColumns: false }}
    />
  );
}

// Equal colours get equal spelling: "white", "#fff" and "#FFFFFF" become "#ffffff" and hex digits are lower-cased.
// Nothing else is touched, so a different colour, value or declaration still shows.
export function normaliseColours(text) {
  return text
    .replace(/(?<![-\w])white(?![-\w(])/gi, "#ffffff")
    .replace(/#fff(?![0-9a-f])/gi, "#ffffff")
    .replace(/#[0-9a-f]{6,8}\b/gi, (hex) => hex.toLowerCase());
}

// Also drops emotion's content hash from class names (css-1abc23-MuiButton-root, tss-1abc23-MUIDataTable-root): the
// hash changes with the spelling of a colour, the rule it names does not.
export function normaliseCss(text) {
  return normaliseColours(text)
    .replace(/\b(css|tss)-[a-z0-9]+(?=[-.\s{,:[>~+)]|$)/g, "$1-H");
}

// Emotion warns about :nth-child in the theme's own table rows on every insertion. That is the theme's, not this
// helper's, and it is the very rule being pinned: keep the output readable, pass every other message through.
function withoutNthChildWarning(fn) {
  const original = console.error; // eslint-disable-line no-console
  console.error = (...args) => { // eslint-disable-line no-console
    if (!String(args[0]).includes("potentially unsafe when doing server-side rendering")) original(...args);
  };
  try {
    return fn();
  } finally {
    console.error = original; // eslint-disable-line no-console
  }
}

// Renders `ui` under `theme` with its own emotion cache, so no rule is left out because an earlier render inserted it.
function emotionCss(theme, ui, interact) {
  const container = document.createElement("div");
  document.head.appendChild(container);
  const cache = createCache({ key: "css", container });
  const result = withoutNthChildWarning(() =>
    render(
      <CacheProvider value={cache}>
        <ThemeProvider theme={theme}>{ui}</ThemeProvider>
      </CacheProvider>
    )
  );
  if (interact) act(() => interact(result));
  const css = Array.from(container.querySelectorAll("style[data-emotion]"))
    .map((tag) => tag.textContent)
    .join("\n");
  result.unmount();
  container.remove();
  return css;
}

// One CSS rule per line, in insertion order, so a snapshot diff names the rule that moved.
function ruleLines(css) {
  return normaliseCss(css)
    .split(/(?<=\})\s*/)
    .map((rule) => rule.trim())
    .filter(Boolean);
}

// What MUI's own default theme produces, for `linesNotIn`: the rules a snapshot should hold are the ones the app's
// theme adds or changes. A rule the theme stops changing drops out of the snapshot and fails it, so removing a live
// override is as visible as adding one.
export const DEFAULT_THEME = createTheme();

// The rules (one per line) of `lines` that `other` does not have.
export function linesNotIn(lines, other) {
  const known = new Set(other);
  return lines.filter((line) => !known.has(line)).join("\n");
}

export const galleryCss = (theme) => ruleLines(emotionCss(theme, <Gallery />));

export const overlayCss = (theme) => ruleLines(emotionCss(theme, <Overlays />));

// A data table with its filter panel open. mui-datatables styles itself with tss-react, which keeps one cache of its
// own ("tss", in document.head), so its rules cannot be isolated per render: `tssCss()` is everything it holds so far,
// and a test compares what each render added.
export const dataTableCss = (theme) =>
  ruleLines(
    emotionCss(theme, <DataTable />, ({ getAllByRole }) =>
      fireEvent.click(getAllByRole("button", { name: /filter/i })[0])
    )
  );

export const tssCss = () =>
  ruleLines(
    Array.from(document.head.querySelectorAll('style[data-emotion="tss"]'))
      .map((tag) => tag.textContent)
      .join("\n")
  );
