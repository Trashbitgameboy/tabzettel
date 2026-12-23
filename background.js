"use strict";

// Stellt die Wecker für Erinnerungen und zeigt die Meldung.
const KEY = "blatt.reminders";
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

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes[KEY]) schedule();
});
chrome.runtime.onStartup.addListener(schedule);
chrome.runtime.onInstalled.addListener(schedule);
