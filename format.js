"use strict";

// Formatierter Text wird als schlichtes HTML mit wenigen erlaubten Elementen gespeichert.
const Format = (() => {
  const ALLOWED = new Set(["DIV", "P", "BR", "B", "STRONG", "I", "EM", "U", "S", "STRIKE", "H1", "H2", "H3", "UL", "OL", "LI", "PRE", "CODE", "BLOCKQUOTE", "HR", "A", "TABLE", "TBODY", "THEAD", "TR", "TD", "TH"]);
  const SAFE_URL = /^(https?:\/\/|mailto:)/i; // nie javascript: oder Ähnliches
  const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "TEMPLATE"]);

  const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Entfernt alles außer den erlaubten Elementen und Kennzeichen für Checklisten.
  function clean(html) {
    const body = new DOMParser().parseFromString(html, "text/html").body;
    (function walk(parent) {
      for (const node of [...parent.childNodes]) {
        if (node.nodeType === Node.TEXT_NODE) continue;
        if (node.nodeType !== Node.ELEMENT_NODE || DROP.has(node.tagName)) {
          node.remove();
          continue;
        }
        walk(node);
        const deadLink = node.tagName === "A" && !SAFE_URL.test(node.getAttribute("href") ?? "");
        if (!ALLOWED.has(node.tagName) || deadLink) {
          node.replaceWith(...node.childNodes);
          continue;
        }
        for (const { name } of [...node.attributes]) {
          const keep = (node.tagName === "UL" && name === "class" && node.className === "tasks")
            || (node.tagName === "LI" && name === "data-done")
            || (node.tagName === "A" && name === "href" && SAFE_URL.test(node.getAttribute("href")));
          if (!keep) node.removeAttribute(name);
        }
      }
    })(body);
    return body.innerHTML === "<br>" ? "" : body.innerHTML;
  }

  const fromPlain = (text) => text === "" ? ""
    : text.split(/\r?\n/).map((line) => `<div>${escape(line) || "<br>"}</div>`).join("");

  // Für Reiternamen: nur der Text, eine Zeile pro Block
  function toText(html) {
    const lines = html.replace(/<\/t[dh]>/gi, " ").replace(/<\/tr>/gi, "\n").replace(/(<\/(?:b|i|u|s|strong|em|strike|code)>|[^>])(?=<(?:div|p|pre|blockquote|h\d|hr)\b)/gi, "$1\n").replace(/<(br|hr|\/div|\/p|\/h\d|\/li|\/pre|\/blockquote|ul|ol)\b[^>]*>/gi, "\n").replace(/<[^>]+>/g, "");
    return new DOMParser().parseFromString(lines, "text/html").body.textContent.replace(/\u00a0/g, " ");
  }

  const inline = (text) => escape(text)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\(((?:https?:\/\/|mailto:)[^\s)]+)\)/g, (_, label, url) => `<a href="${url.replace(/"/g, "%22")}">${label}</a>`)
    .replace(/\*\*(.+?)\*\*/g, "<b>$1</b>")
    .replace(/~~(.+?)~~/g, "<s>$1</s>")
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<i>$2</i>");

  function fromMarkdown(markdown) {
    let html = "";
    let list = "";
    const open = (tag) => {
      if (list === tag) return;
      if (list) html += `</${list.split(" ")[0]}>`;
      if (tag) html += `<${tag}>`;
      list = tag;
    };
    let code = null; // Zeilen eines ```-Blocks
    let rows = []; // Zeilen einer Tabelle
    const table = () => {
      if (!rows.length) return;
      const cell = (text) => `<td>${inline(text.trim().replace(/\\\|/g, "|")) || "<br>"}</td>`;
      html += `<table><tbody>${rows.map((r) => `<tr>${r.map(cell).join("")}</tr>`).join("")}</tbody></table>`;
      rows = [];
    };
    for (const line of markdown.replace(/\r/g, "").split("\n")) {
      let m;
      if (!code && /^\|.*\|\s*$/.test(line)) {
        open("");
        if (!/^\|(\s*:?-+:?\s*\|)+\s*$/.test(line)) rows.push(line.trim().slice(1, -1).split(/(?<!\\)\|/));
        continue;
      }
      table();
      if (/^```/.test(line)) {
        open("");
        table();
    if (code) html += `<pre>${escape(code.join("\n"))}</pre>`;
        code = code ? null : [];
      } else if (code) {
        code.push(line);
      } else if ((m = line.match(/^\s*(?:[-*] )?\[([ xX]?)\] (.*)$/))) {
        open('ul class="tasks"');
        html += `<li${m[1].trim() ? ' data-done=""' : ""}>${inline(m[2])}</li>`;
      } else if ((m = line.match(/^\s*[-*] (.*)$/))) {
        open("ul");
        html += `<li>${inline(m[1])}</li>`;
      } else if ((m = line.match(/^\s*\d+\. (.*)$/))) {
        open("ol");
        html += `<li>${inline(m[1])}</li>`;
      } else if (list && /^ {2}/.test(line)) {
        // Eingerückt: weitere Zeile desselben Listenpunkts
        html = `${html.slice(0, -"</li>".length)}<br>${inline(line.slice(2))}</li>`;
      } else {
        open("");
        if (/^-{3,}\s*$/.test(line)) html += "<hr>";
        else if ((m = line.match(/^> (.*)$/))) html += `<blockquote>${inline(m[1]) || "<br>"}</blockquote>`;
        else if ((m = line.match(/^(#{1,3}) (.*)$/))) html += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
        else html += `<div>${inline(line) || "<br>"}</div>`;
      }
    }
    open("");
    table();
    if (code) html += `<pre>${escape(code.join("\n"))}</pre>`;
    return html;
  }

  function toMarkdown(html) {
    const body = new DOMParser().parseFromString(clean(html), "text/html").body;
    const marks = { B: "**", STRONG: "**", I: "*", EM: "*", S: "~~", STRIKE: "~~" };
    const convert = (node) => {
      if (node.nodeType === Node.TEXT_NODE) return node.textContent.replace(/\u00a0/g, " ");
      const tag = node.tagName;
      if (tag === "TABLE") {
        const rows = [...node.querySelectorAll("tr")].map((tr) => [...tr.children]
          .map((td) => [...td.childNodes].map(convert).join("").replace(/\n+/g, " ").trim().replace(/\|/g, "\\|")));
        if (!rows.length) return "";
        const line = (cells) => `| ${cells.join(" | ")} |`;
        return `\n${[line(rows[0]), line(rows[0].map(() => "---")), ...rows.slice(1).map(line)].join("\n")}\n`;
      }
      if (tag === "BR") return !node.nextSibling ? "" : node.closest("li") ? "\n  " : "\n";
      if (tag === "HR") return "\n---\n";
      if (tag === "PRE") {
        const { text } = Code.read(node);
        return `\n\`\`\`${Code.detect(text).language ?? ""}\n${text.replace(/\n$/, "")}\n\`\`\`\n`;
      }
      const inner = [...node.childNodes].map(convert).join("");
      if (tag === "CODE") return inner ? `\`${inner}\`` : "";
      if (tag === "BLOCKQUOTE") return `\n> ${inner.replace(/\n/g, "\n> ")}\n`;
      if (tag === "A" && node.hasAttribute("href")) {
        const url = node.getAttribute("href");
        return inner === url ? url : `[${inner}](${url.replace(/\)/g, "%29")})`;
      }
      if (marks[tag]) return inner ? marks[tag] + inner + marks[tag] : "";
      if (/^H[1-3]$/.test(tag)) return `\n${"#".repeat(tag[1])} ${inner}\n`;
      if (tag === "LI") {
        const parent = node.parentElement;
        const bullet = parent.tagName === "OL" ? `${[...parent.children].indexOf(node) + 1}. `
          : parent.className === "tasks" ? `- [${node.hasAttribute("data-done") ? "x" : " "}] ` : "- ";
        return `\n${bullet}${inner}`;
      }
      if (tag === "UL" || tag === "OL") return `${inner}\n`;
      if (tag === "DIV" || tag === "P") return `\n${inner}\n`;
      return inner;
    };
    // Zwei Blöcke hintereinander ergeben nur einen Zeilenumbruch.
    let out = "";
    for (const node of body.childNodes) {
      const part = convert(node);
      out += out.endsWith("\n") && part.startsWith("\n") ? part.slice(1) : part;
    }
    return out.replace(/^\n/, "").replace(/\n$/, "");
  }

  return { SAFE_URL, escape, clean, fromPlain, fromMarkdown, toMarkdown, toText };
})();
