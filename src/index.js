// Must stay the first import: see utils/regeneratorGlobal.js (strict CSP, no eval).
import { installRegeneratorGlobal } from './utils/regeneratorGlobal';
import React from 'react';
import ReactDOM from 'react-dom/client';
import './ui/theme/fonts';
import './index.css';
import App from './web.route';
import AnswerAdvice from './ui/pages/component/common/AnswerAdvice';
import reportWebVitals from './reportWebVitals';
import { ThemeProvider } from '@mui/material';
import themeDefault from './ui/theme/theme';
import {Provider} from 'react-redux';
import store from './redux/store/store';
import axiosInstance from './utils/API_Instance/API_Instance';
import { installPrivacyGuard } from './utils/privacyGuard';
import { installSessionExpiryHandlers } from './utils/sessionExpiry';

installRegeneratorGlobal();

// Stops the bundled transliteration library from logging typed text to AI4Bharat's backend (see utils/privacyGuard.js).
installPrivacyGuard({ axiosInstances: [axiosInstance] });

// Any 401 from our API (an expired or invalid token) ends the session and returns to the landing page.
installSessionExpiryHandlers({ axiosInstances: [axiosInstance] });

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <Provider store={store}>
    <ThemeProvider theme={themeDefault}>
      <App />
      <AnswerAdvice />
    </ThemeProvider>
    </Provider>
  </React.StrictMode>
);

// If you want to start measuring performance in your app, pass a function
// to log results (for example: reportWebVitals(console.log))
// or send to an analytics endpoint. Learn more: https://bit.ly/CRA-vitals
reportWebVitals();
