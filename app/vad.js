// Silero VAD v5 (ONNX) for 16 kHz speech detection. Replaces the plain
// loudness threshold, so quiet speech still counts and noise does not.
const fs = require("node:fs");
const path = require("node:path");

const url =
  "https://huggingface.co/onnx-community/silero-vad/resolve/main/onnx/model.onnx";
const window = 512; // 32 ms at 16 kHz
const contextSize = 64; // v5 expects the previous 64 samples before each window

let cacheDir;
let loading;
function configure(options = {}) {
  if (options.cacheDir) cacheDir = options.cacheDir;
}

async function modelFile() {
  const file = path.join(cacheDir || ".", "silero-vad.onnx");
  if (fs.existsSync(file)) return file;
  const res = await fetch(url);
  if (!res.ok) throw Error("Couldn't download Silero VAD.");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file + ".part", Buffer.from(await res.arrayBuffer()));
  fs.renameSync(file + ".part", file);
  return file;
}

function load() {
  loading ??= (async () => {
    const ort = require("onnxruntime-node");
    const session = await ort.InferenceSession.create(await modelFile());
    return { ort, session };
  })();
  loading.catch(() => (loading = null));
  return loading;
}

// Streaming detector. push() takes 20 ms PCM16 blocks and returns whether the
// person is speaking, using the newest probability available (inference runs
// asynchronously, at most one 32 ms window behind).
//
// auto: adapt the threshold to the room. While no utterance is in progress
// (`busy` false), keep the last ~10 s of probabilities and set the start
// threshold just above their 95th percentile, never below `start`.
class VadStream {
  constructor(
    { ort, session },
    { start = 0.5, end, auto = true, max = 0.85 } = {},
  ) {
    this.ort = ort;
    this.session = session;
    this.base = start;
    this.max = max;
    this.auto = auto;
    this.setThreshold(start);
    this.endThreshold = end ?? Math.max(0.15, start - 0.15);
    this.noise = [];
    this.busy = false;
    this.reset();
  }
  setThreshold(start) {
    this.startThreshold = start;
    this.endThreshold = Math.max(0.15, start - 0.15);
  }
  adapt(p) {
    if (!this.auto || this.busy) return;
    this.noise.push(p);
    if (this.noise.length > 312) this.noise.shift();
    if (this.noise.length < 30 || this.noise.length % 15) return;
    const sorted = [...this.noise].sort((a, b) => a - b);
    const p95 = sorted[Math.floor(sorted.length * 0.95)];
    this.setThreshold(Math.min(this.max, Math.max(this.base, p95 + 0.15)));
  }
  reset() {
    this.state = new Float32Array(2 * 128);
    this.context = new Float32Array(contextSize);
    this.pending = [];
    this.probability = 0;
    this.speaking = false;
    this.running = Promise.resolve();
  }
  push(pcm16) {
    for (let i = 0; i + 1 < pcm16.length; i += 2)
      this.pending.push(pcm16.readInt16LE(i) / 32768);
    while (this.pending.length >= window) {
      const chunk = Float32Array.from(this.pending.splice(0, window));
      this.running = this.running.then(() => this.infer(chunk)).catch(() => {});
    }
    return this.speaking;
  }
  async infer(chunk) {
    const { Tensor } = this.ort;
    const input = new Float32Array(contextSize + window);
    input.set(this.context);
    input.set(chunk, contextSize);
    this.context = chunk.slice(window - contextSize);
    const out = await this.session.run({
      input: new Tensor("float32", input, [1, input.length]),
      state: new Tensor("float32", this.state, [2, 1, 128]),
      sr: new Tensor("int64", BigInt64Array.from([16000n]), []),
    });
    this.state = out.stateN.data;
    const p = out.output.data[0];
    this.probability = p;
    this.adapt(p);
    // Hysteresis: start on a confident frame, end only when clearly quiet.
    if (p >= this.startThreshold) this.speaking = true;
    else if (p < this.endThreshold) this.speaking = false;
    return p;
  }
}

async function create(options) {
  return new VadStream(await load(), options);
}

module.exports = { configure, load, create, VadStream };
