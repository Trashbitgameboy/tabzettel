"use strict";

// Skins: Klassisch, Schwebend, Zettel, Fokus. Das Aussehen steht in skins.css (Auswahl je Gerät).
const Skins = (() => {
  const el = (id) => document.getElementById(id);
  const KEY = "blatt.skin";
  const SKINS = {
    klassisch: ["Klassisch", "Das bisherige Design"],
    schwebend: ["Schwebend", "Blatt als eigene Fläche, Werkzeuge schweben unten"],
    zettel: ["Zettel", "Jede Notiz hat eine Farbe und eine Vorschau"],
    fokus: ["Fokus", "Fast nur Text, Werkzeuge erscheinen beim Markieren"],
  };
  const HUES = { 195: "Türkis", 150: "Grün", 110: "Oliv", 75: "Gelb", 45: "Orange", 20: "Rot", 330: "Rosa", 300: "Violett", 255: "Blau" };
  const toolbar = el("toolbar");

  // Einheitliche, minimalistische Liniensymbole für alle Skins.
  const ICONS = {
    undo: "M8 5 4 9l4 4M4 9h10a5 5 0 0 1 0 10h-3",
    redo: "m16 5 4 4-4 4M20 9H10a5 5 0 0 0 0 10h3",
    bullets: "M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01",
    numbers: "M10 6h10M10 12h10M10 18h10M4 5l1.5-1v5M4 14.5c0-2 3-2 3 0C7 16 4 17 4 19h3",
    tasks: "M20 11v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h9M9 11l3 3 8-9",
    table: "M4 5h16v14H4zM4 11h16M12 5v14",
    link: "M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.7-5.7L12 7M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.7 5.7L12 17",
    code: "m8 7-5 5 5 5M16 7l5 5-5 5",
    clear: "M4 7V4h16v3M12 4v16M9 20h6M5 19 19 5",
  };
  const symbols = Object.keys(ICONS).map((name) => ({
    button: toolbar.querySelector(`[data-action="${name}"]`),
    name,
  }));

  const current = () => document.body.dataset.skin;

  function apply(name) {
    const skin = Object.hasOwn(SKINS, name ?? "") ? name : "zettel";
    document.body.dataset.skin = skin;
    document.body.classList.remove("tools");
    for (const { button, name: icon } of symbols) {
      if (!button) continue;
      button.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[icon]}"/></svg>`;
    }
    // Im Fokus-Skin ist die Leiste klein: Schriftart und -größe wandern ins Menü.
    if (skin === "fokus") el("menu").prepend(el("font"), el("size"));
    else toolbar.prepend(el("font"), el("size"));
    place();
  }

  function choose(name) {
    apply(name);
    try { localStorage.setItem(KEY, name); } catch {}
  }

  // ---------- Fokus: Leiste über dem markierten Text ----------

  function place() {
    if (current() !== "fokus" || document.body.classList.contains("tools")) {
      toolbar.classList.remove("show");
      toolbar.style.left = toolbar.style.top = "";
      return;
    }
    const selection = getSelection();
    const editor = document.querySelector(".editor:not([hidden])");
    const visible = editor && !selection.isCollapsed && editor.contains(selection.anchorNode) && !el("dialog").open;
    toolbar.classList.toggle("show", !!visible);
    if (!visible) return;
    const text = selection.getRangeAt(0).getBoundingClientRect();
    const page = el("page").getBoundingClientRect();
    const { offsetWidth: width, offsetHeight: height } = toolbar;
    const left = text.left - page.left + text.width / 2 - width / 2;
    const above = text.top - page.top - height - 8;
    toolbar.style.left = `${Math.max(8, Math.min(left, page.width - width - 8))}px`;
    toolbar.style.top = `${above >= 8 ? above : Math.min(text.bottom - page.top + 8, page.height - height - 8)}px`;
  }
  document.addEventListener("selectionchange", place);
  el("editors").addEventListener("scroll", place, true);
  addEventListener("resize", place);
  el("tools").addEventListener("click", () => {
    document.body.classList.toggle("tools");
    place();
  });

  // ---------- Notizen in der Seitenleiste ----------

  function hue(note) {
    const chosen = Extras.getSettings().colors?.[note.id];
    if (chosen in HUES) return chosen;
    const keys = Object.keys(HUES);
    return keys[[...note.id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7) % keys.length];
  }

  // Name und Vorschauzeile (die Vorschau zeigt nur der Zettel-Skin)
  function label(tab, note) {
    const name = document.createElement("b");
    name.textContent = Sync.title(note);
    const preview = document.createElement("small");
    const lines = Sync.plain(note).split("\n").map((line) => line.trim()).filter(Boolean);
    preview.textContent = (note.name ? lines[0] : lines[1])?.slice(0, 80) ?? "";
    tab.replaceChildren(name, preview);
    const chosen = Extras.getSettings().colors?.[note.id];
    tab.classList.toggle("colored", chosen in HUES);
    tab.style.setProperty("--n", hue(note));
  }

  const tint = (note) => document.body.style.setProperty("--h", hue(note));

  el("color").addEventListener("click", () => {
    const { node, openDialog, closeDialog, getSettings, saveSettings, refreshTabs } = Extras;
    const id = activeId;
    const applyColor = (value) => {
      const settings = getSettings();
      const colors = { ...settings.colors };
      if (value) colors[id] = value;
      else delete colors[id];
      for (const key of Object.keys(colors)) if (!notes.some((n) => n.id === key)) delete colors[key];
      settings.colors = colors;
      saveSettings();
      refreshTabs();
      closeDialog();
    };
    openDialog("Farbe der Notiz",
      ...Object.entries(HUES).map(([value, name]) => {
        const button = node("button", name, () => applyColor(value));
        button.className = "swatch";
        button.style.setProperty("--n", value);
        return button;
      }),
      node("button", "Standardfarbe (zurücksetzen)", () => applyColor("")));
  });

  // ---------- Auswahl in den Einstellungen ----------

  function fields() {
    const box = document.createElement("div");
    box.className = "skins";
    box.setAttribute("role", "group");
    box.setAttribute("aria-label", "Skin");
    for (const [name, [title, description]] of Object.entries(SKINS)) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.skinName = name;
      button.setAttribute("aria-pressed", name === current());
      const heading = document.createElement("b");
      heading.textContent = title;
      const text = document.createElement("small");
      text.textContent = description;
      button.append(heading, text);
      button.addEventListener("click", () => {
        choose(name);
        for (const other of box.children) other.setAttribute("aria-pressed", other === button);
      });
      box.append(button);
    }
    return box;
  }

  let saved = null;
  try { saved = localStorage.getItem(KEY); } catch {}
  apply(saved);
  addEventListener("storage", (e) => { if (e.key === KEY) apply(e.newValue); });

  return { label, tint, fields };
})();
