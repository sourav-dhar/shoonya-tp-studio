import { useId } from "react";
import {
  Box,
  Button,
  Drawer,
  IconButton,
  InputAdornment,
  Link,
  TextField,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import { Link as RouterLink } from "react-router-dom";
import { translate } from "../../../../config/localisation";
import tokens from "../../../theme/tokens";
import CustomizedSnackbars from "../../component/common/Snackbar";
import useLogin from "../UserManagement/useLogin";

/**
 * Right-hand sheet holding the login form. MUI's modal Drawer supplies the
 * focus trap, Escape and backdrop handling; Enter submits through the form.
 */
export default function LoginSheet({ open, onClose }) {
  const headingId = useId();
  const {
    credentials,
    setField,
    showPassword,
    toggleShowPassword,
    submit,
    snackbar,
    closeSnackbar,
  } = useLogin();

  const handleSubmit = (event) => {
    event.preventDefault();
    submit();
  };

  const handleChange = (event) => {
    setField(event.target.name, event.target.value);
  };

  return (
    <Drawer
      anchor="right"
      open={open}
      onClose={onClose}
      PaperProps={{
        role: "dialog",
        "aria-modal": "true",
        "aria-labelledby": headingId,
        sx: {
          width: { xs: "100%", sm: 420 },
          maxWidth: "100%",
          boxSizing: "border-box",
          backgroundColor: tokens.color.paper,
          color: tokens.color.ink,
          padding: { xs: tokens.space(3), sm: tokens.space(4) },
        },
      }}
    >
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          marginBottom: tokens.space(3),
        }}
      >
        <Typography
          id={headingId}
          component="h2"
          variant="h4"
          sx={{ fontWeight: 600, fontSize: "1.75rem !important" }}
        >
          Log in
        </Typography>
        <IconButton aria-label="Close" onClick={onClose} edge="end">
          <CloseIcon />
        </IconButton>
      </Box>

      <Box
        component="form"
        onSubmit={handleSubmit}
        noValidate
        sx={{ display: "flex", flexDirection: "column", gap: tokens.space(2) }}
      >
        <TextField
          fullWidth
          id={`${headingId}-email`}
          name="email"
          label="Email"
          type="text"
          autoFocus
          value={credentials.email}
          onChange={handleChange}
          placeholder={translate("enterEmailId")}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          inputProps={{ inputMode: "email" }}
        />
        <TextField
          fullWidth
          id={`${headingId}-password`}
          name="password"
          label="Password"
          type={showPassword ? "text" : "password"}
          value={credentials.password}
          onChange={handleChange}
          placeholder={translate("enterPassword")}
          autoComplete="current-password"
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  edge="end"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={toggleShowPassword}
                  onMouseDown={(event) => event.preventDefault()}
                >
                  {showPassword ? <VisibilityOff /> : <Visibility />}
                </IconButton>
              </InputAdornment>
            ),
          }}
        />
        <Box sx={{ textAlign: "right" }}>
          <Link
            component={RouterLink}
            to="/forgot-password"
            underline="always"
            sx={{ color: tokens.color.forest, fontSize: "0.875rem" }}
          >
            {translate("forgotPassword")}
          </Link>
        </Box>
        <Button
          type="submit"
          variant="contained"
          size="large"
          fullWidth
          sx={{
            backgroundColor: tokens.color.forest,
            color: tokens.color.white,
            borderRadius: tokens.radius.md,
            textTransform: "none",
            fontFamily: tokens.font.label,
            "&:hover": { backgroundColor: tokens.color.forestDeep },
          }}
        >
          Log in
        </Button>
      </Box>

      <CustomizedSnackbars
        open={snackbar.open}
        handleClose={closeSnackbar}
        anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
        variant={snackbar.variant}
        message={snackbar.message}
      />
    </Drawer>
  );
}
