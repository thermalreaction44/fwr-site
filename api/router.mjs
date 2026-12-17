// Frontier World Racing API for Vercel (Node.js serverless function).
// Storage is the private GitHub repository: thermalreaction44/fwr-site.
// Required Vercel environment variables: ADMIN_PASSWORD, SESSION_SECRET,
// GITHUB_TOKEN. Optional: GITHUB_BRANCH (defaults to main), WEBHOOK_URL,
// BOT_TOKEN, DISCORD_PUBLIC_KEY.

import crypto from 'node:crypto';

const OWNER = 'thermalreaction44';
const REPO = 'fwr-site';
const BRANCH = process.env.GITHUB_BRANCH || 'fwr-data';
const API = 'https://api.github.com';
const COOKIE = 'fwr_admin_session';
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const APPLICATION_ID = '1581290779517784278';
const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY || '12af7101326f316e4a0fd52c57c2f38ce9b7c4b62a577cec70b616181f1fb1bc';
const ADMIN_USER_ID = '1535014105101107334';
const PAGES = ['home','about','faq','signups','standings','calendar','contact'];
const FONTS = ['Space Grotesk','Bebas Neue','Georgia','Arial','Courier New','Impact','Verdana'];
const attempts = new Map();
const signupAttempts = new Map();

export default async function handler(req, res) {
  const url = new URL(req.url || '/', 'https://fwr.local');
const routePath = req.query?.path;
const path = (Array.isArray(routePath) && routePath.length
  ? '/api/' + routePath.join('/')
  : typeof routePath === 'string' && routePath
    ? '/api/' + routePath
    : url.pathname).replace(/\/+$/, '') || '/';
  try {
    if (path === '/api/content' && req.method === 'GET') {
      const content = await loadPublished();
      return send(res, 200, content, { 'Cache-Control': 'public, max-age=30, s-maxage=30' });
    }
    if (path === '/api/auth/login' && req.method === 'POST') return login(req, res);
    if (path === '/api/auth/session' && req.method === 'GET') return send(res, 200, { authenticated: !!validSession(req) });
    if (path === '/api/auth/logout' && req.method === 'POST') {
      res.setHeader('Set-Cookie', cookie('', 0));
      return send(res, 200, { ok: true });
    }
    if (path === '/api/admin/draft' && req.method === 'GET') {
      if (!validSession(req)) return unauthorized(res);
      const draft = await getJson('.fwr/draft.json', { site: {} });
      return send(res, 200, draft, { 'Cache-Control': 'no-store' });
    }
    if (path === '/api/admin/draft' && req.method === 'POST') {
      if (!validSession(req)) return unauthorized(res);
      const body = await readJson(req);
      const site = cleanSite(body.site || {});
      await putJson('.fwr/draft.json', { site, savedAt: new Date().toISOString() }, 'Save private FWR admin draft');
      return send(res, 200, { ok: true });
    }
    if (path === '/api/admin/check' && req.method === 'GET') {
      if (!validSession(req)) return unauthorized(res);
      const t = token();
      const get = (u) => fetch(u, { headers: { Authorization: `Bearer ${t}`, 'User-Agent': 'FWR-Website' } });
      const repo = await get(`${API}/repos/${OWNER}/${REPO}`);
      const branch = await get(`${API}/repos/${OWNER}/${REPO}/branches/${BRANCH}`);
      return send(res, 200, {
        tokenType: t.startsWith('github_pat_') ? 'fine-grained' : t.startsWith('ghp_') ? 'classic' : 'NOT a GitHub token',
        tokenLength: t.length, repoStatus: repo.status, branch: BRANCH, branchStatus: branch.status,
        deployedFor: process.env.VERCEL_ENV || 'unknown'
      }, { 'Cache-Control': 'no-store' });
    }
    if (path === '/api/upload' && req.method === 'POST') {
      if (!validSession(req)) return unauthorized(res);
      const body = await readJson(req);
      const match = String(body.data || '').match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/=]+)$/);
      if (!match) return send(res, 400, { error: 'Use a JPG, PNG, WEBP or GIF image.' });
      const bytes = Buffer.from(match[2], 'base64');
      if (!bytes.length || bytes.length > 2500000) return send(res, 413, { error: 'Image is too large (maximum 2.5 MB).' });
      const id = crypto.randomBytes(10).toString('hex');
      const ext = ({ 'image/jpeg':'jpg', 'image/png':'png', 'image/webp':'webp', 'image/gif':'gif' })[match[1]];
      await putRaw(`.fwr/media/${id}.${ext}`, bytes.toString('base64'), `Upload private FWR image ${id}`);
      const meta = await getJson('.fwr/media-index.json', {});
      meta[id] = { ext, type: match[1] };
      await putJson('.fwr/media-index.json', meta, 'Update FWR media index');
      return send(res, 200, { ok: true, id, url: id });
    }
    if ((path.startsWith('/api/img/') || path.startsWith('/api/draft-img/')) && req.method === 'GET') {
      const draftOnly = path.startsWith('/api/draft-img/');
      const id = path.split('/').pop();
      if (!/^[a-f0-9]{20}$/.test(id)) return sendText(res, 404, 'Not found');
      if (draftOnly && !validSession(req)) return sendText(res, 404, 'Not found');
      const published = await loadPublished();
      const draft = draftOnly ? await getJson('.fwr/draft.json', { site: {} }) : null;
      if (!draftOnly && !(published.images || []).includes(id)) {
        if (!validSession(req)) return sendText(res, 404, 'Not found');
      }
      const index = await getJson('.fwr/media-index.json', {});
      const meta = index[id];
      if (!meta) return sendText(res, 404, 'Not found');
      const file = await getFile(`.fwr/media/${id}.${meta.ext}`);
            if (!file) return sendText(res, 404, 'Not found');
      const bytes = Buffer.from(file.content, 'base64');
      res.statusCode = 200;
      res.setHeader('Content-Type', meta.type || 'application/octet-stream');
      res.setHeader('Cache-Control', draftOnly ? 'private, no-store' : 'public, max-age=31536000, immutable');
      res.end(bytes);
      return;
    }
    if (path === '/api/admin/publish' && req.method === 'POST') {
      if (!validSession(req)) return unauthorized(res);
      const draft = await getJson('.fwr/draft.json', null);
      if (!draft || !draft.site) return send(res, 400, { error: 'There is no saved draft to publish.' });
      const site = cleanSite(draft.site);
      const imageIds = collectImageIds(site);
      site.items = site.items || {};
      for (const page of Object.keys(site.items)) {
        site.items[page] = site.items[page].map(item => {
          if (item && item.type === 'img') item.img = String(item.img).replace(/^\/api\/img\//, '');
          return item;
        });
      }
      site.drawings = (site.drawings || []).map(d => Object.assign({}, d, { url: '/api/img/' + String(d.url || '').replace(/^\/api\/(?:draft-)?img\//, '') }));
      const content = await loadPublished();
      content.site = site;
      content.images = imageIds;
      content.publishedAt = new Date().toISOString();
      await putJson('.fwr/published.json', content, 'Publish FWR website content');
      return send(res, 200, { ok: true, message: 'Published! Your live website should update within about 30 seconds.' });
    }
    if (path === '/api/signup' && req.method === 'POST') return signup(req, res);
    if (path === '/api/interactions' && req.method === 'POST') return interaction(req, res);
    if (path === '/api/register' && req.method === 'GET') {
      if (!validSession(req)) return unauthorized(res);
      return registerCommands(res);
    }
    if (path === '/api/admin' && req.method === 'POST') return legacyAdmin(req, res);
    return sendText(res, 404, 'FWR API route not found.');
  } catch (error) {
    console.error('FWR API error:', error && error.message);
    return send(res, 500, { ok: false, error: /^GITHUB|^GitHub/.test(error && error.message) ? error.message : 'Server error. Check the Vercel function logs.' });
  }
};

function send(res, status, data, headers) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  Object.entries(headers || {}).forEach(([k,v]) => res.setHeader(k,v));
  res.end(JSON.stringify(data));
}
function sendText(res, status, text) {
  res.statusCode=status;
  res.setHeader('Content-Type','text/plain; charset=utf-8');
  res.end(text);
}
function unauthorized(res) {
  return send(res, 401, { ok:false, error:'Please sign in again.' });
}
function parseCookies(req) {
  return Object.fromEntries(String(req.headers.cookie || '').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{
    const i=x.indexOf('=');
    return [x.slice(0,i),decodeURIComponent(x.slice(i+1))];
  }));
}
function sign(value) {
  return crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(value).digest('base64url');
}
function cookie(value, maxAge) {
  return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
function validSession(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token || !process.env.SESSION_SECRET) return false;
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const expected = sign(parts[0]);
  const a = Buffer.from(parts[1]);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return false;
  try {
    const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString());
    return data.exp > Math.floor(Date.now()/1000) && data.role === 'owner';
  } catch (_) {
    return false;
  }
}
async function login(req,res) {
  if (!process.env.ADMIN_PASSWORD || !process.env.SESSION_SECRET) {
    return send(res,500,{error:'ADMIN_PASSWORD and SESSION_SECRET must be set in Vercel.'});
  }
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now();
  const record = attempts.get(ip);
  if (record && now-record.start < 3600000 && record.count >= 10) {
    return send(res,429,{error:'Too many login attempts. Try again in an hour.'});
  }
  const body = await readJson(req);
  const a=Buffer.from(String(body.password || ''));
  const b=Buffer.from(process.env.ADMIN_PASSWORD);
  const ok = a.length===b.length && crypto.timingSafeEqual(a,b);
  if (!ok) {
    const r=record && now-record.start<3600000 ? record : {start:now,count:0};
    r.count++;
    attempts.set(ip,r);
    return send(res,401,{error:'Wrong password.'});
  }
  attempts.delete(ip);
  const payload = Buffer.from(JSON.stringify({
    role:'owner',
    exp:Math.floor(Date.now()/1000)+SESSION_SECONDS
  })).toString('base64url');
  res.setHeader('Set-Cookie', cookie(payload+'.'+sign(payload), SESSION_SECONDS));
  return send(res,200,{ok:true});
}
function readJson(req) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  if (typeof req.body === 'string') {
    try { return Promise.resolve(JSON.parse(req.body)); }
    catch (_) { return Promise.reject(new Error('Invalid JSON')); }
  }
  return new Promise((resolve,reject)=>{
    let raw='';
    req.on('data',c=>{
      raw+=c;
      if(raw.length>8*1024*1024) reject(new Error('Request too large'));
    });
    req.on('end',()=>{
      try { resolve(raw?JSON.parse(raw):{}); }
      catch(_){reject(new Error('Invalid JSON'));}
    });
    req.on('error',reject);
  });
}
function token() {
  if (!process.env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is not set in Vercel.');
  return process.env.GITHUB_TOKEN.trim().replace(/^["']+|["']+$/g, '').replace(/^(Bearer|token)\s+/i, '');
}
async function github(path, options) {
  const response = await fetch(`${API}/repos/${OWNER}/${REPO}/contents/${path.split('/').map(encodeURIComponent).join('/')}${options ? '' : '?ref=' + encodeURIComponent(BRANCH)}`, Object.assign({}, options, {
    headers: Object.assign({
      Authorization:`Bearer ${token()}`,
      'X-GitHub-Api-Version':'2022-11-28',
      'Accept':'application/vnd.github+json',
      'User-Agent':'FWR-Website'
    }, options && options.headers)
  }));
  if (response.status===404) { if (options) throw new Error('GitHub write failed: check the fwr-data branch and token access.'); return null; }
  const data=await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(`GitHub storage error ${response.status}: ${response.status === 401 ? 'GITHUB_TOKEN is wrong or expired' : response.status === 403 ? 'token needs Contents: Read and write' : data.message || 'request failed'}`);
  return data;
}
async function getFile(path) {
  const f=await github(path);
  if (f && !f.content && f.size) {
    const r = await fetch(f.git_url, { headers: { Authorization: `Bearer ${token()}`, 'User-Agent': 'FWR-Website' } });
    if (!r.ok) throw new Error('GitHub blob read failed');
    f.content = (await r.json()).content;
  }
  return f ? {content:f.content,sha:f.sha} : null;
}
async function getJson(path,fallback) {
  const f=await getFile(path);
  if(!f)return fallback;
  try {
    return JSON.parse(Buffer.from(f.content.replace(/\n/g,''),'base64').toString('utf8'));
  } catch(_){return fallback;}
}
async function putRaw(path, base64, message) {
  for (let attempt = 0; ; attempt++) {
  const old=await getFile(path);
  const body={message,content:base64,branch:BRANCH};
  if(old)body.sha=old.sha;
  try { return await github(path,{
    method:'PUT',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(body)
  }); } catch (e) { if (attempt > 2 || !/ (409|422):/.test(e.message)) throw e; }
  }
}
async function putJson(path,value,message) {
  await putRaw(path,Buffer.from(JSON.stringify(value,null,2)).toString('base64'),message);
}
// ==========================================
// SECTION 3 — FWR API HELPERS
// ==========================================

async function loadPublished() {
  return await getJson('.fwr/published.json', {
    site: {},
    images: [],
    publishedAt: null
  });
}

function cleanSite(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw new Error('Invalid website content.');
  }

  const site = JSON.parse(JSON.stringify(input));

  if (JSON.stringify(site).length > 5000000) {
    throw new Error('Website content is too large.');
  }

  site.items = site.items && typeof site.items === 'object'
    ? site.items
    : {};

  site.drawings = Array.isArray(site.drawings)
    ? site.drawings
    : [];

  for (const page of PAGES) {
    if (site.items[page] !== undefined && !Array.isArray(site.items[page])) {
      site.items[page] = [];
    }
  }

  return site;
}

function collectImageIds(site) {
  const found = new Set();

  function scan(value) {
    if (typeof value === 'string') {
      const matches = value.match(
        /(?:\/api\/(?:draft-)?img\/)?([a-f0-9]{20})/g
      ) || [];

      for (const match of matches) {
        const id = match.replace(/^.*\//, '');
        if (/^[a-f0-9]{20}$/.test(id)) found.add(id);
      }
    } else if (Array.isArray(value)) {
      value.forEach(scan);
    } else if (value && typeof value === 'object') {
      Object.values(value).forEach(scan);
    }
  }

  scan(site);
  return [...found];
}

async function signup(req, res) {
  const ip = String(
    req.headers['x-forwarded-for'] ||
    req.socket.remoteAddress ||
    'unknown'
  ).split(',')[0].trim();

  const now = Date.now();
  const previous = signupAttempts.get(ip);

  if (previous && now - previous.start < 3600000 && previous.count >= 5) {
    return send(res, 429, {
      error: 'Too many signup attempts. Try again later.'
    });
  }

  const record = previous && now - previous.start < 3600000
    ? previous
    : { start: now, count: 0 };

  record.count++;
  signupAttempts.set(ip, record);

  const body = await readJson(req);

  const name = String(body.name || '').trim().slice(0, 80);
  const email = String(body.email || '').trim().slice(0, 150);
  const discord = String(body.discord || '').trim().slice(0, 80);

  if (!name || !email || !email.includes('@')) {
    return send(res, 400, {
      error: 'Please provide a valid name and email address.'
    });
  }

  const signups = await getJson('.fwr/signups.json', []);

  if (!Array.isArray(signups)) {
    return send(res, 500, { error: 'Signup storage is invalid.' });
  }

  if (signups.some(
    entry => String(entry.email || '').toLowerCase() === email.toLowerCase()
  )) {
    return send(res, 409, {
      error: 'This email has already been registered.'
    });
  }

  const entry = {
    id: crypto.randomBytes(8).toString('hex'),
    name,
    email,
    discord,
    submittedAt: new Date().toISOString()
  };

  signups.push(entry);

  await putJson(
    '.fwr/signups.json',
    signups,
    'Save FWR signup'
  );

  if (process.env.WEBHOOK_URL) {
    try {
      await fetch(process.env.WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          content: '🏁 **New FWR signup**',
          embeds: [{
            title: 'New Driver Registration',
            fields: [
              { name: 'Name', value: name },
              { name: 'Email', value: email },
              { name: 'Discord', value: discord || 'Not provided' }
            ],
            timestamp: entry.submittedAt
          }]
        })
      });
    } catch (error) {
      console.error('FWR webhook error:', error.message);
    }
  }

  return send(res, 200, {
    ok: true,
    message: 'Your signup has been submitted!'
  });
}

async function interaction(req, res) {
  const signature = req.headers['x-signature-ed25519'];
  const timestamp = req.headers['x-signature-timestamp'];

  const rawBody = req.rawBody;

  if (!signature || !timestamp || !rawBody) {
    return send(res, 401, { error: 'Invalid Discord request.' });
  }

  try {
    const key = Buffer.from(PUBLIC_KEY, 'hex');

    const prefix = Buffer.from('302a300506032b6570032100', 'hex');
    const publicKey = crypto.createPublicKey({
      key: Buffer.concat([prefix, key]),
      format: 'der',
      type: 'spki'
    });

    const valid = crypto.verify(
      null,
      Buffer.from(timestamp + rawBody),
      publicKey,
      Buffer.from(signature, 'hex')
    );

    if (!valid) {
      return send(res, 401, { error: 'Invalid Discord signature.' });
    }

    const body = typeof req.body === 'object'
      ? req.body
      : JSON.parse(rawBody);

    if (body.type === 1) {
      return send(res, 200, { type: 1 });
    }

    if (body.type === 2) {
      return send(res, 200, {
        type: 4,
        data: {
          content: '🏁 Frontier World Racing API is online.',
          flags: 64
        }
      });
    }

    return send(res, 400, { error: 'Unsupported interaction.' });

  } catch (error) {
    console.error('Discord interaction error:', error.message);
    return send(res, 401, { error: 'Discord verification failed.' });
  }
}

async function registerCommands(res) {
  if (!process.env.BOT_TOKEN) {
    return send(res, 500, {
      error: 'BOT_TOKEN is not set in Vercel.'
    });
  }

  try {
    const response = await fetch(
      `${API}/applications/${APPLICATION_ID}/commands`,
      {
        method: 'PUT',
        headers: {
          Authorization: `Bot ${process.env.BOT_TOKEN}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify([
          {
            name: 'fwr-status',
            description: 'Check the Frontier World Racing API status'
          }
        ])
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      return send(res, 500, {
        error: data.message || 'Discord command registration failed.'
      });
    }

    return send(res, 200, {
      ok: true,
      message: 'FWR Discord command registered.'
    });

  } catch (error) {
    return send(res, 500, {
      error: 'Could not connect to Discord.'
    });
  }
}

async function legacyAdmin(req, res) {
  if (!validSession(req)) return unauthorized(res);

  const body = await readJson(req);
  const action = String(body.action || '');

  if (action === 'draft') {
    const site = cleanSite(body.site || {});

    await putJson(
      '.fwr/draft.json',
      { site, savedAt: new Date().toISOString() },
      'Save FWR admin draft'
    );

    return send(res, 200, { ok: true });
  }

  if (action === 'publish') {
    const draft = await getJson('.fwr/draft.json', null);

    if (!draft || !draft.site) {
      return send(res, 400, {
        error: 'There is no saved draft to publish.'
      });
    }

    const site = cleanSite(draft.site);
    const content = await loadPublished();

    content.site = site;
    content.images = collectImageIds(site);
    content.publishedAt = new Date().toISOString();

    await putJson(
      '.fwr/published.json',
      content,
      'Publish FWR website content'
    );

    return send(res, 200, { ok: true });
  }

  return send(res, 400, {
    error: 'Unknown admin action.'
  });
}
