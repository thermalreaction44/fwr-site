// FWR on-page editor. Loaded only when you open  yoursite/#admin  (or tap the gold Admin menu link).
(function () {
  "use strict";
  var F = window.FWR;
  var FONTS = ["Space Grotesk", "Bebas Neue", "Georgia", "Arial", "Courier New", "Impact"];
  var pw = "", site = null, sel = null, active = false, dirty = false, bar, toastEl, fileIn, drag = null;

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
  function say(msg, bad) {
    toastEl.textContent = msg; toastEl.style.background = bad ? "#8a1c1c" : "#0b5d2a"; toastEl.style.display = "block";
    clearTimeout(say.t); say.t = setTimeout(function () { toastEl.style.display = "none"; }, 4000);
  }
  function api(body) {
    body.password = pw;
    return fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { j._status = r.status; return j; }); });
  }

  // ---------- start + login ----------
  function start() {
    if (active) return;
    pw = sessionStorage.getItem("fwrPw") || "";
    var go = function () {
      fetch("/api/content", { cache: "no-store" }).then(function (r) { return r.json(); }).then(function (d) {
        site = d.site || {};
        site.mods = site.mods || {}; site.items = site.items || {}; site.pages = site.pages || [];
        F.setSite(site); F.render(); enter();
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
        else { msg.textContent = j.error || "Wrong password."; }
      }).catch(function () { msg.textContent = "Network error."; });
    }
    ok.onclick = submit; inp.onkeydown = function (e) { if (e.key === "Enter") submit(); }; no.onclick = function () { modal.remove(); };
  }

  // ---------- toolbar ----------
  function btn(label, fn, extra) {
    var b = h("button", { textContent: label, style: "flex:none;padding:10px 12px;font:inherit;font-size:.95rem;font-weight:700;border:0;border-radius:8px;color:#fff;background:" + (extra || "#173a57") });
    b.onclick = fn; return b;
  }
  function enter() {
    active = true; document.body.classList.add("fwr-editing");
    var rowStyle = "display:flex;gap:6px;overflow-x:auto;white-space:nowrap;padding:4px 0;align-items:center";
    var fontSel = h("select", { style: "flex:none;padding:9px;border-radius:8px;font:inherit" }, FONTS.map(function (f) { return h("option", { value: f, textContent: f }); }));
    var sizeSel = h("select", { style: "flex:none;padding:9px;border-radius:8px;font:inherit" }, [["S", "Small"], ["M", "Medium"], ["L", "Large"], ["XL", "Extra large"], ["H", "Huge"]].map(function (s) { return h("option", { value: s[0], textContent: s[1] }); }));
    sizeSel.value = "M";
    var color = h("input", { type: "color", value: "#ffffff", style: "flex:none;width:46px;height:40px;border:0;padding:0;background:none" });
    fontSel.onchange = function () { fmt("font", fontSel.value); };
    sizeSel.onchange = function () { fmt("size", sizeSel.value); };
    color.oninput = function () { fmt("color", color.value); };
    fileIn = h("input", { type: "file", accept: "image/*", style: "display:none" });
    fileIn.onchange = pickPicture;
    var rowA = h("div", { style: rowStyle }, [fontSel, sizeSel, color,
      btn("↑ Parent", parent), btn("✎ Edit text", editText), btn("− Smaller", function () { resize(-10); }), btn("+ Bigger", function () { resize(10); })]);
    var rowB = h("div", { style: rowStyle }, [
      btn("＋ Text", addText, "#009cee"), btn("🖼 Picture", function () { fileIn.value = ""; fileIn.click(); }, "#009cee"),
      btn("🗑 Delete", del, "#8a1c1c"), btn("📄 Pages", pagesMenu), btn("💾 Save", save, "#0b5d2a"), btn("✕ Exit", exit)]);
    bar = h("div", { id: "fwrBar", style: "position:fixed;left:0;right:0;bottom:0;z-index:99999;background:#001629;border-top:1px solid #173a57;padding:6px 10px calc(8px + env(safe-area-inset-bottom,0px))" }, [rowA, rowB, fileIn]);
    toastEl = h("div", { className: "fwr-toast", style: "position:fixed;left:10px;right:10px;bottom:150px;z-index:99999;color:#fff;padding:10px;border-radius:8px;font-family:sans-serif;display:none" });
    document.body.appendChild(bar); document.body.appendChild(toastEl);
    document.body.style.paddingBottom = bar.offsetHeight + "px";
    document.addEventListener("click", onClick, true);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("pointermove", onMove, true);
    document.addEventListener("pointerup", onUp, true);
    say("Edit mode. Tap anything on the page to select it.");
  }

  // ---------- selecting ----------
  function select(el) {
    commitEdit();
    var prev = document.querySelector(".fwr-sel"); if (prev) prev.classList.remove("fwr-sel");
    sel = el; if (el) el.classList.add("fwr-sel");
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
    if (sel && !sel.classList.contains("fwr-item") && sel.parentElement && sel.parentElement !== wrap && wrap.contains(sel.parentElement)) select(sel.parentElement);
    else say("Nothing bigger to select.");
  }

  // ---------- text editing + formatting ----------
  function isItem() { return sel && sel.classList.contains("fwr-item"); }
  function commitEdit() {
    if (!sel || !sel.isContentEditable) return;
    sel.contentEditable = "false";
    if (isItem()) { var it = findItem(sel.getAttribute("data-id")); if (it) it.text = sel.innerText; }
    else { var p = F.pathOf(sel); if (p) { (site.mods[p] = site.mods[p] || {}).text = sel.textContent; } }
    dirty = true;
  }
  function editText() {
    if (!sel) { say("Tap some text first.", true); return; }
    if (isItem() && sel.querySelector("img")) { say("A picture has no text.", true); return; }
    if (!isItem() && sel.children.length) { say("This part has links or buttons inside. Tap ↑ Parent, or Delete it and add new text.", true); return; }
    sel.contentEditable = "true"; sel.focus(); say("Type now. Tap 💾 Save when finished.");
  }
  function fmt(prop, val) {
    if (!sel) { say("Tap some text first.", true); return; }
    if (isItem()) { var it = findItem(sel.getAttribute("data-id")); if (!it || it.type !== "text") return; it[prop] = val; F.styleEl(sel, it); F.fit(sel.closest(".wrap")); }
    else { var p = F.pathOf(sel); if (!p) return; var m = (site.mods[p] = site.mods[p] || {}); m[prop] = val; F.styleEl(sel, m); }
    dirty = true;
  }
  function resize(d) {
    if (!isItem()) { say("Tap a picture or text you added.", true); return; }
    var it = findItem(sel.getAttribute("data-id")); if (!it) return;
    it.w = Math.max(10, Math.min(100, it.w + d)); sel.style.width = it.w + "%"; F.fit(sel.closest(".wrap")); dirty = true;
  }

  // ---------- add / delete ----------
  function startY() { var w = wrapOf(curPage()); return Math.max(20, Math.round(-w.getBoundingClientRect().top + 90)); }
  function addAndSelect(it) { items(curPage()).push(it); dirty = true; F.render(); var d = itemDom(it.id); if (d) select(d); }
  function addText() {
    addAndSelect({ id: uid(), type: "text", x: 8, y: startY(), w: 70, text: "New text", color: "#ffffff", font: "Space Grotesk", size: "M", align: "left" });
    say("Added. Drag it to move. Tap ✎ Edit text to type.");
  }
  function del() {
    if (!sel) { say("Tap something on the page first.", true); return; }
    commitEdit();
    var p = curPage();
    if (isItem()) { var id = sel.getAttribute("data-id"); site.items[p] = items(p).filter(function (i) { return i.id !== id; }); }
    else { var path = F.pathOf(sel); if (!path) return; (site.mods[path] = site.mods[path] || {}).hide = true; sel.style.display = "none"; }
    sel = null; dirty = true; F.render(); say("Deleted. Tap 💾 Save to publish.");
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
        say("Picture added. Drag it, use − Smaller / + Bigger, then 💾 Save.");
      }).catch(function () { say("Upload failed. Try again.", true); });
    };
    img.onerror = function () { say("Could not read that picture.", true); };
    img.src = URL.createObjectURL(f);
  }

  // ---------- dragging ----------
  function onDown(e) {
    var d = e.target.closest && e.target.closest(".fwr-item");
    if (!d || d.isContentEditable || e.target.closest("#fwrBar")) return;
    var it = findItem(d.getAttribute("data-id")); if (!it) return;
    var wrap = d.closest(".wrap");
    drag = { d: d, it: it, x0: e.clientX, y0: e.clientY, ix: it.x, iy: it.y, w: wrap.getBoundingClientRect().width, wrap: wrap, moved: false };
    try { d.setPointerCapture(e.pointerId); } catch (err) {}
  }
  function onMove(e) {
    if (!drag) return;
    var dx = e.clientX - drag.x0, dy = e.clientY - drag.y0;
    if (Math.abs(dx) + Math.abs(dy) > 5) drag.moved = true;
    if (!drag.moved) return;
    drag.it.x = Math.max(0, Math.min(100 - Math.min(drag.it.w, 100), drag.ix + dx / drag.w * 100));
    drag.it.y = Math.max(0, drag.iy + dy);
    drag.d.style.left = drag.it.x + "%"; drag.d.style.top = drag.it.y + "px";
  }
  function onUp() { if (drag) { if (drag.moved) { dirty = true; F.fit(drag.wrap); } drag = null; } }

  // ---------- pages ----------
  function slug(name) {
    var base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 20) || "page";
    var id = base, n = 2, taken = function (x) { return ["admin", "home", "about", "faq", "signups", "standings", "calendar", "contact"].indexOf(x) !== -1 || site.pages.some(function (p) { return p.id === x; }); };
    while (taken(id) || id.length < 2) id = base + "-" + n++;
    return id;
  }
  function customPage() { var id = curPage(); return site.pages.filter(function (p) { return p.id === id; })[0]; }
  function pagesMenu() {
    var modal = h("div", { id: "fwrModal", style: "position:fixed;inset:0;background:rgba(0,0,0,.7);z-index:100000;display:flex;align-items:center;justify-content:center" });
    var box = h("div", { style: "background:#001629;border-radius:12px;padding:16px;width:min(92vw,360px);display:flex;flex-direction:column;gap:8px" });
    function item(label, fn, c) { box.appendChild(btn(label, function () { modal.remove(); fn(); }, c)); }
    item("New page", function () {
      var name = prompt("Name of the new page (it will appear in the menu):"); if (!name || !name.trim()) return;
      name = name.trim().slice(0, 40); var id = slug(name);
      site.pages.push({ id: id, title: name });
      site.items[id] = [{ id: uid(), type: "text", x: 6, y: 24, w: 88, text: name, color: "#ffffff", font: "Bebas Neue", size: "H", align: "left" }];
      dirty = true; F.render(); location.hash = "#" + id; say("New page created. Add text and pictures, then 💾 Save.");
    }, "#009cee");
    item("Rename this page", function () {
      var cp = customPage(); if (!cp) { say("Only pages you created can be renamed.", true); return; }
      var name = prompt("New name:", cp.title); if (!name || !name.trim()) return;
      cp.title = name.trim().slice(0, 40); dirty = true; F.render();
    });
    item("Delete this page", function () {
      var cp = customPage(); if (!cp) { say("Only pages you created can be deleted. You can delete things on them instead.", true); return; }
      if (!confirm('Delete the page "' + cp.title + '" and everything on it?')) return;
      site.pages = site.pages.filter(function (p) { return p.id !== cp.id; }); delete site.items[cp.id];
      F.setSite(site); dirty = true; sel = null; F.render(); location.hash = "#home";
    }, "#8a1c1c");
    item("Close", function () {});
    modal.appendChild(box); document.body.appendChild(modal);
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
