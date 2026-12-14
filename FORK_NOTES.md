# Shoonya TP Studio (fork notes)

Shoonya TP Studio is a fork of [AI4Bharat/Shoonya-Frontend](https://github.com/AI4Bharat/Shoonya-Frontend) (MIT licence, original copyright retained), customised for the
languages of Tripura. Keep `upstream` as the AI4Bharat repo and merge from it periodically.

## Changes vs upstream
- **API URL is configurable**: `src/config/config.js` reads `REACT_APP_BASE_URL` (default
  `http://localhost:8000`) instead of the hardcoded AI4Bharat backend. Put it in `.env.local` (gitignored).
- **Kokborok** (`trp`) added to `src/utils/LanguageCode.js` and to the OCR language pickers in
  `LSF.jsx`, `ReviewLSF.jsx`, `SuperCheckerLSF.jsx` and `AllTaskLSF.jsx`.
- **Tripura languages** added alongside Kokborok in `LanguageCode.js` and the OCR pickers. Codes are ISO 639-3 for
  Chakma (`ccp`), Mog/Marma (`rmz`), Mizo (`lus`), Garo (`grt`), Bishnupriya (`bpy`); the rest use private-use
  `x-<name>` placeholders until proper codes are confirmed (they matter for ASR/glossary integrations only).

## Still pointing at AI4Bharat
- Glossary features call `https://glossary-api.ai4bharat.org` (`src/redux/actions/api/Glossary/*`).

## Run
`npm i --force && REACT_APP_BASE_URL=http://localhost:8001 PORT=3100 npm start`
