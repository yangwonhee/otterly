const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { Memory } = require("../app/memory");

const fresh = () => {
  const file = path.join(
    fs.mkdtempSync(path.join(os.tmpdir(), "mem-")),
    "m.json",
  );
  return [new Memory(() => file), file];
};

test("reply tags are hidden and saved, and a key keeps one note", () => {
  const [m, file] = fresh();
  const shown = m.take(
    '네, 기억할게요.\n<remember key="browser">Prefers Safari.</remember>',
  );
  assert.equal(shown, "네, 기억할게요.");
  m.take('알겠어요. <remember key="browser">Prefers Chrome now.</remember>');
  assert.deepEqual(
    m.list().map((n) => n.text),
    ["Prefers Chrome now."],
  );
  assert.equal(new Memory(() => file).list().length, 1);
  m.take('지웠어요. <forget key="browser"/>');
  assert.equal(m.list().length, 0);
});

test("a tag still streaming in never shows", () => {
  const [m] = fresh();
  assert.equal(m.take('좋아요 <remember key="x">Rex is'), "좋아요");
  assert.equal(m.take("좋아요 <rem"), "좋아요");
  assert.equal(m.list().length, 0);
});

test("secrets are never kept and repeats merge", () => {
  const [m] = fresh();
  assert.equal(m.add("My password is hunter2"), false);
  assert.equal(m.add("카드번호 1234 5678 9012 3456"), false);
  m.add("Rex means the Rex terminal app.");
  m.add("rex means the Rex terminal app");
  assert.equal(m.list().length, 1);
  assert.match(m.instructions(), /Rex terminal app/);
});

test("Settings edits replace the list line by line", () => {
  const [m] = fresh();
  m.add("Likes short replies.", "style");
  m.replace("- Likes short replies.\nWorks in Seoul.\n\n");
  assert.deepEqual(
    m.list().map((n) => [n.key, n.text]),
    [
      ["style", "Likes short replies."],
      ["works-in-seoul", "Works in Seoul."],
    ],
  );
});
