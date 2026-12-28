"use strict";

// Werkzeugleiste und Schreibkürzel für das gerade sichtbare Textfeld
(() => {
  const toolbar = document.getElementById("toolbar");
  document.execCommand("defaultParagraphSeparator", false, "div");
  document.execCommand("styleWithCSS", false, false);

  const editor = () => document.querySelector(".editor:not([hidden])");

  function closest(selector) {
    const node = getSelection().anchorNode;
    const element = node?.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    const found = element?.closest(selector);
    return found && editor()?.contains(found) ? found : null;
  }

  // Meldet Änderungen, die execCommand nicht selbst meldet.
  const changed = () => editor().dispatchEvent(new Event("input", { bubbles: true }));

  const run = (command, value) => document.execCommand(command, false, value);

  function heading(tag) {
    run("formatBlock", closest(tag) ? "div" : tag);
  }

  function quote() {
    run("formatBlock", closest("blockquote") ? "div" : "blockquote");
  }

  function divider() {
    run("insertHTML", "<hr><div><br></div>");
  }

  function inlineCode() {
    const existing = closest("code");
    const selection = getSelection();
    if (existing) {
      const range = document.createRange();
      range.selectNode(existing);
      selection.removeAllRanges();
      selection.addRange(range);
      run("insertText", existing.textContent);
      return;
    }
    if (selection.isCollapsed) return;
    run("insertHTML", `<code>${Format.escape(selection.toString())}</code>`);
  }

  const BLOCK = /^(DIV|P|H[1-3]|UL|OL|LI)$/;

  // Zerlegt Blöcke in Zeilen (als HTML), Fettes und Links bleiben erhalten.
  function linesOf(nodes) {
    const lines = [];
    let line = "";
    const end = () => {
      lines.push(line);
      line = "";
    };
    (function walk(list) {
      for (const node of list) {
        if (node.nodeName === "BR") end();
        else if (BLOCK.test(node.nodeName)) {
          if (line) end();
          walk(node.childNodes);
          if (line) end();
        } else line += node.outerHTML ?? Format.escape(node.textContent);
      }
    })(nodes);
    if (line) end();
    return lines;
  }

  // Ersetzt ganze Blöcke, Strg+Z macht es rückgängig. Die Markierung bleibt innerhalb der Blöcke,
  // sonst zieht der Browser die folgende Zeile mit hinein.
  function replaceBlocks(first, last, html) {
    const all = document.createRange();
    all.setStart(first, 0);
    all.setEnd(last, last.nodeType === Node.TEXT_NODE ? last.length : last.childNodes.length);
    getSelection().removeAllRanges();
    getSelection().addRange(all);
    if (/^H[1-3]$/.test(first.nodeName)) run("formatBlock", "div");
    run("insertHTML", html);
    dropStyles();
  }

  // Der Browser schreibt beim Umbauen Farben und Größen fest in den Text; gespeichert werden sie nie.
  const dropStyles = () => {
    for (const element of editor().querySelectorAll("[style]")) element.removeAttribute("style");
  };

  // Aufgaben wieder zu Text machen: einzeln mit der Schreibmarke darin,
  // eine Markierung über mehrere Zeilen würde der Browser in Listenpunkte zerlegen.
  function tasksToText(list) {
    const selection = getSelection();
    const range = selection.getRangeAt(0);
    const chosen = [...list.children].filter((item) => range.intersectsNode(item));
    const textsIn = (root) => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const found = [];
      while (walker.nextNode()) found.push(walker.currentNode);
      return found;
    };
    const texts = chosen.flatMap(textsIn);
    if (selection.isCollapsed || !texts.length) return run("insertUnorderedList");
    const from = textsIn(editor()).indexOf(texts[0]);
    for (const item of chosen) {
      if (!item.isConnected) continue;
      selection.collapse(item, 0);
      run("insertUnorderedList");
    }
    // Markiert lassen: ein weiterer Klick macht wieder eine Aufgabe daraus.
    const [first, last] = [from, from + texts.length - 1].map((i) => textsIn(editor())[i]);
    if (first && last) selection.setBaseAndExtent(first, 0, last, last.length);
    dropStyles();
  }

  // Macht aus allen markierten Zeilen eine einzige Aufgabe; false, wenn das nicht geht.
  function sectionToTask() {
    let root = editor();
    const range = getSelection().getRangeAt(0);
    if (!root.contains(range.commonAncestorContainer)) return false;
    // Der Browser verschachtelt Zeilen manchmal in einem weiteren Block.
    let inner;
    while ((inner = [...root.children].find((node) => node.nodeName === "DIV"
      && node.contains(range.commonAncestorContainer)
      && [...node.children].some((child) => BLOCK.test(child.nodeName) || (child.nodeName === "BR" && child.nextSibling))))) root = inner;
    const touched = [...root.childNodes].filter((node) => {
      if (!range.intersectsNode(node)) return false;
      // Ein Dreifachklick reicht bis an den Anfang der nächsten Zeile, die nicht gemeint ist.
      const rest = document.createRange();
      rest.selectNodeContents(node);
      if (range.comparePoint(node, 0) >= 0 && node.contains(range.endContainer)) {
        rest.setEnd(range.endContainer, range.endOffset);
        return rest.toString() !== "";
      }
      return true;
    });
    if (!touched.length) return false;
    let first = touched[0];
    let last = touched.at(-1);
    while (first !== last && first.nodeName === "BR") first = first.nextSibling;
    while (first !== last && last.nodeName === "BR") last = last.previousSibling;
    // Text ohne eigenen Block: bis zum Zeilenanfang und Zeilenende erweitern
    const inline = (node) => node && node.nodeName !== "BR" && !/^(PRE|TABLE)$/.test(node.nodeName) && !BLOCK.test(node.nodeName);
    while (inline(first) && inline(first.previousSibling)) first = first.previousSibling;
    while (inline(last) && inline(last.nextSibling)) last = last.nextSibling;
    const nodes = [];
    for (let node = first; node; node = node === last ? null : node.nextSibling) nodes.push(node);
    if (nodes.some((node) => /^(PRE|TABLE)$/.test(node.nodeName) || node.querySelector?.("pre, table"))) return false;

    const blank = (html) => !html.replace(/<[^>]+>|&nbsp;|\s/g, "");
    const lines = linesOf(nodes);
    while (lines.length && blank(lines[0])) lines.shift();
    while (lines.length && blank(lines.at(-1))) lines.pop();
    if (!lines.length) return false;

    replaceBlocks(first, last, `<ul class="tasks"><li>${lines.join("<br>")}</li></ul>`);
    return true;
  }

  function taskList() {
    const list = closest("ul");
    if (list?.className === "tasks") {
      tasksToText(list);
      return;
    }
    if (!getSelection().isCollapsed && sectionToTask()) return;
    if (!list) run("insertUnorderedList");
    closest("ul")?.classList.add("tasks");
    changed();
  }

  // Markierung oder aktuelle Zeile zum Code-Block machen, oder zurück zu Text
  function code() {
    const pre = closest("pre");
    const selection = getSelection();
    if (pre) {
      const { text } = Code.read(pre);
      selection.selectAllChildren(pre);
      const range = document.createRange();
      range.selectNode(pre);
      selection.removeAllRanges();
      selection.addRange(range);
      run("insertHTML", Format.fromPlain(text) || "<div><br></div>");
      return;
    }
    if (selection.isCollapsed) {
      const block = closest(".editor > div");
      if (block?.textContent) selection.selectAllChildren(block);
    }
    Code.insert(selection.toString());
    // Schreibmarke in den neuen Block setzen
    const added = closest("pre") ?? closest(".editor > *")?.previousElementSibling;
    if (added?.closest("pre")) {
      selection.selectAllChildren(added);
      selection.collapseToEnd();
    }
  }

  const actions = {
    table: () => Features.table(),
    link: () => Extras.link(),
    code,
    inlineCode,
    quote,
    divider,
    undo: () => run("undo"),
    redo: () => run("redo"),
    bold: () => run("bold"),
    italic: () => run("italic"),
    underline: () => run("underline"),
    strikeThrough: () => run("strikeThrough"),
    h1: () => heading("h1"),
    h2: () => heading("h2"),
    h3: () => heading("h3"),
    bullets: () => {
      const list = closest("ul.tasks");
      if (list) {
        list.removeAttribute("class");
        changed();
      } else run("insertUnorderedList");
    },
    numbers: () => run("insertOrderedList"),
    tasks: taskList,
    clear: () => {
      run("removeFormat");
      if (closest("ul")) run("insertUnorderedList");
      if (closest("ol")) run("insertOrderedList");
      if (closest("h1, h2, h3, blockquote")) run("formatBlock", "div");
      if (closest("code")) inlineCode();
    },
  };

  function update() {
    const pressed = {
      bold: document.queryCommandState("bold"),
      italic: document.queryCommandState("italic"),
      underline: document.queryCommandState("underline"),
      strikeThrough: document.queryCommandState("strikeThrough"),
      h1: !!closest("h1"),
      h2: !!closest("h2"),
      h3: !!closest("h3"),
      bullets: !!closest("ul:not(.tasks)"),
      numbers: !!closest("ol"),
      tasks: !!closest("ul.tasks"),
      code: !!closest("pre"),
      link: !!closest("a"),
      table: !!closest("table"),
    };
    for (const [name, on] of Object.entries(pressed)) {
      toolbar.querySelector(`[data-action="${name}"]`).setAttribute("aria-pressed", on);
    }
  }

  // Ein Klick auf die Leiste darf die Markierung im Text nicht aufheben.
  toolbar.addEventListener("mousedown", (e) => {
    if (!e.target.closest("select")) e.preventDefault();
  });
  toolbar.addEventListener("click", (e) => {
    const button = e.target.closest("button");
    if (!button) return;
    if (!editor().contains(getSelection().anchorNode)) editor().focus();
    actions[button.dataset.action]();
    update();
  });
  document.addEventListener("selectionchange", update);

  // "``` " beginnt einen Code-Block, "> " ein Zitat, "--- " eine Trennlinie.
  // "# ", "## ", "- ", "1. ", "[] " am Zeilenanfang
  const shortcuts = { "#": actions.h1, "##": actions.h2, "###": actions.h3, "-": actions.bullets,
    "*": actions.bullets, "1.": actions.numbers, "[]": actions.tasks, "```": actions.code,
    ">": actions.quote, "---": actions.divider };
  const main = document.getElementById("editors");
  main.addEventListener("keydown", (e) => {
    if (e.key !== " " || !getSelection().isCollapsed || closest("li, h1, h2, h3, pre, td")) return;
    const caret = getSelection().getRangeAt(0);
    const block = closest(".editor > div") ?? editor();
    const before = document.createRange();
    before.selectNodeContents(block);
    before.setEnd(caret.startContainer, caret.startOffset);
    const action = shortcuts[before.toString()];
    if (!action) return;
    e.preventDefault();
    getSelection().removeAllRanges();
    getSelection().addRange(before);
    run("delete");
    action();
  });

  // Eingefügt wird immer reiner Text.
  main.addEventListener("paste", (e) => {
    e.preventDefault();
    const text = e.clipboardData.getData("text/plain").replace(/\r/g, "");
    // Erkannter Code wird zum Block (Strg+Z macht das rückgängig).
    if (!closest("pre, li, h1, h2, h3, td") && Code.looksLikeCode(text)) Code.insert(text.replace(/\n+$/, ""));
    else run("insertText", text);
  });
  main.addEventListener("drop", (e) => e.preventDefault());

  // Klick auf das Kästchen hakt ab.
  main.addEventListener("mousedown", (e) => {
    const item = e.target.closest("ul.tasks > li");
    if (!item || e.clientX >= item.getBoundingClientRect().left) return;
    e.preventDefault();
    item.toggleAttribute("data-done");
    changed();
  });
  // Eine neue, leere Zeile ist noch nicht erledigt; `text` wird zu Inline-Code.
  main.addEventListener("input", (e) => {
    const item = closest("ul.tasks > li");
    if (item && !item.textContent) item.removeAttribute("data-done");
    if (e.inputType === "insertText" && e.data === "`" && !closest("pre, code")) {
      const selection = getSelection();
      const part = selection.anchorNode;
      if (part?.nodeType !== Node.TEXT_NODE) return;
      const end = selection.anchorOffset;
      const match = part.data.slice(0, end).match(/(^|[^`])`([^`\n]+)`$/);
      if (!match) return;
      const len = match[2].length + 2;
      setTimeout(() => {
        selection.setBaseAndExtent(part, end - len, part, end);
        run("insertHTML", `<code>${Format.escape(match[2])}</code>\u200B`);
      });
    }
  });
})();
