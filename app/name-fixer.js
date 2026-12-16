// Free, instant transcript correction for app and site names.
//
// The on-device recognizer often mishears names ("유큐브" for 유튜브,
// "그럼" for 크롬). This compares each word's Hangul letters (jamo) with a
// dictionary of installed apps' Korean names plus common aliases, treating
// easily confused sounds (ㄱ/ㅋ, ㅓ/ㅗ, …) as close. It has the same
// interface as the LLM fixer in live-transcript.js.
const { execFile } = require("node:child_process");
const fs = require("node:fs");

// Korean names people say for common apps and sites.
const aliases = [
  "크롬",
  "사파리",
  "유튜브",
  "네이버",
  "구글",
  "카카오톡",
  "카톡",
  "인스타그램",
  "인스타",
  "페이스북",
  "넷플릭스",
  "쿠팡",
  "지메일",
  "슬랙",
  "노션",
  "디스코드",
  "엑셀",
  "파워포인트",
  "파인더",
  "터미널",
  "메모",
  "캘린더",
  "메시지",
  "트위터",
  "깃허브",
  "챗지피티",
  "클로드",
  "스포티파이",
  "멜론",
  "줌",
  "위키피디아",
  "나무위키",
  "파파고",
  "카카오맵",
  "네이버지도",
  "구글맵",
  "배달의민족",
  "당근마켓",
  "토스",
  "렉스",
];

// What may follow a corrected name inside one word: a particle or nothing.
const particle =
  /^(?:에서|에다가|에다|에게|에|을|를|이|가|은|는|으로|로|랑|이랑|하고|도|만|좀|의)?[.,!?…~]*$/u;

// Real words that sound like names. Only correct them right before a verb
// that opens something ("그럼 열어" → "크롬 열어").
const commonWords = new Set([
  "그럼",
  "그런",
  "그래",
  "그거",
  "이거",
  "저거",
  "다음",
  "구글구글",
  "메모리",
  "네",
  "줄",
  "좀",
]);
const openVerb = /^(열|켜|실행|띄워|들어가)/;

const CHO = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const JUNG = "ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ";
const JONG = " ㄱㄲㄳㄴㄵㄶㄷㄹㄺㄻㄼㄽㄾㄿㅀㅁㅂㅄㅅㅆㅇㅈㅊㅋㅌㅍㅎ";

const hangul = (c) => c >= "가" && c <= "힣";

// Split syllables into tagged jamo: initial, medial and final positions differ.
function jamo(text) {
  const out = [];
  for (const c of text) {
    if (!hangul(c)) {
      out.push("x" + c);
      continue;
    }
    const code = c.charCodeAt(0) - 0xac00;
    out.push("c" + CHO[Math.floor(code / 588)]);
    out.push("v" + JUNG[Math.floor((code % 588) / 28)]);
    const jong = JONG[code % 28];
    if (jong !== " ") out.push("f" + jong);
  }
  return out;
}

// Sounds the recognizer confuses cost less to substitute.
const close = [
  "ㄱㅋㄲ",
  "ㄷㅌㄸ",
  "ㅂㅍㅃ",
  "ㅈㅊㅉ",
  "ㅅㅆ",
  "ㅓㅗ",
  "ㅐㅔㅒㅖ",
  "ㅜㅡ",
  "ㅕㅛ",
  "ㄴㅇㅁ",
  "ㄹㄴ",
];
function cost(a, b) {
  if (a === b) return 0;
  if (a[0] !== b[0]) return 1.5;
  const x = a.slice(1);
  const y = b.slice(1);
  return close.some((g) => g.includes(x) && g.includes(y)) ? 0.5 : 1;
}
function distance(a, b) {
  const row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const next = Math.min(
        row[j] + 1,
        row[j - 1] + 1,
        prev + cost(a[i - 1], b[j - 1]),
      );
      prev = row[j];
      row[j] = next;
    }
  }
  return row[b.length];
}

class NameFixer {
  constructor({ names = [], installed = true } = {}) {
    this.names = new Set();
    for (const n of [...aliases, ...names]) this.add(n);
    if (installed && process.platform === "darwin") this.loadInstalled();
  }
  add(name) {
    // mdls returns decomposed (NFD) Hangul.
    const n = String(name || "")
      .normalize("NFC")
      .trim();
    // Single Hangul words only: that's what the recognizer produces.
    if (n.length >= 2 && [...n].every(hangul)) this.names.add(n);
  }
  // Read the Korean display names of installed apps (메모, 카카오톡, …).
  loadInstalled() {
    const dirs = [
      "/Applications",
      "/System/Applications",
      "/System/Applications/Utilities",
    ];
    const apps = dirs.flatMap((d) => {
      try {
        return fs
          .readdirSync(d)
          .filter((f) => f.endsWith(".app"))
          .map((f) => d + "/" + f);
      } catch {
        return [];
      }
    });
    if (!apps.length) return;
    execFile(
      "/usr/bin/mdls",
      ["-name", "kMDItemDisplayName", ...apps],
      { maxBuffer: 1 << 20 },
      (error, stdout) => {
        if (error) return;
        for (const m of stdout.matchAll(/kMDItemDisplayName = "([^"]+)"/g))
          this.add(m[1].replace(/\.app$/, ""));
      },
    );
  }
  // Best dictionary name for the start of a word, as [name, length used].
  match(word, next) {
    if (!hangul(word[0] || "")) return null;
    let best = null;
    for (const name of this.names) {
      for (let len = name.length - 1; len <= name.length + 1; len++) {
        if (len < 2 || len > word.length) continue;
        const stem = word.slice(0, len);
        if (stem === name) return null; // Already right.
        // "넥스트" must not become "렉스트": only a particle may follow.
        if (!particle.test(word.slice(len))) continue;
        if (![...stem].every(hangul)) continue;
        const d = distance(jamo(stem), jamo(name));
        // Short names need a closer match than long ones.
        const limit = name.length <= 2 ? 1 : name.length === 3 ? 1.5 : 2;
        if (d > limit || (best && d >= best.d)) continue;
        if (
          commonWords.has(stem) &&
          !(len === word.length && openVerb.test(next || ""))
        )
          continue;
        best = { name, len, d };
      }
    }
    return best && [best.name, best.len];
  }
  correct(text) {
    const words = String(text || "").split(" ");
    return words
      .map((w, i) => {
        const m = this.match(w, words[i + 1]);
        return m ? m[0] + w.slice(m[1]) : w;
      })
      .join(" ");
  }
  // Same interface as TranscriptFixer.
  async fix(raw) {
    return this.correct(raw);
  }
  close() {}
}

module.exports = { NameFixer, distance, jamo };
