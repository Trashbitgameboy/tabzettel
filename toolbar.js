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

  function taskList() {
    const list = closest("ul");
    if (list?.className === "tasks") {
      run("insertUnorderedList");
      return;
    }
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
      if (closest("h1, h2, h3")) run("formatBlock", "div");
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

  // "``` " beginnt einen Code-Block.
  // "# ", "## ", "- ", "1. ", "[] " am Zeilenanfang
  const shortcuts = { "#": actions.h1, "##": actions.h2, "###": actions.h3, "-": actions.bullets,
    "*": actions.bullets, "1.": actions.numbers, "[]": actions.tasks, "```": actions.code };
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
  // Eine neue, leere Zeile ist noch nicht erledigt.
  main.addEventListener("input", () => {
    const item = closest("ul.tasks > li");
    if (item && !item.textContent) item.removeAttribute("data-done");
  });
})();
