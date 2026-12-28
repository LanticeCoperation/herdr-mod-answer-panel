// Shared logic for the am-view panel: where "Answer me with HTML" keeps its pages,
// reading a page back into Markdown, turning it into PNG slices, and showing it in a pane.
import { home, appHome, exec, readTextFile, panes, focused, run, setShared, shared, window } from "herdr";
import * as fs from "fs/promises";

export const KEY = "am-view.page"; // shared: { path, n } — n changes on every new or rewritten page
export const CACHE = "am-view-cache"; // under appHome(): image() resolves paths there
const KEEP_PAGES = 15; // page folders kept in the PNG cache

const slash = (p) => String(p ?? "").replace(/\\/g, "/");
const join = (...parts) => parts.map((p, i) => (i ? slash(p).replace(/^\/+/, "") : slash(p).replace(/\/+$/, ""))).join("/");
const isWin = () => window()?.platform === "windows" || /^[a-z]:\//i.test(slash(home()));
export const samePath = (a, b) => (isWin() ? slash(a).toLowerCase() === slash(b).toLowerCase() : slash(a) === slash(b));
const sleep = (cx, ms) => cx.sleep(ms);

// The am CLI's data folder and page folder (am config pages_dir; AM_HOME is not visible here).
export const amHome = () => join(home(), ".answer-me-with-html");
export async function pagesDir() {
  let raw = "";
  try {
    raw = String(JSON.parse((await readTextFile(join(amHome(), "config.json"))) ?? "{}")?.pages_dir ?? "").trim();
  } catch {}
  if (!raw) return join(amHome(), "pages");
  raw = raw.replace(/^~(?=$|[\\/])/, home());
  return /^([a-z]:)?[\\/]/i.test(raw) ? slash(raw) : join(amHome(), raw);
}

// Page files: <slug>-YYYYMMDD-HHMMSS[-n].html. Newest first.
const stampOf = (name) => (/(\d{8}-\d{6})(?:-(\d+))?\.html$/i.exec(name) ?? []).slice(1).join("-");
export const baseName = (p) => slash(p).split("/").pop();
// "12/28 14:09" from the stamp in a page's name; "" when it has none.
export const madeAt = (p) => {
  const m = /^\d{4}(\d\d)(\d\d)-(\d\d)(\d\d)/.exec(stampOf(baseName(p)));
  return m ? `${Number(m[1])}/${Number(m[2])} ${m[3]}:${m[4]}` : "";
};
export async function listPages() {
  const dir = await pagesDir();
  let names = [];
  try {
    if (!(await fs.exists(dir))) return [];
    names = (await fs.readdir(dir)).filter((n) => /\.html$/i.test(n));
  } catch {
    return [];
  }
  return names
    .sort((a, b) => (stampOf(b) || b).localeCompare(stampOf(a) || a))
    .map((n) => join(dir, n));
}

// A page directly inside the pages folder (not drafts, config or state files).
export async function isPage(path) {
  const p = slash(path);
  if (!/\.html$/i.test(p)) return false;
  return samePath(p.slice(0, p.lastIndexOf("/")), await pagesDir());
}

// ---- the page's own source, as Markdown ----

const decode = (s) =>
  s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_m, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_m, d) => String.fromCodePoint(Number(d)))
    .replace(/&amp;/g, "&");

export function extractSource(html) {
  const m = /<textarea[^>]*id="am-source"[^>]*>([\s\S]*?)<\/textarea>/i.exec(html ?? "");
  return m ? decode(m[1]).replace(/^\n/, "") : null;
}
export const titleOf = (html) => decode((/<title>([\s\S]*?)<\/title>/i.exec(html ?? "") ?? [])[1] ?? "").trim();

const CALLOUT = { info: "ℹ️ 說明", ok: "✅ 結論", warn: "⚠️ 注意", err: "⛔ 錯誤" };
const DIAGRAMS = new Set(["timeline", "annot", "tree", "limits", "chart", "sequence", "flow", "state", "er", "class", "api", "html", "svg"]);
const quote = (lines) => lines.map((l) => (l ? `> ${l}` : ">"));
const badge = (cell) => cell.replace(/^(\s*)(ok|no|warn)\b/i, (_m, sp, w) => sp + ({ ok: "✓", no: "✗", warn: "!" })[w.toLowerCase()]);

// am's extended Markdown -> plain Markdown that TextView draws. Diagrams keep their source.
export function toMarkdown(src) {
  const lines = String(src ?? "").replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let i = 0;
  const meta = {};
  if (lines[0]?.trim() === "---") {
    const end = lines.indexOf("---", 1);
    if (end > 0) {
      for (const l of lines.slice(1, end)) {
        const m = /^([A-Za-z_]+):\s*(.*?)\s*(#.*)?$/.exec(l);
        if (m) meta[m[1]] = m[2];
      }
      i = end + 1;
    }
  }
  if (meta.title) out.push(`# ${meta.title}`);
  if (meta.subtitle) out.push(`*${meta.subtitle}*`);
  if (meta.title || meta.subtitle) out.push("");
  for (; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^(\s*)(```+|~~~+)\s*([\w-]*)\s*(.*)$/.exec(line);
    if (fence && fence[3]) {
      const [, , marks, lang, args] = fence;
      const body = [];
      for (i++; i < lines.length && !lines[i].trim().startsWith(marks); i++) body.push(lines[i]);
      out.push(...block(lang.toLowerCase(), args.trim(), body, marks, line), "");
      continue;
    }
    if (/^\s*\{table[^}]*\}\s*$/.test(line)) continue;
    if (/^#{1,6}\s/.test(line)) {
      out.push(line.replace(/\s*\{[^}]*\}\s*$/, ""));
      continue;
    }
    if (/^\s*\|/.test(line)) {
      out.push(line.split("|").map(badge).join("|"));
      continue;
    }
    out.push(line);
  }
  return out.join("\n");
}

function block(lang, args, body, marks, opening) {
  if (lang === "callout") {
    const [first, ...rest] = args.split(/\s+/);
    const type = CALLOUT[first] ? first : "info";
    const title = (CALLOUT[first] ? rest.join(" ") : args).trim();
    return quote([`**${CALLOUT[type]}${title ? ` · ${title}` : ""}**`, "", ...body]);
  }
  if (lang === "ask") {
    const [q, ...opts] = body;
    const items = opts
      .filter((l) => /^[*-]\s/.test(l))
      .map((l) => {
        const [text, note] = l.slice(2).split("|").map((s) => s.trim());
        return `- ${l[0] === "*" ? "⭐ " : ""}${text}${note ? ` — ${note}` : ""}`;
      });
    return quote([`**❓ ${q ?? ""}**`, "", ...items]);
  }
  if (lang === "kv") {
    return body
      .filter((l) => l.trim())
      .map((l) => {
        const m = /^\s*(\*\s*)?([^:：]+)[:：]\s*(.*)$/.exec(l);
        return m ? `- **${m[2].trim()}**：${m[3]}` : `- ${l}`;
      });
  }
  if (DIAGRAMS.has(lang)) {
    return [`*▸ ${lang} 圖（切到「圖」模式可看到繪製結果）*`, "", "```text", ...body, "```"];
  }
  return [opening.trim(), ...body, marks];
}

// ---- PNG slices: the page as the browser draws it ----

async function amScript() {
  const root = join(home(), ".claude/plugins/cache/answer-me-with-html/answer-me-with-html");
  let versions = [];
  try {
    versions = await fs.readdir(root);
  } catch {
    return null;
  }
  const num = (v) => v.split(".").map((n) => Number(n) || 0);
  versions.sort((a, b) => {
    const x = num(a), y = num(b);
    for (let k = 0; k < Math.max(x.length, y.length); k++) if ((x[k] ?? 0) !== (y[k] ?? 0)) return (y[k] ?? 0) - (x[k] ?? 0);
    return 0;
  });
  for (const v of versions) {
    const f = join(root, v, "answer-me-with-html/scripts/am.mjs");
    if (await fs.exists(f).catch(() => false)) return f;
  }
  return null;
}

function pngSize(bytes) {
  const b = bytes;
  if (!b || b.length < 24 || b[1] !== 0x50 || b[2] !== 0x4e || b[3] !== 0x47) return null;
  const u32 = (o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
  return { w: u32(16), h: u32(20) };
}

async function removeDir(dir) {
  try {
    for (const n of await fs.readdir(dir)) await fs.unlink(join(dir, n)).catch(() => {});
    await fs.rmdir(dir);
  } catch {}
}

// Old exports of this page, and pages beyond the newest KEEP_PAGES.
async function prune(pageKey, keepRun) {
  const root = join(appHome(), CACHE);
  try {
    for (const run_ of await fs.readdir(join(root, pageKey))) if (run_ !== keepRun) await removeDir(join(root, pageKey, run_));
    const pages = (await fs.readdir(root)).sort((a, b) => (stampOf(`${b}.html`) || b).localeCompare(stampOf(`${a}.html`) || a));
    for (const old of pages.slice(KEEP_PAGES)) {
      if (old === pageKey) continue;
      for (const run_ of await fs.readdir(join(root, old)).catch(() => [])) await removeDir(join(root, old, run_));
      await fs.rmdir(join(root, old)).catch(() => {});
    }
  } catch {}
}

// One export per page version, shared by every viewer copy (module state is shared).
const exports_ = new Map();
export function exportPng(path, n) {
  const id = `${path}|${n}`;
  if (!exports_.has(id)) {
    exports_.set(id, doExport(path, n));
    if (exports_.size > 30) exports_.delete(exports_.keys().next().value);
  }
  return exports_.get(id);
}

async function doExport(path, n) {
  const am = await amScript();
  if (!am) throw new Error("找不到 answer-me-with-html 的 am.mjs");
  const pageKey = baseName(path).replace(/\.html$/i, "").replace(/[^\w.-]+/g, "_");
  const runKey = String(n);
  const rel = `${CACHE}/${pageKey}/${runKey}`;
  const abs = join(appHome(), rel);
  const r = await exec("node", [am, "export", path, "--png", abs], { timeout: 120000 });
  if (r.code !== 0) throw new Error((r.stderr || r.stdout || "am export 失敗").trim().split("\n").slice(-3).join("\n"));
  const files = (await fs.readdir(abs))
    .filter((f) => /\.png$/i.test(f))
    .sort((a, b) => Number(/-(\d+)\.png$/i.exec(a)?.[1] ?? 0) - Number(/-(\d+)\.png$/i.exec(b)?.[1] ?? 0));
  const slices = [];
  for (const f of files) {
    const size = pngSize(await fs.readFile(join(abs, f)));
    if (size) slices.push({ path: `${rel}/${f}`, ...size });
  }
  if (!slices.length) throw new Error("am export 沒有產生圖片");
  prune(pageKey, runKey);
  return slices;
}

// ---- reading a page that may still be being written ----

export async function readPage(cx, path) {
  let html = null;
  for (let k = 0; k < 20; k++) {
    html = await readTextFile(path).catch(() => null);
    if (html && /<\/html>\s*$/i.test(html)) return html;
    await sleep(cx, 250);
  }
  return html;
}

// ---- showing a page ----

let counter = 0;
export function showPage(path, pane) {
  setShared(KEY, { path: slash(path), n: `${Date.now()}-${++counter}` });
  ensurePane(pane);
}

// A viewer in the shown tab, or a new one to the right of `pane` (default: the focused one).
// The keyboard goes back to where it was.
export function ensurePane(pane) {
  const f = focused();
  if (!f?.tab) return;
  if (panes().some((p) => p.mod === "am-view" && p.tab === f.tab)) return;
  const at = pane ?? f.pane;
  const back = f.pane;
  try {
    run("pane.split", { direction: "right", mod: "am-view", props: {}, ...(at ? { pane: at } : {}) });
    if (back) run("pane.focus", { pane: back });
  } catch {}
}

export const current = () => shared(KEY) ?? null;

export function openInBrowser(path) {
  const p = String(path);
  const w = isWin();
  const [cmd, args] = w ? ["cmd", ["/c", "start", "", p.replace(/\//g, "\\")]] : window()?.platform === "macos" ? ["open", [p]] : ["xdg-open", [p]];
  return exec(cmd, args).catch(() => {});
}
