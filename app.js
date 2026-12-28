"use strict";

const KEY = "blatt.notes";
const DELETED_KEY = "blatt.deleted";
const OLD_KEY = "blatt.text"; // Version 0.1: eine einzige Notiz
const ACTIVE_KEY = "blatt.active";
const SYNC_DELAY = 3000; // der Browser erlaubt nur begrenzt viele Sync-Schreibvorgänge
const $ = (id) => document.getElementById(id);

// In der Erweiterung: chrome.storage. In der Demo: localStorage, ohne Sync.
const extension = typeof chrome !== "undefined" && chrome.storage;

const store = {
  async load() {
    if (extension) {
      const data = await chrome.storage.local.get([KEY, DELETED_KEY, OLD_KEY]);
      return { notes: data[KEY], deleted: data[DELETED_KEY], oldText: data[OLD_KEY] };
    }
    const read = (key) => JSON.parse(localStorage.getItem(key) ?? "null");
    return { notes: read(KEY), deleted: read(DELETED_KEY), oldText: localStorage.getItem(OLD_KEY) };
  },
  async save(notes, deleted) {
    if (extension) {
      await chrome.storage.local.set({ [KEY]: notes, [DELETED_KEY]: deleted });
    } else {
      localStorage.setItem(DELETED_KEY, JSON.stringify(deleted));
      localStorage.setItem(KEY, JSON.stringify(notes));
    }
  },
  // local: Änderungen aus anderen Tabs; remote: Änderungen von anderen Geräten
  watch(local, remote) {
    if (extension) {
      chrome.storage.onChanged.addListener(async (changes, area) => {
        if (area === "sync") remote();
        if (area === "local" && changes[KEY]) {
          const data = await this.load();
          local({ notes: data.notes ?? [], deleted: data.deleted ?? {} });
        }
      });
    } else {
      addEventListener("storage", async (e) => {
        if (e.key !== KEY) return;
        const data = await this.load();
        local({ notes: data.notes ?? [], deleted: data.deleted ?? {} });
      });
    }
  },
};

let notes = [];
let deleted = {}; // id -> Zeitpunkt, damit Gelöschtes nicht zurückkommt
let activeId = null;
const editors = new Map(); // je Notiz ein Textfeld, damit Strg+Z pro Notiz funktioniert
const title = Sync.title;

// Gespeicherter Inhalt als HTML; Notizen aus früheren Versionen sind reiner Text.
const content = (note) => (note.html ? Format.clean(note.text) : Format.fromPlain(note.text));

function show(editor, note) {
  editor.innerHTML = content(note);
  editor.classList.toggle("empty", !editor.innerHTML);
}

// Schreibmarke als Zeichenposition merken und wiederherstellen
function caretOf(editor) {
  const selection = getSelection();
  if (!editor.contains(selection.anchorNode)) return null;
  const range = document.createRange();
  range.selectNodeContents(editor);
  range.setEnd(selection.anchorNode, selection.anchorOffset);
  return range.toString().length;
}

function placeCaret(editor, position) {
  if (position === null) return;
  const walker = document.createTreeWalker(editor, NodeFilter.SHOW_TEXT);
  let node;
  while ((node = walker.nextNode())) {
    if (position <= node.length) return getSelection().collapse(node, position);
    position -= node.length;
  }
  getSelection().collapse(editor, editor.childNodes.length);
}

const active = () => notes.find((n) => n.id === activeId);
const newNote = (text = "", name = "") => ({
  id: crypto.randomUUID(), name, text, html: true,
  updated: Date.now(), rev: crypto.randomUUID(), revs: [], dirty: true,
});

// Vor jeder Änderung: neue Fassung beginnen, falls die letzte schon übertragen ist.
function touch(note) {
  if (!note.dirty) {
    note.revs = [...note.revs, note.rev].slice(-20);
    note.rev = crypto.randomUUID();
    note.dirty = true;
  }
  note.updated = Math.max(Date.now(), note.updated + 1);
  delete note.placeholder;
}

function status(message) {
  $("status").textContent = message;
}

async function saveLocal() {
  Features.countTasks();
  Features.updateMeta();
  try {
    await store.save(notes, deleted);
    status("Gespeichert");
  } catch {
    status("NICHT gespeichert – bitte Text kopieren und sichern");
  }
}

function save() {
  saveLocal();
  scheduleSync();
  Backup.schedule();
}

let syncTimer = null;
function scheduleSync() {
  if (!extension || syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = null;
    sync();
  }, SYNC_DELAY);
}

// Holen, zusammenführen, zurückschreiben. Läuft nie doppelt gleichzeitig.
let syncing = Promise.resolve();
function sync() {
  if (!extension) return syncing;
  syncing = syncing.then(async () => {
    try {
      const stored = await chrome.storage.sync.get(null);
      const remote = Sync.unpack(stored);
      if (apply(remote)) await saveLocal();

      const items = Sync.pack({ notes, deleted });
      const blocked = (key) => remote.incomplete.some((id) => key === `n.${id}` || key.startsWith(`c.${id}.`));
      const changed = Object.fromEntries(Object.entries(items).filter(
        ([key, value]) => !blocked(key) && !same(value, stored[key])));
      const stale = Object.keys(stored).filter((key) => /^(n\.|c\.|deleted$)/.test(key) && !(key in items) && !blocked(key));
      if (notes.some((n) => n.dirty)) {
        for (const note of notes) note.dirty = false;
        await saveLocal();
      }
      // Erst entfernen, damit Platz frei wird.
      if (stale.length) await chrome.storage.sync.remove(stale);
      if (Object.keys(changed).length) await chrome.storage.sync.set(changed);
      const bytes = await Extras.syncBytes();
      if (bytes !== null && bytes >= 87040) {
        status(`Sync-Speicher fast voll (${Math.round((bytes / 102400) * 100)} %) – siehe Einstellungen`);
      }
    } catch (error) {
      status(/quota|MAX_/i.test(error?.message)
        ? "Gespeichert, aber NICHT synchronisiert – Sync-Speicher voll oder zu viele Änderungen"
        : "Gespeichert, aber NICHT synchronisiert");
    }
  });
  return syncing;
}

// Vergleich unabhängig von der Reihenfolge der Felder
function same(a, b) {
  const sorted = (_, v) => v && typeof v === "object" && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).sort()) : v;
  return JSON.stringify(a, sorted) === JSON.stringify(b, sorted);
}

// Fremden Stand übernehmen; true, wenn sich etwas geändert hat.
function apply(other) {
  const before = { notes: structuredClone(notes), deleted };
  const merged = Sync.merge({ notes, deleted }, other);
  if (!merged.notes.length) merged.notes.push({ ...newNote(), placeholder: true });
  notes = merged.notes;
  deleted = merged.deleted;
  if (same(before, { notes, deleted })) return false;
  // Auch anderswo Gelöschtes landet im Papierkorb.
  for (const note of before.notes) {
    if (deleted[note.id] && !notes.some((n) => n.id === note.id)) Extras.toTrash(note);
  }

  for (const [id, editor] of editors) {
    const note = notes.find((n) => n.id === id);
    if (!note) {
      editor.remove();
      editors.delete(id);
    } else if (Format.clean(editor.innerHTML) !== content(note)) {
      const old = before.notes.find((n) => n.id === id);
      if (old) Features.record(old, true);
      const caret = caretOf(editor);
      show(editor, note);
      placeCaret(editor, caret);
    }
  }
  // Beim Umbenennen die Reiterleiste nicht unter den Fingern neu bauen.
  if (!$("tabs").querySelector("input")) {
    renderTabs();
    if (active()) markActive();
    else select(notes[0].id);
  }
  return true;
}

function editorFor(note) {
  let editor = editors.get(note.id);
  if (!editor) {
    editor = document.createElement("div");
    editor.className = "editor";
    editor.contentEditable = "true";
    editor.setAttribute("role", "textbox");
    editor.setAttribute("aria-multiline", "true");
    editor.setAttribute("aria-label", "Notiz");
    editor.spellcheck = Extras.getSpellcheck();
    show(editor, note);
    editor.addEventListener("input", () => {
      const current = notes.find((n) => n.id === note.id);
      const html = Format.clean(editor.innerHTML);
      editor.classList.toggle("empty", !html);
      if (current.html && html === current.text) return;
      Features.record(current);
      touch(current);
      current.text = html;
      current.html = true;
      const tab = $("tabs").querySelector(`[data-id="${note.id}"]`);
      if (tab) Skins.label(tab, current);
      save();
    });
    editors.set(note.id, editor);
    $("editors").append(editor);
  }
  return editor;
}

function select(id) {
  activeId = id;
  try { localStorage.setItem(ACTIVE_KEY, id); } catch {}
  const editor = markActive();
  Extras.updatePin();
  Features.updateMeta();
  editor.focus();
}

function markActive() {
  Skins.tint(active());
  const editor = editorFor(active());
  for (const other of editors.values()) other.hidden = other !== editor;
  for (const tab of $("tabs").children) {
    tab.setAttribute("aria-selected", tab.dataset.id === activeId);
    if (tab.dataset.id === activeId) tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  return editor;
}

function renderTabs() {
  $("tabs").replaceChildren(...Extras.sorted(notes).map((note) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.dataset.id = note.id;
    Skins.label(tab, note);
    tab.title = "Doppelklick zum Umbenennen";
    tab.addEventListener("click", () => select(note.id));
    tab.addEventListener("dblclick", () => rename(tab, note.id));
    Extras.decorate(tab, note);
    return tab;
  }));
  Features.group();
}

function rename(tab, id) {
  const note = notes.find((n) => n.id === id);
  const input = document.createElement("input");
  input.value = title(note);
  input.setAttribute("aria-label", "Name des Reiters");
  tab.replaceWith(input);
  input.select();
  let done = false;
  const finish = (keep) => {
    if (done) return;
    done = true;
    const current = notes.find((n) => n.id === id);
    if (keep && current && input.value !== title(current)) {
      touch(current);
      current.name = input.value.trim(); // leer = wieder erste Zeile
      save();
    }
    renderTabs();
    select(active() ? activeId : notes[0].id);
  };
  input.addEventListener("blur", () => finish(true));
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") finish(true);
    if (e.key === "Escape") finish(false);
  });
}

function add(note) {
  notes.push(note);
  renderTabs();
  select(note.id);
  save();
}

// Die Notiz wandert in den Papierkorb.
function remove() {
  const note = active();
  const index = Extras.sorted(notes).findIndex((n) => n.id === activeId);
  Extras.toTrash(note);
  deleted = { ...deleted, [activeId]: Math.max(Date.now(), note.updated) };
  notes = notes.filter((n) => n.id !== note.id);
  editors.get(note.id).remove();
  editors.delete(note.id);
  if (!notes.length) notes.push({ ...newNote(), placeholder: true });
  renderTabs();
  const rest = Extras.sorted(notes);
  select(rest[Math.min(index, rest.length - 1)].id);
  save();
}
$("new").addEventListener("click", () => add(newNote()));
$("delete").addEventListener("click", remove);

$("copy").addEventListener("click", async () => {
  const editor = editorFor(active());
  try {
    await navigator.clipboard.writeText(editor.innerText);
    status("Kopiert");
  } catch {
    getSelection().selectAllChildren(editor);
    status("Markiert – jetzt Strg+C drücken");
  }
});

// Importierte Dateien werden zu neuen Reitern, nichts wird überschrieben.
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async () => {
  for (const file of $("file").files) {
    if (/\.json$/i.test(file.name)) {
      Extras.restore(await file.text());
      continue;
    }
    add(newNote(Format.fromMarkdown(await file.text()), file.name.replace(/\.(md|txt)$/i, "")));
  }
  $("file").value = "";
});

$("export").addEventListener("click", () => {
  const note = active();
  const url = URL.createObjectURL(new Blob([Format.toMarkdown(content(note))], { type: "text/markdown" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `${title(note).replace(/[\\/:*?"<>|]/g, "_")}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// Eingebettete Demos dürfen keine Downloads starten.
if (window.self !== window.top) $("export").hidden = true;

(async () => {
  let data;
  try {
    data = await store.load();
  } catch {
    // Nicht weitermachen, sonst würde Gespeichertes überschrieben.
    status("Speicher nicht lesbar – bitte Seite neu laden");
    return;
  }
  const stored = data.notes?.length;
  deleted = data.deleted ?? {};
  // Notizen aus Version 0.2 haben noch keine Fassungsangaben.
  notes = stored
    ? data.notes.map((n) => (n.rev ? n : newNote(Format.fromPlain(n.text), n.name)))
    : [{ ...newNote(Format.fromPlain(data.oldText ?? "")), placeholder: !data.oldText }];
  renderTabs();
  let last = null;
  try { last = localStorage.getItem(ACTIVE_KEY); } catch {}
  select(notes.some((n) => n.id === last) ? last : notes[0].id);
  for (const button of document.querySelectorAll("button")) button.disabled = false;
  await saveLocal();
  await Extras.loadSettings();
  await Backup.init();
  store.watch((other) => { if (apply(other)) saveLocal(); }, sync);
  await sync();
  Features.start();
})();
