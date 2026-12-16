// Xylophone-like notes that mark each stage of a command:
// start 도 (C5), each action 레 (D5), done 미 (E5), paused or failed 솔 (G4).
const fs = require("node:fs");
const path = require("node:path");
const { execFile } = require("node:child_process");

const notes = {
  start: { freq: 523.25, seconds: 0.45 },
  step: { freq: 587.33, seconds: 0.25 },
  done: { freq: 659.25, seconds: 0.55 },
  error: { freq: 392.0, seconds: 0.55 },
};

// A struck bar: the fundamental plus the xylophone's ~3.9x overtone, which
// fades faster, with a 2 ms attack and an exponential decay.
function wav(freq, seconds, rate = 44100) {
  const n = Math.round(seconds * rate);
  const data = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const attack = Math.min(1, t / 0.002);
    const s =
      Math.sin(2 * Math.PI * freq * t) * Math.exp(-t * 7) +
      0.35 * Math.sin(2 * Math.PI * freq * 3.93 * t) * Math.exp(-t * 18);
    data.writeInt16LE(Math.round(attack * s * 0.6 * 32767), i * 2);
  }
  const h = Buffer.alloc(44);
  h.write("RIFF");
  h.writeUInt32LE(data.length + 36, 4);
  h.write("WAVEfmt ", 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(1, 22);
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

class Chime {
  constructor({ dir, enabled = () => true, volume = 0.5 } = {}) {
    this.dir = dir;
    this.enabled = enabled;
    this.volume = volume;
    this.playingUntil = 0;
  }
  file(name) {
    const dir = typeof this.dir === "function" ? this.dir() : this.dir;
    const file = path.join(dir, `chime-${name}.wav`);
    if (!fs.existsSync(file)) {
      const { freq, seconds } = notes[name];
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(file, wav(freq, seconds));
    }
    return file;
  }
  play(name) {
    if (process.platform !== "darwin" || !notes[name] || !this.enabled())
      return;
    try {
      const file = this.file(name);
      // Let speech detection ignore our own note while it rings.
      this.playingUntil = Date.now() + notes[name].seconds * 1000 + 150;
      execFile("/usr/bin/afplay", ["-v", String(this.volume), file], () => {});
    } catch {}
  }
  // True while a note may still be audible to the microphone.
  ringing() {
    return Date.now() < this.playingUntil;
  }
}

module.exports = { Chime, wav, notes };
