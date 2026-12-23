"use strict";

const KEY = "blatt.text";
const $ = (id) => document.getElementById(id);
const editor = $("blatt");

// In der Erweiterung: chrome.storage. In der Demo: localStorage.
const extension = typeof chrome !== "undefined" && chrome.storage;

const store = {
  async load() {
    if (extension) return (await chrome.storage.local.get(KEY))[KEY] ?? "";
    return localStorage.getItem(KEY) ?? "";
  },
  async save(text) {
    if (extension) await chrome.storage.local.set({ [KEY]: text });
    else localStorage.setItem(KEY, text);
  },
  // Änderungen aus anderen Tabs
  watch(apply) {
    if (extension) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes[KEY]) apply(changes[KEY].newValue ?? "");
      });
    } else {
      addEventListener("storage", (e) => {
        if (e.key === KEY) apply(e.newValue ?? "");
      });
    }
  },
};

function status(message) {
  $("status").textContent = message;
}

async function save() {
  try {
    await store.save(editor.value);
    status("Gespeichert");
  } catch {
    status("NICHT gespeichert – bitte Text kopieren und sichern");
  }
}

editor.addEventListener("input", save);

$("copy").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(editor.value);
    status("Kopiert");
  } catch {
    editor.select();
    status("Markiert – jetzt Strg+C drücken");
  }
});

// Importierter Text wird angehängt, nichts wird überschrieben.
$("import").addEventListener("click", () => $("file").click());
$("file").addEventListener("change", async () => {
  const file = $("file").files[0];
  if (!file) return;
  const text = await file.text();
  editor.value = editor.value ? `${editor.value}\n\n${text}` : text;
  $("file").value = "";
  await save();
});

$("export").addEventListener("click", () => {
  const url = URL.createObjectURL(new Blob([editor.value], { type: "text/markdown" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `blatt-${new Date().toLocaleDateString("sv")}.md`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});

// Eingebettete Demos dürfen keine Downloads starten.
if (window.self !== window.top) $("export").hidden = true;

(async () => {
  try {
    editor.value = await store.load();
  } catch {
    status("Speicher nicht verfügbar – Text bleibt nicht erhalten");
  }
  editor.readOnly = false;
  editor.focus();
  store.watch((text) => {
    // Der Tab, in dem gerade geschrieben wird, behält seinen Stand.
    if (!document.hasFocus()) editor.value = text;
  });
})();
