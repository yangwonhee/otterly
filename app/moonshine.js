// On-device speech recognition with Moonshine (ONNX), run in the main process
// through transformers.js. No local server is needed. Each Moonshine model
// knows one language, so the model follows the chosen language.
const models = {
  en: { tiny: "moonshine-tiny-ONNX", base: "moonshine-base-ONNX" },
  ko: { tiny: "moonshine-tiny-ko-ONNX", base: "moonshine-base-ko-ONNX" },
  // The tiny ja/zh exports lack the merged decoder transformers.js loads, and
  // the base Arabic repo has no ONNX files yet. The Vietnamese and Ukrainian
  // exports need an attention_mask input transformers.js doesn't pass.
  ja: { base: "moonshine-base-ja-ONNX" },
  zh: { base: "moonshine-base-zh-ONNX" },
  ar: { tiny: "moonshine-tiny-ar-ONNX" },
  fr: { tiny: "moonshine-tiny-fr-ONNX" },
};
// Upper bound for the decoder. Hangul, kana and Han are tokenized close to the
// byte level; Latin and Cyrillic words take far fewer tokens a second.
const tokensPerSecond = { ko: 25, ja: 25, zh: 25, ar: 20 };

let cacheDir;
let wanted = () => "ko";
let system = "ko";
let size = () => "tiny";
const loading = new Map();
// One decode at a time: ONNX sessions are not re-entrant.
let queue = Promise.resolve();

// language: a function returning the app's language setting ("auto", "ko",
// "en-GB", "zh-Hant", …); systemLanguage: the OS locale used for "auto".
function configure(options = {}) {
  if (options.cacheDir) cacheDir = options.cacheDir;
  if (typeof options.language === "function") wanted = options.language;
  if (options.systemLanguage) system = options.systemLanguage;
  if (typeof options.size === "function") size = options.size;
}

// The Moonshine language for a setting, or null if Moonshine can't hear it.
function languageFor(setting = wanted()) {
  const value = !setting || setting === "auto" ? system : setting;
  const base = String(value).toLowerCase().split(/[-_]/)[0];
  return models[base] ? base : null;
}
const supports = (setting) => !!languageFor(setting);

function current() {
  const language = languageFor() || "en";
  const sizes = models[language];
  const id = sizes[size()] || sizes.tiny || sizes.base;
  return { language, model: "onnx-community/" + id };
}

function load(model = current().model) {
  if (!loading.has(model)) {
    const pending = (async () => {
      const { pipeline, env } = await import("@huggingface/transformers");
      if (cacheDir) env.cacheDir = cacheDir;
      env.allowLocalModels = false;
      return pipeline("automatic-speech-recognition", model, {
        dtype: "fp32",
      });
    })();
    pending.catch(() => loading.delete(model));
    loading.set(model, pending);
  }
  return loading.get(model);
}

function toFloat(pcm16) {
  const out = new Float32Array(pcm16.length >> 1);
  for (let i = 0; i < out.length; i++)
    out[i] = pcm16.readInt16LE(i * 2) / 32768;
  return out;
}

// Strip byte-fallback garbage the decoder can leave when it stops mid-character.
function clean(text) {
  return String(text || "")
    .replace(/�+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

// pcm16: Buffer of 16 kHz mono little-endian PCM16.
function transcribe(pcm16) {
  const { language, model } = current();
  const run = queue.then(async () => {
    const asr = await load(model);
    const audio = toFloat(pcm16);
    const seconds = audio.length / 16000;
    if (seconds < 0.25) return "";
    const result = await asr(audio, {
      max_new_tokens:
        Math.ceil(seconds * (tokensPerSecond[language] || 13)) + 10,
    });
    return clean(result?.text);
  });
  queue = run.catch(() => {});
  return run;
}

module.exports = {
  configure,
  load,
  transcribe,
  languageFor,
  supports,
  current,
  models,
  get model() {
    return current().model;
  },
};
