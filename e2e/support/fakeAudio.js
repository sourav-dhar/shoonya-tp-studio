// The audio the fake microphone plays in the voice e2e projects: a 3 second, 16-bit PCM, mono, 440 Hz tone.
// It is a tone, not speech: the e2e tests prove the wiring (capture, recorder, level, events), never recognition
// quality. Generated when the Playwright config loads, so no binary is committed (e2e/.generated/ is git-ignored;
// it is not under test-results/ because Playwright empties that folder before the run).
const fs = require("fs");
const path = require("path");

const SAMPLE_RATE = 48000;
const SECONDS = 3;
const FREQUENCY = 440;
const AMPLITUDE = 0.5;

/** The bytes of the WAV file. */
function fakeWavBytes() {
  const samples = SAMPLE_RATE * SECONDS;
  const data = Buffer.alloc(samples * 2);
  for (let i = 0; i < samples; i += 1) {
    const value = Math.round(Math.sin((2 * Math.PI * FREQUENCY * i) / SAMPLE_RATE) * AMPLITUDE * 32767);
    data.writeInt16LE(value, i * 2);
  }
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16); // PCM chunk size
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  header.writeUInt16LE(2, 32); // block align
  header.writeUInt16LE(16, 34); // bits per sample
  header.write("data", 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

/** Writes the WAV (once per run) and returns its absolute path. */
function writeFakeWav(file = path.join(__dirname, "..", ".generated", "voice-fake.wav")) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, fakeWavBytes());
  return file;
}

module.exports = { writeFakeWav, fakeWavBytes, SAMPLE_RATE, SECONDS, FREQUENCY };
