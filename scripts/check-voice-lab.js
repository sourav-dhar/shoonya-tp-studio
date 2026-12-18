#!/usr/bin/env node
// Checks a built bundle for the voice lab and spike code (V0-1, V0-2; docs/voice/tasks/V0-1.md).
//   node scripts/check-voice-lab.js <build-dir> --absent    a normal build must contain none of the markers
//   node scripts/check-voice-lab.js <build-dir> --present   the e2e build (REACT_APP_VOICE_LAB=1) must contain them
// The `--present` run proves the check can see the markers, so `--absent` is not passing by accident.
// Exit code 0 on success, 1 on a failed expectation, 2 on bad usage.
const fs = require("fs");
const path = require("path");

// Strings that exist only in lab code. (`data-voice-scope`, the inert wrapper around Label Studio that the real
// voice layer also needs, is deliberately not a marker.)
const MARKERS = ["__voiceProbe", "Voice spike", "voice-probe", "voice-lab-test.audio", "Probe start(track)"];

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
      console.log(`voice lab: absent from ${buildDir} (checked ${MARKERS.length} markers)`);
      return 0;
    }
    console.error(`voice lab code found in a build that must not contain it:\n  ${hits.join("\n  ")}`);
    return 1;
  }
  if (hits.length === 0) {
    console.error(`no voice lab marker found in ${buildDir}: the check cannot see the lab, or the flag is not set`);
    return 1;
  }
  console.log(`voice lab: present in ${buildDir} (${hits.length} hits)`);
  return 0;
}

if (require.main === module) process.exit(main(process.argv.slice(2)));
module.exports = { MARKERS, findMarkers };
