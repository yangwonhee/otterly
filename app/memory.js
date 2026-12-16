// What Otterly remembers about the person, across sessions.
//
// The model adds a note by ending a reply with
//   <remember key="browser">Prefers Safari over Chrome.</remember>
// and drops one with <forget key="browser"/>. The tags never reach the screen.
// Notes are kept tidy: one note per key (a newer one replaces the older),
// near-duplicates merge, and only the most recent notes are kept.
const fs = require("node:fs");

const MAX = 40;
const MAX_TEXT = 200;

const instructions = (notes) =>
  [
    "Memory: you can remember lasting facts and preferences about this person across sessions.",
    'When they tell you something worth keeping (what a name refers to, which app or site they prefer, how they like replies, their routine), end your reply with <remember key="short-topic">one short sentence</remember>. Reuse the same key to update a note. Use <forget key="short-topic"/> when they ask you to forget it.',
    "Do not remember passwords, codes, card numbers or other secrets, or one-off requests. Never mention these tags.",
    notes.length
      ? "What you already know about them (follow it unless they say otherwise):\n" +
        notes.map((n) => "- " + n.text).join("\n")
      : "",
  ]
    .filter(Boolean)
    .join("\n");

const normalize = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[\s.,!?·…'"“”‘’()]+/g, " ")
    .trim();
const slug = (key) =>
  String(key || "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
// Secrets never become notes, even if a model tries.
const secret =
  /\b(?:password|passcode|pin|otp|cvc|cvv|api[ -]?key|token)\b|비밀번호|암호|인증번호|카드번호|\b\d{4}[ -]?\d{4}[ -]?\d{4}[ -]?\d{4}\b|sk-[A-Za-z0-9_-]{8,}/i;

const tag =
  /<remember(?:\s+key\s*=\s*["']?([^"'>]*)["']?)?\s*>([\s\S]*?)<\/remember>|<forget(?:\s+key\s*=\s*["']?([^"'>/]*)["']?)?\s*\/?>(?:<\/forget>)?/gi;
// An opening tag still streaming in, not closed yet.
const partial =
  /<(?:remember|forget)\b[^]*$|<(?:r(?:e(?:m(?:e(?:m(?:b(?:e(?:r)?)?)?)?)?)?)?|f(?:o(?:r(?:g(?:e(?:t)?)?)?)?)?)?$/i;

class Memory {
  constructor(file) {
    this.file = file;
    this.notes = [];
    this.load();
  }
  load() {
    try {
      const data = JSON.parse(fs.readFileSync(this.file(), "utf8"));
      if (Array.isArray(data?.notes))
        this.notes = data.notes
          .filter((n) => n && typeof n.text === "string" && n.text.trim())
          .slice(-MAX);
    } catch {
      this.notes = [];
    }
  }
  save() {
    try {
      fs.writeFileSync(
        this.file(),
        JSON.stringify({ notes: this.notes }, null, 2),
      );
    } catch {}
  }
  instructions() {
    return instructions(this.notes);
  }
  list() {
    return this.notes.map((n) => ({ ...n }));
  }
  add(text, key) {
    text = String(text || "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_TEXT);
    if (!text || secret.test(text)) return false;
    key = slug(key) || slug(text).slice(0, 24);
    const norm = normalize(text);
    // Same topic, or the same thing said again: replace, newest last.
    this.notes = this.notes.filter(
      (n) =>
        n.key !== key &&
        normalize(n.text) !== norm &&
        !(
          normalize(n.text).length > 12 &&
          (norm.includes(normalize(n.text)) || normalize(n.text).includes(norm))
        ),
    );
    this.notes.push({ key, text, at: Date.now() });
    if (this.notes.length > MAX) this.notes = this.notes.slice(-MAX);
    this.save();
    return true;
  }
  forget(key) {
    const k = slug(key);
    const before = this.notes.length;
    this.notes = this.notes.filter((n) => n.key !== k);
    if (this.notes.length !== before) this.save();
    return this.notes.length !== before;
  }
  clear() {
    this.notes = [];
    this.save();
  }
  // Replace the whole list, one note per line (from Settings).
  replace(lines) {
    const old = new Map(this.notes.map((n) => [normalize(n.text), n]));
    this.notes = [];
    for (const line of String(lines || "").split("\n")) {
      const text = line.replace(/^\s*[-*•]\s*/, "").trim();
      if (!text) continue;
      const kept = old.get(normalize(text));
      this.add(text, kept?.key);
    }
    this.save();
  }
  // Remove memory tags from a reply. When `apply`, save what they say.
  take(text, apply = true) {
    if (
      typeof text !== "string" ||
      !/<(?:remember|forget)|<[a-z]*$/i.test(text)
    )
      return text;
    const out = text.replace(tag, (_, key, body, forgetKey) => {
      if (!apply) return "";
      if (body !== undefined) this.add(body, key);
      else if (forgetKey) this.forget(forgetKey);
      return "";
    });
    return out
      .replace(partial, "")
      .replace(/[ \t]+\n/g, "\n")
      .trimEnd();
  }
}

module.exports = { Memory, instructions };
