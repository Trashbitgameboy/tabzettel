"use strict";

// Abgleich von Notizen. Eine Notiz: { id, name, text, updated, rev, revs, dirty }
// rev = aktuelle Fassung, revs = frühere Fassungen, dirty = noch nicht übertragen.
const Sync = (() => {
  const CHUNK = 7000; // Browser-Grenze: 8192 Byte je Eintrag
  const encoder = new TextEncoder();

  const plain = (note) => (note.html ? Format.toText(note.text) : note.text);

  // Reitername: selbst vergeben, sonst die erste Zeile.
  function title(note) {
    const first = plain(note).split("\n").find((line) => line.trim()) ?? "";
    return note.name || first.replace(/^[#\s]+/, "").slice(0, 30) || "Neue Notiz";
  }

  const empty = (note) => !note.name && !plain(note).trim();

  // Führt zwei Stände zusammen, "a" ist der eigene. Nichts geht still verloren:
  // Wurde dieselbe Notiz unabhängig geändert, bleibt die ältere als Kopie.
  function merge(a, b) {
    const deleted = { ...a.deleted };
    for (const [id, time] of Object.entries(b.deleted)) {
      deleted[id] = Math.max(time, deleted[id] ?? 0);
    }
    const result = new Map(a.notes.map((n) => [n.id, n]));
    const copies = [];
    for (const theirs of b.notes) {
      const mine = result.get(theirs.id);
      if (!mine) {
        result.set(theirs.id, theirs);
      } else if (mine.rev === theirs.rev) {
        if (theirs.updated >= mine.updated) result.set(theirs.id, theirs);
      } else if (theirs.revs.includes(mine.rev)) {
        result.set(theirs.id, theirs);
      } else if (!mine.revs.includes(theirs.rev)) {
        const [winner, loser] = theirs.updated > mine.updated ? [theirs, mine] : [mine, theirs];
        result.set(theirs.id, winner);
        if (winner.text !== loser.text) {
          copies.push({
            ...loser,
            id: `${loser.id}~${loser.rev}`,
            name: `${title(loser)} (Konflikt)`,
            revs: [],
            dirty: true,
          });
        }
      }
    }
    for (const copy of copies) if (!result.has(copy.id)) result.set(copy.id, copy);
    let notes = [...result.values()].filter((n) => !(deleted[n.id] >= n.updated));
    // Die leere Startnotiz eines neuen Geräts verschwindet, sobald es andere gibt.
    if (notes.some((n) => !n.placeholder)) {
      notes = notes.filter((n) => !(n.placeholder && empty(n)));
    }
    return { notes, deleted };
  }

  // So viele Byte belegt ein Zeichen im Speicher des Browsers.
  const cost = (char) =>
    char === "<" ? 6 : encoder.encode(JSON.stringify(char)).length - 2;

  function split(text) {
    const chunks = [];
    let chunk = "";
    let size = 0;
    for (const char of text) {
      const bytes = cost(char);
      if (size + bytes > CHUNK) {
        chunks.push(chunk);
        chunk = "";
        size = 0;
      }
      chunk += char;
      size += bytes;
    }
    if (chunk) chunks.push(chunk);
    return chunks;
  }

  // Stand -> Einträge für chrome.storage.sync
  function pack({ notes, deleted }) {
    const items = {};
    for (const note of notes) {
      if (empty(note) && !note.revs.length) continue; // nie benutzte Notiz
      const chunks = split(note.text);
      const { id, name, updated, rev, revs } = note;
      items[`n.${id}`] = { name, updated, rev, revs, parts: chunks.length, length: note.text.length };
      if (note.html) items[`n.${id}`].html = true;
      chunks.forEach((chunk, i) => (items[`c.${id}.${i}`] = chunk));
    }
    const recent = Object.entries(deleted).sort((x, y) => y[1] - x[1]).slice(0, 100);
    if (recent.length) items.deleted = Object.fromEntries(recent);
    return items;
  }

  // Einträge -> Stand. Erst halb angekommene Notizen landen in "incomplete".
  function unpack(items) {
    const notes = [];
    const incomplete = [];
    for (const [key, meta] of Object.entries(items)) {
      if (!key.startsWith("n.")) continue;
      const id = key.slice(2);
      const chunks = Array.from({ length: meta.parts }, (_, i) => items[`c.${id}.${i}`]);
      const text = chunks.join("");
      if (chunks.includes(undefined) || text.length !== meta.length) {
        incomplete.push(id);
        continue;
      }
      const { name, updated, rev, revs } = meta;
      notes.push({ id, name, text, updated, rev, revs, dirty: false, ...(meta.html && { html: true }) });
    }
    return { notes, deleted: items.deleted ?? {}, incomplete };
  }

  return { title, plain, merge, pack, unpack };
})();
