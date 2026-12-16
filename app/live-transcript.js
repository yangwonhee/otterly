// Streaming speech-to-text with LLM correction.
//
// While the person speaks, Moonshine re-decodes the growing utterance every
// few hundred milliseconds. Each new raw transcript is handed to a fast LLM
// that fixes recognition errors using the recent conversation. Only the latest
// transcript is ever corrected: one decode and one correction run at a time,
// and stale results are dropped.
const { tmpdir } = require("node:os");
const fs = require("node:fs");
const path = require("node:path");

// Save each utterance as a WAV file plus a JSON line, to diagnose recognition.
function record(dir, pcm, entry) {
  try {
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const h = Buffer.alloc(44);
    h.write("RIFF");
    h.writeUInt32LE(pcm.length + 36, 4);
    h.write("WAVEfmt ", 8);
    h.writeUInt32LE(16, 16);
    h.writeUInt16LE(1, 20);
    h.writeUInt16LE(1, 22);
    h.writeUInt32LE(16000, 24);
    h.writeUInt32LE(32000, 28);
    h.writeUInt16LE(2, 32);
    h.writeUInt16LE(16, 34);
    h.write("data", 36);
    h.writeUInt32LE(pcm.length, 40);
    fs.writeFileSync(path.join(dir, stamp + ".wav"), Buffer.concat([h, pcm]));
    let peak = 0;
    let power = 0;
    for (let i = 0; i + 1 < pcm.length; i += 2) {
      const v = Math.abs(pcm.readInt16LE(i));
      peak = Math.max(peak, v);
      power += v * v;
    }
    const rms = Math.sqrt(power / Math.max(1, pcm.length / 2));
    fs.appendFileSync(
      path.join(dir, "log.jsonl"),
      JSON.stringify({
        file: stamp + ".wav",
        seconds: +(pcm.length / 32000).toFixed(2),
        peak,
        rms: Math.round(rms),
        ...entry,
      }) + "\n",
    );
  } catch {}
}

const fixerInstructions = [
  "You correct a live Korean speech-recognition transcript produced by a small on-device model.",
  "The recognizer often mishears words, especially app names, brand names, loanwords and English terms written in Hangul (for example 그럼 → 크롬, 유큐브 → 유튜브).",
  "Use the recent conversation to pick the most likely intended words.",
  "The transcript may be cut off because the person is still speaking: never complete, extend or answer it, and never add words that were not said.",
  "Keep the speaker's wording, politeness level and meaning. Fix spelling, spacing and misheard words only.",
  "If it is already correct, return it unchanged.",
  "Output only the corrected transcript as plain text, without quotes or comments.",
].join(" ");

function words(text) {
  return String(text || "")
    .split(/\s+/)
    .filter(Boolean);
}

const bare = (w) => w.replace(/[.,!?…~]+$/u, "");

// Apply a correction made for an earlier transcript to a newer one. The
// recognizer re-decodes the whole utterance, so earlier words are mostly
// stable and only the last word or two change. Keep the correction when at
// most the old last word differs, and append the newly heard words.
function merge(fix, raw) {
  if (!fix) return raw;
  if (fix.raw === raw) return fix.text;
  const old = words(fix.raw);
  const now = words(raw);
  let common = 0;
  while (
    common < old.length &&
    common < now.length &&
    bare(old[common]) === bare(now[common])
  )
    common++;
  if (!old.length || common < old.length - 1 || common < 1) return raw;
  const fixed = words(fix.text);
  // The old last word was re-heard differently: drop it from the correction.
  if (common < old.length) fixed.pop();
  if (common === old.length && now.length === old.length) return fix.text;
  return [...fixed, ...now.slice(common)].join(" ");
}

class TranscriptFixer {
  constructor({ Transport, model = "gpt-6.2-sol", tier = "ultrafast" } = {}) {
    this.Transport = Transport;
    this.model = model;
    this.tier = tier;
    this.waiters = new Map();
  }
  async server() {
    if (this.transport && !this.transport.closed) return this.ready;
    const transport = new this.Transport();
    this.transport = transport;
    transport.onError = () => {
      for (const done of this.waiters.values()) done(null);
      this.waiters.clear();
    };
    transport.onEvent = ({ method, params: p }) => {
      const waiter = this.waiters.get(p?.turn?.id || p?.turnId);
      if (!waiter) return;
      if (method === "item/completed" && p.item?.type === "agentMessage")
        waiter.text = p.item.text;
      if (method === "turn/completed") waiter(waiter.text ?? null);
    };
    this.ready = transport.account().then((ok) => {
      if (!ok) throw Error("Sign in with ChatGPT in Otterly Settings.");
      return transport;
    });
    this.ready.catch(() => transport.close());
    return this.ready;
  }
  // Returns the corrected text, or null if correction failed or timed out.
  async fix(raw, history = [], timeout = 8000) {
    const server = await this.server();
    const { thread } = await server.request("thread/start", {
      model: this.model,
      modelProvider: "openai",
      ephemeral: true,
      cwd: tmpdir(),
      sandbox: "read-only",
      approvalPolicy: "never",
      environments: [],
      baseInstructions: fixerInstructions,
    });
    const context = history
      .slice(-6)
      .map(
        (h) =>
          "User: " +
          h.user +
          (h.assistant ? "\nAssistant: " + h.assistant : ""),
      )
      .join("\n");
    const prompt =
      (context ? "Recent conversation:\n" + context + "\n\n" : "") +
      "Transcript to correct:\n" +
      raw;
    let done;
    const result = new Promise((resolve) => (done = resolve));
    const { turn } = await server.request("turn/start", {
      threadId: thread.id,
      effort: "low",
      ...(this.tier ? { serviceTierForTurn: this.tier } : {}),
      input: [{ type: "text", text: prompt, text_elements: [] }],
    });
    const waiter = (text) => {
      this.waiters.delete(turn.id);
      done(text);
    };
    this.waiters.set(turn.id, waiter);
    const timer = setTimeout(() => {
      server
        .request("turn/interrupt", { threadId: thread.id, turnId: turn.id })
        .catch(() => {});
      waiter(null);
    }, timeout);
    const text = await result;
    clearTimeout(timer);
    const fixed =
      typeof text === "string" ? text.trim().replace(/^["“]|["”]$/g, "") : "";
    // Reject replies that look like an answer instead of a transcript.
    if (!fixed || fixed.length > raw.length * 2 + 20) return null;
    return fixed;
  }
  close() {
    for (const done of this.waiters.values()) done(null);
    this.waiters.clear();
    this.transport?.close();
    this.transport = null;
  }
}

class LiveTranscript {
  constructor({
    debugDir,
    transcribe,
    fixer,
    context = () => [],
    onPartial,
    finalWait = 3000,
  }) {
    this.transcribe = transcribe;
    this.fixer = fixer;
    this.context = context;
    this.onPartial = onPartial;
    this.finalWait = finalWait;
    this.debugDir = debugDir;
    this.partials = [];
    this.generation = 0;
    this.last = null;
    this.clear();
  }
  clear() {
    this.audio = null;
    this.decodedLength = 0;
    this.raw = "";
    this.fix = null;
    this.decoding = null;
    this.fixing = null;
    this.fixTarget = "";
    this.finished = false;
    this.candidate = null;
  }
  begin() {
    this.partials = [];
    this.started = Date.now();
    this.generation++;
    this.clear();
  }
  cancel() {
    this.generation++;
    this.clear();
  }
  show() {
    const text = merge(this.fix, this.raw);
    if (this.debugDir && text && this.partials.at(-1) !== text)
      this.partials.push(text);
    if (text) this.onPartial?.(text);
  }
  update(pcm) {
    this.audio = pcm;
    if (!this.decoding) this.decoding = this.decodeLoop(this.generation);
  }
  async decodeLoop(g) {
    try {
      while (
        g === this.generation &&
        this.audio &&
        this.audio.length !== this.decodedLength
      ) {
        const audio = this.audio;
        const raw = await this.transcribe(audio);
        if (g !== this.generation) return;
        this.decodedLength = audio.length;
        if (raw && raw !== this.raw) {
          this.raw = raw;
          this.show();
          this.startFix(g);
        }
      }
    } catch {
      // A failed partial decode is retried on the next update or at finish.
    } finally {
      if (g === this.generation) this.decoding = null;
    }
  }
  startFix(g) {
    if (!this.fixer || this.fixing || !this.raw) return;
    const raw = this.raw;
    this.fixTarget = raw;
    this.fixing = this.fixer
      .fix(raw, this.context())
      .catch(() => null)
      .then((text) => {
        if (g !== this.generation) return;
        this.fixing = null;
        // The final correction owns the result once the utterance ended.
        if (this.finished && raw !== this.raw) return;
        if (text) {
          this.fix = { raw, text };
          this.show();
        }
        if (this.raw !== raw) this.startFix(g);
      });
  }
  // The speaker paused: the utterance has probably ended. Decode it and start
  // its correction now, so finish() has less to wait for.
  settle(pcm) {
    const g = this.generation;
    this.update(pcm);
    if (!this.fixer) return;
    this.candidate = (async () => {
      await this.decoding;
      const raw = this.raw;
      if (g !== this.generation || !raw) return null;
      if (this.fix?.raw === raw) return this.fix;
      if (this.fixing && this.fixTarget === raw) {
        await this.fixing;
        return this.fix?.raw === raw ? this.fix : null;
      }
      const text = await this.fixer.fix(raw, this.context()).catch(() => null);
      return text ? { raw, text } : null;
    })().catch(() => null);
  }
  // Decode the whole utterance and return the best corrected transcript.
  async finish(pcm) {
    const g = this.generation;
    this.finished = true;
    this.audio = pcm;
    await this.decoding;
    if (g !== this.generation) return "";
    if (pcm.length !== this.decodedLength) {
      const raw = await this.transcribe(pcm);
      if (g !== this.generation) return "";
      this.decodedLength = pcm.length;
      if (raw !== this.raw) {
        this.raw = raw;
        this.show();
      }
    }
    const raw = this.raw;
    if (!raw) return "";
    const deadline = Date.now() + this.finalWait;
    const remaining = () =>
      new Promise((r) => setTimeout(() => r(null), deadline - Date.now()));
    if (this.fix?.raw !== raw && this.candidate) {
      const early = await Promise.race([this.candidate, remaining()]);
      if (g !== this.generation) return "";
      if (early?.raw === raw) this.fix = early;
    }
    if (this.fix?.raw !== raw && this.fixer && Date.now() < deadline) {
      // Correct the final text now instead of queueing behind a partial
      // correction, and never wait longer than finalWait.
      this.finished = true;
      const attempt =
        this.fixing && this.fixTarget === raw
          ? this.fixing.then(() =>
              this.fix?.raw === raw ? this.fix.text : null,
            )
          : this.fixer.fix(raw, this.context()).catch(() => null);
      const text = await Promise.race([attempt, remaining()]);
      if (text && g === this.generation) this.fix = { raw, text };
    }
    if (g !== this.generation) return "";
    const text = merge(this.fix, raw);
    this.last = { raw, text };
    if (this.debugDir)
      record(this.debugDir, pcm, {
        raw,
        text,
        fixed: this.fix?.raw === raw,
        partials: this.partials,
        msAfterStart: Date.now() - this.started,
      });
    this.show();
    return text;
  }
  close() {
    this.cancel();
    this.fixer?.close();
  }
}

module.exports = { LiveTranscript, TranscriptFixer, merge, fixerInstructions };
