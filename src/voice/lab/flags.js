// Build-time switch for the voice lab and spike code (V0-1, V0-2). Off unless the build sets
// REACT_APP_VOICE_LAB=1 (the e2e build does; `npm run build` does not), so annotators never see the lab.
export const VOICE_LAB = process.env.REACT_APP_VOICE_LAB === "1";
