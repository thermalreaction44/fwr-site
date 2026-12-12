// FWR backend (Netlify Function)
//   GET  /api/content       -> saved standings + announcement for the website
//   POST /api/signup        -> sends website sign-ups to Discord (webhook stays secret)
//   POST /api/interactions  -> receives your Discord slash commands
//   GET  /api/register      -> open once to add the slash commands to Discord
//
// Netlify settings needed (Site configuration -> Environment variables):
//   WEBHOOK_URL   the new Discord webhook for the applications channel
//   BOT_TOKEN     your bot token (only used by /api/register)

import { getStore } from "@netlify/blobs";
import { createPublicKey, verify } from "node:crypto";

const APPLICATION_ID = "1560691694494810132";
const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY || "d6bbcf8ed6aac171a7e3ca0d215eb282300db68e4a97be7169bd3d3d2a09aba6";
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
  if (path === "/api/register") return registerCommands();
  return new Response("FWR backend is running.", { status: 200 });
};

export const config = { path: "/api/*" };

// ---------- storage ----------

const store = () => getStore("fwr");

async function loadContent() {
  const base = { standings: { drivers: [], teams: [], updated: null }, announcement: null };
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
