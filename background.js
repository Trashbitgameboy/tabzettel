"use strict";

// Stellt die Wecker für Erinnerungen, zeigt Meldungen und bietet das Kontextmenü.
const KEY = "blatt.reminders";
const INBOX = "blatt.inbox";
const MENU_ID = "tabzettel-save";
const list = async () => (await chrome.storage.local.get([KEY]))[KEY] ?? [];

// Nacheinander, damit sich gleichzeitige Wecker nicht überschreiben.
let queue = Promise.resolve();
const enqueue = (work) => (queue = queue.then(work).catch(console.error));

const schedule = () => enqueue(async () => {
  await chrome.alarms.clearAll();
  for (const reminder of await list()) {
    // Verpasste Erinnerungen kommen sofort.
    await chrome.alarms.create(reminder.id, { when: Math.max(reminder.at, Date.now() + 1000) });
  }
});

chrome.alarms.onAlarm.addListener((alarm) => enqueue(async () => {
  const reminders = await list();
  const reminder = reminders.find((r) => r.id === alarm.name);
  if (!reminder) return;
  await chrome.notifications.create(reminder.id, {
    type: "basic", iconUrl: "icon.png", title: "Tabzettel – Erinnerung", message: reminder.text, requireInteraction: true,
  });
  await chrome.storage.local.set({ [KEY]: reminders.filter((r) => r.id !== reminder.id) });
}));

chrome.notifications.onClicked.addListener((id) => {
  chrome.tabs.create({ url: "newtab.html" });
  chrome.notifications.clear(id);
});

function setupMenu() {
  if (!chrome.contextMenus) return;
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: MENU_ID,
      title: "In Tabzettel speichern",
      contexts: ["selection"],
    });
  });
}

chrome.contextMenus?.onClicked.addListener((info) => enqueue(async () => {
  if (info.menuItemId !== MENU_ID) return;
  const text = (info.selectionText ?? "").trim();
  if (!text) return;
  const source = /^https?:\/\//i.test(info.pageUrl ?? "") ? `\n${info.pageUrl}` : "";
  const inbox = (await chrome.storage.local.get([INBOX]))[INBOX] ?? [];
  await chrome.storage.local.set({ [INBOX]: [...inbox, { id: crypto.randomUUID(), text: `${text}${source}`, at: Date.now() }] });
}));

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[KEY]) schedule();
});
chrome.runtime.onStartup.addListener(() => { schedule(); setupMenu(); });
chrome.runtime.onInstalled.addListener(() => { schedule(); setupMenu(); });
