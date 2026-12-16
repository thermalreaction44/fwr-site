// Frontier World Racing API for Vercel (Node.js serverless function).
// Storage is the private GitHub repository: thermalreaction44/fwr-site.
// Required Vercel environment variables: ADMIN_PASSWORD, SESSION_SECRET,
// GITHUB_TOKEN. Optional: GITHUB_BRANCH (defaults to main), WEBHOOK_URL,
// BOT_TOKEN, DISCORD_PUBLIC_KEY.

import crypto from 'node:crypto';

const OWNER = 'thermalreaction44';
const REPO = 'fwr-site';
const BRANCH = process.env.GITHUB_BRANCH || 'main';
const API = 'https://api.github.com';
const COOKIE = 'fwr_admin_session';
const SESSION_SECONDS = 12 * 60 * 60;
const APPLICATION_ID = '1581290779517784278';
const PUBLIC_KEY = process.env.DISCORD_PUBLIC_KEY || '12af7101326f316e4a0fd52c57c2f38ce9b7c4b62a577cec70b616181f1fb1bc';
const ADMIN_USER_ID = '1535014105101107334';
const PAGES = ['home','about','faq','signups','standings','calendar','contact'];
const FONTS = ['Space Grotesk','Bebas Neue','Georgia','Arial','Courier New','Impact','Verdana'];
const attempts = new Map();
const signupAttempts = new Map();

export default async function handler(req, res) {
  const path = (req.url || '/').split('?')[0].replace(/\/+$/, '') || '/';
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
    if (path === '/api/register' && req.method === 'GET') { if (!validSession(req)) return unauthorized(res); return registerCommands(res); }
    // Legacy endpoint retained for any older connected admin client.
    if (path === '/api/admin' && req.method === 'POST') return legacyAdmin(req, res);
    return sendText(res, 404, 'FWR API route not found.');
  } catch (error) {
    console.error('FWR API error:', error && error.message);
    return send(res, 500, { ok: false, error: 'Server error. Check the Vercel function logs.' });
  }
};

function send(res, status, data, headers) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  Object.entries(headers || {}).forEach(([k,v]) => res.setHeader(k,v));
  res.end(JSON.stringify(data));
}
function sendText(res, status, text) { res.statusCode=status; res.setHeader('Content-Type','text/plain; charset=utf-8'); res.end(text); }
function unauthorized(res) { return send(res, 401, { ok:false, error:'Please sign in again.' }); }
function parseCookies(req) { return Object.fromEntries(String(req.headers.cookie || '').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const i=x.indexOf('=');return [x.slice(0,i),decodeURIComponent(x.slice(i+1))];})); }
function sign(value) { return crypto.createHmac('sha256', process.env.SESSION_SECRET || '').update(value).digest('base64url'); }
function cookie(value, maxAge) { return `${COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`; }
function validSession(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token || !process.env.SESSION_SECRET) return false;
  const parts = token.split('.'); if (parts.length !== 2) return false;
  const expected = sign(parts[0]);
  const a = Buffer.from(parts[1]); const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a,b)) return false;
  try { const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString()); return data.exp > Math.floor(Date.now()/1000) && data.role === 'owner'; } catch (_) { return false; }
}
async function login(req,res) {
  if (!process.env.ADMIN_PASSWORD || !process.env.SESSION_SECRET) return send(res,500,{error:'ADMIN_PASSWORD and SESSION_SECRET must be set in Vercel.'});
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'unknown').split(',')[0].trim();
  const now = Date.now(); const record = attempts.get(ip);
  if (record && now-record.start < 3600000 && record.count >= 10) return send(res,429,{error:'Too many login attempts. Try again in an hour.'});
  const body = await readJson(req); const a=Buffer.from(String(body.password || '')); const b=Buffer.from(process.env.ADMIN_PASSWORD);
  const ok = a.length===b.length && crypto.timingSafeEqual(a,b);
  if (!ok) { const r=record && now-record.start<3600000 ? record : {start:now,count:0}; r.count++; attempts.set(ip,r); return send(res,401,{error:'Wrong password.'}); }
  attempts.delete(ip);
  const payload = Buffer.from(JSON.stringify({role:'owner',exp:Math.floor(Date.now()/1000)+SESSION_SECONDS})).toString('base64url');
  res.setHeader('Set-Cookie', cookie(payload+'.'+sign(payload), SESSION_SECONDS));
  return send(res,200,{ok:true});
}
function readJson(req) { if (req.body && typeof req.body === 'object') return Promise.resolve(req.body); if (typeof req.body === 'string') { try { return Promise.resolve(JSON.parse(req.body)); } catch (_) { return Promise.reject(new Error('Invalid JSON')); } } return new Promise((resolve,reject)=>{let raw='';req.on('data',c=>{raw+=c;if(raw.length>8*1024*1024)reject(new Error('Request too large'));});req.on('end',()=>{try{resolve(raw?JSON.parse(raw):{});}catch(_){reject(new Error('Invalid JSON'));}});req.on('error',reject);}); }
function token() { if (!process.env.GITHUB_TOKEN) throw new Error('GITHUB_TOKEN is not set in Vercel.'); return process.env.GITHUB_TOKEN; }
async function github(path, options) {
  const response = await fetch(`${API}/repos/${OWNER}/${REPO}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, Object.assign({headers:{Authorization:`Bearer ${token()}`,'X-GitHub-Api-Version':'2022-11-28','Accept':'application/vnd.github+json','User-Agent':'FWR-Website'}}, options || {}));
  if (response.status===404) return null;
  const data=await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(`GitHub storage error ${response.status}: ${data.message || 'request failed'}`);
  return data;
}
async function getFile(path) { const f=await github(path); return f ? {content:f.content,sha:f.sha} : null; }
async function getJson(path,fallback) { const f=await getFile(path); if(!f)return fallback; try{return JSON.parse(Buffer.from(f.content.replace(/\n/g,''),'base64').toString('utf8'));}catch(_){return fallback;} }
async function putRaw(path, base64, message) {
  const old=await getFile(path);
  const body={message,content:base64,branch:BRANCH}; if(old)body.sha=old.sha;
  await github(path,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
}
async function putJson(path,value,message) { await putRaw(path,Buffer.from(JSON.stringify(value,null,2)).toString('base64'),message); }
async function loadPublished() {
  const fallback={standings:{drivers:[],teams:[],updated:null},announcement:null,blocks:{},site:{mods:{},items:{},pages:[],faq:[],races:[],dropdowns:[],extents:{},drawings:[],calendarContent:{}},images:[]};
  const saved=await getJson('.fwr/published.json',null);
  return saved ? Object.assign(fallback,saved) : fallback;
}
function cleanSite(input) {
  input=input && typeof input==='object' ? input : {};
  const out={mods:{},items:{},pages:[],faq:[],races:[],dropdowns:[],extents:{},drawings:[],calendarContent:{}};
  const seen=new Set(PAGES.concat(['admin']));
  for(const p of (Array.isArray(input.pages)?input.pages.slice(0,15):[])){const id=String(p&&p.id||'');if(!/^[a-z0-9-]{2,24}$/.test(id)||seen.has(id))continue;seen.add(id);out.pages.push({id,title:String(p.title||id).slice(0,40)});}
  const ids=PAGES.concat(out.pages.map(p=>p.id));
  for(const [path,m] of Object.entries(input.mods||{}).slice(0,400)){if(!/^[a-z0-9-]+\/\d+(\.\d+){0,12}$/.test(path)||!ids.includes(path.split('/')[0])||!m||typeof m!=='object')continue;const c={};if(m.hide===true)c.hide=true;if(typeof m.text==='string')c.text=m.text.slice(0,3000);if(/^#[0-9a-f]{6}$/i.test(m.color||''))c.color=m.color;if(FONTS.includes(m.font))c.font=m.font;if(['S','M','L','XL','H'].includes(m.size))c.size=m.size;if(Number.isFinite(+m.px))c.px=Math.max(8,Math.min(200,+m.px));if(['left','center','right'].includes(m.align))c.align=m.align;for(const k of ['bold','italic','underline'])if(typeof m[k]==='boolean')c[k]=m[k];if(Object.keys(c).length)out.mods[path]=c;}
  for(const id of ids){const arr=input.items&&Array.isArray(input.items[id])?input.items[id].slice(0,80):[];out.items[id]=arr.map(it=>{if(!it||!/^[a-z0-9]{3,24}$/.test(String(it.id))||!['text','img'].includes(it.type))return null;const c={id:it.id,type:it.type,x:num(it.x,0,100,5),y:num(it.y,0,12000,20),w:num(it.w,5,100,60)};if(it.type==='img'){const imageId=String(it.img||'').replace(/^\/api\/(?:draft-)?img\//,'');if(!/^[a-f0-9]{20}$/.test(imageId))return null;c.img=imageId;c.alt=String(it.alt||'').slice(0,200);}else{c.text=String(it.text||'').slice(0,3000);c.color=color(it.color,'#ffffff');c.font=FONTS.includes(it.font)?it.font:'Space Grotesk';c.size=['S','M','L','XL','H'].includes(it.size)?it.size:'M';c.px=Number.isFinite(+it.px)?num(it.px,8,200,28):undefined;c.align=['center','right'].includes(it.align)?it.align:'left';c.scale=num(it.scale,.3,6,1);for(const k of ['bold','italic','underline'])if(typeof it[k]==='boolean')c[k]=it[k];}return c;}).filter(Boolean);}
  for(const f of (Array.isArray(input.faq)?input.faq.slice(0,50):[]))if(f&&/^[a-z0-9]{3,24}$/.test(String(f.id)))out.faq.push({id:f.id,q:String(f.q||'').slice(0,300),a:String(f.a||'').slice(0,3000)});
  for(const r of (Array.isArray(input.races)?input.races.slice(0,100):[])){const d=r&&new Date(r.at);if(!r||!/^[a-z0-9]{3,24}$/.test(String(r.id))||!d||isNaN(d))continue;out.races.push({id:r.id,tier:String(r.tier||'').slice(0,30),name:String(r.name||'').slice(0,60),cc:/^[a-z]{2}$/.test(String(r.cc))?r.cc:'',wc:r.wc===true,track:String(r.track||'').slice(0,80),at:d.toISOString()});}out.races.sort((a,b)=>a.at.localeCompare(b.at));
  out.dropdowns=(Array.isArray(input.dropdowns)?input.dropdowns.slice(0,80):[]).filter(d=>d&&/^[a-z0-9]{3,24}$/.test(String(d.id))&&ids.includes(String(d.page))).map(d=>({id:d.id,page:d.page,title:String(d.title||'').slice(0,160),body:String(d.body||'').slice(0,5000)}));
  for(const [p,v] of Object.entries(input.extents||{}))if(ids.includes(p))out.extents[p]=num(v,0,12000,0);
  out.drawings=(Array.isArray(input.drawings)?input.drawings.slice(0,80):[]).filter(d=>d&&ids.includes(d.page)).map(d=>({page:d.page,url:String(d.url||'').replace(/^\/api\/(?:draft-)?img\//,'').replace(/^\/api\/upload\//,'' )})).filter(d=>/^[a-f0-9]{20}$/.test(d.url));
  for(const slot of ['1','2','3'])out.calendarContent[slot]=(Array.isArray(input.calendarContent&&input.calendarContent[slot])?input.calendarContent[slot].slice(0,40):[]).map(b=>({id:String(b.id||crypto.randomBytes(5).toString('hex')).slice(0,24),title:String(b.title||'').slice(0,160),text:String(b.text||'').slice(0,3000)}));
  return out;
}
function num(v,lo,hi,d){return Number.isFinite(+v)?Math.min(hi,Math.max(lo,+v)):d;}
function color(v,d){return /^#[0-9a-f]{6}$/i.test(v||'')?v:d;}
function collectImageIds(site){const ids=new Set();for(const arr of Object.values(site.items||{}))for(const it of arr||[])if(it.type==='img')ids.add(String(it.img).replace(/^\/api\/(?:draft-)?img\//,''));for(const d of site.drawings||[])ids.add(String(d.url).replace(/^\/api\/(?:draft-)?img\//,''));return Array.from(ids).filter(id=>/^[a-f0-9]{20}$/.test(id));}

async function signup(req,res){
  const webhook=process.env.WEBHOOK_URL;if(!webhook)return send(res,500,{ok:false,error:'Sign-ups are not configured.'});
  const ip=String(req.headers['x-forwarded-for']||req.socket.remoteAddress||'unknown').split(',')[0].trim();const now=Date.now();const old=signupAttempts.get(ip);if(old&&now-old.start<3600000&&old.count>=5)return send(res,429,{ok:false,error:'Too many submissions. Try again later.'});const next=old&&now-old.start<3600000?old:{start:now,count:0};next.count++;signupAttempts.set(ip,next);
  let incoming,payload;try{incoming=await readMultipart(req);payload=JSON.parse(incoming.fields.payload_json||'{}');}catch(_){return send(res,400,{ok:false,error:'Bad request.'});}
  payload.allowed_mentions={parse:[]};const form=new FormData();form.append('payload_json',JSON.stringify(payload));let n=0;
  for(const f of incoming.files){if(n>=5)break;form.append(`files[${n}]`,new Blob([f.data],{type:f.type}),f.name);n++;}
  const response=await fetch(webhook,{method:'POST',body:form});if(!response.ok)return send(res,502,{ok:false,error:'Discord error '+response.status});return send(res,200,{ok:true});
}
async function readMultipart(req){const chunks=[];let total=0;for await(const c of req){total+=c.length;if(total>6*1024*1024)throw new Error('Files too large');chunks.push(c);}const b=Buffer.concat(chunks);const ct=req.headers['content-type']||'';const boundary=(ct.match(/boundary=(?:"([^"]+)"|([^;]+))/)||[]).slice(1).find(Boolean);if(!boundary)throw new Error('Missing boundary');const raw=b.toString('binary');const parts=raw.split('--'+boundary);const fields={},files=[];for(const part of parts){const i=part.indexOf('\r\n\r\n');if(i<0)continue;const head=part.slice(0,i),body=part.slice(i+4).replace(/\r\n$/,'');const name=(head.match(/name="([^"]+)"/)||[])[1];if(!name)continue;const filename=(head.match(/filename="([^"]*)"/)||[])[1];const type=(head.match(/Content-Type:\s*([^\r\n]+)/i)||[])[1]||'application/octet-stream';if(filename)files.push({name:filename,type,data:Buffer.from(body,'binary')});else fields[name]=Buffer.from(body,'binary').toString('utf8');}return{fields,files};}
function verifyDiscord(body,signature,timestamp){try{if(!signature||!timestamp)return false;const der=Buffer.concat([Buffer.from('302a300506032b6570032100','hex'),Buffer.from(PUBLIC_KEY,'hex')]);const key=crypto.createPublicKey({key:der,format:'der',type:'spki'});return crypto.verify(null,Buffer.from(timestamp+body),key,Buffer.from(signature,'hex'));}catch(_){return false;}}
async function interaction(req,res){const raw=await rawBody(req);if(!verifyDiscord(raw,req.headers['x-signature-ed25519'],req.headers['x-signature-timestamp']))return sendText(res,401,'Bad signature');const data=JSON.parse(raw);if(data.type===1)return send(res,200,{type:1});if(data.type!==2)return send(res,200,{type:1});const uid=(data.member&&data.member.user&&data.member.user.id)||(data.user&&data.user.id);if(uid!==ADMIN_USER_ID)return send(res,200,{type:4,data:{content:'Only the league admin can use this command.',flags:64}});const opts={};for(const o of data.data.options||[])opts[o.name]=o.value;const content=await loadPublished();if(data.data.name==='standings'){const parsed=parseEntries(opts.entries||'');if(parsed.error)return discordReply(res,parsed.error);if(!['drivers','teams'].includes(opts.table))return discordReply(res,'Unknown standings table.');content.standings=content.standings||{drivers:[],teams:[]};content.standings[opts.table]=parsed.rows;content.standings.updated=new Date().toISOString();await putJson('.fwr/published.json',content,'Update FWR standings from Discord');return discordReply(res,'Saved '+opts.table+' standings. Website updates within about 30 seconds.');}if(data.data.name==='announce'){const t=String(opts.text||'').trim();content.announcement=t.toLowerCase()==='clear'?null:{text:t.slice(0,500),date:new Date().toISOString()};await putJson('.fwr/published.json',content,'Update FWR announcement from Discord');return discordReply(res,t.toLowerCase()==='clear'?'Announcement removed.':'Announcement saved.');}return discordReply(res,'Unknown command.');}
function rawBody(req){return new Promise((resolve,reject)=>{const chunks=[];req.on('data',c=>chunks.push(c));req.on('end',()=>resolve(Buffer.concat(chunks).toString('utf8')));req.on('error',reject);});}
function parseEntries(text){const parts=String(text).split(/[;\n]+/).map(s=>s.trim()).filter(Boolean);if(!parts.length)return{error:'No entries found.'};if(parts.length>60)return{error:'Too many entries (max 60).'};const rows=[];for(const part of parts){const m=part.match(/^(.*?)[\s:,-]+(\d+(?:\.\d+)?)$/);if(!m||!m[1].trim())return{error:`Could not read "${part}". Use: Name points; Name points`};rows.push({name:m[1].trim().slice(0,40),pts:Number(m[2])});}rows.sort((a,b)=>b.pts-a.pts);return{rows};}
function discordReply(res,content){return send(res,200,{type:4,data:{content:String(content).slice(0,1900),flags:64,allowed_mentions:{parse:[]}}});}
async function registerCommands(res){const bot=process.env.BOT_TOKEN;if(!bot)return sendText(res,500,'BOT_TOKEN is missing in Vercel environment variables.');const commands=[{name:'standings',type:1,description:'Update the standings table on the website',default_member_permissions:'8',options:[{type:3,name:'table',description:'Which table to update',required:true,choices:[{name:'Drivers',value:'drivers'},{name:'Teams',value:'teams'}]},{type:3,name:'entries',description:'Name points; Name points; Name points',required:true,max_length:4000}]},{name:'announce',type:1,description:'Set the announcement shown on the website home page',default_member_permissions:'8',options:[{type:3,name:'text',description:'Announcement text (type clear to remove it)',required:true,max_length:500}]}];const out=[];for(const cmd of commands){const r=await fetch(`https://discord.com/api/v10/applications/${APPLICATION_ID}/commands`,{method:'POST',headers:{Authorization:'Bot '+bot,'Content-Type':'application/json'},body:JSON.stringify(cmd)});out.push(`${cmd.name}: ${r.status}${r.ok?' OK':' '+(await r.text()).slice(0,180)}`);}return sendText(res,200,out.join('\n'));}
async function legacyAdmin(req,res){if(!validSession(req))return unauthorized(res);const body=await readJson(req);const content=await loadPublished();if(body.site)content.site=cleanSite(body.site);if(body.announcement!==undefined)content.announcement=body.announcement;await putJson('.fwr/published.json',content,'Legacy FWR admin update');return send(res,200,{ok:true,content});}

// Preserve raw request bytes for Discord signature verification and multipart sign-ups.
export const config = { api: { bodyParser: false } };
