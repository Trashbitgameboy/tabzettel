"use strict";

// Meldet, wenn im Erweiterungsordner eine neuere Version liegt (z. B. nach "git pull").
// Entpackte Erweiterungen lesen Dateien direkt von der Platte, neu geladen werden muss trotzdem.
(() => {
  if (typeof chrome === "undefined" || !chrome.runtime?.getManifest) return;
  const button = document.getElementById("update");
  const running = chrome.runtime.getManifest().version;

  async function check() {
    try {
      const response = await fetch(chrome.runtime.getURL("manifest.json"), { cache: "no-store" });
      const { version } = await response.json();
      button.hidden = version === running;
      button.textContent = `Update ${version} – jetzt neu laden`;
    } catch {}
  }

  // Schließt die offenen Tabzettel-Tabs; die Notizen sind da schon gespeichert.
  button.addEventListener("click", () => chrome.runtime.reload());
  document.addEventListener("visibilitychange", check);
  setInterval(check, 60000);
  check();
})();
