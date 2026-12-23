"use strict";

// Legt die Schnellnotiz in einen Eingang; die nächste Tabzettel-Seite übernimmt sie.
const KEY = "blatt.inbox";
const text = document.getElementById("text");
const info = document.getElementById("info");

async function add() {
  const value = text.value.trim();
  if (!value) return;
  try {
    const list = (await chrome.storage.local.get([KEY]))[KEY] ?? [];
    await chrome.storage.local.set({ [KEY]: [...list, { id: crypto.randomUUID(), text: value, at: Date.now() }] });
    text.value = "";
    info.textContent = "Gespeichert in „Schnellnotizen“";
    setTimeout(() => window.close(), 900);
  } catch {
    info.textContent = "NICHT gespeichert";
  }
}

document.getElementById("add").addEventListener("click", add);
text.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) add();
});
