"use strict";

// Code-Blöcke (<pre>) mit automatisch erkannter Sprache.
// Die Farben liegen als Markierungen über dem Text, der Text selbst bleibt unverändert.
const Code = (() => {
  const main = document.getElementById("editors");
  const LANGUAGES = ["powershell", "bash", "dos", "json", "xml", "css", "javascript", "typescript",
    "python", "sql", "csharp", "java", "php", "yaml", "ini"];
  const NAMES = { powershell: "PowerShell", bash: "Bash", dos: "Batch", json: "JSON", xml: "HTML/XML",
    css: "CSS", javascript: "JavaScript", typescript: "TypeScript", python: "Python", sql: "SQL",
    csharp: "C#", java: "Java", php: "PHP", yaml: "YAML", ini: "INI" };
  const COLORS = {
    keyword: ["keyword", "selector-tag", "doctag", "name", "tag"],
    string: ["string", "regexp", "addition"],
    number: ["number", "literal", "symbol"],
    comment: ["comment", "quote", "meta", "deletion"],
    title: ["title", "section", "selector-id", "selector-class"],
    builtin: ["built_in", "type"],
    variable: ["variable", "template-variable", "attr", "attribute", "property", "params"],
  };
  const colorOf = {};
  for (const [color, classes] of Object.entries(COLORS)) for (const name of classes) colorOf[name] = color;

  const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  // Text eines Blocks samt Lage der Textstücke; <br> und neue <div> zählen als Zeilenumbruch.
  function read(pre) {
    let text = "";
    const parts = [];
    (function walk(element) {
      for (const node of element.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          parts.push({ node, start: text.length });
          text += node.data.replace(/\u00a0/g, " ");
        } else if (node.tagName === "BR") {
          if (node.nextSibling) text += "\n";
        } else {
          if (node.tagName === "DIV" && text && !text.endsWith("\n")) text += "\n";
          walk(node);
        }
      }
    })(pre);
    return { text, parts };
  }

  function detect(text) {
    return text.trim() ? hljs.highlightAuto(text, LANGUAGES) : { value: "", language: undefined };
  }

  // Sieht eingefügter Text nach Code aus? Bewusst zurückhaltend.
  function looksLikeCode(text) {
    const lines = text.split("\n").filter((line) => line.trim());
    if (lines.length < 2) return false;
    const sign = /[{};]\s*$|^\s*[{}\[\]]|^\s*(\$\w+\s*=|(Get|Set|New|Remove|Add|Import|Export|Invoke|Start|Stop|Restart|Test)-[A-Z]\w+|(const|let|var|function|def|class|import|public|private|using)\s|SELECT\s|FROM\s|WHERE\s|<\/?\w+[^>]*>|#!|@echo|if\s*\(|foreach\s*\(|sudo\s|ipconfig|netsh\s)/;
    const hits = lines.filter((line) => sign.test(line)).length;
    return hits >= 2 && hits / lines.length >= 0.5;
  }

  // Erzeugt einen Block; dahinter bleibt immer eine normale Zeile zum Weiterschreiben.
  function insert(text) {
    document.execCommand("insertHTML", false, `<pre>${escape(text) || "<br>"}</pre><div><br></div>`);
  }

  function paint() {
    if (!window.Highlight || !CSS.highlights) return;
    const ranges = Object.fromEntries(Object.keys(COLORS).map((color) => [color, []]));
    const editor = main.querySelector(".editor:not([hidden])");
    for (const pre of editor ? editor.querySelectorAll("pre") : []) {
      const { text, parts } = read(pre);
      const result = detect(text);
      const label = NAMES[result.language] ?? "Code";
      if (pre.dataset.lang !== label) pre.dataset.lang = label;

      const point = (position) => {
        const part = parts.findLast((p) => p.start <= position);
        return part && [part.node, Math.min(position - part.start, part.node.length)];
      };
      const body = new DOMParser().parseFromString(result.value, "text/html").body;
      let offset = 0;
      (function walk(element, color) {
        for (const node of element.childNodes) {
          if (node.nodeType === Node.TEXT_NODE) {
            const from = color && point(offset);
            offset += node.length;
            const to = from && point(offset - 1);
            if (to) {
              const range = new Range();
              range.setStart(...from);
              range.setEnd(to[0], Math.min(to[1] + 1, to[0].length));
              ranges[color].push(range);
            }
          } else {
            const name = [...node.classList].find((c) => c.startsWith("hljs-"))?.slice(5);
            walk(node, colorOf[name] ?? color);
          }
        }
      })(body, null);
    }
    for (const [color, list] of Object.entries(ranges)) CSS.highlights.set(`hl-${color}`, new Highlight(...list));
  }

  let pending = null;
  const schedule = () => {
    pending ??= setTimeout(() => {
      pending = null;
      paint();
    }, 60);
  };
  new MutationObserver(schedule).observe(main,
    { subtree: true, childList: true, characterData: true, attributeFilter: ["hidden"] });
  schedule();

  // Im Block: Enter = neue Zeile, Tab = einrücken, Strg+Enter = Block verlassen
  main.addEventListener("keydown", (e) => {
    const anchor = getSelection().anchorNode;
    const pre = (anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor)?.closest("pre");
    if (!pre) return;
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      let next = pre.nextElementSibling;
      if (!next) {
        next = document.createElement("div");
        next.append(document.createElement("br"));
        pre.after(next);
        pre.parentElement.closest(".editor").dispatchEvent(new Event("input", { bubbles: true }));
      }
      getSelection().collapse(next, 0);
    } else if (e.key === "Enter") {
      e.preventDefault();
      document.execCommand("insertLineBreak");
    } else if (e.key === "Tab" && !e.shiftKey) {
      e.preventDefault();
      document.execCommand("insertText", false, "  ");
    }
  });

  // "Kopieren" oben rechts ist nur gezeichnet (CSS), damit es nie im Notiztext landet.
  main.addEventListener("mousedown", async (e) => {
    const pre = e.target.closest("pre");
    if (!pre || e.button !== 0) return;
    const box = pre.getBoundingClientRect();
    if (e.clientY > box.top + 30 || e.clientX < box.right - 100) return;
    e.preventDefault();
    try {
      await navigator.clipboard.writeText(read(pre).text.replace(/\n$/, ""));
      pre.dataset.copied = "1";
      setTimeout(() => delete pre.dataset.copied, 1500);
    } catch {
      getSelection().selectAllChildren(pre);
      status("Markiert – jetzt Strg+C drücken");
    }
  });

  return { insert, looksLikeCode, read, detect };
})();
