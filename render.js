// notely reader. Renders OUTLINE METHOD + markdown docs (headers, tables, code
// fences, blockquotes, lists, rules, outline rows) with KaTeX, ~30 bundled
// fonts + system fonts, theme/font/size/width/paper controls, a TOC sidebar
// with scroll-spy, find-in-page, live reload, external links, PDF export.
const fs = require("fs");
const path = require("path");
const os = require("os");
const cp = require("child_process");
const { ipcRenderer } = require("electron");

const APPDIR = __dirname;
const HOME = os.homedir();
const DOCDIR = path.join(HOME, ".local/share/claude-notes/docs");
const CONF = path.join(HOME, ".local/share/claude-notes/config.json");

// ---------- themes ----------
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

// ---------- bundled fonts ----------
const SERIF = [["eb-garamond","EB Garamond"],["lora","Lora"],["merriweather","Merriweather"],["source-serif-4","Source Serif 4"],["ibm-plex-serif","IBM Plex Serif"],["crimson-pro","Crimson Pro"],["libre-baskerville","Libre Baskerville"],["pt-serif","PT Serif"],["roboto-slab","Roboto Slab"],["spectral","Spectral"],["newsreader","Newsreader"],["bitter","Bitter"],["vollkorn","Vollkorn"],["alegreya","Alegreya"],["cardo","Cardo"],["playfair-display","Playfair Display"],["cormorant","Cormorant"],["literata","Literata"],["domine","Domine"]];
const SANS = [["source-sans-3","Source Sans 3"],["ibm-plex-sans","IBM Plex Sans"],["inter","Inter"],["work-sans","Work Sans"],["dm-sans","DM Sans"],["libre-franklin","Libre Franklin"],["atkinson-hyperlegible","Atkinson Hyperlegible"],["nunito-sans","Nunito Sans"]];
const MONO = [["ibm-plex-mono","IBM Plex Mono"],["jetbrains-mono","JetBrains Mono"],["fira-code","Fira Code"],["space-mono","Space Mono"]];

function injectFontFaces() {
  const css = [];
  const variants = [["400-normal",400,"normal"],["700-normal",700,"normal"],["400-italic",400,"italic"]];
  for (const [id, nameF] of [...SERIF, ...SANS, ...MONO]) {
    for (const [v, weight, style] of variants) {
      if (fs.existsSync(path.join(APPDIR, "fonts", id, `${id}-${v}.woff2`)))
        css.push(`@font-face{font-family:"${nameF}";font-weight:${weight};font-style:${style};font-display:swap;src:url("fonts/${id}/${id}-${v}.woff2") format("woff2");}`);
    }
  }
  const s = document.createElement("style"); s.textContent = css.join("\n"); document.head.appendChild(s);
}

const SYS_CAND = [["Times New Roman","serif"],["Georgia","serif"],["Cambria","serif"],["Palatino Linotype","serif"],["Noto Serif","serif"],["DejaVu Serif","serif"],["Liberation Serif","serif"],["Arial","sans-serif"],["Helvetica","sans-serif"],["Verdana","sans-serif"],["Noto Sans","sans-serif"],["DejaVu Sans","sans-serif"],["Liberation Sans","sans-serif"],["Courier New","monospace"],["JetBrainsMono Nerd Font","monospace"],["CaskaydiaCove Nerd Font","monospace"],["Hack","monospace"]];
function systemFonts() {
  try {
    const out = cp.execSync("fc-list : family", { encoding: "utf8", timeout: 3000 });
    const fams = new Set(); out.split("\n").forEach((l) => l.split(",").forEach((f) => f.trim() && fams.add(f.trim().toLowerCase())));
    return SYS_CAND.filter(([f]) => fams.has(f.toLowerCase()));
  } catch (e) { return []; }
}
function buildFontGroups() {
  const g = (arr, gen) => arr.map(([id, nm]) => ({ label: nm, css: `"${nm}", ${gen}` }));
  const groups = [["Serif", g(SERIF, "serif")], ["Sans", g(SANS, "sans-serif")], ["Mono", g(MONO, "monospace")]];
  const sys = systemFonts().map(([f, gen]) => ({ label: f, css: `"${f}", ${gen}` }));
  if (sys.length) groups.push(["System", sys]);
  groups.push(["Generic", [{ label: "Serif (system)", css: "serif" }, { label: "Sans (system)", css: "system-ui, sans-serif" }, { label: "Monospace (system)", css: "ui-monospace, monospace" }]]);
  return groups;
}

// ---------- helpers ----------
function readConf() { try { return JSON.parse(fs.readFileSync(CONF, "utf8")); } catch (e) { return {}; } }
function writeConf(patch) { const c = readConf(); Object.assign(c, patch); try { fs.writeFileSync(CONF, JSON.stringify(c)); } catch (e) {} }
function rgb(a) { return `rgb(${a[0]},${a[1]},${a[2]})`; }
function lum(c) { return 0.299*c[0]+0.587*c[1]+0.114*c[2]; }
function mix(a, b, f) { return a.map((v, i) => Math.round(v*(1-f)+b[i]*f)); }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
const BLACK=[0,0,0], WHITE=[255,255,255];

function applyTheme(nm) {
  const th = THEMES[nm] || THEMES.mono;
  const dark = lum(th.bg) < 128;
  const r = document.documentElement.style;
  r.setProperty("--bg", rgb(th.bg)); r.setProperty("--ink", rgb(th.ink)); r.setProperty("--head", rgb(th.head));
  r.setProperty("--accent", rgb(th.title)); r.setProperty("--rule", rgb(th.rule)); r.setProperty("--dim", rgb(th.dim));
  r.setProperty("--canvas", rgb(dark ? mix(th.bg, WHITE, 0.07) : mix(th.bg, BLACK, 0.10)));
  r.setProperty("--shadow", dark ? "rgba(0,0,0,.7)" : "rgba(0,0,0,.20)");
  r.setProperty("--codebg", dark ? "rgba(255,255,255,.08)" : "rgba(0,0,0,.05)");
}
function applyFont(css) { document.documentElement.style.setProperty("--font", css); }
function applySize(px) { document.documentElement.style.setProperty("--size", px + "px"); }
function applyWidth() { document.documentElement.style.setProperty("--pagew", WIDTHS[widthIdx][1]); }

// ---------- markdown inline ----------
function esc(s) { return s.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
function inlineMd(s) {
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|#|\/)[^)\s]+)\)/g, (m, t, u) => `<a href="${u}">${t}</a>`);
  s = s.replace(/`([^`]+)`/g, (m, x) => `<code>${x}</code>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, (m, x) => `<strong>${x}</strong>`);
  s = s.replace(/\*([^*\s][^*]*)\*/g, (m, x) => `<em>${x}</em>`);
  return s;
}
const ENUM = /^(\s*)((?:[IVXLCDM]+|[ivxlcdm]+|[A-Za-z]|\d+)[.)])\s+(.*)$/;
function renderMath() {
  renderMathInElement(document.body, {
    delimiters: [{ left:"$$", right:"$$", display:true }, { left:"$", right:"$", display:false }],
    ignoredTags: ["code","style","script","noscript","select","option","input","button","pre"],
    throwOnError: false,
  });
}

// ---------- block parser ----------
let TOC = [];
const tRow = (s) => /^\s*\|.*\|\s*$/.test(s);
const tSep = (s) => /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(s);
const tCells = (s) => s.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

function buildDoc(text) {
  const page = document.getElementById("page");
  page.innerHTML = ""; TOC = [];
  const lines = text.split("\n");
  let i = 0, n = 0;
  const head = (tag, txt, lvl) => { const h = document.createElement(tag); h.id = "sec-" + n++; h.innerHTML = inlineMd(txt); page.appendChild(h); TOC.push({ id: h.id, label: txt.replace(/[*`]/g, ""), level: lvl }); };
  while (i < lines.length) {
    const raw = lines[i];
    if (!raw.trim()) { const d = document.createElement("div"); d.className = "sp"; page.appendChild(d); i++; continue; }
    if (/^\s*```/.test(raw)) { const buf = []; i++; while (i < lines.length && !/^\s*```/.test(lines[i])) buf.push(lines[i++]); i++; const pre = document.createElement("pre"); const c = document.createElement("code"); c.textContent = buf.join("\n"); pre.appendChild(c); page.appendChild(pre); continue; }
    if (tRow(raw) && i + 1 < lines.length && tSep(lines[i + 1])) {
      const tbl = document.createElement("table"), thead = document.createElement("thead"), htr = document.createElement("tr");
      tCells(raw).forEach((c) => { const th = document.createElement("th"); th.innerHTML = inlineMd(c); htr.appendChild(th); });
      thead.appendChild(htr); tbl.appendChild(thead); i += 2;
      const tb = document.createElement("tbody");
      while (i < lines.length && tRow(lines[i])) { const tr = document.createElement("tr"); tCells(lines[i]).forEach((c) => { const td = document.createElement("td"); td.innerHTML = inlineMd(c); tr.appendChild(td); }); tb.appendChild(tr); i++; }
      tbl.appendChild(tb); page.appendChild(tbl); continue;
    }
    if (/^\s*>\s?/.test(raw)) { const bq = document.createElement("blockquote"); const buf = []; while (i < lines.length && /^\s*>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, "")); bq.innerHTML = inlineMd(buf.join(" ")); page.appendChild(bq); continue; }
    if (/^\s*([-*_])\1\1+\s*$/.test(raw)) { page.appendChild(document.createElement("hr")); i++; continue; }
    if (raw.startsWith("### ")) { head("h3", raw.slice(4), 2); i++; continue; }
    if (raw.startsWith("## ")) { head("h2", raw.slice(3), 1); i++; continue; }
    if (raw.startsWith("# ")) { head("h1", raw.slice(2), 0); i++; continue; }
    if (/^\s*[-*]\s+/.test(raw) && !/^\s*\*\*/.test(raw)) {
      const ul = document.createElement("ul");
      while (i < lines.length && /^\s*[-*]\s+/.test(lines[i]) && !/^\s*\*\*/.test(lines[i])) {
        const li = document.createElement("li"); let t = lines[i].replace(/^\s*[-*]\s+/, "");
        const cb = t.match(/^\[([ xX])\]\s+(.*)$/);
        li.innerHTML = cb ? `<span class="cb">${cb[1].trim() ? "☑" : "☐"}</span> ${inlineMd(cb[2])}` : inlineMd(t);
        ul.appendChild(li); i++;
      }
      page.appendChild(ul); continue;
    }
    const m = ENUM.exec(raw);
    if (m) {
      const row = document.createElement("div"); row.className = "row";
      const level = Math.floor(m[1].length / 2); row.style.paddingLeft = level * 1.7 + "em";
      if (level === 0 && /^[IVXLCDM]+[.)]$/.test(m[2])) { row.id = "sec-" + n++; TOC.push({ id: row.id, label: (m[2] + " " + m[3]).replace(/[*`$]/g, "").slice(0, 70), level: 1 }); }
      row.innerHTML = `<span class="mark">${esc(m[2])}</span> <span class="body">${inlineMd(m[3])}</span>`;
      page.appendChild(row); i++; continue;
    }
    const p = document.createElement("div"); p.className = "row para"; p.innerHTML = inlineMd(raw.trim()); page.appendChild(p); i++;
  }
  renderMath(); renderSidebar();
}

function listDocs() { try { return fs.readdirSync(DOCDIR).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3)).sort(); } catch (e) { return []; } }
function buildLibrary() {
  const page = document.getElementById("page");
  page.innerHTML = `<h1>notely</h1><div class="row para">your documents — click to open</div>`;
  TOC = [];
  const docs = listDocs();
  docs.forEach((d) => { const r = document.createElement("div"); r.className = "row libitem"; r.innerHTML = `<span class="mark">›</span> <span class="body">${esc(d)}</span>`; r.onclick = () => go(d); page.appendChild(r); });
  if (!docs.length) page.appendChild(Object.assign(document.createElement("div"), { className: "row para", textContent: "(none yet — notely save <name>)" }));
  renderSidebar();
}
function go(nm) { location.search = nm ? "?doc=" + encodeURIComponent(nm) : ""; }

// ---------- sidebar / scroll-spy ----------
function renderSidebar() {
  const sb = document.getElementById("sidebar");
  sb.innerHTML = `<div class="sb-title">outline</div>`;
  if (!TOC.length) { const e = document.createElement("div"); e.className = "sb-empty"; e.textContent = "no sections"; sb.appendChild(e); return; }
  TOC.forEach((t) => { const a = document.createElement("div"); a.className = "sb-item lvl" + t.level; a.textContent = t.label; a.dataset.id = t.id; a.onclick = () => { const el = document.getElementById(t.id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }; sb.appendChild(a); });
}
function spy() {
  let cur = null;
  for (const t of TOC) { const el = document.getElementById(t.id); if (el && el.getBoundingClientRect().top < 150) cur = t.id; }
  document.querySelectorAll(".sb-item").forEach((n) => n.classList.toggle("active", n.dataset.id === cur));
}
function jumpSection(dir) {
  if (!TOC.length) return;
  const y = window.scrollY; let idx = -1;
  TOC.forEach((t, k) => { const el = document.getElementById(t.id); if (el && el.offsetTop <= y + 6) idx = k; });
  const next = Math.max(0, Math.min(TOC.length - 1, idx + dir));
  const el = document.getElementById(TOC[next].id); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---------- boot ----------
injectFontFaces();
const FONT_GROUPS = buildFontGroups();
const ALL_FONTS = FONT_GROUPS.flatMap(([, items]) => items);
const WIDTHS = [["narrow", "860px"], ["wide", "1180px"], ["wider", "1520px"], ["full", "calc(100vw - 56px)"]];
const name = new URLSearchParams(location.search).get("doc");
const conf = readConf();
let themeName = THEMES[conf.theme] ? conf.theme : "mono";
let fontCss = ALL_FONTS.some((f) => f.css === conf.gui_font) ? conf.gui_font : (ALL_FONTS.find((f) => f.label === "Source Serif 4") || ALL_FONTS[0]).css;
let size = Number(conf.gui_size) || 19;
let paper = !!conf.gui_paper;
let widthIdx = Number.isInteger(conf.gui_width) ? Math.max(0, Math.min(3, conf.gui_width)) : 3;
let tocOpen = conf.gui_toc !== false;

document.title = name ? `notely: ${name}` : "notely";

const docSel = document.getElementById("docSel"), themeSel = document.getElementById("themeSel"), fontSel = document.getElementById("fontSel");
const opt = (v, l, sel) => { const o = document.createElement("option"); o.value = v; o.textContent = l; if (sel) o.selected = true; return o; };
docSel.appendChild(opt("", "▾ library", !name));
listDocs().forEach((d) => docSel.appendChild(opt(d, d, d === name)));
docSel.onchange = () => go(docSel.value);
THEME_ORDER.forEach((t) => themeSel.appendChild(opt(t, t, t === themeName)));
themeSel.onchange = () => setTheme(themeSel.value);
FONT_GROUPS.forEach(([grp, items]) => { const og = document.createElement("optgroup"); og.label = grp; items.forEach((f) => og.appendChild(opt(f.css, f.label, f.css === fontCss))); fontSel.appendChild(og); });
fontSel.onchange = () => setFont(fontSel.value);

function setTheme(t) { themeName = t; applyTheme(t); themeSel.value = t; writeConf({ theme: t }); status(); }
function setFont(css) { fontCss = css; applyFont(css); fontSel.value = css; writeConf({ gui_font: css }); status(); }
function setSize(px) { size = Math.max(12, Math.min(34, px)); applySize(size); writeConf({ gui_size: size }); status(); }
function setPaper(on) { paper = on; document.getElementById("page").classList.toggle("ruled", on); document.getElementById("paperBtn").classList.toggle("on", on); writeConf({ gui_paper: on }); }
function setWidth(i) { widthIdx = (i + WIDTHS.length) % WIDTHS.length; applyWidth(); writeConf({ gui_width: widthIdx }); status(); }
function setToc(on) { tocOpen = on; document.body.classList.toggle("toc-open", on); document.getElementById("tocBtn").classList.toggle("on", on); writeConf({ gui_toc: on }); }

document.getElementById("sizeDn").onclick = () => setSize(size - 1);
document.getElementById("sizeUp").onclick = () => setSize(size + 1);
document.getElementById("widthBtn").onclick = () => setWidth(widthIdx + 1);
document.getElementById("paperBtn").onclick = () => setPaper(!paper);
document.getElementById("tocBtn").onclick = () => setToc(!tocOpen);
document.getElementById("pdfBtn").onclick = () => ipcRenderer.send("export-pdf");
document.getElementById("helpBtn").onclick = () => toggleHelp();

function status() {
  const max = document.body.scrollHeight - window.innerHeight;
  const pct = max > 0 ? Math.round((window.scrollY / max) * 100) : 0;
  document.getElementById("progress").style.width = pct + "%";
  const words = (document.getElementById("page").innerText || "").trim().split(/\s+/).filter(Boolean).length;
  document.getElementById("status").innerHTML = `<b>${name || "library"}</b> · ${themeName} · ${size}px · ${WIDTHS[widthIdx][0]} · ${words}w · ${pct}%<span class="hint">? shortcuts</span>`;
}
window.__toast = (msg) => { const t = document.getElementById("toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(window.__tt); window.__tt = setTimeout(() => t.classList.remove("show"), 2600); };

applyTheme(themeName); applyFont(fontCss); applySize(size); applyWidth(); setPaper(paper); setToc(tocOpen);
try { name ? buildDoc(fs.readFileSync(path.join(DOCDIR, name + ".md"), "utf8")) : buildLibrary(); }
catch (e) { document.getElementById("page").innerHTML = `<h1>notely</h1><div class="row para">could not read '${esc(String(name))}'</div>`; }

// scroll memory + spy + progress
if (name) { const pos = (conf.pos || {})[name] || 0; setTimeout(() => window.scrollTo(0, pos), 30); }
const saveScroll = debounce(() => { if (!name) return; const c = readConf(); c.pos = c.pos || {}; c.pos[name] = Math.round(window.scrollY); writeConf({ pos: c.pos }); }, 250);
window.addEventListener("scroll", () => { status(); spy(); saveScroll(); }, { passive: true });
status(); spy();

// live reload when the doc is re-saved
if (name) {
  try {
    const file = path.join(DOCDIR, name + ".md");
    const reload = debounce(() => { try { const y = window.scrollY; buildDoc(fs.readFileSync(file, "utf8")); window.scrollTo(0, y); status(); spy(); window.__toast("reloaded"); } catch (e) {} }, 180);
    fs.watch(file, { persistent: false }, reload);
  } catch (e) {}
}

// external links
document.getElementById("page").addEventListener("click", (e) => { const a = e.target.closest("a[href]"); if (a) { e.preventDefault(); ipcRenderer.send("open-external", a.href); } });

// find
const search = document.getElementById("search");
function openFind() { search.classList.add("show"); search.focus(); search.select(); }
function closeFind() { search.classList.remove("show"); search.value = ""; ipcRenderer.send("find-stop"); }
search.addEventListener("input", () => ipcRenderer.send("find", search.value));
search.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); ipcRenderer.send(e.shiftKey ? "find-prev" : "find-next", search.value); } else if (e.key === "Escape") { e.preventDefault(); closeFind(); } });

function toggleHelp() { document.getElementById("help").classList.toggle("hidden"); }

// keybinds
const DOCS = listDocs();
function cycleDoc(d) { if (!name || !DOCS.length) return; const i = DOCS.indexOf(name); if (i < 0) return; go(DOCS[(i + d + DOCS.length) % DOCS.length]); }
window.addEventListener("keydown", (e) => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") { e.preventDefault(); openFind(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "e") { e.preventDefault(); ipcRenderer.send("export-pdf"); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key;
  if (k === "/") { e.preventDefault(); openFind(); }
  else if (k === "Escape") { if (!document.getElementById("help").classList.contains("hidden")) toggleHelp(); }
  else if (k === "o") setToc(!tocOpen);
  else if (k === "t") setTheme(THEME_ORDER[(THEME_ORDER.indexOf(themeName) + 1) % THEME_ORDER.length]);
  else if (k === "f") { const i = ALL_FONTS.findIndex((f) => f.css === fontCss); setFont(ALL_FONTS[(i + 1) % ALL_FONTS.length].css); }
  else if (k === "+" || k === "=") setSize(size + 1);
  else if (k === "-" || k === "_") setSize(size - 1);
  else if (k === "w") setWidth(widthIdx + 1);
  else if (k === "p") setPaper(!paper);
  else if (k === "{") jumpSection(-1);
  else if (k === "}") jumpSection(1);
  else if (k === "?") toggleHelp();
  else if (k === "q") window.close();
  else if (k === "j") window.scrollBy(0, 90);
  else if (k === "k") window.scrollBy(0, -90);
  else if (k === "g") window.scrollTo(0, 0);
  else if (k === "G") window.scrollTo(0, document.body.scrollHeight);
  else if (k === "[") cycleDoc(-1);
  else if (k === "]") cycleDoc(1);
});
