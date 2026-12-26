// Step 2: turn the sentences into speech with Kokoro, a free voice model that runs on a laptop.
// It only makes what is missing, so it can be stopped and started again.
// Usage: node tools/voice/make.mjs <folder with kokoro-js and models> texts.json <wav folder> <voice id>
import { existsSync, mkdirSync, readFileSync, renameSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const KOKORO_VOICE = { man: "am_fenrir", woman: "bf_emma" };
const SPEED = 1.2; // a ball comes every 2.8 s, so keep it brisk

const [folder, textsFile, wavs, voice] = process.argv.slice(2);
const require = createRequire(join(resolve(folder), "tool", "x.js")); // kokoro-js is installed there, not in this project
const { env } = require("@huggingface/transformers");
const { KokoroTTS } = require("kokoro-js");
env.localModelPath = join(resolve(folder), "models/");
env.allowRemoteModels = false;

const tts = await KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", { dtype: "fp32", device: "cpu" });
const out = join(wavs, voice);
mkdirSync(out, { recursive: true });
let made = 0;
for (const [name, text] of Object.entries(JSON.parse(readFileSync(textsFile, "utf8")))) {
  const file = join(out, `${name}.wav`);
  if (existsSync(file)) continue;
  const spoken = text.replace(/\b[A-Z]{3,}\b/g, (word) => (word === "LBW" ? "L B W" : word[0] + word.slice(1).toLowerCase())); // "SIX" is a word, not letters
  const audio = await tts.generate(spoken, { voice: KOKORO_VOICE[voice], speed: SPEED });
  await audio.save(`${file}.part`);
  renameSync(`${file}.part`, file);
  made += 1;
}
console.log(voice, "made", made, "sounds");
