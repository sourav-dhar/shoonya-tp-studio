// import { message } from "antd";
import axios from "axios";
// import {  apiData } from "./apiData";
import configs from "../../config/config"

const ACCESS_TOKEN = "shoonya_access_token";

const axiosInstance = axios.create({
  baseURL: configs.BASE_URL_AUTO,
  timeout: 500000,
  headers: {
    Authorization: `JWT ${localStorage.getItem(ACCESS_TOKEN)}`,
    "Content-Type": "application/json",
    accept: "application/json",
  },
  validateStatus: (status) => {
    return true;
  },
});

axiosInstance.interceptors.request.use(
  (config) => {
    config.headers["Authorization"] = localStorage.getItem(ACCESS_TOKEN)
      ? `JWT ${localStorage.getItem(ACCESS_TOKEN)}`
      : null;
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

axiosInstance.interceptors.response.use(
  (response) => response,
  async function (error) {
    if (typeof error.response === "undefined") {
      alert("Unknown server error!");
      return Promise.reject(error);
    }
    // A 401 (expired or invalid token) ends the session in utils/sessionExpiry.js, which is hooked onto this
    // instance in index.js. The refresh and verify routes the old code here called do not exist on the
    // backend, so there is no token refresh to attempt.
    return Promise.reject(error);
  }
);

export default axiosInstance;
