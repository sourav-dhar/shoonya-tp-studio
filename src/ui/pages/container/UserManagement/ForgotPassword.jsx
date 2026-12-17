import React, {  useState } from "react";
import Box from "@mui/material/Box";
import Link from "@mui/material/Link";
import Button from "../../component/common/Button";
import OutlinedTextField from "../../component/common/OutlinedTextField";
import AuthShell, { alertWhen } from "./AuthShell";
import { EMAIL_ERROR } from "./authCopy";
import ForgotPasswordAPI from "../../../../redux/actions/api/UserManagement/ForgotPassword";
import { useDispatch } from "react-redux";
import CustomizedSnackbars from "../../component/common/Snackbar";

const ForgotPassword = () => {
  const dispatch = useDispatch();
  const [loading, setLoading] = useState(false);
  const [values, setValues] = useState({
    email: "",
  });
  const [error, setError] = useState({
    email: false,
  });
  const [snackbar, setSnackbarInfo] = useState({
    open: false,
    message: "",
    variant: "success",
  });

  const handleChange = (prop) => (event) => {
    setValues({ ...values, [prop]: event.target.value });
    setError({ ...error, [prop]: false });
  };
  const ForgotPassword = {
    email: values.email.toLowerCase(),
  };
  const handleSubmit = async () => {
    setLoading(true);
    let obj = new ForgotPasswordAPI(ForgotPassword);
    const res = await fetch(obj.apiEndPoint(), {
        method: "POST",
        body: JSON.stringify(obj.getBody()),
        headers: obj.getHeaders().headers,
    });
    const resp = await res.json();
    setLoading(false);
    if (res.ok) {
        setSnackbarInfo({
            open: true,
            message: resp?.message,
            variant: "success",
        })
    } else {
        setSnackbarInfo({
            open: true,
            message: resp?.message,
            variant: "error",
        })
    }
  }
  const ValidateEmail = (mail) => {
    if (
      /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/.test(
        mail
      )
    ) {
      return true;
    } else {
      return false;
    }
  };
  const handleforgotPassword = () => {
    if (!ValidateEmail(values.email)) {
      setError({ ...error, email: true });
    } else {
      handleSubmit();
      setValues({
        email: "",
      });
      setLoading(true);
    }
  };

  const renderSnackBar = () => {
    return (
      <CustomizedSnackbars
        open={snackbar.open}
        handleClose={() =>
          setSnackbarInfo({ open: false, message: "", variant: "" })
        }
        anchorOrigin={{ vertical: "top", horizontal: "right" }}
        variant={snackbar.variant}
        message={snackbar.message}
      />
    );
  };

  const TextFields = () => {
    return (
      <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {renderSnackBar()}
        <OutlinedTextField
          fullWidth
          name="email"
          label="Email"
          placeholder="Enter your Email ID."
          autoComplete="email"
          onChange={handleChange("email")}
          error={error.email ? true : false}
          value={values.email}
          helperText={error.email ? EMAIL_ERROR : ""}
          FormHelperTextProps={alertWhen(error.email)}
        />
        <Box sx={{ textAlign: "right" }}>
          <Link href="/" underline="always" sx={{ fontSize: "0.875rem" }}>
            {" "}
            Back to log in
          </Link>
        </Box>
        <Button
          fullWidth
          size="large"
          label={"Send link"}
          onClick={handleforgotPassword}
        />
      </Box>
    );
  };

  return (
    <AuthShell
      title="Forgot password?"
      subtitle="Enter your email address and we will send a link to reset your password."
    >
      {TextFields()}
    </AuthShell>
  );
};

export default ForgotPassword;
