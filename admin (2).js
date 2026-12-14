// FWR on-page editor. Loaded only when you open  yoursite/#admin  (or tap the gold Admin menu link).
(function () {
  "use strict";
  var F = window.FWR;
  var FONTS = ["Space Grotesk", "Bebas Neue", "Georgia", "Arial", "Courier New", "Impact"];
  var LIFT = 72; // keeps the toolbar above the Netlify badge
  var pw = "", site = null, sel = null, active = false, dirty = false, tab = "add", collapsed = false;
  var bar, panel, status, toastEl, fileIn, handle, drag = null, resize = null, pinch = null, ptrs = {};
  var ctl = {};

  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === "style") e.style.cssText = attrs[k]; else if (k in e) e[k] = attrs[k]; else e.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function uid() { return Math.random().toString(36).slice(2, 10); }
  function curPage() { var a = document.querySelector(".page.active"); return a ? a.id.slice(5) : "home"; }
  function wrapOf(p) { return document.querySelector("#page-" + p + " .wrap"); }
  function items(p) { return (site.items[p] = site.items[p] || []); }
  function findItem(id) { return items(curPage()).filter(function (i) { return i.id === id; })[0]; }
  function itemDom(id) { return document.querySelector('.page.active .fwr-item[data-id="' + id + '"]'); }
  function isItem(el) { return !!(el && el.classList.contains("fwr-item")); }
  function faqBox(el) { return el && el.closest ? el.closest("[data-faq]") : null; }
  function say(msg, bad) {
    toastEl.textContent = msg; toastEl.style.background = bad ? "#8a1c1c" : "#0b5d2a"; toastEl.style.display = "block";
    clearTimeout(say.t); say.t = setTimeout(function () { toastEl.style.display = "none"; }, 4500);
  }
  function api(body) {
    body.password = pw;
    return fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
  }
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  // ---------- start + login ----------
  function start() {
    if (active) return;
    pw = sessionStorage.getItem("fwrPw") || "";
    var go = function () {
      fetch("/api/content", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
        site = d.site || {};
        site.mods = site.mods || {}; site.items = site.items || {}; site.pages = site.pages || []; site.faq = site.faq || [];
        F.setSite(site); enter();
      }).catch(function () { alert("Could not load the site data."); });
    };
    if (pw) api({ check: true }).then(function (j) { if (j.ok) go(); else { pw = ""; login(go); } }).catch(function () { login(go); });
    else login(go);
  }
  function login(go) {
    var msg = h("div", { style: "color:#ffb3b3;min-height:1.4em;margin-top:8px" });
    var inp = h("input", { type: "password", placeholder: "Admin password", style: "width:100%;padding:12px;font:inherit;border-radius:8px;border:0;margin-top:12px" });
    var ok = h("button", { textContent: "Enter", style: "padding:12px 18px;font:inherit;font-weight:700;border:0;border-radius:8px;background:#009cee;color:#fff;margin-top:12px;margin-right:8px" });
    var no = h("button", { textContent: "Cancel", style: "padding:12px 18px;font:inherit;border:0;border-radius:8px;background:#173a57;color:#fff;margin-top:12px" });
    var box = h("div", { style: "background:#001629;color:#fff;border-radius:12px;padding:20px;width:min(92vw,360px);font-family:sans-serif" },
      [h("strong", { textContent: "Admin login", style: "font-size:1.2rem" }), inp, msg, ok, no]);
    var modal = h("div", { id: "fwrModal", style: "position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:100000;display:flex;align-items:center;justify-content:center" }, [box]);
    document.body.appendChild(modal); inp.focus();
    function submit() {
      pw = inp.value; msg.textContent = "";
      api({ check: true }).then(function (j) {
        if (j.ok) { sessionStorage.setItem("fwrPw", pw); try { localStorage.setItem("fwrAdmin", "1"); } catch (e) {} modal.remove(); go(); }
        else msg.textContent = j.error || "Wrong password.";
      }).catch(function () { msg.textContent = "Network error."; });
    }
    ok.onclick = submit; inp.onkeydown = function (e) { if (e.key === "Enter") submit(); }; no.onclick = function () { modal.remove(); };
  }

  // ---------- toolbar ----------
  var BTN = "flex:none;min-height:42px;padding:6px 10px;font:inherit;font-size:.95rem;font-weight:600;border:0;border-radius:10px;color:#fff;";
  function btn(label, fn, bg) { var b = h("button", { textContent: label, style: BTN + "background:" + (bg || "#1d4467") }); b.onclick = fn; return b; }
  function grp(kids) { return h("div", { style: "display:flex;gap:6px;flex-wrap:wrap;align-items:center" }, kids); }
  function lbl(t) { return h("div", { textContent: t, style: "font-size:.72rem;letter-spacing:.08em;text-transform:uppercase;color:#e6b800;margin:6px 0 4px;width:100%" }); }
  function sbox(opts, onch) {
    var s = h("select", { style: "flex:none;min-height:44px;padding:8px;border-radius:10px;font:inherit;border:0" }, opts.map(function (o) { return h("option", { value: o[0], textContent: o[1] }); }));
    s.onchange = function () { onch(s.value); }; return s;
  }

  function buildPanels() {
    ctl.font = sbox(FONTS.map(function (f) { return [f, f]; }), function (v) { fmt("font", v); });
    ctl.size = sbox([["S", "Small"], ["M", "Medium"], ["L", "Large"], ["XL", "Extra large"], ["H", "Huge"]], function (v) { fmt("size", v); });
    ctl.color = h("input", { type: "color", value: "#ffffff", style: "flex:none;width:52px;height:44px;border:0;padding:0;background:none" });
    ctl.color.oninput = function () { fmt("color", ctl.color.value); };
    ctl.bold = btn("B", function () { toggle("bold"); }); ctl.bold.style.fontWeight = "900"; ctl.bold.style.width = "40px"; ctl.bold.style.padding = "6px 0";
    ctl.italic = btn("I", function () { toggle("italic"); }); ctl.italic.style.fontStyle = "italic"; ctl.italic.style.width = "40px"; ctl.italic.style.padding = "6px 0";
    ctl.underline = btn("U", function () { toggle("underline"); }); ctl.underline.style.textDecoration = "underline"; ctl.underline.style.width = "40px"; ctl.underline.style.padding = "6px 0";
    ctl.left = btn("⇤", function () { fmt("align", "left"); }); ctl.center = btn("↔", function () { fmt("align", "center"); }); ctl.right = btn("⇥", function () { fmt("align", "right"); });
    [ctl.left, ctl.center, ctl.right].forEach(function (b) { b.style.width = "40px"; b.style.padding = "6px 0"; });
    var P = {};
    P.add = [grp([btn("＋ Text", addText, "#009cee"), btn("🖼 Picture", function () { fileIn.value = ""; fileIn.click(); }, "#009cee"), btn("❓ FAQ", addFaq, "#009cee"), btn("📄 Page", newPage, "#009cee")])];
    P.text = [grp([btn("✎ Edit", editText, "#009cee"), ctl.bold, ctl.italic, ctl.underline, ctl.left, ctl.center, ctl.right]),
      h("div", { style: "margin-top:6px" }, [grp([ctl.font, ctl.size, ctl.color])])];
    P.arrange = [grp([btn("− Smaller", function () { nudge(-10); }), btn("+ Bigger", function () { nudge(10); }), btn("↑ Parent", parent), btn("🗑 Delete", del, "#8a1c1c")])];
    P.pages = [grp([btn("📄 New", newPage, "#009cee"), btn("✎ Rename", renamePage), btn("🗑 Delete page", deletePage, "#8a1c1c")])];
    return P;
  }
  var TABS = [["add", "Add"], ["text", "Text"], ["arrange", "Edit"], ["pages", "Pages"]];
  function enter() {
    active = true; document.body.classList.add("fwr-editing");
    F.render();
    document.querySelectorAll("#page-faq details").forEach(function (d) { d.open = true; });
    var P = buildPanels();
    fileIn = h("input", { type: "file", accept: "image/*", style: "display:none" }); fileIn.onchange = pickPicture;
    status = h("div", { textContent: "Tap anything on the page to select it", style: "flex:1;font-size:.85rem;font-weight:600;color:#e6b800;padding:2px 4px" });
    var hide = btn("▾", function () { collapsed = !collapsed; hide.textContent = collapsed ? "▴" : "▾"; showTab(tab); }, "#173a57"); hide.style.minHeight = "30px"; hide.style.padding = "2px 12px";
    var tabRow = h("div", { style: "display:flex;gap:5px;align-items:center;margin-top:4px" });
    var tabBtns = {};
    TABS.forEach(function (t) { var b = btn(t[1], function () { tab = t[0]; collapsed = false; hide.textContent = "▾"; showTab(tab); }, "#173a57"); b.style.flex = "1"; b.style.padding = "6px 2px"; b.style.fontSize = ".88rem"; tabBtns[t[0]] = b; tabRow.appendChild(b); });
    var saveB = btn("💾 Save", save, "#0b5d2a"), exitB = btn("✕", exit, "#8a1c1c"); exitB.style.width = "42px"; exitB.style.padding = "6px 0";
    tabRow.appendChild(saveB); tabRow.appendChild(exitB);
    var top = h("div", { style: "display:flex;gap:6px;align-items:center" }, [status, hide]);
    panel = h("div", { style: "margin-top:4px;max-height:30vh;overflow-y:auto" });
    bar = h("div", { id: "fwrBar", style: "position:fixed;left:8px;right:8px;bottom:calc(" + LIFT + "px + env(safe-area-inset-bottom,0px));z-index:99999;background:#001629;border:1px solid #2a5a85;border-radius:14px;padding:8px;box-shadow:0 6px 24px rgba(0,0,0,.45);font-family:'Segoe UI',Roboto,Arial,sans-serif;color:#fff;max-width:640px;margin:0 auto" }, [top, tabRow, panel, fileIn]);
    toastEl = h("div", { className: "fwr-toast", style: "position:fixed;left:12px;right:12px;z-index:99999;color:#fff;padding:10px;border-radius:10px;font-family:sans-serif;display:none;max-width:616px;margin:0 auto" });
    document.body.appendChild(bar); document.body.appendChild(toastEl);
    showTab = function (name) {
      TABS.forEach(function (t) { tabBtns[t[0]].style.background = t[0] === name && !collapsed ? "#009cee" : "#173a57"; });
      panel.textContent = ""; panel.style.display = collapsed ? "none" : "block";
      (P[name] || []).forEach(function (n) { panel.appendChild(n); });
      place();
    };
    showTab(tab);
    window.addEventListener("resize", place);
    document.addEventListener("click", onClick, true);
    document.addEventListener("input", function () { if (handle && sel && !sel.contains(handle)) sel.appendChild(handle); }, true);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("pointerup", onUp, true);
    document.addEventListener("pointercancel", onUp, true);
    say("Edit mode is on. Tap anything to select it. Drag to move. Drag the gold dot, or pinch, to resize.");
  }
  var showTab = function () {};
  function place() {
    var bh = bar.offsetHeight;
    toastEl.style.bottom = "calc(" + (LIFT + bh + 10) + "px + env(safe-area-inset-bottom,0px))";
    document.body.style.paddingBottom = (bh + LIFT + 20) + "px";
  }

  // ---------- selecting ----------
  function select(el) {
    commitEdit();
    var prev = document.querySelector(".fwr-sel"); if (prev) prev.classList.remove("fwr-sel");
    if (handle) { handle.remove(); handle = null; }
    sel = el;
    if (el) {
      el.classList.add("fwr-sel");
      if (isItem(el)) {
        handle = h("div", { contentEditable: "false", style: "position:absolute;right:-13px;bottom:-13px;width:28px;height:28px;border-radius:50%;background:#e6b800;border:3px solid #001629;touch-action:none;cursor:nwse-resize;z-index:5" });
        handle.setAttribute("data-handle", "1"); el.appendChild(handle);
      }
    }
    status.textContent = !el ? "Tap anything on the page to select it" : isItem(el) ? (el.querySelector("img") ? "Selected: picture" : "Selected: text you added") : faqBox(el) ? "Selected: FAQ dropdown" : "Selected: " + el.tagName.toLowerCase();
    syncControls();
  }
  function onClick(e) {
    var t = e.target;
    if (t.closest("#fwrBar,#fwrModal,.fwr-toast")) return;
    var wrap = document.querySelector(".page.active .wrap");
    if (!wrap || !wrap.contains(t)) return;
    if (t.isContentEditable) return;
    e.preventDefault(); e.stopPropagation();
    var it = t.closest(".fwr-item");
    if (it) { select(it); return; }
    if (t === wrap || t.classList.contains("fwr-canvas")) { select(null); return; }
    select(t);
  }
  function parent() {
    var wrap = document.querySelector(".page.active .wrap");
    if (sel && !isItem(sel) && sel.parentElement && sel.parentElement !== wrap && wrap.contains(sel.parentElement)) select(sel.parentElement);
    else say("There is nothing bigger to select.", true);
  }
  function stateOf(prop) {
    if (!sel) return false;
    var cs = getComputedStyle(sel);
    if (prop === "bold") return parseInt(cs.fontWeight, 10) >= 600;
    if (prop === "italic") return cs.fontStyle === "italic";
    return (cs.textDecorationLine || cs.textDecoration || "").indexOf("underline") !== -1;
  }
  function syncControls() {
    if (!sel) return;
    var cs = getComputedStyle(sel), on = "#009cee", off = "#1d4467";
    ["bold", "italic", "underline"].forEach(function (k) { ctl[k].style.background = stateOf(k) ? on : off; });
    var a = cs.textAlign; ctl.left.style.background = (a === "left" || a === "start") ? on : off; ctl.center.style.background = a === "center" ? on : off; ctl.right.style.background = (a === "right" || a === "end") ? on : off;
    var rgb = cs.color.match(/\d+/g);
    if (rgb) ctl.color.value = "#" + rgb.slice(0, 3).map(function (n) { return ("0" + (+n).toString(16)).slice(-2); }).join("");
    var fam = cs.fontFamily.split(",")[0].replace(/["']/g, "").trim();
    if (FONTS.indexOf(fam) !== -1) ctl.font.value = fam;
    var it = isItem(sel) ? findItem(sel.getAttribute("data-id")) : null;
    if (it && it.size) ctl.size.value = it.size;
  }

  // ---------- text editing + formatting ----------
  function commitEdit() {
    if (!sel || !sel.isContentEditable) return;
    sel.contentEditable = "false"; dirty = true;
    var box = faqBox(sel);
    if (box) { var f = site.faq.filter(function (x) { return x.id === box.getAttribute("data-faq"); })[0]; if (f) { if (sel.tagName === "SUMMARY") f.q = sel.textContent; else f.a = sel.innerText; } return; }
    if (isItem(sel)) { var it = findItem(sel.getAttribute("data-id")); if (it) it.text = sel.innerText; return; }
    var p = F.pathOf(sel); if (p) (site.mods[p] = site.mods[p] || {}).text = sel.textContent;
  }
  function editText() {
    if (!sel) { say("Tap some text on the page first.", true); return; }
    if (isItem(sel) && sel.querySelector("img")) { say("A picture has no text.", true); return; }
    if (!isItem(sel) && !faqBox(sel) && sel.children.length) { say("This part has links or buttons inside. Tap ↑ Parent, or Delete it and add new text.", true); return; }
    if (faqBox(sel) && sel.tagName !== "SUMMARY" && sel.tagName !== "P") { say("Tap the question, or the answer text.", true); return; }
    if (sel.tagName === "SUMMARY") {
      var v = prompt("Type the question:", sel.textContent);
      if (v === null) return;
      sel.textContent = v; dirty = true;
      var bx = faqBox(sel);
      if (bx) { var f = site.faq.filter(function (x) { return x.id === bx.getAttribute("data-faq"); })[0]; if (f) f.q = v; }
      else { var pth = F.pathOf(sel); if (pth) (site.mods[pth] = site.mods[pth] || {}).text = v; }
      return;
    }
    sel.contentEditable = "true"; sel.focus(); say("Type now. Tap 💾 Save when you are done.");
  }
  function target() {
    if (!sel) { say("Tap some text on the page first.", true); return null; }
    if (faqBox(sel)) { say("FAQ text can be edited, but not styled yet.", true); return null; }
    if (isItem(sel)) { var it = findItem(sel.getAttribute("data-id")); if (!it || it.type !== "text") { say("Styles work on text only.", true); return null; } return it; }
    var p = F.pathOf(sel); if (!p) return null;
    return (site.mods[p] = site.mods[p] || {});
  }
  function fmt(prop, val) {
    var t = target(); if (!t) return;
    t[prop] = val; F.styleEl(sel, t); if (isItem(sel)) F.fit(sel.closest(".wrap"));
    dirty = true; syncControls();
  }
  function toggle(prop) { var t = target(); if (!t) return; fmt(prop, !stateOf(prop)); }
  function nudge(d) {
    if (!isItem(sel)) { say("Tap a picture or text you added.", true); return; }
    var it = findItem(sel.getAttribute("data-id")); if (it) applySize(it, sel, it.w, it.scale || 1, clamp(it.w + d, 8, 100) / it.w);
  }
  function applySize(it, d, w0, s0, ratio) {
    it.w = clamp(w0 * ratio, 8, 100); d.style.width = it.w + "%";
    if (it.type === "text") { it.scale = clamp(s0 * ratio, 0.3, 6); F.styleEl(d, it); }
    F.fit(d.closest(".wrap")); dirty = true;
  }

  // ---------- add / delete ----------
  function startY() { var w = wrapOf(curPage()); return Math.max(20, Math.round(-w.getBoundingClientRect().top + 90)); }
  function addAndSelect(it) { items(curPage()).push(it); dirty = true; F.render(); var d = itemDom(it.id); if (d) select(d); }
  function addText() {
    addAndSelect({ id: uid(), type: "text", x: 8, y: startY(), w: 70, text: "New text", color: "#ffffff", font: "Space Grotesk", size: "M", align: "left", scale: 1 });
    tab = "text"; showTab(tab); say("Added. Drag to move. Tap ✎ Edit to type.");
  }
  function addFaq() {
    if (curPage() !== "faq") { location.hash = "#faq"; setTimeout(addFaq, 200); return; }
    var f = { id: uid(), q: "New question?", a: "Write the answer here." };
    site.faq.push(f); dirty = true; F.render();
    document.querySelectorAll("#page-faq details").forEach(function (d) { d.open = true; });
    var d = document.querySelector('[data-faq="' + f.id + '"] summary');
    if (d) { select(d); d.scrollIntoView({ block: "center" }); }
    tab = "text"; showTab(tab); say("FAQ dropdown added. Tap ✎ Edit to type the question, then tap the answer and tap ✎ Edit again.");
  }
  function del() {
    if (!sel) { say("Tap something on the page first.", true); return; }
    commitEdit();
    var p = curPage(), t = sel;
    if (isItem(t)) { var id = t.getAttribute("data-id"); site.items[p] = items(p).filter(function (i) { return i.id !== id; }); }
    else {
      var box = faqBox(t);
      if (box) { var fid = box.getAttribute("data-faq"); site.faq = site.faq.filter(function (x) { return x.id !== fid; }); F.setSite(site); }
      else {
        var card = t.closest("details.card") || t, path = F.pathOf(card); if (!path) return;
        (site.mods[path] = site.mods[path] || {}).hide = true; card.style.display = "none";
      }
    }
    select(null); dirty = true; F.render(); say("Deleted. Tap 💾 Save to publish.");
  }

  // ---------- pictures ----------
  function pickPicture() {
    var f = fileIn.files[0]; if (!f) return;
    say("Uploading picture…");
    var img = new Image();
    img.onload = function () {
      var sc = Math.min(1, 1600 / Math.max(img.width, img.height));
      var cv = document.createElement("canvas"); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
      cv.getContext("2d").drawImage(img, 0, 0, cv.width, cv.height);
      api({ upload: { mime: "image/jpeg", b64: cv.toDataURL("image/jpeg", 0.88).split(",")[1] } }).then(function (j) {
        if (!j.ok) { say(j.error || "Upload failed.", true); return; }
        addAndSelect({ id: uid(), type: "img", x: 5, y: startY(), w: 90, img: j.id, alt: "" });
        tab = "arrange"; showTab(tab); say("Picture added. Drag it, then drag the gold dot to resize.");
      }).catch(function () { say("Upload failed. Try again.", true); });
    };
    img.onerror = function () { say("Could not read that picture.", true); };
    img.src = URL.createObjectURL(f);
  }

  // ---------- dragging, resizing, pinching ----------
  function dist() { var k = Object.keys(ptrs); if (k.length < 2) return 0; var a = ptrs[k[0]], b = ptrs[k[1]]; return Math.hypot(a.x - b.x, a.y - b.y); }
  function onDown(e) {
    if (e.target.closest && e.target.closest("#fwrBar")) return;
    var hd = e.target.closest && e.target.closest("[data-handle]");
    var d = e.target.closest && e.target.closest(".fwr-item");
    if (!d || (d.isContentEditable && !hd)) return;
    var it = findItem(d.getAttribute("data-id")); if (!it) return;
    ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    var wrap = d.closest(".wrap"), ww = wrap.getBoundingClientRect().width;
    if (Object.keys(ptrs).length === 2) { drag = null; resize = null; pinch = { it: it, d: d, d0: dist(), w0: it.w, s0: it.scale || 1 }; return; }
    if (hd) { e.preventDefault(); resize = { it: it, d: d, x0: e.clientX, w0: it.w, s0: it.scale || 1, ww: ww }; }
    else drag = { d: d, it: it, x0: e.clientX, y0: e.clientY, ix: it.x, iy: it.y, w: ww, wrap: wrap, moved: false };
    try { (hd || d).setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onMove(e) {
    if (ptrs[e.pointerId]) ptrs[e.pointerId] = { x: e.clientX, y: e.clientY };
    if (pinch) { var dd = dist(); if (dd && pinch.d0) applySize(pinch.it, pinch.d, pinch.w0, pinch.s0, dd / pinch.d0); return; }
    if (resize) { var nw = clamp(resize.w0 + (e.clientX - resize.x0) / resize.ww * 100, 8, 100); applySize(resize.it, resize.d, resize.w0, resize.s0, nw / resize.w0); return; }
    if (!drag) return;
    var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
    if (!drag.moved) return;
    drag.it.x = clamp(drag.ix + dx / drag.w * 100, 0, 100 - Math.min(drag.it.w, 100));
    drag.it.y = Math.max(0, drag.iy + dy);
    drag.d.style.left = drag.it.x + "%"; drag.d.style.top = drag.it.y + "px";
  }
  function onUp(e) {
    delete ptrs[e.pointerId];
    if (pinch && Object.keys(ptrs).length < 2) pinch = null;
    if (resize) resize = null;
    if (drag) { if (drag.moved) { dirty = true; F.fit(drag.wrap); } drag = null; }
  }

  // ---------- pages ----------
  function slug(name) {
    var base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "page";
    var id = base, n = 2, taken = function (x) { return ["admin", "home", "about", "faq", "signups", "standings", "calendar", "contact"].indexOf(x) !== -1 || site.pages.some(function (p) { return p.id === x; }); };
    while (taken(id) || id.length < 2) id = base + "-" + n++;
    return id;
  }
  function customPage() { var id = curPage(); return site.pages.filter(function (p) { return p.id === id; })[0]; }
  function newPage() {
    var name = prompt("Name of the new page (it will appear in the menu):"); if (!name || !name.trim()) return;
    name = name.trim().slice(0, 40); var id = slug(name);
    site.pages.push({ id: id, title: name });
    site.items[id] = [{ id: uid(), type: "text", x: 6, y: 24, w: 88, text: name, color: "#ffffff", font: "Bebas Neue", size: "H", align: "left", scale: 1 }];
    dirty = true; F.render(); location.hash = "#" + id; say("New page created. Add text and pictures, then 💾 Save.");
  }
  function renamePage() {
    var cp = customPage(); if (!cp) { say("Only pages you created can be renamed.", true); return; }
    var name = prompt("New name:", cp.title); if (!name || !name.trim()) return;
    cp.title = name.trim().slice(0, 40); dirty = true; F.render();
  }
  function deletePage() {
    var cp = customPage(); if (!cp) { say("Only pages you created can be deleted. You can delete things on them instead.", true); return; }
    if (!confirm('Delete the page "' + cp.title + '" and everything on it?')) return;
    site.pages = site.pages.filter(function (p) { return p.id !== cp.id; }); delete site.items[cp.id];
    sel = null; dirty = true; F.render(); location.hash = "#home";
  }

  // ---------- save + exit ----------
  function save() {
    commitEdit(); say("Saving…");
    api({ site: site }).then(function (j) {
      if (j.ok) { dirty = false; say("Saved. It will be live on the website in about a minute."); }
      else if (j._status === 401) { pw = ""; sessionStorage.removeItem("fwrPw"); say("Wrong password. Exit and log in again.", true); }
      else say(j.error || "Could not save.", true);
    }).catch(function () { say("Network error. Try again.", true); });
  }
  function exit() {
    commitEdit();
    if (dirty && !confirm("Leave without saving your changes?")) return;
    location.reload();
  }

  window.FWR_ADMIN = { start: start };
})();
