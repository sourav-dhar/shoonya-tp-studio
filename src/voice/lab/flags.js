// Build-time switch for the voice lab and spike code (V0-1, V0-2). Off unless the build sets
// REACT_APP_VOICE_LAB=1 (the e2e build does; `npm run build` does not), so annotators never see the lab.
//
// To keep lab code OUT of a normal bundle, the decision must be written where the lab code is mounted as the
// literal `process.env.REACT_APP_VOICE_LAB === "1"`: the bundler replaces it with a constant and drops the branch
// and the import behind it. A value imported from this file is not folded (the probe stayed in the production
// bundle when LSF.jsx used VOICE_LAB), so use this constant only for code that is already lab-only.
export const VOICE_LAB = process.env.REACT_APP_VOICE_LAB === "1";
