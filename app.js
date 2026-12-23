"use strict";

const KEY = "blatt.notes";
const OLD_KEY = "blatt.text"; // Version 0.1: eine einzige Notiz
const ACTIVE_KEY = "blatt.active";
const $ = (id) => document.getElementById(id);

// In der Erweiterung: chrome.storage. In der Demo: localStorage.
const extension = typeof chrome !== "undefined" && chrome.storage;

const store = {
  async load() {
    if (extension) {
      const data = await chrome.storage.local.get([KEY, OLD_KEY]);
      return { notes: data[KEY], oldText: data[OLD_KEY] };
    }
    const json = localStorage.getItem(KEY);
    return { notes: json && JSON.parse(json), oldText: localStorage.getItem(OLD_KEY) };
  },
  async save(notes) {
    if (extension) await chrome.storage.local.set({ [KEY]: notes });
    else localStorage.setItem(KEY, JSON.stringify(notes));
  },
  // Änderungen aus anderen Browser-Tabs
  watch(apply) {
    if (extension) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[KEY]?.newValue) apply(changes[KEY].newValue);
      });
    } else {
      addEventListener("storage", (e) => {
        if (e.key === KEY && e.newValue) apply(JSON.parse(e.newValue));
      });
    }
  },
};

let notes = []; // { id, name, text }
let activeId = null;
const editors = new Map(); // je Notiz ein Textfeld, damit Strg+Z pro Notiz funktioniert

const active = () => notes.find((n) => n.id === activeId);
const newNote = (text = "", name = "") => ({ id: crypto.randomUUID(), name, text });

// Reitername: selbst vergeben, sonst die erste Zeile.
function title(note) {
  const first = note.text.split("\n").find((line) => line.trim()) ?? "";
  return note.name || first.replace(/^[#\s]+/, "").slice(0, 30) || "Neue Notiz";
}

function status(message) {
  $("status").textContent = message;
}

async function save() {
  try {
    await store.save(notes);
    status("Gespeichert");
  } catch {
    status("NICHT gespeichert – bitte Text kopieren und sichern");
  }
}

function editorFor(note) {
  let editor = editors.get(note.id);
  if (!editor) {
    editor = document.createElement("textarea");
    editor.setAttribute("aria-label", "Notiz");
    editor.placeholder = "Einfach losschreiben …";
    editor.spellcheck = false;
    editor.value = note.text;
    editor.addEventListener("input", () => {
      const current = notes.find((n) => n.id === note.id);
      current.text = editor.value;
      const tab = $("tabs").querySelector(`[data-id="${note.id}"]`);
      if (tab) tab.textContent = title(current);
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
  const editor = editorFor(active());
  for (const other of editors.values()) other.hidden = other !== editor;
  for (const tab of $("tabs").children) {
    tab.setAttribute("aria-selected", tab.dataset.id === id);
    if (tab.dataset.id === id) tab.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  resetDelete();
  editor.focus();
}

function renderTabs() {
  $("tabs").replaceChildren(...notes.map((note) => {
    const tab = document.createElement("button");
    tab.type = "button";
    tab.setAttribute("role", "tab");
    tab.dataset.id = note.id;
    tab.textContent = title(note);
    tab.title = "Doppelklick zum Umbenennen";
    tab.addEventListener("click", () => select(note.id));
    tab.addEventListener("dblclick", () => rename(tab, note.id));
    return tab;
  }));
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
      current.name = input.value.trim(); // leer = wieder erste Zeile
      save();
    }
    renderTabs();
    select(activeId);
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

// Löschen braucht bei Notizen mit Inhalt einen zweiten Klick.
let deleteArmed = null;
function resetDelete() {
  clearTimeout(deleteArmed);
  deleteArmed = null;
  $("delete").textContent = "Notiz löschen";
}

function remove() {
  if (active().text.trim() && !deleteArmed) {
    $("delete").textContent = "Wirklich löschen?";
    deleteArmed = setTimeout(resetDelete, 4000);
    return;
  }
  const index = notes.findIndex((n) => n.id === activeId);
  notes.splice(index, 1);
  editors.get(activeId).remove();
  editors.delete(activeId);
  if (!notes.length) notes.push(newNote());
  renderTabs();
  select(notes[Math.min(index, notes.length - 1)].id);
  save();
}

function applyRemote(remote) {
  // Der Tab, in dem gerade gearbeitet wird, behält seinen Stand.
  if (document.hasFocus()) return;
  notes = remote;
  for (const [id, editor] of editors) {
    const note = notes.find((n) => n.id === id);
    if (!note) {
      editor.remove();
      editors.delete(id);
    } else if (editor.value !== note.text) {
      editor.value = note.text;
    }
  }
  renderTabs();
  select(active() ? activeId : notes[0].id);
}

$("new").addEventListener("click", () => add(newNote()));
$("delete").addEventListener("click", remove);

$("copy").addEventListener("click", async () => {
  const editor = editorFor(active());
  try {
    await navigator.clipboard.writeText(editor.value);
    status("Kopiert");
  } catch {
    editor.select();
    status("Markiert – jetzt Strg+C drücken");
  }
});

// Importierte Dateien werden zu neuen Reitern, nichts wird überschrieben.
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async () => {
  for (const file of $("file").files) {
    add(newNote(await file.text(), file.name.replace(/\.(md|txt)$/i, "")));
  }
  $("file").value = "";
});

$("export").addEventListener("click", () => {
  const note = active();
  const url = URL.createObjectURL(new Blob([note.text], { type: "text/markdown" }));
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
  notes = stored ? data.notes : [newNote(data.oldText ?? "")];
  renderTabs();
  let last = null;
  try { last = localStorage.getItem(ACTIVE_KEY); } catch {}
  select(notes.some((n) => n.id === last) ? last : notes[0].id);
  for (const button of document.querySelectorAll("button")) button.disabled = false;
  if (!stored) await save();
  store.watch(applyRemote);
})();
