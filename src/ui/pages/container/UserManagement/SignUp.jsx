import { useState, useEffect, useContext } from "react";
import { Box, Typography, Link, InputAdornment } from "@mui/material";
import Button from "../../component/common/Button";
import OutlinedTextField from "../../component/common/OutlinedTextField";
import { translate } from "../../../../config/localisation";
import { useNavigate, useParams } from "react-router-dom";
import AuthShell, { alertWhen } from "./AuthShell";
import { EMAIL_ERROR, PASSWORD_MISMATCH, PASSWORD_RULE } from "./authCopy";
import MailOutlineIcon from '@mui/icons-material/MailOutline';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import VpnKeyOutlinedIcon from '@mui/icons-material/VpnKeyOutlined';
import IconButton from "@mui/material/IconButton";
import Visibility from "@mui/icons-material/Visibility";
import VisibilityOff from "@mui/icons-material/VisibilityOff";
import tokens from "../../../theme/tokens";
import CustomizedSnackbars from "../../component/common/Snackbar";
import SignUpAPI from '../../../../redux/actions/api/UserManagement/SignUp';


const SignUp = () => {
    let navigate = useNavigate();
    const { inviteCode } = useParams();

    const [loading, setLoading] = useState(false);
    const [values, setValues] = useState({
        UserName: "",
        email: "",
        password: "",
        confirmPassword: "",

    });
    const [snackbar, setSnackbarInfo] = useState({
        open: false,
        message: "",
        variant: "success",
    });
    const [error, setError] = useState({
        UserName: false,
        email: false,
        password: false,
        confirmPassword: false,
    });

    const handleClickShowPassword = () => {
        setValues({ ...values, showPassword: !values.showPassword });
    };

    const handleMouseDownPassword = (event) => {
        event.preventDefault();
    };

    const handleChange = (prop) => (event) => {
        setValues({ ...values, [prop]: event.target.value });
        setError({ ...error, [prop]: false });
    };
    const comformdata = {
        username: values.UserName,
        email: values.email.toLowerCase(),
        password: values.password,

    }

    //SignUpAPI
    const handleSubmit = () => {
        let apiObj = new SignUpAPI(comformdata,inviteCode)
        var rsp_data = []
        fetch(apiObj.apiEndPoint(), {
            method: 'PATCH',
            body: JSON.stringify(apiObj.getBody()),
            headers: apiObj.getHeaders().headers
        }).then(async response => {
            rsp_data = await response.json();
            setLoading(false)
            if (!response.ok) {

                return Promise.reject('');
            } else {
                setSnackbarInfo({
                    ...snackbar,
                    open: true,
                    message: rsp_data.message ? rsp_data.message : "Could not create the account. Check your details and try again.",
                    variant: 'success'
                })

                setValues({
                    UserName: "",
                    email: "",
                    password: "",
                    confirmPassword: "",
                })

            }
        }).catch((error) => {
            setLoading(false)
            setSnackbarInfo({
                ...snackbar,
                open: true,
                message: rsp_data.message ? rsp_data.message : "Could not create the account. Check your details and try again.",
                variant: 'error'
            })
        });

    }



    const ValidateEmail = (mail) => {
        if (/^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*$/.test(mail)) {
            return (true)
        }
        else {
            return false;
        }
    }


    const HandleSubmitValidate = () => {
        if (!ValidateEmail(values.email)) {
            setError({ ...error, email: true })
        }
        else if (!(/^[A-Za-z ]+$/.test(values.UserName))) {
            setError({ ...error, UserName: true })
        }
        else if (!(values.password.length > 7)) {
            setError({ ...error, password: true })
        }
        else if (values.password !== values.confirmPassword) {
            setError({ ...error, confirmPassword: true })
        }
        else {
            handleSubmit()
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

    const fieldIcon = (Icon, sx) => (
        <InputAdornment position="start">
            <Icon aria-hidden="true" sx={{ color: tokens.field.border, ...sx }} />
        </InputAdornment>
    );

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
                    InputProps={{ startAdornment: fieldIcon(MailOutlineIcon) }}
                />
                <OutlinedTextField
                    fullWidth
                    name="name"
                    label="Username"
                    placeholder="Enter your Username."
                    autoComplete="username"
                    onChange={handleChange("UserName")}
                    error={error.UserName ? true : false}
                    value={values.UserName}
                    helperText={error.UserName ? "Use letters and spaces only in the username." : ""}
                    FormHelperTextProps={alertWhen(error.UserName)}
                    InputProps={{ startAdornment: fieldIcon(PersonOutlinedIcon) }}
                />
                <OutlinedTextField
                        fullWidth
                        name="password"
                        label="Password"
                        placeholder="Enter your Password."
                        autoComplete="new-password"
                        type={values.showPassword ? "text" : "password"}
                        value={values.password}
                        onChange={handleChange("password")}
                        error={error.password ? true : false}
                        helperText={error.password ? PASSWORD_RULE : ""}
                        FormHelperTextProps={alertWhen(error.password)}
                        InputProps={{
                            startAdornment: fieldIcon(VpnKeyOutlinedIcon, { transform: "rotate(-225deg)" }),
                            endAdornment: (
                                <InputAdornment position="end">
                                    <IconButton
                                        edge="end"
                                        aria-label={values.showPassword ? "Hide password" : "Show password"}
                                        onClick={handleClickShowPassword}
                                        onMouseDown={handleMouseDownPassword}
                                    >
                                        {values.showPassword ? <VisibilityOff /> : <Visibility />}
                                    </IconButton>
                                </InputAdornment>
                            ),
                        }}
                    />
                <OutlinedTextField
                        fullWidth
                        name="confirmPassword"
                        label="Confirm password"
                        placeholder="Re-enter your Password."
                        autoComplete="new-password"
                        type={values.showPassword ? "text" : "password"}
                        error={error.confirmPassword ? true : false}
                        value={values.confirmPassword}
                        onChange={handleChange("confirmPassword")}
                        helperText={error.confirmPassword ? PASSWORD_MISMATCH : ""}
                        FormHelperTextProps={alertWhen(error.confirmPassword)}
                        InputProps={{
                            startAdornment: fieldIcon(VpnKeyOutlinedIcon, { transform: "rotate(-225deg)" }),
                        }}
                    />
                <Button fullWidth size="large" label={"Create account"} onClick={() => {
                    HandleSubmitValidate();
                }} />
                <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, justifyContent: "center" }}>
                    <Typography variant={"body2"}>Already have an account?</Typography>
                    <Typography variant={"body2"}>
                        <Link href="/" underline="always" style={{ fontSize: "14px" }} >
                            {" "}
                            Sign in
                        </Link>
                    </Typography>
                </Box>
            </Box>
        );
    };


    return (
        <AuthShell title="Create new account">
            {TextFields()}
        </AuthShell>
    );
};

export default SignUp;
