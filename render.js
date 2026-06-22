// notely reader. Renders OUTLINE METHOD docs (Roman→A→1→i by indent) with
// inline md (**bold** `code` *italic* — underscores left alone), KaTeX for
// $...$, ~30 bundled @font-face fonts + system fonts, theme/font/size/paper
// controls, doc switcher, find-in-page, scroll memory, and a help overlay.
const fs = require("fs");
const path = require("path");
const os = require("os");
const cp = require("child_process");
const { ipcRenderer } = require("electron");

const APPDIR = __dirname;
const HOME = os.homedir();
const DOCDIR = path.join(HOME, ".local/share/claude-notes/docs");
const CONF = path.join(HOME, ".local/share/claude-notes/config.json");

// ---------- themes (ported from the Python CLI) ----------
const THEMES = {
  mono:    { bg:[0,0,0],       ink:[235,235,235], head:[255,255,255],title:[255,255,255], rule:[64,64,64],    dim:[120,120,120] },
  paper:   { bg:[252,252,250], ink:[34,34,34],   head:[20,20,20],   title:[120,30,30],   rule:[221,219,213], dim:[140,140,140] },
  ivory:   { bg:[244,236,216], ink:[76,79,105],  head:[196,82,31],  title:[23,146,153],  rule:[201,186,150], dim:[150,128,90]  },
  latte:   { bg:[239,241,245], ink:[76,79,105],  head:[254,100,11], title:[30,102,245],  rule:[204,208,218], dim:[124,135,200] },
  gruvbox: { bg:[251,241,199], ink:[60,56,54],   head:[175,58,3],   title:[66,123,88],   rule:[228,212,170], dim:[150,120,60]  },
  mocha:   { bg:[30,30,46],    ink:[205,214,244], head:[250,179,135],title:[148,226,213], rule:[69,71,90],    dim:[127,132,156] },
  nord:    { bg:[46,52,64],    ink:[216,222,233], head:[235,203,139],title:[136,192,208], rule:[67,76,94],    dim:[110,120,140] },
  dracula: { bg:[40,42,54],    ink:[248,248,242], head:[255,121,198],title:[139,233,253], rule:[68,71,90],    dim:[120,125,150] },
  solarized:{bg:[253,246,227], ink:[88,110,117], head:[181,137,0],  title:[38,139,210],  rule:[221,214,190], dim:[147,161,161] },
};
const THEME_ORDER = Object.keys(THEMES);

// ---------- bundled fonts (woff2 in ./fonts) ----------
const SERIF = [
  ["eb-garamond","EB Garamond"],["lora","Lora"],["merriweather","Merriweather"],
  ["source-serif-4","Source Serif 4"],["ibm-plex-serif","IBM Plex Serif"],["crimson-pro","Crimson Pro"],
  ["libre-baskerville","Libre Baskerville"],["pt-serif","PT Serif"],["roboto-slab","Roboto Slab"],
  ["spectral","Spectral"],["newsreader","Newsreader"],["bitter","Bitter"],["vollkorn","Vollkorn"],
  ["alegreya","Alegreya"],["cardo","Cardo"],["playfair-display","Playfair Display"],
  ["cormorant","Cormorant"],["literata","Literata"],["domine","Domine"],
];
const SANS = [
  ["source-sans-3","Source Sans 3"],["ibm-plex-sans","IBM Plex Sans"],["inter","Inter"],
  ["work-sans","Work Sans"],["dm-sans","DM Sans"],["libre-franklin","Libre Franklin"],
  ["atkinson-hyperlegible","Atkinson Hyperlegible"],["nunito-sans","Nunito Sans"],
];
const MONO = [
  ["ibm-plex-mono","IBM Plex Mono"],["jetbrains-mono","JetBrains Mono"],
  ["fira-code","Fira Code"],["space-mono","Space Mono"],
];

function injectFontFaces() {
  const css = [];
  const variants = [["400-normal", 400, "normal"], ["700-normal", 700, "normal"], ["400-italic", 400, "italic"]];
  const all = [...SERIF, ...SANS, ...MONO];
  for (const [id, name] of all) {
    for (const [v, weight, style] of variants) {
      const file = path.join(APPDIR, "fonts", id, `${id}-${v}.woff2`);
      if (fs.existsSync(file)) {
        css.push(`@font-face{font-family:"${name}";font-weight:${weight};font-style:${style};font-display:swap;src:url("fonts/${id}/${id}-${v}.woff2") format("woff2");}`);
      }
    }
  }
  const s = document.createElement("style");
  s.textContent = css.join("\n");
  document.head.appendChild(s);
}

// ---------- system fonts (bonus, via fontconfig) ----------
const SYS_CAND = [
  ["Times New Roman","serif"],["Georgia","serif"],["Cambria","serif"],["Palatino Linotype","serif"],
  ["Noto Serif","serif"],["DejaVu Serif","serif"],["Liberation Serif","serif"],
  ["Arial","sans-serif"],["Helvetica","sans-serif"],["Verdana","sans-serif"],["Noto Sans","sans-serif"],
  ["DejaVu Sans","sans-serif"],["Liberation Sans","sans-serif"],
  ["Courier New","monospace"],["JetBrainsMono Nerd Font","monospace"],["CaskaydiaCove Nerd Font","monospace"],["Hack","monospace"],
];
function systemFonts() {
  let fams = null;
  try {
    const out = cp.execSync("fc-list : family", { encoding: "utf8", timeout: 3000 });
    fams = new Set();
    out.split("\n").forEach((l) => l.split(",").forEach((f) => f.trim() && fams.add(f.trim().toLowerCase())));
  } catch (e) { return []; }
  return SYS_CAND.filter(([f]) => fams.has(f.toLowerCase()));
}

// build the master font list (label + css stack), grouped
function buildFontGroups() {
  const g = (arr, generic) => arr.map(([id, name]) => ({ label: name, css: `"${name}", ${generic}` }));
  const groups = [
    ["Serif", g(SERIF, "serif")],
    ["Sans", g(SANS, "sans-serif")],
    ["Mono", g(MONO, "monospace")],
  ];
  const sys = systemFonts().map(([f, gen]) => ({ label: f, css: `"${f}", ${gen}` }));
  if (sys.length) groups.push(["System", sys]);
  groups.push(["Generic", [
    { label: "Serif (system)", css: "serif" },
    { label: "Sans (system)", css: "system-ui, sans-serif" },
    { label: "Monospace (system)", css: "ui-monospace, monospace" },
  ]]);
  return groups;
}

// ---------- conf helpers ----------
function readConf() { try { return JSON.parse(fs.readFileSync(CONF, "utf8")); } catch (e) { return {}; } }
function writeConf(patch) { const c = readConf(); Object.assign(c, patch); try { fs.writeFileSync(CONF, JSON.stringify(c)); } catch (e) {} }
function rgb(a) { return `rgb(${a[0]},${a[1]},${a[2]})`; }
function lum(c) { return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; }
function mix(a, b, f) { return a.map((v, i) => Math.round(v * (1 - f) + b[i] * f)); }
const BLACK = [0, 0, 0], WHITE = [255, 255, 255];

function applyTheme(nm) {
  const th = THEMES[nm] || THEMES.mono;
  const dark = lum(th.bg) < 128;
  const canvas = dark ? mix(th.bg, WHITE, 0.07) : mix(th.bg, BLACK, 0.10);
  const r = document.documentElement.style;
  r.setProperty("--bg", rgb(th.bg));
  r.setProperty("--ink", rgb(th.ink));
  r.setProperty("--head", rgb(th.head));
  r.setProperty("--accent", rgb(th.title));
  r.setProperty("--rule", rgb(th.rule));
  r.setProperty("--dim", rgb(th.dim));
  r.setProperty("--canvas", rgb(canvas));
  r.setProperty("--shadow", dark ? "rgba(0,0,0,.7)" : "rgba(0,0,0,.20)");
  r.setProperty("--codebg", dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.05)");
}
function applyFont(css) { document.documentElement.style.setProperty("--font", css); }
function applySize(px) { document.documentElement.style.setProperty("--size", px + "px"); }
function applyWidth() { document.documentElement.style.setProperty("--pagew", WIDTHS[widthIdx][1]); }

// ---------- markdown / math ----------
function esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;"); }
function inlineMd(s) {
  s = esc(s);
  s = s.replace(/`([^`]+)`/g, (m, x) => `<code>${x}</code>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, (m, x) => `<strong>${x}</strong>`);
  s = s.replace(/\*([^*\s][^*]*)\*/g, (m, x) => `<em>${x}</em>`);
  return s;
}
const ENUM = /^(\s*)((?:[IVXLCDM]+|[ivxlcdm]+|[A-Za-z]|\d+)[.)])\s+(.*)$/;
function renderMath() {
  renderMathInElement(document.body, {
    delimiters: [{ left: "$$", right: "$$", display: true }, { left: "$", right: "$", display: false }],
    ignoredTags: ["code", "style", "script", "noscript", "select", "option", "input", "button"],
    throwOnError: false,
  });
}
function buildDoc(text) {
  const page = document.getElementById("page");
  page.innerHTML = "";
  for (const raw of text.split("\n")) {
    if (!raw.trim()) { const d = document.createElement("div"); d.className = "sp"; page.appendChild(d); continue; }
    if (raw.startsWith("# ")) { const h = document.createElement("h1"); h.innerHTML = inlineMd(raw.slice(2)); page.appendChild(h); continue; }
    if (raw.startsWith("## ")) { const h = document.createElement("h2"); h.innerHTML = inlineMd(raw.slice(3)); page.appendChild(h); continue; }
    const m = ENUM.exec(raw);
    const row = document.createElement("div");
    if (m) {
      row.className = "row";
      row.style.paddingLeft = Math.floor(m[1].length / 2) * 1.7 + "em";
      row.innerHTML = `<span class="mark">${esc(m[2])}</span> <span class="body">${inlineMd(m[3])}</span>`;
    } else { row.className = "row para"; row.innerHTML = inlineMd(raw.trim()); }
    page.appendChild(row);
  }
  renderMath();
}
function listDocs() { try { return fs.readdirSync(DOCDIR).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort(); } catch (e) { return []; } }
function buildLibrary() {
  const page = document.getElementById("page");
  page.innerHTML = `<h1>notely</h1><div class="row para">your documents — click to open</div>`;
  const docs = listDocs();
  docs.forEach((d) => {
    const r = document.createElement("div");
    r.className = "row libitem";
    r.innerHTML = `<span class="mark">›</span> <span class="body">${esc(d)}</span>`;
    r.onclick = () => go(d);
    page.appendChild(r);
  });
  if (!docs.length) page.appendChild(Object.assign(document.createElement("div"), { className: "row para", textContent: "(none yet — notely save <name>)" }));
}
function go(name) { location.search = name ? "?doc=" + encodeURIComponent(name) : ""; }

// ---------- boot ----------
injectFontFaces();
const FONT_GROUPS = buildFontGroups();
const ALL_FONTS = FONT_GROUPS.flatMap(([, items]) => items);
const name = new URLSearchParams(location.search).get("doc");
const conf = readConf();
let themeName = THEMES[conf.theme] ? conf.theme : "mono";
let fontCss = ALL_FONTS.some((f) => f.css === conf.gui_font) ? conf.gui_font
            : (ALL_FONTS.find((f) => f.label === "Source Serif 4") || ALL_FONTS[0]).css;
let size = Number(conf.gui_size) || 19;
let paper = !!conf.gui_paper;
const WIDTHS = [["narrow", "860px"], ["wide", "1180px"], ["wider", "1520px"], ["full", "calc(100vw - 56px)"]];
let widthIdx = Number.isInteger(conf.gui_width) ? Math.max(0, Math.min(3, conf.gui_width)) : 3;

document.title = name ? `notely: ${name}` : "notely";

// dropdowns
const docSel = document.getElementById("docSel");
const themeSel = document.getElementById("themeSel");
const fontSel = document.getElementById("fontSel");
function opt(value, label, sel) { const o = document.createElement("option"); o.value = value; o.textContent = label; if (sel) o.selected = true; return o; }
// doc switcher
docSel.appendChild(opt("", "▾ library", !name));
listDocs().forEach((d) => docSel.appendChild(opt(d, d, d === name)));
docSel.onchange = () => go(docSel.value);
// theme
THEME_ORDER.forEach((t) => themeSel.appendChild(opt(t, t, t === themeName)));
themeSel.onchange = () => setTheme(themeSel.value);
// font (grouped)
FONT_GROUPS.forEach(([grp, items]) => {
  const og = document.createElement("optgroup"); og.label = grp;
  items.forEach((f) => og.appendChild(opt(f.css, f.label, f.css === fontCss)));
  fontSel.appendChild(og);
});
fontSel.onchange = () => setFont(fontSel.value);

function setTheme(t) { themeName = t; applyTheme(t); themeSel.value = t; writeConf({ theme: t }); status(); }
function setFont(css) { fontCss = css; applyFont(css); fontSel.value = css; writeConf({ gui_font: css }); status(); }
function setSize(px) { size = Math.max(12, Math.min(34, px)); applySize(size); writeConf({ gui_size: size }); status(); }
function setPaper(on) { paper = on; document.getElementById("page").classList.toggle("ruled", on); document.getElementById("paperBtn").classList.toggle("on", on); writeConf({ gui_paper: on }); }
function setWidth(i) { widthIdx = (i + WIDTHS.length) % WIDTHS.length; applyWidth(); writeConf({ gui_width: widthIdx }); status(); }

document.getElementById("sizeDn").onclick = () => setSize(size - 1);
document.getElementById("sizeUp").onclick = () => setSize(size + 1);
document.getElementById("widthBtn").onclick = () => setWidth(widthIdx + 1);
document.getElementById("paperBtn").onclick = () => setPaper(!paper);
document.getElementById("pdfBtn").onclick = () => ipcRenderer.send("export-pdf");
document.getElementById("helpBtn").onclick = () => toggleHelp();

// status + toast
function status() {
  const max = document.body.scrollHeight - window.innerHeight;
  const pct = max > 0 ? Math.round((window.scrollY / max) * 100) : 0;
  const words = (document.getElementById("page").innerText || "").trim().split(/\s+/).filter(Boolean).length;
  document.getElementById("status").innerHTML =
    `<b>${name || "library"}</b> · ${themeName} · ${size}px · ${WIDTHS[widthIdx][0]} · ${words}w · ${pct}%<span class="hint">? shortcuts</span>`;
}
window.__toast = (msg) => { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(window.__tt); window.__tt = setTimeout(() => t.classList.remove("show"), 2800); };

// apply + render
applyTheme(themeName); applyFont(fontCss); applySize(size); applyWidth(); setPaper(paper);
try { name ? buildDoc(fs.readFileSync(path.join(DOCDIR, name + ".md"), "utf8")) : buildLibrary(); }
catch (e) { document.getElementById("page").innerHTML = `<h1>notely</h1><div class="row para">could not read '${esc(String(name))}'</div>`; }

// scroll memory
if (name) { const pos = (conf.pos || {})[name] || 0; setTimeout(() => window.scrollTo(0, pos), 30); }
let saveT;
window.addEventListener("scroll", () => { status(); if (name) { clearTimeout(saveT); saveT = setTimeout(() => { const c = readConf(); c.pos = c.pos || {}; c.pos[name] = Math.round(window.scrollY); writeConf({ pos: c.pos }); }, 250); } }, { passive: true });
status();

// ---------- find-in-page ----------
const search = document.getElementById("search");
let finding = false;
function openFind() { finding = true; search.classList.add("show"); search.focus(); search.select(); }
function closeFind() { finding = false; search.classList.remove("show"); search.value = ""; ipcRenderer.send("find-stop"); }
search.addEventListener("input", () => ipcRenderer.send("find", search.value));
search.addEventListener("keydown", (e) => {
  if (e.key === "Enter") { e.preventDefault(); ipcRenderer.send(e.shiftKey ? "find-prev" : "find-next", search.value); }
  else if (e.key === "Escape") { e.preventDefault(); closeFind(); }
});

// ---------- help overlay ----------
function toggleHelp() { document.getElementById("help").classList.toggle("hidden"); }

// ---------- keybinds ----------
const docs = listDocs();
function cycleDoc(d) { if (!name || !docs.length) return; const i = docs.indexOf(name); if (i < 0) return; go(docs[(i + d + docs.length) % docs.length]); }
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); openFind(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") { e.preventDefault(); ipcRenderer.send("export-pdf"); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === "/") { e.preventDefault(); openFind(); }
  else if (k === "Escape") { if (!document.getElementById("help").classList.contains("hidden")) toggleHelp(); }
  else if (k === "t") setTheme(THEME_ORDER[(THEME_ORDER.indexOf(themeName) + 1) % THEME_ORDER.length]);
  else if (k === "f") { const i = ALL_FONTS.findIndex((f) => f.css === fontCss); setFont(ALL_FONTS[(i + 1) % ALL_FONTS.length].css); }
  else if (k === "+" || k === "=") setSize(size + 1);
  else if (k === "-" || k === "_") setSize(size - 1);
  else if (k === "p") setPaper(!paper);
  else if (k === "w") setWidth(widthIdx + 1);
  else if (k === "?") toggleHelp();
  else if (k === "q") window.close();
  else if (k === "j") window.scrollBy(0, 90);
  else if (k === "k") window.scrollBy(0, -90);
  else if (k === "g") window.scrollTo(0, 0);
  else if (k === "G") window.scrollTo(0, document.body.scrollHeight);
  else if (k === "[") cycleDoc(-1);
  else if (k === "]") cycleDoc(1);
});
