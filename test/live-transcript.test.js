const test = require("node:test");
const assert = require("node:assert/strict");
const { merge, LiveTranscript } = require("../app/live-transcript");

test("merge keeps a correction while new words arrive", () => {
  const fix = { raw: "그럼 열고 유큐브", text: "크롬 열고 유튜브" };
  assert.equal(merge(fix, "그럼 열고 유큐브"), "크롬 열고 유튜브");
  assert.equal(
    merge(fix, "그럼 열고 유큐브 들어가서"),
    "크롬 열고 유튜브 들어가서",
  );
  // Only the old last word changed: drop it from the correction.
  assert.equal(
    merge(fix, "그럼 열고 유튜브로 들어가서"),
    "크롬 열고 유튜브로 들어가서",
  );
  // Earlier words changed: the correction no longer applies.
  assert.equal(merge(fix, "그런 거 있잖아"), "그런 거 있잖아");
  assert.equal(merge(null, "raw"), "raw");
});

test("finish returns the corrected final transcript", async () => {
  const partials = [];
  const live = new LiveTranscript({
    transcribe: async (pcm) => (pcm.length > 4 ? "그럼 열어줘" : "그럼"),
    fixer: { fix: async (raw) => raw.replace("그럼", "크롬"), close() {} },
    onPartial: (t) => partials.push(t),
    finalWait: 500,
  });
  live.begin();
  live.update(Buffer.alloc(4));
  const text = await live.finish(Buffer.alloc(8));
  assert.equal(text, "크롬 열어줘");
  assert.deepEqual(live.last, { raw: "그럼 열어줘", text: "크롬 열어줘" });
  assert.ok(partials.includes("크롬 열어줘"));
});

test("finish falls back to the raw text when correction is too slow", async () => {
  const live = new LiveTranscript({
    transcribe: async () => "그럼 열어줘",
    fixer: { fix: () => new Promise(() => {}), close() {} },
    finalWait: 50,
  });
  live.begin();
  assert.equal(await live.finish(Buffer.alloc(8)), "그럼 열어줘");
});

test("cancel drops a pending utterance", async () => {
  const live = new LiveTranscript({
    transcribe: async () => "abc",
    fixer: null,
  });
  live.begin();
  const result = live.finish(Buffer.alloc(8));
  live.cancel();
  assert.equal(await result, "");
});

const { Speech } = require("../app/speech");

function feed(speech, blocks, loud) {
  const block = Buffer.alloc(640);
  if (loud)
    for (let i = 0; i < block.length; i += 2) block.writeInt16LE(3000, i);
  for (let i = 0; i < blocks; i++) speech.push(block);
}

function fakeLive() {
  return {
    begun: 0,
    begin() {
      this.begun++;
    },
    update() {},
    cancel() {},
    finish: async (pcm) => pcm.length,
  };
}

test("a short pause does not end the utterance", () => {
  const submitted = [];
  const speech = new Speech(
    () => {},
    (_, p) => submitted.push(p),
    null,
    16000,
  );
  speech.useStreamingTranscription(fakeLive(), { endSilenceMs: 900 });
  feed(speech, 30, true);
  feed(speech, 25, false); // 0.5 s pause
  feed(speech, 30, true);
  assert.equal(submitted.length, 0);
  feed(speech, 45, false);
  assert.equal(submitted.length, 1);
});

test("speaking again right after a submit continues the same utterance", async () => {
  const submitted = [];
  const live = fakeLive();
  let starts = 0;
  const speech = new Speech(
    () => starts++,
    (_, p) => submitted.push(p),
    null,
    16000,
  );
  speech.useStreamingTranscription(live, { endSilenceMs: 300, resumeMs: 5000 });
  feed(speech, 30, true);
  feed(speech, 20, false);
  feed(speech, 30, true);
  feed(speech, 20, false);
  assert.equal(submitted.length, 2);
  const [first, second] = await Promise.all(submitted.map((p) => p.result));
  // The second utterance carries the first one's audio.
  assert.ok(second > first + 30 * 640);
  assert.equal(starts, 2);
});

test("dropCarry starts a fresh utterance", async () => {
  const submitted = [];
  const speech = new Speech(
    () => {},
    (_, p) => submitted.push(p),
    null,
    16000,
  );
  speech.useStreamingTranscription(fakeLive(), { endSilenceMs: 300 });
  feed(speech, 30, true);
  feed(speech, 20, false);
  speech.dropCarry();
  feed(speech, 30, true);
  feed(speech, 20, false);
  const [first, second] = await Promise.all(submitted.map((p) => p.result));
  // Only the short pre-roll of silence, not the first utterance's speech.
  assert.ok(second < first + 15 * 640);
});

const { NameFixer } = require("../app/name-fixer");

test("name dictionary fixes misheard app names only", () => {
  const f = new NameFixer({ installed: false });
  assert.equal(
    f.correct("그럼 열고 유큐브 들어가서 뉴진스 검색해줘."),
    "크롬 열고 유튜브 들어가서 뉴진스 검색해줘.",
  );
  assert.equal(f.correct("카카오독 열어서 보내줘"), "카카오톡 열어서 보내줘");
  assert.equal(f.correct("네이보에서 날씨 알려줘"), "네이버에서 날씨 알려줘");
  // Ordinary words stay unless they come right before an "open" verb.
  assert.equal(f.correct("그럼 이거 해줘"), "그럼 이거 해줘");
  assert.equal(f.correct("그런 거 있잖아요"), "그런 거 있잖아요");
  assert.equal(f.correct("다음 영상 틀어줘"), "다음 영상 틀어줘");
});

test(
  "렉스 열어줘 opens Rex locally on macOS",
  { skip: process.platform !== "darwin" },
  () => {
    const { LocalCommands } = require("../app/commands");
    const local = new LocalCommands();
    for (const text of ["렉스 열어줘", "렉스를 켜 줘", "Rex 실행해줘"])
      assert.deepEqual(local.match(text, "ko"), {
        action: "open",
        text: "rex",
      });
    assert.equal(local.match("렉스 열고 질문 보내줘", "ko"), undefined);
  },
);

test("name dictionary only replaces a whole name or name + particle", () => {
  const f = new NameFixer({ installed: false });
  assert.equal(f.correct("넥스 열어줘"), "렉스 열어줘");
  assert.equal(f.correct("넥스트 영상 틀어줘"), "넥스트 영상 틀어줘");
});
