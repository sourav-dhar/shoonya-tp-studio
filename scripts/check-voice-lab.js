#!/usr/bin/env node
// Checks a built bundle for voice typing, which is a trial behind REACT_APP_VOICE_LAB (docs/voice/README.md).
//   node scripts/check-voice-lab.js <build-dir> --absent    a normal build must contain none of the markers
//   node scripts/check-voice-lab.js <build-dir> --present   the e2e build (REACT_APP_VOICE_LAB=1) must contain them
// The `--present` run proves that the check can see the markers, so `--absent` is not passing by accident.
// Exit code 0 on success, 1 on a failed expectation, 2 on bad usage.
const fs = require("fs");
const path = require("path");

// Strings that exist only in the voice typing code.
const MARKERS = ["voice-bar", "voice-draft", "Voice typing", "sends your voice to Google", "webkitSpeechRecognition"];

function* files(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* files(full);
    else if (/\.(js|html|css)$/.test(entry.name)) yield full;
  }
}

function findMarkers(buildDir) {
  const hits = [];
  for (const file of files(path.join(buildDir, "static"))) {
    const text = fs.readFileSync(file, "utf8");
    for (const marker of MARKERS) if (text.includes(marker)) hits.push(`${path.relative(buildDir, file)}: ${marker}`);
  }
  return hits;
}

function main(argv) {
  const [buildDir, mode] = argv;
  if (!buildDir || !["--absent", "--present"].includes(mode) || !fs.existsSync(path.join(buildDir, "static"))) {
    console.error("usage: check-voice-lab.js <build-dir> --absent|--present");
    return 2;
  }
  const hits = findMarkers(buildDir);
  if (mode === "--absent") {
    if (hits.length === 0) {
      console.log(`voice typing: absent from ${buildDir} (checked ${MARKERS.length} markers)`);
      return 0;
    }
    console.error(`voice typing code found in a build that must not contain it:\n  ${hits.join("\n  ")}`);
    return 1;
  }
  const missing = MARKERS.filter((marker) => !hits.some((hit) => hit.endsWith(`: ${marker}`)));
  if (missing.length > 0) {
    console.error(`not found in ${buildDir}: ${missing.join(", ")}. The check cannot see voice typing, or the flag is not set`);
    return 1;
  }
  console.log(`voice typing: present in ${buildDir} (${hits.length} hits)`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { MARKERS, findMarkers, main };
