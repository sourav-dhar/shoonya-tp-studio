import React, { useEffect, useState } from "react";
import { Box, InputAdornment, FormHelperText } from "@mui/material";
import Button from "../../component/common/Button";
import OutlinedTextField from "../../component/common/OutlinedTextField";
import { useParams } from "react-router-dom";
import AuthShell from "./AuthShell";
import ConfirmForgetPasswordAPI from "../../../../redux/actions/api/UserManagement/ConfirmForgetPassword";
import APITransport from "../../../../redux/actions/apitransport/apitransport";
import { useDispatch } from "react-redux";
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined';
import CustomizedSnackbars from "../../component/common/Snackbar";
import IconButton from "@mui/material/IconButton";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import tokens from "../../../theme/tokens";
import { useNavigate } from "react-router-dom";

const ConfirmForgetPassword = () => {
    const { key, token } = useParams();
    const navigate = useNavigate();
    const dispatch = useDispatch();
    const [loading, setLoading] = useState(false);
    const [values, setValues] = useState({
        password: "",
        confirmPassword: "",
    });
    const [error, setError] = useState({
        password: false,
        confirmPassword: false,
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

    const handleClickShowPassword = () => {
        setValues({ ...values, showPassword: !values.showPassword });
    };

    const handleMouseDownPassword = (event) => {
        event.preventDefault();
    };

    const handleSubmit = async() => {
        const ConfirmForgetPassword = {
            new_password: values.confirmPassword,
            uid: key,
            token: token
        }

        let obj = new ConfirmForgetPasswordAPI(ConfirmForgetPassword);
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

    const handleConfirmForgetPassword = () => {
        if (!(values.password.length > 7)) {
            setError({ ...error, password: true })
        }
        else if (values.password !== values.confirmPassword) {
            setError({ ...error, confirmPassword: true })
        }
        else {
            handleSubmit()
            setValues({
                password: "",
                confirmPassword: "",
            })
            setLoading(true);
        }


    }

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

    const keyIcon = (
        <InputAdornment position="start">
            <VpnKeyOutlinedIcon aria-hidden="true" sx={{ color: tokens.field.border, transform: "rotate(-225deg)" }} />
        </InputAdornment>
    );

    const TextFields = () => {
        return (
            <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
                {renderSnackBar()}
                <Box>
                    <OutlinedTextField
                        fullWidth
                        name="password"
                        label="New password"
                        placeholder="Enter your Password."
                        autoComplete="new-password"
                        type={values.showPassword ? "text" : "password"}
                        value={values.password}
                        onChange={handleChange("password")}
                        error={error.password ? true : false}
                        InputProps={{
                            startAdornment: keyIcon,
                            endAdornment: (
                                <InputAdornment position="end">
                                    <IconButton
                                        edge="end"
                                        aria-label={values.showPassword ? "Hide password" : "Show password"}
                                        onClick={handleClickShowPassword}
                                        onMouseDown={handleMouseDownPassword}
                                    >
                                        {values.showPassword ? <Visibility /> : <VisibilityOff />}
                                    </IconButton>
                                </InputAdornment>
                            ),
                        }}
                    />
                    {error.password && <FormHelperText error={true}>
                        Minimum length is 8 characters with combination of uppercase, lowercase, number and a special character</FormHelperText>}
                </Box>
                <Box>
                    <OutlinedTextField
                        fullWidth
                        name="confirmPassword"
                        label="Confirm new password"
                        placeholder="Re-enter your Password"
                        autoComplete="new-password"
                        error={error.confirmPassword ? true : false}
                        value={values.confirmPassword}
                        onChange={handleChange("confirmPassword")}
                        helperText={error.email ? "this fiels is requird" : ""}
                        InputProps={{ startAdornment: keyIcon }}
                    />
                    {error.confirmPassword && <FormHelperText error={true}>Both password must match.</FormHelperText>}
                </Box>
                <Button fullWidth size="large" label={"Change Password"} onClick={handleConfirmForgetPassword} />
            </Box>
        );
    };


    return (
        <AuthShell title="Confirm Forgot Password">
            {TextFields()}
        </AuthShell>
    );
};

export default ConfirmForgetPassword;
