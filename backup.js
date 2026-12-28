"use strict";

// Automatisches Backup als JSON-Datei:
// 1) Direkt in einen beliebigen Ordner (Google Drive, OneDrive, iCloud, Dropbox) via File System Access API (Chrome/Edge)
// 2) Über Browser-Downloads mit conflictAction:"overwrite" (funktioniert in Brave, Chrome und Edge)
const Backup = (() => {
  const DB_NAME = "tabzettel.backup";
  const STORE = "handles";
  const HANDLE_KEY = "file";
  const LAST_KEY = "blatt.backup.last";
  const DL_ENABLED_KEY = "blatt.backup.dl.on";
  const DL_PATH_KEY = "blatt.backup.dl.path";
  const DL_INTERVAL_KEY = "blatt.backup.dl.interval";
  const FS_DELAY = 5000;

  const hasFS = typeof window.showSaveFilePicker === "function";
  const hasDownloads = typeof chrome !== "undefined" && !!chrome.downloads?.download;

  let handle = null;
  let fsTimer = null;
  let dlTimer = null;
  let writing = false;
  let dirtySinceLast = false;
  let lastSaved = Number(localStorage.getItem(LAST_KEY) || 0);

  const getDlEnabled = () => {
    try { return localStorage.getItem(DL_ENABLED_KEY) === "1"; } catch { return false; }
  };
  const setDlEnabled = (on) => {
    try { localStorage.setItem(DL_ENABLED_KEY, on ? "1" : ""); } catch {}
  };
  const getDlPath = () => {
    try { return localStorage.getItem(DL_PATH_KEY) || "Tabzettel/tabzettel-backup.json"; } catch { return "Tabzettel/tabzettel-backup.json"; }
  };
  const setDlPath = (value) => {
    const clean = value.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\.\.+/g, "").trim() || "Tabzettel/tabzettel-backup.json";
    const finalPath = clean.endsWith(".json") ? clean : `${clean}.json`;
    try { localStorage.setItem(DL_PATH_KEY, finalPath); } catch {}
    return finalPath;
  };
  const getDlInterval = () => {
    try { return Number(localStorage.getItem(DL_INTERVAL_KEY)) || 60; } catch { return 60; }
  };
  const setDlInterval = (minutes) => {
    try { localStorage.setItem(DL_INTERVAL_KEY, String(minutes)); } catch {}
  };

  function markSaved() {
    lastSaved = Date.now();
    dirtySinceLast = false;
    try { localStorage.setItem(LAST_KEY, String(lastSaved)); } catch {}
  }

  // ---------- Modus 1: File System Access API (Chrome/Edge) ----------

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadHandle() {
    if (!hasFS) return null;
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE, "readonly");
        const req = tx.objectStore(STORE).get(HANDLE_KEY);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  async function saveHandle(next) {
    handle = next;
    try {
      const db = await openDb();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, "readwrite");
        if (next) tx.objectStore(STORE).put(next, HANDLE_KEY);
        else tx.objectStore(STORE).delete(HANDLE_KEY);
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
    } catch {}
  }

  async function hasPermission(ask = false) {
    if (!handle) return false;
    try {
      const opts = { mode: "readwrite" };
      if ((await handle.queryPermission(opts)) === "granted") return true;
      if (ask) return (await handle.requestPermission(opts)) === "granted";
    } catch {}
    return false;
  }

  async function writeFS(ask = false) {
    if (!handle || writing) return false;
    if (!(await hasPermission(ask))) return false;
    writing = true;
    try {
      const payload = JSON.stringify(Extras.backupData(), null, 2);
      const stream = await handle.createWritable();
      await stream.write(payload);
      await stream.close();
      markSaved();
      return true;
    } catch {
      return false;
    } finally {
      writing = false;
    }
  }

  async function pick() {
    if (!hasFS) return false;
    try {
      const picked = await window.showSaveFilePicker({
        suggestedName: "tabzettel-backup.json",
        types: [{ description: "Tabzettel-Sicherung (JSON)", accept: { "application/json": [".json"] } }],
      });
      await saveHandle(picked);
      const ok = await writeFS(true);
      if (ok) status(`Zuletzt gesichert: ${formatLast()}`);
      return ok;
    } catch {
      return false;
    }
  }

  async function restoreFromFile() {
    if (!handle) return false;
    if (!(await hasPermission(true))) return false;
    try {
      const file = await handle.getFile();
      Extras.restore(await file.text());
      return true;
    } catch {
      status("Backup-Datei konnte nicht gelesen werden");
      return false;
    }
  }

  async function unlink() {
    clearTimeout(fsTimer);
    fsTimer = null;
    await saveHandle(null);
    status("Ordner-Backup getrennt");
  }

  // ---------- Modus 2: Browser-Downloads (Brave, Chrome, Edge) ----------

  function writeDownload(saveAs = false) {
    if (!hasDownloads) return Promise.resolve(false);
    const payload = JSON.stringify(Extras.backupData(), null, 2);
    const blob = new Blob([payload], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const filename = saveAs ? "tabzettel-backup.json" : getDlPath();
    return new Promise((resolve) => {
      chrome.downloads.download(
        { url, filename, conflictAction: "overwrite", saveAs },
        (id) => {
          setTimeout(() => URL.revokeObjectURL(url), 10000);
          if (chrome.runtime.lastError || !id) {
            resolve(false);
            return;
          }
          markSaved();
          resolve(true);
        },
      );
    });
  }

  function scheduleDownload() {
    clearTimeout(dlTimer);
    dlTimer = null;
    if (!hasDownloads || !getDlEnabled()) return;
    const intervalMs = getDlInterval() * 60 * 1000;
    const elapsed = Date.now() - lastSaved;
    const wait = Math.max(15000, intervalMs - elapsed);
    dlTimer = setTimeout(async () => {
      dlTimer = null;
      if (dirtySinceLast && getDlEnabled()) await writeDownload(false);
    }, wait);
  }

  // ---------- Gemeinsame Steuerung & UI ----------

  function schedule() {
    dirtySinceLast = true;
    if (handle && !fsTimer) {
      fsTimer = setTimeout(() => {
        fsTimer = null;
        writeFS(false);
      }, FS_DELAY);
    }
    if (hasDownloads && getDlEnabled() && !dlTimer) {
      scheduleDownload();
    }
  }

  function formatLast() {
    if (!lastSaved) return "noch nicht gesichert";
    const d = new Date(lastSaved);
    const day = d.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
    const clock = d.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    return `${day} ${clock}`;
  }

  function panel(onRefresh) {
    const { node } = Extras;
    const box = node("div");
    box.className = "backup-box";

    if (hasFS) {
      const info = node("p", handle
        ? `Verknüpft: ${handle.name} · Letzte Sicherung: ${formatLast()}`
        : "Wähle eine Datei in deinem Google-Drive-, OneDrive-, iCloud- oder Dropbox-Ordner. Tabzettel sichert Änderungen danach automatisch dort hinein.");
      const row = node("div");
      row.className = "row";
      if (!handle) {
        row.append(node("button", "Backup-Datei wählen (Drive / Cloud-Ordner)", async () => {
          if (await pick()) onRefresh?.();
        }));
      } else {
        row.append(
          node("button", "Jetzt sichern", async () => {
            const ok = await writeFS(true);
            status(ok ? `Zuletzt gesichert: ${formatLast()}` : "Schreibzugriff wurde nicht erteilt");
            onRefresh?.();
          }),
          node("button", "Aus Datei wiederherstellen", async () => { await restoreFromFile(); }),
          node("button", "Andere Datei", async () => { if (await pick()) onRefresh?.(); }),
          node("button", "Trennen", async () => { await unlink(); onRefresh?.(); }),
        );
        hasPermission(false).then((granted) => {
          if (!granted) {
            info.textContent = `Verknüpft: ${handle.name} (nach Neustart einmalig „Jetzt sichern“ klicken, um den Schreibzugriff wieder zu aktivieren)`;
          }
        });
      }
      box.append(info, row);
      return box;
    }

    if (hasDownloads) {
      const toggleRow = node("label");
      toggleRow.className = "check-row";
      const toggle = node("input");
      toggle.type = "checkbox";
      toggle.checked = getDlEnabled();
      toggle.addEventListener("change", () => {
        setDlEnabled(toggle.checked);
        if (toggle.checked) scheduleDownload();
        else clearTimeout(dlTimer);
        onRefresh?.();
      });
      toggleRow.append(toggle, document.createTextNode("Automatisch im Downloads-Ordner überschreiben"));

      const pathLabel = node("label", "Pfad im Downloads-Ordner (z. B. mit Google Drive / OneDrive synchronisiert):");
      const pathInput = node("input");
      pathInput.value = getDlPath();
      pathInput.placeholder = "Tabzettel/tabzettel-backup.json";
      pathInput.addEventListener("change", () => {
        pathInput.value = setDlPath(pathInput.value);
      });
      pathLabel.append(pathInput);

      const intervalRow = node("div");
      intervalRow.className = "row";
      const intervalSelect = node("select");
      for (const [min, label] of [[15, "Alle 15 Min."], [60, "Stündlich"], [1440, "Täglich"]]) {
        const opt = node("option", label);
        opt.value = String(min);
        if (getDlInterval() === min) opt.selected = true;
        intervalSelect.append(opt);
      }
      intervalSelect.addEventListener("change", () => {
        setDlInterval(Number(intervalSelect.value));
        if (getDlEnabled()) scheduleDownload();
      });
      intervalRow.append(node("span", `Letzte Sicherung: ${formatLast()}`), intervalSelect);

      const actions = node("div");
      actions.className = "row";
      actions.append(
        node("button", "Jetzt sichern", async () => {
          pathInput.value = setDlPath(pathInput.value);
          const ok = await writeDownload(false);
          status(ok ? `Zuletzt gesichert: ${formatLast()}` : "Sicherung fehlgeschlagen");
          onRefresh?.();
        }),
        node("button", "In Drive-/Cloud-Ordner speichern …", async () => {
          const ok = await writeDownload(true);
          if (ok) status(`Zuletzt gesichert: ${formatLast()}`);
          onRefresh?.();
        }),
        node("button", "Aus Datei wiederherstellen", () => {
          Extras.closeDialog();
          document.getElementById("file").click();
        }),
      );

      box.append(toggleRow, pathLabel, intervalRow, actions);
      return box;
    }

    box.append(node("p", "Für automatisches Backup bitte die installierte Browser-Erweiterung verwenden."));
    return box;
  }

  async function init() {
    handle = await loadHandle();
    if (hasDownloads && getDlEnabled() && Date.now() - lastSaved >= getDlInterval() * 60 * 1000) {
      dirtySinceLast = true;
      scheduleDownload();
    }
  }

  return { init, schedule, pick, restoreFromFile, unlink, panel };
})();
