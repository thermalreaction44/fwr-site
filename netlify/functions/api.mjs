// FWR backend (Netlify Function)
//   GET  /api/content       -> saved standings + announcement for the website
//   POST /api/signup        -> sends website sign-ups to Discord (webhook stays secret)
//   POST /api/interactions  -> receives your Discord slash commands
//   POST /api/admin         -> saves changes from the /admin.html page (password protected)
//   GET  /api/register      -> open once to add the slash commands to Discord
//
// Netlify settings needed (Site configuration -> Environment variables):
//   WEBHOOK_URL   the new Discord webhook for the applications channel
//   BOT_TOKEN     your bot token (only used by /api/register)
//   ADMIN_PASSWORD  the password for the /admin.html page

import { getStore } from "@netlify/blobs";
import { createPublicKey, verify, timingSafeEqual } from "node:crypto";

const APPLICATION_ID = "1581290779517784278";
const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY || "12af7101326f316e4a0fd52c57c2f38ce9b7c4b62a577cec70b616181f1fb1bc";
const ADMIN_USER_ID = "1535014105101107334";

const COMMANDS = [
  {
    name: "standings", type: 1,
    description: "Update the standings table on the website",
    default_member_permissions: "8",
    options: [
      { type: 3, name: "table", description: "Which table to update", required: true,
        choices: [{ name: "Drivers", value: "drivers" }, { name: "Teams", value: "teams" }] },
      { type: 3, name: "entries", description: "Name points; Name points; Name points (any order)",
        required: true, max_length: 4000 },
    ],
  },
  {
    name: "announce", type: 1,
    description: "Set the announcement shown on the website home page",
    default_member_permissions: "8",
    options: [
      { type: 3, name: "text", description: "Announcement text (type clear to remove it)",
        required: true, max_length: 500 },
    ],
  },
];

export default async (req) => {
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");

  if (path === "/api/content" && req.method === "GET") {
    return json(await loadContent(), 200, { "Cache-Control": "public, max-age=30" });
  }
  if (path === "/api/signup" && req.method === "POST") return handleSignup(req);
  if (path === "/api/interactions" && req.method === "POST") return handleInteraction(req);
  if (path === "/api/admin" && req.method === "POST") return handleAdmin(req);
  if (path.startsWith("/api/img/") && req.method === "GET") return serveImage(path.slice(9));
  if (path === "/api/register") return registerCommands();
  return new Response("FWR backend is running.", { status: 200 });
};

export const config = { path: "/api/*" };

// ---------- storage ----------

const store = () => getStore("fwr");

async function loadContent() {
  const base = { standings: { drivers: [], teams: [], updated: null }, announcement: null, blocks: {}, site: { mods: {}, items: {}, pages: [], faq: [], races: [] } };
  try {
    const saved = await store().get("content", { type: "json" });
    return Object.assign(base, saved || {});
  } catch (e) {
    return base;
  }
}

async function saveContent(content) {
  await store().setJSON("content", content);
}

// ---------- Discord slash commands ----------

async function handleInteraction(req) {
  const body = await req.text();
  if (!verifySignature(req, body)) return new Response("Bad signature", { status: 401 });

  const interaction = JSON.parse(body);
  if (interaction.type === 1) return json({ type: 1 }); // Discord's ping check
  if (interaction.type !== 2) return json({ type: 1 });

  const userId = (interaction.member && interaction.member.user && interaction.member.user.id) ||
    (interaction.user && interaction.user.id);
  if (userId !== ADMIN_USER_ID) return reply("Only the league admin can use this command.");

  const name = interaction.data.name;
  const opts = {};
  (interaction.data.options || []).forEach((o) => (opts[o.name] = o.value));

  if (name === "standings") {
    const parsed = parseEntries(opts.entries || "");
    if (parsed.error) return reply("Could not save. " + parsed.error);
    const content = await loadContent();
    content.standings[opts.table] = parsed.rows;
    content.standings.updated = new Date().toISOString();
    await saveContent(content);
    const preview = parsed.rows.map((r, i) => `${i + 1}. ${r.name} (${r.pts})`).join("\n");
    return reply(`Saved ${opts.table} standings. The website will show this within a minute:\n${preview}`);
  }

  if (name === "announce") {
    const content = await loadContent();
    const text = (opts.text || "").trim();
    if (text.toLowerCase() === "clear") {
      content.announcement = null;
      await saveContent(content);
      return reply("Announcement removed from the website.");
    }
    content.announcement = { text, date: new Date().toISOString() };
    await saveContent(content);
    return reply("Announcement saved. The website will show it within a minute:\n" + text);
  }

  return reply("Unknown command.");
}

function parseEntries(text) {
  const parts = text.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean);
  if (parts.length === 0) return { error: "No entries found." };
  if (parts.length > 60) return { error: "Too many entries (max 60)." };
  const rows = [];
  for (const part of parts) {
    const m = part.match(/^(.*?)[\s:,-]+(\d+(?:\.\d+)?)$/);
    if (!m || !m[1].trim()) return { error: `Could not read "${part}". Use: Name points; Name points` };
    rows.push({ name: m[1].trim().slice(0, 40), pts: Number(m[2]) });
  }
  rows.sort((a, b) => b.pts - a.pts);
  return { rows };
}

function reply(content) {
  // flags 64 = only you can see the reply
  return json({ type: 4, data: { content: content.slice(0, 1900), flags: 64, allowed_mentions: { parse: [] } } });
}

async function registerCommands() {
  const token = process.env.BOT_TOKEN;
  if (!token) return new Response("BOT_TOKEN is missing in Netlify settings.", { status: 500 });
  const results = [];
  // POST one by one: adds or updates only these commands, never deletes others.
  for (const cmd of COMMANDS) {
    const res = await fetch(`https://discord.com/api/v10/applications/${APPLICATION_ID}/commands`, {
      method: "POST",
      headers: { Authorization: "Bot " + token, "Content-Type": "application/json" },
      body: JSON.stringify(cmd),
    });
    results.push(`${cmd.name}: ${res.status}${res.ok ? " OK" : " " + (await res.text()).slice(0, 200)}`);
  }
  return new Response(results.join("\n"), { status: 200 });
}

function verifySignature(req, body) {
  const sig = req.headers.get("x-signature-ed25519");
  const ts = req.headers.get("x-signature-timestamp");
  if (!sig || !ts) return false;
  try {
    const spki = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(PUBLIC_KEY, "hex")]);
    const key = createPublicKey({ key: spki, format: "der", type: "spki" });
    return verify(null, Buffer.from(ts + body), key, Buffer.from(sig, "hex"));
  } catch (e) {
    return false;
  }
}

// ---------- admin page (password) ----------

function samePassword(a, b) {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

async function handleAdmin(req) {
  const expected = process.env.ADMIN_PASSWORD;
  if (!expected) return json({ ok: false, error: "ADMIN_PASSWORD is not set in Netlify." }, 500);

  // Brake on wrong guesses: 10 per hour per visitor
  const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown";
  const key = "adm-" + String(ip).replace(/[^a-zA-Z0-9.:-]/g, "").slice(0, 60);
  let rl = null;
  try { rl = await store().get(key, { type: "json" }); } catch (e) {}
  const now = Date.now();
  if (rl && now - rl.start < 3600000 && rl.count >= 10) {
    return json({ ok: false, error: "Too many wrong attempts. Try again in an hour." }, 429);
  }

  let data;
  try { data = await req.json(); } catch (e) { return json({ ok: false, error: "Bad request" }, 400); }

  if (!samePassword(data.password || "", expected)) {
    const fresh = rl && now - rl.start < 3600000 ? rl : { start: now, count: 0 };
    try { await store().setJSON(key, { start: fresh.start, count: fresh.count + 1 }); } catch (e) {}
    return json({ ok: false, error: "Wrong password." }, 401);
  }

  if (data.check) return json({ ok: true }, 200);

  if (data.upload) {
    const mime = String(data.upload.mime || "");
    if (!/^image\/(jpeg|png|webp|gif)$/.test(mime)) return json({ ok: false, error: "Use a JPG, PNG, WEBP or GIF image." }, 400);
    const buf = Buffer.from(String(data.upload.b64 || ""), "base64");
    if (buf.length === 0 || buf.length > 2500000) return json({ ok: false, error: "Image is too big (max 2.5 MB)." }, 400);
    const id = Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
    await store().set("img-" + id, buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), { metadata: { type: mime } });
    return json({ ok: true, id }, 200);
  }

  const content = await loadContent();
  const st = data.standings || {};
  for (const table of ["drivers", "teams"]) {
    if (typeof st[table] !== "string") continue;
    if (st[table].trim() === "") { content.standings[table] = []; continue; }
    const parsed = parseEntries(st[table]);
    if (parsed.error) return json({ ok: false, error: (table === "drivers" ? "Drivers: " : "Teams: ") + parsed.error }, 400);
    content.standings[table] = parsed.rows;
  }
  content.standings.updated = new Date().toISOString();

  if (typeof data.announcement === "string") {
    const text = data.announcement.trim().slice(0, 500);
    content.announcement = text ? { text, date: new Date().toISOString() } : null;
  }

  if (data.blocks) content.blocks = cleanBlocks(data.blocks);
  if (data.site) content.site = cleanSite(data.site);

  await saveContent(content);
  return json({ ok: true, content }, 200);
}

const PAGES = ["home", "about", "faq", "signups", "standings", "calendar", "contact"];
const FONTS = ["Space Grotesk", "Bebas Neue", "Georgia", "Arial", "Courier New", "Impact"];

function cleanBlocks(input) {
  const out = {};
  for (const pg of PAGES) {
    const arr = input && Array.isArray(input[pg]) ? input[pg].slice(0, 40) : [];
    out[pg] = arr.map((b) => {
      if (!b || !["heading", "text", "image"].includes(b.type)) return null;
      const clean = { type: b.type };
      if (b.type === "image") {
        if (!/^[a-z0-9]{6,24}$/.test(String(b.img || ""))) return null;
        clean.img = b.img;
        clean.alt = String(b.alt || "").slice(0, 200);
        return clean;
      }
      clean.text = String(b.text || "").slice(0, 3000);
      clean.color = /^#[0-9a-fA-F]{6}$/.test(b.color) ? b.color : "#001629";
      clean.font = FONTS.includes(b.font) ? b.font : "Space Grotesk";
      clean.size = ["S", "M", "L", "XL"].includes(b.size) ? b.size : "M";
      clean.align = b.align === "center" ? "center" : "left";
      return clean;
    }).filter(Boolean);
  }
  return out;
}

const SIZES = ["S", "M", "L", "XL", "H"];
const PATH_RE = /^[a-z0-9-]+\/\d+(\.\d+){0,12}$/;
const num = (v, lo, hi, d) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : d);

function cleanSite(input) {
  const out = { mods: {}, items: {}, pages: [], faq: [], races: [] };
  if (!input || typeof input !== "object") return out;
  const seen = new Set(PAGES.concat(["admin"]));
  for (const p of (Array.isArray(input.pages) ? input.pages.slice(0, 15) : [])) {
    const id = String((p && p.id) || "");
    if (!/^[a-z0-9-]{2,24}$/.test(id) || seen.has(id)) continue;
    seen.add(id);
    out.pages.push({ id, title: String(p.title || id).slice(0, 40) });
  }
  const ids = PAGES.concat(out.pages.map((p) => p.id));
  for (const [path, m] of Object.entries(input.mods || {}).slice(0, 400)) {
    if (!PATH_RE.test(path) || !ids.includes(path.split("/")[0]) || !m || typeof m !== "object") continue;
    const c = {};
    if (m.hide === true) c.hide = true;
    if (typeof m.text === "string") c.text = m.text.slice(0, 3000);
    if (/^#[0-9a-fA-F]{6}$/.test(m.color)) c.color = m.color;
    if (FONTS.includes(m.font)) c.font = m.font;
    if (SIZES.includes(m.size)) c.size = m.size;
    if (["left", "center", "right"].includes(m.align)) c.align = m.align;
    for (const k of ["bold", "italic", "underline"]) if (typeof m[k] === "boolean") c[k] = m[k];
    if (Object.keys(c).length) out.mods[path] = c;
  }
  for (const id of ids) {
    const arr = input.items && Array.isArray(input.items[id]) ? input.items[id].slice(0, 60) : [];
    out.items[id] = arr.map((it) => {
      if (!it || !/^[a-z0-9]{3,16}$/.test(String(it.id)) || !["text", "img"].includes(it.type)) return null;
      const c = { id: it.id, type: it.type, x: num(it.x, 0, 100, 5), y: num(it.y, 0, 9000, 20), w: num(it.w, 8, 100, 60) };
      if (it.type === "img") {
        if (!/^[a-z0-9]{6,24}$/.test(String(it.img || ""))) return null;
        c.img = it.img; c.alt = String(it.alt || "").slice(0, 200);
      } else {
        c.text = String(it.text || "").slice(0, 3000);
        c.color = /^#[0-9a-fA-F]{6}$/.test(it.color) ? it.color : "#ffffff";
        c.font = FONTS.includes(it.font) ? it.font : "Space Grotesk";
        c.size = SIZES.includes(it.size) ? it.size : "M";
        c.align = ["center", "right"].includes(it.align) ? it.align : "left";
        c.scale = num(it.scale, 0.3, 6, 1);
        for (const k of ["bold", "italic", "underline"]) if (typeof it[k] === "boolean") c[k] = it[k];
      }
      return c;
    }).filter(Boolean);
  }
  for (const f of (Array.isArray(input.faq) ? input.faq.slice(0, 40) : [])) {
    if (f && /^[a-z0-9]{3,16}$/.test(String(f.id))) out.faq.push({ id: f.id, q: String(f.q || "").slice(0, 300), a: String(f.a || "").slice(0, 3000) });
  }
  for (const r of (Array.isArray(input.races) ? input.races.slice(0, 80) : [])) {
    const t = r && new Date(r.at);
    if (!r || !/^[a-z0-9]{3,16}$/.test(String(r.id)) || !t || isNaN(t)) continue;
    out.races.push({ id: r.id, tier: String(r.tier || "").slice(0, 30), name: String(r.name || "").slice(0, 60),
      cc: /^[a-z]{2}$/.test(String(r.cc)) ? r.cc : "", wc: r.wc === true, track: String(r.track || "").slice(0, 80), at: t.toISOString() });
  }
  out.races.sort((a, b) => a.at.localeCompare(b.at));
  return out;
}

async function serveImage(id) {
  if (!/^[a-z0-9]{6,24}$/.test(id)) return new Response("Not found", { status: 404 });
  try {
    const r = await store().getWithMetadata("img-" + id, { type: "arrayBuffer" });
    if (!r) return new Response("Not found", { status: 404 });
    return new Response(r.data, { headers: {
      "Content-Type": (r.metadata && r.metadata.type) || "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    } });
  } catch (e) {
    return new Response("Not found", { status: 404 });
  }
}

// ---------- website sign-ups -> Discord ----------

async function handleSignup(req) {
  const webhook = process.env.WEBHOOK_URL;
  if (!webhook) return json({ ok: false, error: "Not configured" }, 500);

  // Simple spam brake: 5 sign-ups per hour per visitor
  const ip = req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for") || "unknown";
  const rlKey = "rl-" + String(ip).replace(/[^a-zA-Z0-9.:-]/g, "").slice(0, 60);
  try {
    const rl = await store().get(rlKey, { type: "json" });
    const now = Date.now();
    if (rl && now - rl.start < 3600000) {
      if (rl.count >= 5) return json({ ok: false, error: "Too many submissions. Try again later." }, 429);
      await store().setJSON(rlKey, { start: rl.start, count: rl.count + 1 });
    } else {
      await store().setJSON(rlKey, { start: now, count: 1 });
    }
  } catch (e) { /* if the limiter fails, still accept the sign-up */ }

  const len = parseInt(req.headers.get("content-length") || "0", 10);
  if (len > 6 * 1024 * 1024) return json({ ok: false, error: "Files too large (max 6 MB total)." }, 413);

  let incoming, payload;
  try {
    incoming = await req.formData();
    payload = JSON.parse(incoming.get("payload_json"));
  } catch (e) {
    return json({ ok: false, error: "Bad request" }, 400);
  }
  payload.allowed_mentions = { parse: [] }; // website text can never ping anyone

  const out = new FormData();
  out.append("payload_json", JSON.stringify(payload));
  let files = 0;
  for (const [key, value] of incoming.entries()) {
    if (typeof value !== "string" && /^files\[\d+\]$/.test(key) && files < 5) {
      out.append(`files[${files}]`, value, value.name);
      files++;
    }
  }

  const res = await fetch(webhook, { method: "POST", body: out });
  if (!res.ok) return json({ ok: false, error: "Discord error " + res.status }, 502);
  return json({ ok: true }, 200);
}

function json(obj, status, extra) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ "Content-Type": "application/json" }, extra || {}),
  });
}
