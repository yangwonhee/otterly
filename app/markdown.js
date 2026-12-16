// A small Markdown renderer for model replies: headings, paragraphs, lists,
// tables, code, quotes, bold, italic, inline code and links. It builds DOM
// nodes with textContent only, so model text can never inject HTML.
(function (root) {
  function inline(doc, parent, text) {
    const pattern =
      /(`[^`\n]+`)|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(\*[^*\s][^*\n]*\*|_[^_\s][^_\n]*_)|(\[[^\]\n]+\]\([^)\s]+\))/g;
    let last = 0;
    for (const m of text.matchAll(pattern)) {
      if (m.index > last)
        parent.append(doc.createTextNode(text.slice(last, m.index)));
      const [s] = m;
      let node;
      if (m[1]) {
        node = doc.createElement("code");
        node.textContent = s.slice(1, -1);
      } else if (m[2]) {
        node = doc.createElement("strong");
        inline(doc, node, s.slice(2, -2));
      } else if (m[3]) {
        node = doc.createElement("em");
        inline(doc, node, s.slice(1, -1));
      } else {
        // Links are shown, not followed: the bar never navigates.
        const [, label, href] = s.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
        node = doc.createElement("span");
        node.className = "link";
        node.title = href;
        inline(doc, node, label);
      }
      parent.append(node);
      last = m.index + s.length;
    }
    if (last < text.length) parent.append(doc.createTextNode(text.slice(last)));
  }

  const cells = (line) =>
    line
      .trim()
      .replace(/^\|/, "")
      .replace(/\|$/, "")
      .split("|")
      .map((c) => c.trim());
  const isRule = (line) =>
    /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(line);
  const listItem = /^\s*([-*+]|\d+[.)])\s+(.*)$/;

  function render(text, doc = root.document) {
    const out = doc.createDocumentFragment();
    const lines = String(text ?? "")
      .replace(/\r\n?/g, "\n")
      .split("\n");
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      if (!line.trim()) {
        i++;
        continue;
      }
      // Fenced code.
      if (/^\s*```/.test(line)) {
        const pre = doc.createElement("pre");
        const code = doc.createElement("code");
        const body = [];
        i++;
        while (i < lines.length && !/^\s*```/.test(lines[i]))
          body.push(lines[i++]);
        i++;
        code.textContent = body.join("\n");
        pre.append(code);
        out.append(pre);
        continue;
      }
      // Heading.
      const h = line.match(/^\s*(#{1,6})\s+(.*)$/);
      if (h) {
        const el = doc.createElement(`h${Math.min(6, h[1].length + 2)}`);
        inline(doc, el, h[2].replace(/\s*#+\s*$/, ""));
        out.append(el);
        i++;
        continue;
      }
      // Table: a header row followed by a --- rule.
      if (line.includes("|") && i + 1 < lines.length && isRule(lines[i + 1])) {
        const wrap = doc.createElement("div");
        wrap.className = "table";
        const table = doc.createElement("table");
        const head = doc.createElement("thead");
        const tr = doc.createElement("tr");
        for (const c of cells(line)) {
          const th = doc.createElement("th");
          inline(doc, th, c);
          tr.append(th);
        }
        head.append(tr);
        table.append(head);
        const body = doc.createElement("tbody");
        i += 2;
        while (i < lines.length && lines[i].includes("|") && lines[i].trim()) {
          const row = doc.createElement("tr");
          for (const c of cells(lines[i])) {
            const td = doc.createElement("td");
            inline(doc, td, c);
            row.append(td);
          }
          body.append(row);
          i++;
        }
        table.append(body);
        wrap.append(table);
        out.append(wrap);
        continue;
      }
      // Horizontal rule.
      if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) {
        out.append(doc.createElement("hr"));
        i++;
        continue;
      }
      // Quote.
      if (/^\s*>/.test(line)) {
        const q = doc.createElement("blockquote");
        const body = [];
        while (i < lines.length && /^\s*>/.test(lines[i]))
          body.push(lines[i++].replace(/^\s*>\s?/, ""));
        q.append(render(body.join("\n"), doc));
        out.append(q);
        continue;
      }
      // List.
      const first = line.match(listItem);
      if (first) {
        const list = doc.createElement(/\d/.test(first[1]) ? "ol" : "ul");
        while (i < lines.length) {
          const m = lines[i].match(listItem);
          if (m) {
            const li = doc.createElement("li");
            inline(doc, li, m[2]);
            list.append(li);
            i++;
          } else if (/^\s{2,}\S/.test(lines[i]) && list.lastChild) {
            // A wrapped continuation of the previous item.
            list.lastChild.append(doc.createTextNode(" "));
            inline(doc, list.lastChild, lines[i].trim());
            i++;
          } else break;
        }
        out.append(list);
        continue;
      }
      // Paragraph: consecutive plain lines, joined with line breaks.
      const p = doc.createElement("p");
      let firstLine = true;
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^\s*(```|#{1,6}\s|>)/.test(lines[i]) &&
        !listItem.test(lines[i]) &&
        !(
          lines[i].includes("|") &&
          i + 1 < lines.length &&
          isRule(lines[i + 1])
        )
      ) {
        if (!firstLine) p.append(doc.createElement("br"));
        inline(doc, p, lines[i].trim());
        firstLine = false;
        i++;
      }
      out.append(p);
    }
    return out;
  }

  const api = { render };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.markdown = api;
})(typeof globalThis === "object" ? globalThis : this);
