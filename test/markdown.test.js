const test = require("node:test");
const assert = require("node:assert/strict");
const { render } = require("../app/markdown");

// A tiny DOM, enough to check structure and that text stays text.
function el(tag) {
  return {
    tag,
    children: [],
    textContent: "",
    append(...nodes) {
      this.children.push(...nodes);
    },
    get lastChild() {
      return this.children[this.children.length - 1];
    },
  };
}
const doc = {
  createElement: el,
  createDocumentFragment: () => el("#fragment"),
  createTextNode: (text) => ({ tag: "#text", text }),
};
const text = (n) =>
  n.tag === "#text" ? n.text : n.textContent + n.children.map(text).join("");

test("tables, lists and inline styles become elements", () => {
  const out = render(
    "## 결과\n| 주문 | 상태 |\n|---|---|\n| A | **완료** |\n| B | 배송 중 |\n\n- 하나\n- `둘`",
    doc,
  );
  const [h, table, list] = out.children;
  assert.equal(h.tag, "h4");
  assert.equal(table.children[0].tag, "table");
  const [thead, tbody] = table.children[0].children;
  assert.deepEqual(thead.children[0].children.map(text), ["주문", "상태"]);
  assert.equal(tbody.children.length, 2);
  assert.equal(tbody.children[0].children[1].children[0].tag, "strong");
  assert.equal(list.tag, "ul");
  assert.equal(list.children[1].children[0].tag, "code");
});

test("HTML in a reply stays plain text", () => {
  const out = render("<img src=x onerror=alert(1)> **hi**", doc);
  const p = out.children[0];
  assert.equal(p.children[0].tag, "#text");
  assert.match(p.children[0].text, /<img/);
});
