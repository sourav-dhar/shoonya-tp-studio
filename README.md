# Shoonya Frontend
An open source platform to annotate and label data at scale. 

You can watch a demo of our platform - [Video](https://www.youtube.com/watch?v=N4PBSB2fQto)

## Pre-requisites
The project was created using [React 18.1.0](https://reactjs.org/docs/getting-started.html). All major dependencies are listed below:
- redux
- react-redux
- material-ui
- react-router
- axios

## Setting up the server locally
1.  Clone the repository - git clone --recursive https://github.com/AI4Bharat/Shoonya-Frontend.git
2.  Install dependencies - ``` npm install ```
3.  Run the app in the development mode - ``` npm start ```
4.  Open http://localhost:3000 to view it in your browser
5.  Build the app locally to the `build` folder - ``` npm run build ```

## Tests
- Unit and integration tests (Jest): ``` npm run test:ci ```
- End-to-end tests (Playwright, against a production build with a mocked API): ``` npm run build:e2e && npm run e2e ```
- First time only, install the test browser: ``` npx playwright install chromium ```

#### For more information please check [Shoonya](https://github.com/AI4Bharat/Shoonya)

> Note:-
> * The page will reload when you make changes. You may also see any lint errors in the console.
> * Languages List will be taken from LanguageCode.js
