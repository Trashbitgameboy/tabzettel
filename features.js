"use strict";

// Versionsverlauf, offene Aufgaben, Ordner, Tabellen, Erinnerungen, Darstellung, Schnellnotizen.
const Features = (() => {
  const el = (id) => document.getElementById(id);
  const { node, openDialog, closeDialog } = Extras;
  const inExtension = typeof chrome !== "undefined" && !!chrome.storage;

  async function read(key, fallback) {
    if (inExtension) return (await chrome.storage.local.get([key]))[key] ?? fallback;
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  }
  async function write(key, value) {
    if (inExtension) await chrome.storage.local.set({ [key]: value });
    else localStorage.setItem(key, JSON.stringify(value));
  }
  const when = (time) => new Date(time).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" });

  // Ersetzt den Inhalt einer Notiz als ganz normale Änderung.
  function setContent(note, html) {
    touch(note);
    note.text = html;
    note.html = true;
    const editor = editors.get(note.id);
    if (editor) show(editor, note);
    renderTabs();
    markActive();
    save();
  }

  // ---------- Versionsverlauf (je Gerät) ----------

  const HISTORY = "blatt.history";
  const GAP = 5 * 60 * 1000; // höchstens ein Stand alle 5 Minuten
  const lastSaved = new Map();
  let queue = Promise.resolve();

  // Merkt sich den Stand VOR einer Änderung.
  function record(note, force = false) {
    const html = content(note);
    if (!html || (!force && Date.now() - (lastSaved.get(note.id) ?? 0) < GAP)) return queue;
    lastSaved.set(note.id, Date.now());
    queue = queue.then(async () => {
      const all = await read(HISTORY, {});
      const list = all[note.id] ?? [];
      if (list[0]?.html === html) return;
      all[note.id] = [{ at: Date.now(), html }, ...list].slice(0, 20);
      await write(HISTORY, all);
    }).catch(() => status("Verlauf konnte nicht gespeichert werden"));
    return queue;
  }

  async function showHistory() {
    await queue;
    const id = activeId;
    const list = (await read(HISTORY, {}))[id] ?? [];
    const rows = list.map((version) => {
      const details = node("details");
      const preview = node("pre", Format.toText(version.html).slice(0, 2000));
      const restore = node("button", "Diesen Stand wiederherstellen", async () => {
        const note = notes.find((n) => n.id === id);
        if (!note) return;
        await record(note, true); // der jetzige Stand bleibt erhalten
        setContent(note, Format.clean(version.html));
        closeDialog();
      });
      details.append(node("summary", `${when(version.at)} – ${Format.toText(version.html).trim().slice(0, 50)}`), preview, restore);
      return details;
    });
    openDialog("Verlauf", ...(rows.length ? rows : [node("p", "Noch keine früheren Stände. Sie entstehen beim Weiterschreiben.")]));
  }
  el("history").addEventListener("click", showHistory);

  // ---------- Offene Aufgaben ----------

  const openItems = (root) => [...root.querySelectorAll("ul.tasks > li:not([data-done])")];

  // Zahl der offenen Aufgaben aller Notizen im Titel des Browser-Tabs
  let counting = null;
  function countTasks() {
    counting ??= setTimeout(() => {
      counting = null;
      let open = 0;
      for (const note of notes) {
        if (!note.html || !note.text.includes("tasks")) continue;
        const root = new DOMParser().parseFromString(note.text, "text/html").body;
        open += openItems(root).filter((item) => item.textContent.trim()).length;
      }
      document.title = open ? `(${open}) Tabzettel` : "Tabzettel";
    }, 150);
  }

  function showTasks() {
    const rows = [];
    for (const note of Extras.sorted(notes)) {
      const root = document.createElement("div");
      root.innerHTML = content(note);
      openItems(root).forEach((item, index) => {
        if (!item.textContent.trim()) return;
        const row = node("div");
        row.className = "row";
        const check = node("button", "☐", () => {
          const current = notes.find((n) => n.id === note.id);
          const fresh = document.createElement("div");
          fresh.innerHTML = content(current);
          const target = openItems(fresh)[index];
          if (target?.textContent !== item.textContent) return showTasks();
          target.setAttribute("data-done", "");
          setContent(current, Format.clean(fresh.innerHTML));
          showTasks();
        });
        check.setAttribute("aria-label", "Abhaken");
        const open = node("button", `${Format.toText(item.innerHTML).trim().replace(/\s+/g, " ")} · ${Sync.title(note)}`, () => {
          closeDialog();
          select(note.id);
        });
        row.append(check, open);
        rows.push(row);
      });
    }
    openDialog(`Offene Aufgaben (${rows.length})`, ...(rows.length ? rows : [node("p", "Nichts offen.")]));
  }
  el("tasks").addEventListener("click", showTasks);

  // ---------- Ordner ----------

  const FOLDED = "blatt.folded";
  const COLORS = ["#e06c75", "#98c379", "#e5c07b", "#61afef", "#c678dd", "#56b6c2", "#d19a66"];
  const color = (name) => COLORS[[...name].reduce((sum, c) => sum + c.codePointAt(0), 0) % COLORS.length];
  const folderOf = (id) => Extras.getSettings().folders?.[id] ?? "";
  const folded = () => {
    try { return JSON.parse(localStorage.getItem(FOLDED) ?? "[]"); } catch { return []; }
  };

  // Setzt Überschriften vor die Notizen eines Ordners; Angeheftete stehen ohne oben.
  function group() {
    const closed = folded();
    const pinned = Extras.getSettings().pinned;
    let current = "";
    for (const tab of [...el("tabs").children]) {
      const name = pinned.includes(tab.dataset.id) ? "" : folderOf(tab.dataset.id);
      if (!name) continue;
      tab.classList.add("in-folder");
      tab.classList.toggle("folded", closed.includes(name));
      if (name === current) continue;
      current = name;
      const head = node("button", `${closed.includes(name) ? "▸" : "▾"} ${name}`, () => {
        const list = folded();
        localStorage.setItem(FOLDED, JSON.stringify(
          list.includes(name) ? list.filter((n) => n !== name) : [...list, name]));
        Extras.refreshTabs();
      });
      head.className = "folder";
      head.style.setProperty("--folder", color(name));
      tab.before(head);
    }
  }

  el("folder").addEventListener("click", () => {
    const id = activeId;
    const assign = (name) => {
      const settings = Extras.getSettings();
      const folders = { ...settings.folders };
      if (name) folders[id] = name.slice(0, 40);
      else delete folders[id];
      for (const key of Object.keys(folders)) if (!notes.some((n) => n.id === key)) delete folders[key];
      settings.folders = folders;
      Extras.saveSettings();
      Extras.refreshTabs();
      closeDialog();
    };
    const input = node("input");
    input.placeholder = "Neuer Ordner, z. B. Tickets";
    input.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      assign(input.value.trim());
    });
    const names = [...new Set(Object.values(Extras.getSettings().folders ?? {}))].sort();
    openDialog("In Ordner verschieben", input,
      node("button", "Übernehmen", () => assign(input.value.trim())),
      ...names.map((name) => node("button", `📁 ${name}`, () => assign(name))),
      node("button", "Aus dem Ordner nehmen", () => assign("")));
  });

  // ---------- Tabellen ----------

  function cellAtCaret() {
    const anchor = getSelection().anchorNode;
    const element = anchor?.nodeType === Node.TEXT_NODE ? anchor.parentElement : anchor;
    const cell = element?.closest("td, th");
    return cell?.closest(".editor") ? cell : null;
  }

  const emptyCell = () => {
    const cell = document.createElement("td");
    cell.append(document.createElement("br"));
    return cell;
  };
  const changed = (editor) => editor.dispatchEvent(new Event("input", { bubbles: true }));

  function addRow(row) {
    const next = document.createElement("tr");
    next.append(...[...row.cells].map(emptyCell));
    row.after(next);
    return next;
  }

  function table() {
    const editor = editorFor(active());
    const cell = cellAtCaret();
    if (!cell) {
      const before = new Set(editor.querySelectorAll("table"));
      const row = `<tr>${"<td><br></td>".repeat(3)}</tr>`;
      document.execCommand("insertHTML", false, `<table><tbody>${row.repeat(3)}</tbody></table><div><br></div>`);
      const added = [...editor.querySelectorAll("table")].find((t) => !before.has(t));
      if (added) getSelection().collapse(added.rows[0].cells[0], 0);
      return;
    }
    const row = cell.parentElement;
    const grid = cell.closest("table");
    const column = cell.cellIndex;
    const act = (change) => () => {
      closeDialog();
      record(active(), true); // diese Schritte kennt Strg+Z nicht
      change();
      if (grid.isConnected && !grid.querySelector("td, th")) grid.remove();
      changed(editor);
    };
    openDialog("Tabelle",
      node("button", "Zeile darunter einfügen", act(() => addRow(row))),
      node("button", "Spalte rechts einfügen", act(() => {
        for (const r of grid.rows) r.insertBefore(emptyCell(), r.cells[column + 1] ?? null);
      })),
      node("button", "Zeile löschen", act(() => row.remove())),
      node("button", "Spalte löschen", act(() => {
        for (const r of grid.rows) r.cells[column]?.remove();
      })),
      node("button", "Tabelle löschen", act(() => grid.remove())));
  }

  // Tab springt zur nächsten Zelle und legt am Ende eine neue Zeile an.
  el("editors").addEventListener("keydown", (e) => {
    const cell = cellAtCaret();
    if (!cell) return;
    if (e.key === "Enter") {
      e.preventDefault();
      document.execCommand("insertLineBreak");
      return;
    }
    if (e.key !== "Tab") return;
    e.preventDefault();
    const cells = [...cell.closest("table").querySelectorAll("td, th")];
    let next = cells[cells.indexOf(cell) + (e.shiftKey ? -1 : 1)];
    if (!next && !e.shiftKey) {
      next = addRow(cell.parentElement).cells[0];
      changed(cell.closest(".editor"));
    }
    if (next) {
      getSelection().selectAllChildren(next);
      getSelection().collapseToEnd();
    }
  });

  // ---------- Erinnerungen (Meldung kommt von background.js) ----------

  const REMINDERS = "blatt.reminders";

  async function showReminders(prefill) {
    if (!inExtension || !chrome.alarms) {
      openDialog("Erinnerung", node("p", "Erinnerungen gibt es nur in der installierten Erweiterung."));
      return;
    }
    const list = await read(REMINDERS, []);
    const text = node("input");
    text.value = prefill;
    text.placeholder = "Woran erinnern?";
    const time = node("input");
    time.type = "datetime-local";
    const hint = node("p", "Die Meldung kommt nur auf diesem Gerät und nur, solange Brave läuft.");
    const add = node("button", "Erinnern", async () => {
      const at = new Date(time.value).getTime();
      if (!text.value.trim() || !(at > Date.now())) {
        hint.textContent = "Bitte Text und einen Zeitpunkt in der Zukunft eintragen.";
        return;
      }
      await write(REMINDERS, [...(await read(REMINDERS, [])), { id: crypto.randomUUID(), text: text.value.trim(), at }]);
      showReminders("");
    });
    const rows = list.sort((a, b) => a.at - b.at).map((reminder) => {
      const row = node("div");
      row.className = "row";
      row.append(node("span", `${when(reminder.at)} – ${reminder.text}`), node("button", "Löschen", async () => {
        await write(REMINDERS, (await read(REMINDERS, [])).filter((r) => r.id !== reminder.id));
        showReminders("");
      }));
      return row;
    });
    openDialog("Erinnerung", text, time, add, hint, ...rows);
  }

  // Vorschlag: markierter Text oder die aktuelle Zeile
  let line = "";
  el("menubutton").addEventListener("mousedown", () => {
    const selection = getSelection();
    const element = selection.anchorNode?.nodeType === Node.TEXT_NODE ? selection.anchorNode.parentElement : null;
    line = element?.closest(".editor")
      ? (selection.toString() || selection.anchorNode.textContent).trim().slice(0, 200) : "";
  });
  el("remind").addEventListener("click", () => showReminders(line));

  // ---------- Darstellung: Schriftgröße und Hell/Dunkel, je Gerät ----------

  const SIZE = "blatt.size";
  const size = el("size");
  const setSize = (value) => {
    size.value = value;
    if (!size.value) size.value = "15";
    document.body.style.setProperty("--editor-size", `${size.value}px`);
  };
  setSize(localStorage.getItem(SIZE) ?? "15");
  size.addEventListener("change", () => {
    setSize(size.value);
    localStorage.setItem(SIZE, size.value);
    el("editors").querySelector(".editor:not([hidden])")?.focus();
  });

  const THEME = "blatt.theme";
  const THEMES = { "light dark": "Automatisch", light: "Hell", dark: "Dunkel" };
  function setTheme(value) {
    const theme = value in THEMES ? value : "light dark";
    document.documentElement.style.colorScheme = theme;
    el("theme").textContent = `Design: ${THEMES[theme]}`;
    localStorage.setItem(THEME, theme);
  }
  setTheme(localStorage.getItem(THEME));
  el("theme").addEventListener("click", () => {
    const list = Object.keys(THEMES);
    setTheme(list[(list.indexOf(localStorage.getItem(THEME)) + 1) % list.length]);
  });

  // Das Menü schließt sich nach der Auswahl (außer beim Design zum Durchschalten).
  el("menu").addEventListener("click", (e) => {
    if (e.target.closest("button") && e.target.id !== "theme") el("menu").hidePopover();
  });

  // ---------- Schnellnotizen aus dem Fenster am Browser-Symbol ----------

  const INBOX = "blatt.inbox";
  const INBOX_NOTE = "Schnellnotizen";

  function inbox() {
    if (document.hidden) return;
    navigator.locks.request("blatt-inbox", async () => {
      const list = await read(INBOX, []);
      if (!list.length) return;
      const html = list.map((entry) => Format.fromPlain(`${when(entry.at)}  ${entry.text}`)).join("");
      const note = notes.find((n) => n.name === INBOX_NOTE);
      if (note) setContent(note, content(note) + html);
      else {
        notes.push(newNote(html, INBOX_NOTE));
        renderTabs();
        markActive();
        save();
      }
      await saveLocal();
      const done = new Set(list.map((entry) => entry.id));
      await write(INBOX, (await read(INBOX, [])).filter((entry) => !done.has(entry.id)));
    });
  }

  function start() {
    inbox();
    document.addEventListener("visibilitychange", inbox);
    if (inExtension) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[INBOX]?.newValue?.length) inbox();
      });
    }
  }

  return { record, countTasks, group, table, folderOf, start };
})();
