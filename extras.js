"use strict";

// Suche, Papierkorb, Vorlagen, Reihenfolge, Links, Datum-Kürzel, Sicherung, Sichtschutz.
// Die Funktionen greifen erst beim Aufruf auf app.js zu.
const Extras = (() => {
  const el = (id) => document.getElementById(id);
  const TRASH_KEY = "blatt.trash";
  const SETTINGS_KEY = "blatt.settings";
  const DAYS_30 = 30 * 24 * 60 * 60 * 1000;
  const inExtension = typeof chrome !== "undefined" && !!chrome.storage;

  async function read(key, fallback) {
    if (inExtension) return (await chrome.storage.local.get([key]))[key] ?? fallback;
    return JSON.parse(localStorage.getItem(key) ?? "null") ?? fallback;
  }
  async function write(key, value) {
    if (inExtension) await chrome.storage.local.set({ [key]: value });
    else localStorage.setItem(key, JSON.stringify(value));
  }

  function node(tag, text, onClick) {
    const element = document.createElement(tag);
    if (text) element.textContent = text;
    if (tag === "button") element.type = "button";
    if (onClick) element.addEventListener("click", onClick);
    return element;
  }

  const dialog = el("dialog");
  function openDialog(heading, ...children) {
    const head = node("div");
    head.className = "dialog-head";
    head.append(node("strong", heading), node("button", "Schließen", () => dialog.close()));
    dialog.replaceChildren(head, ...children);
    if (!dialog.open) dialog.showModal();
  }

  // ---------- Reihenfolge, Anheften, Einstellungen (werden synchronisiert) ----------

  let settings = { order: [], pinned: [], folders: {}, colors: {} };

  async function loadSettings() {
    try {
      const synced = inExtension ? (await chrome.storage.sync.get(["settings"])).settings : null;
      settings = { ...settings, ...(synced ?? (await read(SETTINGS_KEY, {}))) };
    } catch {}
    refreshTabs();
  }

  async function saveSettings() {
    try {
      await write(SETTINGS_KEY, settings);
      if (inExtension) await chrome.storage.sync.set({ settings });
    } catch {
      status("Einstellung NICHT synchronisiert");
    }
  }

  // Angeheftete zuerst, dann die selbst gewählte Reihenfolge, Neues hinten
  function sorted(list) {
    const rank = (note) => {
      const index = settings.order.indexOf(note.id);
      return (settings.pinned.includes(note.id) ? 0 : 1e6) + (index < 0 ? 1e5 : index);
    };
    const folder = (note) => (settings.pinned.includes(note.id) ? "" : settings.folders?.[note.id] ?? "");
    return [...list].sort((a, b) => folder(a).localeCompare(folder(b), "de") || rank(a) - rank(b));
  }

  function refreshTabs() {
    if (!activeId || el("tabs").querySelector("input")) return;
    renderTabs();
    markActive();
    updatePin();
  }

  // Verschiebt eine Notiz vor oder hinter eine andere. Sie übernimmt deren
  // Zustand "angeheftet", sonst ließe sie sich nicht über die Grenze ziehen.
  function move(id, targetId, after) {
    const ids = sorted(notes).map((n) => n.id);
    if (id === targetId || !ids.includes(id) || !ids.includes(targetId)) return;
    ids.splice(ids.indexOf(id), 1);
    ids.splice(ids.indexOf(targetId) + (after ? 1 : 0), 0, id);
    const pinned = settings.pinned.filter((p) => p !== id);
    if (settings.pinned.includes(targetId)) pinned.push(id);
    const folders = { ...settings.folders };
    if (folders[targetId]) folders[id] = folders[targetId];
    else delete folders[id];
    settings.order = ids;
    settings.pinned = pinned;
    settings.folders = folders;
    saveSettings();
    refreshTabs();
  }

  // Obere Hälfte: davor, untere Hälfte: dahinter
  const isAfter = (e, tab) => {
    const box = tab.getBoundingClientRect();
    return e.clientY > box.top + box.height / 2;
  };
  const clearMarks = () => {
    for (const tab of el("tabs").querySelectorAll("[data-id]")) tab.classList.remove("drop-before", "drop-after", "dragging");
  };

  function decorate(tab, note) {
    tab.classList.toggle("pinned", settings.pinned.includes(note.id));
    tab.title = "Ziehen oder Alt+Pfeil verschiebt, Doppelklick benennt um";
    tab.draggable = true;
    tab.addEventListener("dragstart", (e) => {
      e.dataTransfer.setData("text/blatt-tab", note.id);
      e.dataTransfer.effectAllowed = "move";
      tab.classList.add("dragging");
    });
    tab.addEventListener("dragend", clearMarks);
    tab.addEventListener("dragover", (e) => {
      if (!e.dataTransfer.types.includes("text/blatt-tab")) return;
      e.preventDefault();
      const after = isAfter(e, tab);
      tab.classList.toggle("drop-before", !after);
      tab.classList.toggle("drop-after", after);
    });
    tab.addEventListener("dragleave", () => tab.classList.remove("drop-before", "drop-after"));
    tab.addEventListener("drop", (e) => {
      e.preventDefault();
      clearMarks();
      move(e.dataTransfer.getData("text/blatt-tab"), note.id, isAfter(e, tab));
    });
  }

  // Alt+Pfeil hoch/runter verschiebt die geöffnete Notiz.
  addEventListener("keydown", (e) => {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.key];
    if (!step || !e.altKey || e.ctrlKey || dialog.open) return;
    e.preventDefault();
    const ids = sorted(notes).map((n) => n.id);
    const target = ids[ids.indexOf(activeId) + step];
    if (target) move(activeId, target, step > 0);
  });
  function updatePin() {
    el("pin").textContent = settings.pinned.includes(activeId) ? "Lösen" : "Anheften";
  }

  el("pin").addEventListener("click", () => {
    const pinned = settings.pinned.filter((id) => notes.some((n) => n.id === id));
    settings.pinned = pinned.includes(activeId)
      ? pinned.filter((id) => id !== activeId) : [...pinned, activeId];
    saveSettings();
    refreshTabs();
  });

  // ---------- Rechtschreibprüfung (je Gerät) ----------

  const SPELL_KEY = "blatt.spellcheck";
  const getSpellcheck = () => {
    try { return localStorage.getItem(SPELL_KEY) === "1"; } catch { return false; }
  };
  function setSpellcheck(on) {
    try { localStorage.setItem(SPELL_KEY, on ? "1" : ""); } catch {}
    for (const editor of document.querySelectorAll(".editor")) editor.spellcheck = on;
  }

  // ---------- Sync-Speicher-Anzeige ----------

  const SYNC_LIMIT = 102400; // chrome.storage.sync QUOTA_BYTES (100 KB)

  async function syncBytes() {
    if (!inExtension || !chrome.storage.sync?.getBytesInUse) return null;
    try { return await chrome.storage.sync.getBytesInUse(null); } catch { return null; }
  }

  function syncMeter() {
    const box = node("div");
    box.className = "sync-meter";
    const text = node("span", "Sync-Speicher wird geprüft …");
    const bar = node("div");
    bar.className = "sync-bar";
    const fill = node("div");
    fill.className = "sync-fill";
    bar.append(fill);
    box.append(text, bar);
    syncBytes().then((bytes) => {
      if (bytes === null) {
        text.textContent = "Browser-Sync ist nur in der installierten Erweiterung aktiv.";
        bar.hidden = true;
        return;
      }
      const kb = (bytes / 1024).toFixed(1).replace(".", ",");
      const pct = Math.min(100, Math.round((bytes / SYNC_LIMIT) * 100));
      text.textContent = `Browser-Sync: ${kb} / 100 KB (${pct} %)`;
      fill.style.width = `${pct}%`;
      if (pct >= 95) fill.classList.add("full");
      else if (pct >= 80) fill.classList.add("warn");
    });
    return box;
  }

  function openSettings() {
    const spellRow = node("label");
    spellRow.className = "check-row";
    const spellBox = node("input");
    spellBox.type = "checkbox";
    spellBox.checked = getSpellcheck();
    spellBox.addEventListener("change", () => setSpellcheck(spellBox.checked));
    spellRow.append(spellBox, document.createTextNode("Rechtschreibprüfung im Editor aktivieren (je Gerät)"));

    openDialog(
      "Einstellungen",
      node("strong", "Skin"),
      Skins.fields(),
      node("strong", "Editor"),
      spellRow,
      node("strong", "Auto-Backup (Drive / Cloud-Ordner)"),
      Backup.panel(openSettings),
      node("strong", "Sync-Speicher"),
      syncMeter(),
    );
  }
  el("settings").addEventListener("click", openSettings);

  // ---------- Papierkorb (30 Tage, je Gerät) ----------

  let queue = Promise.resolve();
  function changeTrash(change) {
    queue = queue.then(async () => {
      try {
        const now = Date.now();
        const trash = (await read(TRASH_KEY, [])).filter((entry) => now - entry.at < DAYS_30);
        await write(TRASH_KEY, change(trash));
      } catch {
        status("Papierkorb konnte NICHT gespeichert werden");
      }
    });
    return queue;
  }

  function toTrash(note) {
    if (note.placeholder || !Sync.plain(note).trim()) return queue;
    return changeTrash((trash) => [{ note, at: Date.now() }, ...trash.filter((e) => e.note.id !== note.id)]);
  }

  async function showTrash() {
    await changeTrash((trash) => trash);
    const trash = await read(TRASH_KEY, []);
    const rows = trash.map(({ note, at }) => {
      const row = node("div");
      row.className = "row";
      const drop = () => changeTrash((list) => list.filter((e) => e.note.id !== note.id));
      row.append(
        node("span", `${Sync.title(note)} · ${new Date(at).toLocaleDateString("de-DE")}`),
        node("button", "Wiederherstellen", async () => {
          // Neue Kennung, denn die alte gilt überall als gelöscht.
          add(newNote(content(note), note.name));
          await drop();
          dialog.close();
        }),
        node("button", "Endgültig löschen", async () => {
          await drop();
          showTrash();
        }),
      );
      return row;
    });
    openDialog("Papierkorb", ...(rows.length ? rows : [node("p", "Der Papierkorb ist leer.")]));
  }
  el("trash").addEventListener("click", showTrash);

  // ---------- Suche über alle Reiter ----------

  function textNodes(root) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const list = [];
    while (walker.nextNode()) list.push(walker.currentNode);
    return list;
  }

  function hits(query) {
    const found = [];
    for (const note of sorted(notes)) {
      const root = document.createElement("div");
      root.innerHTML = content(note);
      const parts = textNodes(root);
      const text = parts.map((p) => p.data).join("").toLowerCase();
      let start = text.indexOf(query);
      for (let count = 0; start >= 0 && count < 20; count++) {
        let rest = start;
        const part = parts.find((p) => (rest < p.length ? true : ((rest -= p.length), false)));
        const block = part.parentElement.closest("div > *, li, h1, h2, h3") ?? part.parentElement;
        found.push({ note, start, line: block.textContent.slice(0, 120) });
        start = text.indexOf(query, start + query.length);
      }
    }
    return found;
  }

  function jump(id, start, length) {
    dialog.close();
    select(id);
    const editor = editorFor(active());
    const point = (position) => {
      for (const part of textNodes(editor)) {
        if (position <= part.length) return [part, position];
        position -= part.length;
      }
      return [editor, editor.childNodes.length];
    };
    // Anfang eine Stelle später suchen, damit er nicht am Ende der Zeile davor landet.
    const [first, offset] = point(start + 1);
    getSelection().setBaseAndExtent(first, offset - 1, ...point(start + length));
    first.parentElement.scrollIntoView({ block: "center" });
  }

  function showSearch() {
    const input = node("input");
    input.type = "search";
    input.placeholder = "In allen Notizen suchen …";
    const results = node("div");
    let list = [];
    input.addEventListener("input", () => {
      const query = input.value.toLowerCase();
      list = query ? hits(query) : [];
      results.replaceChildren(...list.map((hit) =>
        node("button", `${Sync.title(hit.note)}: ${hit.line}`, () => jump(hit.note.id, hit.start, query.length))));
      if (query && !list.length) results.append(node("p", "Nichts gefunden."));
    });
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && list.length) {
        e.preventDefault();
        jump(list[0].note.id, list[0].start, input.value.length);
      }
    });
    openDialog("Suche", input, results);
    input.focus();
  }
  el("search").addEventListener("click", showSearch);

  // ---------- Vorlagen ----------

  const BUILT_IN = [
    ["Offboarding", "## Offboarding: \n[] Konten deaktivieren\n[] Lizenzen entziehen\n[] Geräte zurücknehmen\n[] Weiterleitung und Abwesenheit\n[] Ticket abschließen"],
    ["Gerät defekt", "## Gerät defekt\nName: \nGerät / Seriennummer: \nFehler: \nTicket: \n[] Ersatz geklärt\n[] Versand veranlasst"],
    ["Mail an Experten", "## Anfrage an die Experten\nHallo zusammen,\n\nbetroffen: \nProblem: \nbereits versucht: \nTicket: \n\nViele Grüße"],
  ];

  el("templates").addEventListener("click", () => {
    const editor = editorFor(active());
    const selection = getSelection();
    const range = editor.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
    const insert = (html) => {
      dialog.close();
      editor.focus();
      if (range) {
        selection.removeAllRanges();
        selection.addRange(range);
      } else {
        selection.selectAllChildren(editor);
        selection.collapseToEnd();
      }
      document.execCommand("insertHTML", false, html);
    };
    const own = notes.filter((n) => /^vorlage\b/i.test(Sync.title(n)))
      .map((n) => [Sync.title(n).replace(/^vorlage[:\s-]*/i, "") || "Vorlage", content(n)]);
    const all = [...own, ...BUILT_IN.map(([name, text]) => [name, Format.fromMarkdown(text)])];
    openDialog("Vorlagen",
      ...all.map(([name, html]) => node("button", name, () => insert(html))),
      node("p", "Eigene Vorlage: einen Reiter „Vorlage: Name“ nennen."));
  });

  // ---------- Datum-Kürzel ----------

  const date = () => new Date().toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const time = () => new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  const CODES = {
    ":heute:": date, ":datum:": date, ":date:": date, ":today:": date,
    ":zeit:": time, ":time:": time,
    ":jetzt:": () => `${date()} ${time()}`, ":datetime:": () => `${date()} ${time()}`,
  };

  el("editors").addEventListener("input", (e) => {
    if (e.inputType !== "insertText" || e.data !== ":") return;
    const selection = getSelection();
    const part = selection.anchorNode;
    if (part?.nodeType !== Node.TEXT_NODE) return;
    const end = selection.anchorOffset;
    const code = part.data.slice(0, end).match(/:[a-z]+:$/)?.[0];
    if (!code || !CODES[code]) return;
    // Erst nach der laufenden Eingabe ersetzen.
    setTimeout(() => {
      selection.setBaseAndExtent(part, end - code.length, part, end);
      document.execCommand("insertText", false, CODES[code]());
    });
  });

  // ---------- Links und Notiz-Querverweise ([[Notiz]]): Strg+Klick ----------

  const LINK = /https?:\/\/[^\s<>"]+[^\s<>".,;:)]/g;
  const WIKILINK = /\[\[([^\]\n]+)\]\]/g;

  function mark() {
    if (!window.Highlight || !CSS.highlights) return;
    const editor = document.querySelector(".editor:not([hidden])");
    const ranges = [];
    const wikiRanges = [];
    for (const part of editor ? textNodes(editor) : []) {
      for (const match of part.data.matchAll(LINK)) {
        const range = new Range();
        range.setStart(part, match.index);
        range.setEnd(part, match.index + match[0].length);
        ranges.push(range);
      }
      for (const match of part.data.matchAll(WIKILINK)) {
        const range = new Range();
        range.setStart(part, match.index);
        range.setEnd(part, match.index + match[0].length);
        wikiRanges.push(range);
      }
    }
    CSS.highlights.set("link", new Highlight(...ranges));
    CSS.highlights.set("wikilink", new Highlight(...wikiRanges));
  }
  new MutationObserver(mark).observe(el("editors"),
    { subtree: true, childList: true, characterData: true, attributeFilter: ["hidden"] });

  function openWikiNote(targetName) {
    const needle = targetName.trim().toLowerCase();
    if (!needle) return;
    const found = notes.find((n) => Sync.title(n).toLowerCase() === needle || n.name.toLowerCase() === needle);
    if (found) {
      select(found.id);
      status(`Geöffnet: ${Sync.title(found)}`);
    } else {
      add(newNote("", targetName.trim()));
      status(`Neue Notiz angelegt: ${targetName.trim()}`);
    }
  }

  el("editors").addEventListener("click", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    const anchor = e.target.closest("a[href]");
    if (anchor) {
      e.preventDefault();
      if (Format.SAFE_URL.test(anchor.getAttribute("href"))) window.open(anchor.href, "_blank", "noopener");
      return;
    }
    const caret = document.caretRangeFromPoint(e.clientX, e.clientY);
    const part = caret?.startContainer;
    if (part?.nodeType !== Node.TEXT_NODE) return;
    const wiki = [...part.data.matchAll(WIKILINK)]
      .find((m) => caret.startOffset >= m.index && caret.startOffset <= m.index + m[0].length);
    if (wiki) {
      e.preventDefault();
      openWikiNote(wiki[1]);
      return;
    }
    const match = [...part.data.matchAll(LINK)]
      .find((m) => caret.startOffset >= m.index && caret.startOffset <= m.index + m[0].length);
    if (!match) return;
    e.preventDefault();
    window.open(match[0], "_blank", "noopener");
  });

  // ---------- Links mit eigenem Text (Knopf oder Strg+K) ----------

  const fullUrl = (value) => {
    const url = value.trim();
    if (!url || Format.SAFE_URL.test(url)) return url;
    if (/^[a-z][\w+.-]*:(?!\d)/i.test(url)) return null; // andere Art von Adresse
    return /^[^\s@\/]+@[^\s@\/]+$/.test(url) ? `mailto:${url}` : `https://${url}`;
  };

  function insertLink(range, url, text, existing) {
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    if (existing) {
      // Erst den alten Link auflösen, sonst bleibt er am neuen Text hängen.
      selection.selectAllChildren(existing);
      document.execCommand("unlink");
    }
    document.execCommand("insertHTML", false, url
      ? `<a href="${Format.escape(url).replace(/"/g, "&quot;")}">${Format.escape(text || url)}</a>`
      : Format.escape(text));
  }

  function link() {
    const editor = editorFor(active());
    const selection = getSelection();
    let range = editor.contains(selection.anchorNode) ? selection.getRangeAt(0).cloneRange() : null;
    if (!range) {
      range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
    }
    const start = range.startContainer;
    const existing = (start.nodeType === Node.TEXT_NODE ? start.parentElement : start).closest("a[href]");
    if (existing) range.selectNode(existing);

    const field = (label, value, placeholder) => {
      const wrapper = node("label", label);
      const input = node("input");
      Object.assign(input, { value, placeholder, autocomplete: "off" });
      wrapper.append(input);
      return [wrapper, input];
    };
    const [textLabel, text] = field("Text", existing?.textContent ?? range.toString(), "z. B. Dokumentation");
    const [urlLabel, url] = field("Adresse", existing?.getAttribute("href") ?? "", "https://…");
    const hint = node("p", existing ? "Leere Adresse entfernt den Link." : "Strg+Klick öffnet den Link.");
    const apply = () => {
      const target = fullUrl(url.value);
      if (target === null || (!target && !existing)) {
        hint.textContent = "Bitte eine Web- oder E-Mail-Adresse eintragen.";
        return;
      }
      dialog.close();
      editor.focus();
      insertLink(range, target, text.value, existing);
    };
    for (const input of [text, url]) {
      input.addEventListener("keydown", (e) => {
        if (e.key !== "Enter") return;
        e.preventDefault();
        apply();
      });
    }
    openDialog(existing ? "Link ändern" : "Link einfügen", textLabel, urlLabel, hint, node("button", "Übernehmen", apply));
    (text.value ? url : text).focus();
  }

  addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || e.code !== "KeyK" || dialog.open) return;
    e.preventDefault();
    link();
  });

  // Adresse auf markierten Text einfügen macht daraus einen Link.
  el("editors").addEventListener("paste", (e) => {
    const url = e.clipboardData.getData("text/plain").trim();
    const selection = getSelection();
    if (selection.isCollapsed || !/^https?:\/\/\S+$/i.test(url)) return;
    const range = selection.getRangeAt(0);
    if (range.startContainer !== range.endContainer) return;
    e.preventDefault();
    e.stopPropagation();
    insertLink(range.cloneRange(), url, range.toString());
  }, true);

  // Ziel des Links unter der Maus unten anzeigen
  el("editors").addEventListener("mouseover", (e) => {
    const anchor = e.target.closest("a[href]");
    if (anchor) status(`Strg+Klick öffnet ${anchor.getAttribute("href")}`);
  });

  // ---------- Alles sichern und wiederherstellen ----------

  function backupData() {
    const list = sorted(notes);
    return {
      blatt: 2,
      notes: list.map((n) => ({
        name: n.name,
        html: content(n),
        pinned: settings.pinned.includes(n.id) || undefined,
        folder: settings.folders?.[n.id] || undefined,
        color: settings.colors?.[n.id] || undefined,
      })),
    };
  }

  el("backup").addEventListener("click", () => {
    const url = URL.createObjectURL(new Blob([JSON.stringify(backupData(), null, 2)], { type: "application/json" }));
    const link = node("a");
    link.href = url;
    link.download = `tabzettel-sicherung-${new Date().toLocaleDateString("sv")}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  // Liest eine Sicherung ein (v1 und v2); schon Vorhandenes wird übersprungen.
  function restore(json) {
    let data;
    try { data = JSON.parse(json); } catch {}
    if (![1, 2].includes(data?.blatt) || !Array.isArray(data.notes)) {
      status("Das ist keine Tabzettel-Sicherung");
      return;
    }
    let count = 0;
    let settingsChanged = false;
    const restoredOrder = [];
    for (const entry of data.notes) {
      const html = Format.clean(String(entry.html ?? ""));
      const name = String(entry.name ?? "");
      if (!html && !name) continue;
      let target = notes.find((n) => n.name === name && content(n) === html);
      if (!target) {
        target = newNote(html, name);
        add(target);
        count++;
      }
      restoredOrder.push(target.id);
      if (entry.pinned && !settings.pinned.includes(target.id)) {
        settings.pinned = [...settings.pinned, target.id];
        settingsChanged = true;
      }
      if (entry.folder && !settings.folders?.[target.id]) {
        settings.folders = { ...settings.folders, [target.id]: String(entry.folder).slice(0, 40) };
        settingsChanged = true;
      }
      if (entry.color && !settings.colors?.[target.id]) {
        settings.colors = { ...settings.colors, [target.id]: String(entry.color) };
        settingsChanged = true;
      }
    }
    if (count && restoredOrder.length) {
      const known = new Set(settings.order);
      settings.order = [...settings.order, ...restoredOrder.filter((id) => !known.has(id))];
      settingsChanged = true;
    }
    if (settingsChanged) {
      saveSettings();
      refreshTabs();
    }
    status(`${count} Notizen wiederhergestellt`);
  }

  // ---------- Sichtschutz und Tasten ----------

  const blur = () => document.body.classList.toggle("blur");
  el("blur").addEventListener("click", blur);
  addEventListener("keydown", (e) => {
    if (e.altKey && !e.ctrlKey && e.code === "KeyB") {
      e.preventDefault();
      blur();
    } else if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyF") {
      e.preventDefault();
      showSearch();
    }
  });

  // Schriftart der Notizen, je Gerät. Code-Blöcke bleiben in Festbreitenschrift.
  const FONT_KEY = "blatt.font";
  const font = el("font");
  const setFont = (name) => {
    font.value = name;
    if (font.selectedIndex < 0) font.selectedIndex = 0; // unbekannter Name
    // Ohne eigene Wahl gilt die Schrift des Skins.
    if (font.value) document.body.style.setProperty("--editor-font", `"${font.value}"`);
    else document.body.style.removeProperty("--editor-font");
  };
  try { setFont(localStorage.getItem(FONT_KEY) ?? ""); } catch {}
  font.addEventListener("change", () => {
    setFont(font.value);
    try { localStorage.setItem(FONT_KEY, font.value); } catch {}
    document.querySelector(".editor:not([hidden])")?.focus();
  });

  // Seitenleiste ein- und ausklappen; der Zustand bleibt je Gerät erhalten.
  const COLLAPSED_KEY = "blatt.collapsed";
  const toggleSidebar = (collapsed = !document.body.classList.contains("collapsed")) => {
    document.body.classList.toggle("collapsed", collapsed);
    try { localStorage.setItem(COLLAPSED_KEY, collapsed ? "1" : ""); } catch {}
  };
  try { toggleSidebar(!!localStorage.getItem(COLLAPSED_KEY)); } catch {}
  el("collapse").addEventListener("click", () => toggleSidebar(true));
  el("expand").addEventListener("click", () => toggleSidebar(false));
  addEventListener("keydown", (e) => {
    if (e.altKey && !e.ctrlKey && e.code === "KeyS") {
      e.preventDefault();
      toggleSidebar();
    }
  });

  // Eingebettete Demos dürfen keine Downloads starten.
  if (window.self !== window.top) el("backup").hidden = true;

  if (inExtension) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "sync" && changes.settings) loadSettings();
    });
  }

  return { node, openDialog, closeDialog: () => dialog.close(), getSettings: () => settings, saveSettings, refreshTabs, link, sorted, decorate, updatePin, toTrash, restore, loadSettings, backupData, getSpellcheck, syncBytes, openSettings, showSearch, blur };
})();
