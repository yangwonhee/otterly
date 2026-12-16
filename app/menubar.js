// Mirror what Otterly heard and is doing in the macOS menu bar, next to the
// tray icon, so the current command stays visible while the bar is hidden.
const fs = require("node:fs");

const working = [
  "Looking…",
  "Thinking…",
  "Checking…",
  "Transcribing locally…",
  "Connecting to ChatGPT…",
];

function clip(text, max, fromEnd = false) {
  const flat = String(text || "")
    .replace(/\s+/g, " ")
    .trim();
  if (flat.length <= max) return flat;
  return fromEnd
    ? "…" + flat.slice(flat.length - max + 1)
    : flat.slice(0, max - 1) + "…";
}

class MenuBar {
  constructor({ tray, tr = (t) => t, max = 32, logFile } = {}) {
    this.tray = tray;
    this.tr = tr;
    this.max = max;
    this.logFile = logFile;
    this.command = "";
    this.text = "";
  }
  set(text) {
    if (text === this.text) return;
    this.text = text;
    const tray = this.tray();
    if (tray && !tray.isDestroyed?.()) tray.setTitle?.(text);
  }
  log(kind, text) {
    const file = this.logFile?.();
    if (!file || !text) return;
    try {
      fs.appendFileSync(
        file,
        `${new Date().toISOString()} ${kind} ${String(text).slice(0, 300)}\n`,
      );
    } catch {}
  }
  is(text, list) {
    return list.some((s) => text === s || text === this.tr(s));
  }
  // Live transcript while speaking: show its end, which is what is changing.
  heard(text) {
    if (!text) return;
    this.command = text;
    this.set("🎙 " + clip(text, this.max, true));
  }
  // A typed command.
  typed(text) {
    this.command = text;
    this.log("command", text);
    this.set("▶ " + clip(text, this.max));
  }
  status(text) {
    if (typeof text !== "string" || !text) return;
    if (this.is(text, ["Listening…"])) return this.set("🎙");
    if (this.is(text, working))
      return this.set("⏳ " + clip(this.command || this.tr(text), this.max));
    if (
      /^(Paused|일시 중지)|failed|disconnected|interrupted|실패|중단/i.test(
        text,
      )
    ) {
      this.log("paused", text);
      return this.set("⏸ " + clip(text, this.max));
    }
    // A short "click…", "type…": an action is running.
    if (text.length <= 24 && text.endsWith("…"))
      return this.set("⚙ " + clip(this.command || text, this.max));
    // Anything else is the model's reply, streamed as it grows.
    this.set("💬 " + clip(text, this.max));
  }
  finished(message) {
    this.log("done", message);
    this.status(message);
  }
  stopped(message) {
    this.log("stop", message || "(stopped)");
    this.command = "";
    if (message) this.status(message);
    else this.set("");
  }
}

module.exports = { MenuBar, clip };
