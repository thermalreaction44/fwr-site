(function () {
  "use strict";
  if(window.FWR_ADMIN)return;
  var site = {mods:{},items:{},pages:[],faq:[],races:[],dropdowns:[],extents:{},drawings:[],calendarContent:{}};
  var selected = null, copiedStyle = null, toolbar = null, status = null, currentTool = "select";
  var editing = false, drawingCanvas = null, drawingCtx = null, drawingActive = false, lastPoint = null;
  function $(s, root){ return (root||document).querySelector(s); }
  function api(url, method, body) {
    return fetch(url.replace("/api/","/api/router?path="),{method:method||"GET",credentials:"same-origin",cache:"no-store",headers:body?{"Content-Type":"application/json"}:{},body:body?JSON.stringify(body):undefined})
      .then(function(r){return r.json().catch(function(){return{};}).then(function(d){if(!r.ok)throw new Error(d.error||("Request failed ("+r.status+") at "+url));return d;});});
  }
  function msg(t, bad){ if(status){status.textContent=t;status.style.color=bad?"#ffb4b4":"#bfe8c8";} }
  function addStyle(){
    var st=document.createElement("style");
    st.textContent=`
      #fwr-admin-login{position:fixed;inset:0;z-index:100000;background:rgba(0,8,16,.94);display:grid;place-items:center;padding:20px;font-family:Arial,sans-serif}
      #fwr-admin-login .box{width:min(420px,100%);background:#071b2b;border:1px solid #31506a;border-radius:12px;padding:26px;color:#fff;box-shadow:0 20px 70px #0009}
      #fwr-admin-login h2{font-size:26px;margin:0 0 8px} #fwr-admin-login p{opacity:.8;margin:0 0 18px}
      #fwr-admin-login .password-wrap{display:flex;align-items:stretch;gap:0;margin:10px 0 14px;background:#fff;border-radius:6px;overflow:hidden}
      #fwr-admin-login .password-wrap input{display:block;flex:1;min-width:0;width:100%;margin:0;padding:13px;background:#fff;color:#111;border:0;border-radius:0;outline-offset:-2px}
      #fwr-admin-login .password-toggle{display:grid;place-items:center;min-width:48px;padding:0 12px!important;background:#fff!important;color:#173047!important;border-radius:0!important}
      #fwr-admin-login .password-toggle svg{width:21px;height:21px;display:block}
      #fwr-admin-login button,#fwr-admin-toolbar button,#fwr-admin-tools button{border:0;border-radius:6px;padding:10px 13px;font-weight:700;cursor:pointer;background:#e6b800;color:#081522}
      #fwr-admin-login button:disabled{opacity:.65;cursor:wait}
      #fwr-admin-login .err{color:#ffaaaa;min-height:22px}
      #fwr-admin-toolbar{position:fixed;z-index:99990;left:50%;bottom:calc(28px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);display:flex;align-items:center;gap:7px;max-width:calc(100vw - 18px);overflow-x:auto;padding:9px;background:rgba(2,18,31,.97);border:1px solid #426079;border-radius:11px;box-shadow:0 8px 30px #0008;font:13px Arial,sans-serif}
      #fwr-admin-toolbar button{white-space:nowrap} #fwr-admin-toolbar .publish{background:#21a65b;color:white}
      #fwr-admin-toolbar .muted{background:#29445a;color:white} #fwr-admin-toolbar .danger{background:#a83232;color:white}
      #fwr-admin-toolbar .status{color:#bfe8c8;white-space:nowrap;max-width:130px;overflow:hidden;text-overflow:ellipsis}
      #fwr-admin-tools{position:fixed;z-index:99989;left:50%;bottom:92px;transform:translateX(-50%);width:min(560px,calc(100vw - 20px));max-height:55vh;overflow:auto;background:#f7f9fb;color:#102435;border-radius:10px;padding:14px;box-shadow:0 12px 40px #0008;font:13px Arial,sans-serif;display:none}
      #fwr-admin-tools.open{display:block} #fwr-admin-tools label{display:inline-flex;flex-direction:column;gap:4px;margin:4px 7px 4px 0;font-weight:600}
      #fwr-admin-tools input,#fwr-admin-tools select,#fwr-admin-tools textarea{max-width:100%;padding:7px;background:white;color:#111;border:1px solid #bdc8d2;border-radius:4px}
      #fwr-admin-tools textarea{width:100%;min-height:72px} #fwr-admin-tools .row{display:flex;flex-wrap:wrap;align-items:end;gap:6px;margin:7px 0}
      #fwr-admin-tools h3{margin:0 0 8px;font-size:16px} #fwr-admin-tools .close{float:right;background:#dce4ea;color:#102435}
      body.fwr-editing .fwr-item{outline:1px dashed rgba(230,184,0,.5);cursor:move}
      body.fwr-editing [data-fwr-dropdown],body.fwr-editing details.card{outline:1px dashed rgba(230,184,0,.4)}
      .fwr-admin-selected{outline:2px solid #e6b800!important;outline-offset:3px}
      #fwr-admin-login .password-toggle svg{width:24px!important;height:24px!important;fill:none!important;stroke:#173047!important}
      #fwr-draw-layer{position:absolute;inset:0;width:100%;height:100%;z-index:5;touch-action:none;pointer-events:auto}
      @media(max-width:600px){#fwr-admin-toolbar{bottom:calc(18px + env(safe-area-inset-bottom,0px));gap:4px;padding:7px}#fwr-admin-toolbar button{padding:9px 10px;font-size:12px}#fwr-admin-tools{bottom:84px}}
    `;
    st.textContent+=`
      #fwr-admin-toolbar,#fwr-admin-tools{background:#000!important;color:#fff!important;border:1px solid #333!important;border-radius:14px}
      #fwr-admin-toolbar{flex-wrap:wrap;justify-content:center;width:max-content}
      #fwr-admin-toolbar button,#fwr-admin-tools button{background:#000!important;color:#fff!important;border:1px solid #444!important;border-radius:8px}
      #fwr-admin-toolbar button.publish{background:#fff!important;color:#000!important}
      #fwr-admin-toolbar .status{flex-basis:100%;max-width:100%;white-space:normal;text-align:center;color:#ddd}
      #fwr-admin-toolbar .status:empty{display:none}
      #fwr-admin-tools{bottom:120px}#fwr-admin-tools h4{margin:12px 0 6px;font-size:12px;color:#999}
      #fwr-admin-tools .grid{display:grid;grid-template-columns:1fr 1fr;gap:6px}
      .fwr-admin-selected{outline-color:#fff!important;touch-action:none;user-select:none}`;
    st.textContent+=`
      #fwr-admin-toolbar{flex-wrap:wrap;width:min(360px,calc(100vw - 16px));gap:6px;padding:8px}
      #fwr-admin-toolbar button{flex:1;padding:9px 2px;font-size:12px}
      #fwr-admin-tools{bottom:88px;width:min(360px,calc(100vw - 16px));max-height:34vh;padding:10px;box-sizing:border-box}
      #fwr-admin-tools h3{font-size:13px}#fwr-admin-tools textarea{min-height:44px;box-sizing:border-box}
      #fwr-admin-tools button{padding:8px 6px;font-size:12px}#fwr-admin-tools .close{padding:4px 8px}
      #fwr-admin-tools .grid{grid-template-columns:repeat(3,1fr);clear:both;padding-top:4px}
      #fwr-size-handle{position:absolute;left:0;right:0;bottom:0;z-index:20;padding:12px;background:#fff;color:#000;text-align:center;border-radius:8px;font:700 13px Arial;touch-action:none;cursor:ns-resize}`;
    document.head.appendChild(st);
  }
  function login(){
    if($("#fwr-admin-login"))return;
    var layer=document.createElement("div");layer.id="fwr-admin-login";
    layer.innerHTML='<div class="box"><h2>FWR Admin</h2><p>Sign in to edit the website.</p><form id="fwr-admin-login-form"><div class="password-wrap"><input id="fwr-admin-password" type="password" autocomplete="current-password" placeholder="Admin password" required><button class="password-toggle" id="fwr-password-toggle" type="button" aria-label="Show password" title="Show password"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg></button></div><button id="fwr-admin-signin" type="submit">Sign in</button><div class="err" id="fwr-admin-login-error" role="alert" aria-live="polite"></div></form></div>';
    document.body.appendChild(layer);
    var password=$("#fwr-admin-password"), toggle=$("#fwr-password-toggle");
    toggle.addEventListener("click",function(){
      var showing=password.type==="text";
      password.type=showing?"password":"text";
      toggle.setAttribute("aria-label",showing?"Show password":"Hide password");
      toggle.title=showing?"Show password":"Hide password";
      toggle.innerHTML=showing
        ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>'
        : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.2A11 11 0 0 1 12 5c6.4 0 10 7 10 7s-3.6 7-10 7a10.8 10.8 0 0 1-4.1-.8"/></svg>';
    });
    $("#fwr-admin-login-form").addEventListener("submit",function(e){e.preventDefault();var b=$("#fwr-admin-signin");b.disabled=true;
      var error=$("#fwr-admin-login-error");error.textContent="Connecting…";
      api("/api/auth/login","POST",{password:password.value}).then(function(){layer.remove();window.FWR.adminLink(true);boot();}).catch(function(err){
        var message=err&&err.message?err.message:"Unknown login error.";
        if(message==="Failed to fetch"||message==="Load failed"||message.indexOf("NetworkError")!==-1){
          message="Cannot connect to /api/auth/login. This usually means the login API is not deployed at the same website root as index.html. Check the Vercel deployment and the api/auth/login.js file.";
        }
        error.textContent=message;b.disabled=false;
      });
    });
  }
    function makeToolbar(){
    toolbar=document.createElement("div");toolbar.id="fwr-admin-toolbar";
    toolbar.innerHTML='<button data-act="text">Add Text</button><button data-act="photo">Add Photo</button><button data-act="save" class="publish">Save</button><button data-act="more" class="muted">More</button><span class="status" id="fwr-admin-status"></span>';
    document.body.appendChild(toolbar);status=$("#fwr-admin-status");
    var tools=document.createElement("div");tools.id="fwr-admin-tools";tools.innerHTML='<button class="close" data-act="close">Close</button><h3 id="fwr-tools-title">Editing tools</h3><div id="fwr-tools-body"></div>';
    document.body.appendChild(tools);
    toolbar.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;var a=b.dataset.act;
      if(a==="text")addText(); if(a==="photo")choosePhoto(); if(a==="more")showMore(); if(a==="save")saveLive(); if(a==="publish")publish(); if(a==="logout")logout();
    });
    tools.addEventListener("click",function(e){var b=e.target.closest("button");if(!b)return;var a=b.dataset.act;if(a==="bigger"||a==="smaller"){var z=$("#fwr-size");z.value=Number(z.value)+(a==="bigger"?3:-3);applyExisting();}if(a==="new-page")newPage();if(a==="del-page")delPage();if(a==="draft")saveDraft();if(a==="exit")logout();if(a==="whole")whole();if(a==="page-size")pageSize();if(a==="size-done")sizeDone();if(a==="close"){var sh=$("#fwr-size-handle");if(sh)sh.remove();}if(a==="shorten")shorten();if(a==="restore")restore();if(a==="close"){selected=null;mark();}if(a==="close")tools.classList.remove("open");if(a==="apply")applyExisting();if(a==="copy")copyFont();if(a==="paste-font")pasteFont();if(a==="delete")deleteSelected();if(a==="add-dropdown")addDropdown();if(a==="extend")extendPage();if(a==="draw")toggleDraw();if(a==="clear-draw")clearDraw();if(a==="remove-draw"){site.drawings=(site.drawings||[]).filter(d=>d.page!==currentPage());render();msg("Drawings removed. Save, then publish.");}if(a==="calendar-content")addCalendarContent();});
    tools.addEventListener("change",function(e){if(e.target.matches("[data-prop]"))applyText();});
  }
  function showTools(title,html){$("#fwr-tools-title").textContent=title;$("#fwr-tools-body").innerHTML=html.replace(/Delete (text|photo|selected)/g,"Delete")+(selected&&selected.kind==="existing"&&title!=="Block selected"?'<div class="row"><button data-act="whole">Select Whole Block</button></div>':"");$("#fwr-admin-tools").classList.add("open");}
  function currentPage(){var id=(location.hash||"#home").slice(1);return document.getElementById("page-"+id)?id:"home";}
  function ensurePageItems(){site.items=site.items||{};site.items[currentPage()]=site.items[currentPage()]||[];}
  function addText(){
    ensurePageItems();var item={id:"t"+Date.now(),type:"text",text:"New text",x:4,y:viewY(),w:70,size:"L",color:"#ffffff",font:"Space Grotesk",align:"left",bold:false,italic:false,underline:false};
    site.items[currentPage()].push(item);render();selectItem(item.id);
    showTools("Add / format text",textEditor(item));
  }
  function textEditor(it){
    return `<div class="row"><label>Text<input id="fwr-text-value" value="${esc(it.text||"")}"></label><label>Font<select id="fwr-font"><option>Space Grotesk</option><option>Bebas Neue</option><option>Arial</option><option>Georgia</option><option>Verdana</option><option>Impact</option></select></label><label>Size<input id="fwr-size" type="number" min="8" max="160" value="${it.px||28}"></label><label>Colour<input id="fwr-color" type="color" value="${safeColor(it.color)}"></label></div><div class="row"><label>Align<select id="fwr-align"><option>left</option><option>center</option><option>right</option></select></label><label>Width %<input id="fwr-width" type="number" min="5" max="100" value="${it.w||70}"></label><label><input id="fwr-bold" type="checkbox" ${it.bold?"checked":""}> Bold</label><label><input id="fwr-italic" type="checkbox" ${it.italic?"checked":""}> Italic</label><label><input id="fwr-underline" type="checkbox" ${it.underline?"checked":""}> Underline</label></div><div class="row"><button data-act="smaller">A−</button><button data-act="bigger">A+</button><button data-act="apply">Apply formatting</button><button data-act="copy" class="muted">Copy Font</button><button data-act="paste-font" class="muted">Apply copied font</button><button data-act="delete" class="danger">Delete selected</button></div>`;
  }
  function esc(v){return String(v||"").replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  function safeColor(c){return /^#[0-9a-f]{6}$/i.test(c||"")?c:"#ffffff";}
  function selectItem(id){selected={kind:"item",id:id};document.querySelectorAll(".fwr-admin-selected").forEach(x=>x.classList.remove("fwr-admin-selected"));var el=$('.fwr-item[data-id="'+CSS.escape(id)+'"]');if(el)el.classList.add("fwr-admin-selected");var it=findItem(id);if(it)showTools("Edit text / photo",it.type==="text"?textEditor(it):'<div class="row"><label>Width %<input id="fwr-width" type="number" min="5" max="100" value="'+(it.w||60)+'"></label><button data-act="smaller">A−</button><button data-act="bigger">A+</button><button data-act="apply">Apply size</button><button data-act="delete" class="danger">Delete photo</button></div>');}
  function findItem(id){for(var p in (site.items||{})){var a=site.items[p]||[];for(var i=0;i<a.length;i++)if(a[i].id===id)return a[i];}return null;}
  function applyText(){
    if(!selected)return;var it=findItem(selected.id);if(!it)return;
    var text=$("#fwr-text-value");if(text)it.text=text.value;
    var font=$("#fwr-font");if(font)it.font=font.value;
    var size=$("#fwr-size");if(size)it.px=Math.max(8,Math.min(160,Number(size.value)||28));
    var color=$("#fwr-color");if(color)it.color=color.value;
    var align=$("#fwr-align");if(align)it.align=align.value;
    var width=$("#fwr-width");if(width)it.w=Math.max(5,Math.min(100,Number(width.value)||60));
    var bold=$("#fwr-bold");if(bold)it.bold=bold.checked;
    var italic=$("#fwr-italic");if(italic)it.italic=italic.checked;
    var under=$("#fwr-underline");if(under)it.underline=under.checked;
    render();selectItem(it.id);msg("Formatting updated. Save to keep it.");
  }
  function copyFont(){if(!selected)return;var it=selected.kind==="item"?findItem(selected.id):null;if(!it&&selected.kind==="existing"){var cs=getComputedStyle(selected.el);copiedStyle={font:cs.fontFamily.split(",")[0].replace(/["']/g,""),px:parseFloat(cs.fontSize),color:rgbToHex(cs.color),align:cs.textAlign,bold:parseInt(cs.fontWeight)>=600,italic:cs.fontStyle==="italic",underline:cs.textDecorationLine.indexOf("underline")>=0};msg("Existing text typography copied.");return;}if(!it)return;copiedStyle={font:it.font,px:it.px,size:it.size,color:it.color,align:it.align,bold:it.bold,italic:it.italic,underline:it.underline};msg("Font copied. Select another text item and choose Apply copied font.");}
  function rgbToHex(rgb){var m=String(rgb).match(/\d+/g);if(!m||m.length<3)return "#ffffff";return "#"+m.slice(0,3).map(x=>Number(x).toString(16).padStart(2,"0")).join("");}
  function pasteFont(){if(!copiedStyle||!selected){msg("Copy a font first.",true);return;}if(selected.kind==="item"){var it=findItem(selected.id);Object.assign(it,copiedStyle);render();selectItem(it.id);}else if(selected.kind==="existing"){var m=site.mods[selected.path]||{};Object.assign(m,copiedStyle);site.mods[selected.path]=m;selected.el.style.fontFamily='"'+m.font+'",sans-serif';selected.el.style.fontSize=m.px+"px";selected.el.style.color=m.color;selected.el.style.textAlign=m.align;selected.el.style.fontWeight=m.bold?"700":"400";selected.el.style.fontStyle=m.italic?"italic":"normal";selected.el.style.textDecoration=m.underline?"underline":"none";}msg("Copied typography applied. Save to keep it.");}
  function deleteSelected(){
    if(!selected)return;
    if(selected.kind==="item"){for(var p in site.items)site.items[p]=site.items[p].filter(x=>x.id!==selected.id);}
    if(selected.kind==="existing"&&selected.path){site.mods=site.mods||{};mod(selected.path,{hide:true});selected.el.style.display="none";}
    selected=null;render();msg("Selected item deleted/hidden. Save to keep it.");
  }
    function addExistingEditing(){
    document.body.classList.add("fwr-editing");
    document.addEventListener("click",function(e){
      if(!editing||e.target.closest("#fwr-admin-toolbar,#fwr-admin-tools,#fwr-admin-login,.drawer,.topbar"))return;
      var item=e.target.closest(".fwr-item");
      if(item){e.preventDefault();e.stopPropagation();selectItem(item.dataset.id);return;}
      var block=e.target.closest(".page [data-races],.page details,.page [data-calendar-slot]>*");
      if(block&&!ownText(e.target)){e.preventDefault();e.stopPropagation();pick(block);return;}
      var img=e.target.closest(".page img:not(.fwr-drawing)");
      if(img){var ip=window.FWR.pathOf(img);if(!ip)return;e.preventDefault();e.stopPropagation();selected={kind:"existing",path:ip,el:img};
        var w=(site.mods[ip]||{}).w||Math.min(100,Math.round(img.offsetWidth/img.parentElement.clientWidth*100));
        showTools("Resize photo",'<label>Size<input id="fwr-img-w" type="range" min="10" max="100" value="'+w+'"></label><button data-act="delete" class="danger">Delete photo</button>');
        $("#fwr-img-w").oninput=function(){site.mods[ip]=Object.assign({},site.mods[ip],{w:Number(this.value),hide:false});img.style.width=this.value+"%";img.style.height="auto";};return;}
      var target=ownText(e.target)?e.target:e.target.closest("h1,h2,h3,h4,p,summary,a,button,small,strong,li,label");
      if(!target||target.closest(".fwr-item"))return;
      if(!target.closest(".page"))return;
      var path=block?inKey(block,target):window.FWR.pathOf(target);
      if(block&&block.tagName==="DETAILS")block.open=true;
      if(!path)return;
      e.preventDefault();e.stopPropagation();
      selected={kind:"existing",path:path,el:target};
      document.querySelectorAll(".fwr-admin-selected").forEach(x=>x.classList.remove("fwr-admin-selected"));
      target.classList.add("fwr-admin-selected");
      var value=(ownText(target)||target).textContent.trim();
      var style=getComputedStyle(target);
      var mod=Object.assign({},site.mods[path]);
      mod.text=value;
      mod.color=style.color;
      mod.font=style.fontFamily.split(",")[0].replace(/["']/g,"");
      mod.px=parseFloat(style.fontSize);
      mod.align=style.textAlign;
      mod.bold=parseInt(style.fontWeight)>=600;
      mod.italic=style.fontStyle==="italic";
      showTools("Edit existing website text",`<textarea id="fwr-existing-text">${esc(value)}</textarea><div class="row"><label>Font<select id="fwr-font"><option>Space Grotesk</option><option>Bebas Neue</option><option>Arial</option><option>Georgia</option><option>Verdana</option></select></label><label>Size<input id="fwr-size" type="number" value="${Math.round(parseFloat(style.fontSize))}"></label><label>Colour<input id="fwr-color" type="color" value="#ffffff"></label><label>Align<select id="fwr-align"><option>left</option><option>center</option><option>right</option></select></label><label><input id="fwr-bold" type="checkbox"> Bold</label><label><input id="fwr-italic" type="checkbox"> Italic</label><label><input id="fwr-underline" type="checkbox"> Underline</label></div><div class="row"><button data-act="smaller">A−</button><button data-act="bigger">A+</button><button data-act="apply">Apply</button><button data-act="copy" class="muted">Copy Font</button><button data-act="paste-font" class="muted">Apply copied font</button><button data-act="delete" class="danger">Delete text</button></div>`);
      $("#fwr-font").value=mod.font||"Space Grotesk";
      $("#fwr-align").value=mod.align||"left";
      $("#fwr-color").value=rgbToHex(style.color);
      $("#fwr-bold").checked=!!mod.bold;
      $("#fwr-italic").checked=!!mod.italic;
      $("#fwr-underline").checked=!!mod.underline;
    },true);

    document.addEventListener("pointerdown",function(e){
      var el=e.target.closest(".fwr-item");
      if(!editing||!el||!selected||selected.kind!=="item"||selected.id!==el.dataset.id)return;
      var it=findItem(selected.id);
      if(!it)return;
      var wrap=el.closest(".wrap"),r=wrap.getBoundingClientRect(),startX=e.clientX,startY=e.clientY;

      if(e.target.closest(".fwr-resize-handle")){
        e.preventDefault();e.stopPropagation();
        var original=it.w;
        function resize(ev){
          it.w=Math.max(5,Math.min(100,original+(ev.clientX-startX)/r.width*100));
          el.style.width=it.w+"%";
          el.style.left=Math.min(it.x,100-it.w)+"%";
        }
        function done(){
          window.removeEventListener("pointermove",resize);
          window.removeEventListener("pointerup",done);
          msg("Size changed. Save to keep it.");
        }
        window.addEventListener("pointermove",resize);
        window.addEventListener("pointerup",done);
        return;
      }

      var origX=it.x,origY=it.y;
      function move(ev){
        it.x=Math.max(0,Math.min(100-it.w,origX+(ev.clientX-startX)/r.width*100));
        it.y=Math.max(0,origY+ev.clientY-startY);
        el.style.left=it.x+"%";
        el.style.top=it.y+"px";
      }
      function up(){
        window.removeEventListener("pointermove",move);
        window.removeEventListener("pointerup",up);
        msg("Position changed. Save to keep it.");
      }
      window.addEventListener("pointermove",move);
      window.addEventListener("pointerup",up);
    });
  }

  function ownText(el){return [].filter.call(el.childNodes,c=>c.nodeType===3&&c.textContent.trim())[0];}
  function inKey(b,t){var i=[],n=t;while(n!==b){i.unshift([].indexOf.call(n.parentElement.children,n));n=n.parentElement;}return i.length?"@in:"+keyOf(b)+"|"+i.join("."):keyOf(b);}
  function pageSize(){
    var p=currentPage(),w=$("#page-"+p+" .wrap");selected=null;mark();
    site.sizes=site.sizes||{};if(site.sizes[p]===undefined)site.sizes[p]=(site.extents||{})[p]||0;
    if(site.extents)delete site.extents[p];window.FWR.blocks();
    var old=$("#fwr-size-handle");if(old)old.remove();
    var h=document.createElement("div");h.id="fwr-size-handle";h.textContent="⇕ Drag to set page end";w.style.position="relative";w.appendChild(h);h.scrollIntoView({block:"center"});
    h.onpointerdown=function(e){e.preventDefault();h.setPointerCapture(e.pointerId);var y=e.pageY,start=site.sizes[p];
      h.onpointermove=function(ev){if(ev.clientY>innerHeight-150)scrollBy(0,14);site.sizes[p]=Math.max(0,Math.min(12000,Math.round(start+ev.pageY-y)));window.FWR.sizes();};
      h.onpointerup=h.onpointercancel=function(){h.onpointermove=null;};};
    showTools("Page size",'<p>Drag the white bar down to lengthen, up to shorten.</p><button data-act="size-done">Done</button>');
  }
  function sizeDone(){var h=$("#fwr-size-handle");if(h)h.remove();$("#fwr-admin-tools").classList.remove("open");msg("Size set. Press Save.");}
  function keyOf(el){var d=el.dataset,s=el.parentElement;if(d.races)return"@races";if(d.faq)return"@faq:"+d.faq;if(d.fwrDropdown)return"@dd:"+d.fwrDropdown;if(s.dataset.calendarSlot)return"@cc:"+s.dataset.calendarSlot+":"+[].indexOf.call(s.children,el);return window.FWR.pathOf(el);}
  function mod(key,v){site.mods[key]=Object.assign({page:currentPage()},site.mods[key],v);}
  function mark(el){document.querySelectorAll(".fwr-admin-selected").forEach(x=>x.classList.remove("fwr-admin-selected"));if(el)el.classList.add("fwr-admin-selected");}
  function pick(el){var k=keyOf(el);if(!k)return;selected={kind:"existing",path:k,el:el};mark(el);if(el.tagName==="DETAILS")el.open=true;showTools("Block selected",'<p>Drag it up or down to move it.</p><button data-act="delete">Delete</button>');}
  function whole(){var el=selected&&selected.el;if(!el)return;while(el.parentElement&&!el.parentElement.classList.contains("wrap"))el=el.parentElement;if(el.parentElement)pick(el);}
  function shorten(){var p=currentPage(),n=(site.extents||{})[p]||0;if(!n){msg("No added space on this page.",true);return;}site.extents[p]=Math.max(0,n-500);render();msg("Page shortened. Press Save.");}
  function restore(){Object.keys(site.mods).forEach(function(k){if(k.indexOf(currentPage()+"/")===0||site.mods[k].page===currentPage())if(site.mods[k].hide){site.mods[k].hide=false;var el=k.charAt(0)!=="@"&&window.FWR.elOf(k);if(el)el.style.display="";}});render();msg("Restored. Press Save.");}
  function enableDrag(){document.addEventListener("pointerdown",function(e){
    if(!editing||!selected||selected.kind!=="existing"||!selected.el.contains(e.target))return;
    var el=selected.el,p=el.parentElement,y=e.clientY;
    function move(ev){if(Math.abs(ev.clientY-y)<10)return;
      var list=[].filter.call(p.children,c=>c!==el&&c.offsetHeight&&!c.matches(".fwr-canvas,.fwr-extension,canvas")).sort((a,b)=>a.getBoundingClientRect().top-b.getBoundingClientRect().top);
      var i=list.filter(c=>{var r=c.getBoundingClientRect();return ev.clientY>r.top+r.height/2;}).length;list.splice(i,0,el);
      list.forEach((c,n)=>{var k=keyOf(c);if(k)mod(k,{order:n});});window.FWR.blocks();msg("Moved. Press Save.");}
    function up(){removeEventListener("pointermove",move);removeEventListener("pointerup",up);removeEventListener("pointercancel",up);}
    addEventListener("pointermove",move);addEventListener("pointerup",up);addEventListener("pointercancel",up);});}

  function applyExisting(){
    if(!selected)return;
    if(selected.kind==="existing"){
      var m=site.mods[selected.path]||{};
      m.text=$("#fwr-existing-text").value;
      m.font=$("#fwr-font").value;
      m.px=Number($("#fwr-size").value)||18;
      m.color=$("#fwr-color").value;
      m.align=$("#fwr-align").value;
      m.bold=$("#fwr-bold").checked;
      m.italic=$("#fwr-italic").checked;
      m.underline=$("#fwr-underline").checked;
      m.hide=false;m.page=currentPage();
      site.mods[selected.path]=m;
      var el=selected.el;
      if(el){
        window.FWR.setText(el,m.text);
        el.style.fontFamily='"'+m.font+'",sans-serif';
        el.style.fontSize=m.px+"px";
        el.style.color=m.color;
        el.style.textAlign=m.align;
        el.style.fontWeight=m.bold?"700":"400";
        el.style.fontStyle=m.italic?"italic":"normal";
        el.style.textDecoration=m.underline?"underline":"none";
      }
      msg("Existing text updated. Save to keep it.");
      return;
    }
    applyText();
  }

  function choosePhoto(){
    var inp=document.createElement("input");
    inp.type="file";
    inp.accept="image/png,image/jpeg,image/webp,image/gif";
    inp.onchange=function(){
      var file=inp.files[0];
      if(!file)return;
      if(file.size>2500000){msg("Choose an image under 2.5 MB.",true);return;}
      var reader=new FileReader();
      reader.onload=function(){
        msg("Uploading image…");
        api("/api/upload","POST",{name:file.name,type:file.type,data:reader.result})
          .then(function(d){
            ensurePageItems();
            var it={id:"i"+Date.now(),type:"img",img:d.id,alt:file.name,x:4,y:viewY(),w:70};
            site.items[currentPage()].push(it);
            render();
            selectItem(it.id);
            msg("Image uploaded. Save draft to include it.");
          }).catch(e=>msg(e.message,true));
      };
      reader.readAsDataURL(file);
    };
    inp.click();
  }

  function showMore(){selected=null;mark();showTools("More",'<div class="grid"><button data-act="new-page">Add Page</button><button data-act="del-page">Delete Page</button><button data-act="page-size">Page Size</button><button data-act="add-dropdown">Dropdown</button><button data-act="calendar-content">Calendar Text</button><button data-act="draw">Draw</button><button data-act="restore">Restore</button><button data-act="draft">Save Draft</button><button data-act="exit">Sign Out</button></div>');}

  function addDropdown(){
    var title=prompt("Dropdown heading:","What is Frontier World Racing?");
    if(title===null)return;
    var body=prompt("Dropdown description:","");
    if(body===null)return;
    site.dropdowns=site.dropdowns||[];
    site.dropdowns.push({id:"d"+Date.now(),page:currentPage(),title:title,body:body});
    render();
    msg("Dropdown added. Save to keep it.");
  }

  function viewY(){var w=$("#page-"+currentPage()+" .wrap");return Math.round(Math.max(20,120-w.getBoundingClientRect().top));}
  function extendPage(){var p=currentPage();site.extents=site.extents||{};site.extents[p]=Math.min(12000,(site.extents[p]||0)+500);render();window.scrollBy({top:500,behavior:"smooth"});msg("Page extended. Press Save.");}
  function newPage(){var t=prompt("Name of the new page:");if(!t||!t.trim())return;var id="p"+Date.now();site.pages.push({id:id,title:t.trim().slice(0,40)});render();location.hash=id;msg("Page created. Press Save.");}
  function delPage(){var p=currentPage();if(!site.pages.some(x=>x.id===p)){msg("Only pages you added can be deleted.",true);return;}if(!confirm("Delete this page?"))return;site.pages=site.pages.filter(x=>x.id!==p);delete site.items[p];location.hash="home";render();msg("Page deleted. Press Save.");}
  function saveLive(){msg("Saving…");api("/api/admin/draft","POST",{site:site}).then(()=>api("/api/admin/publish","POST",{})).then(()=>msg("Saved. Live in about 1 minute.")).catch(e=>msg(e.message,true));}
  function addCalendarContent(){
    if(currentPage()!=="calendar"){msg("Open the Calendars page first.",true);return;}
    var section=prompt("Insert into which calendar section? Enter 1, 2 or 3:","2");
    if(!["1","2","3"].includes(section))return;
    var title=prompt("Content heading:","");
    if(title===null)return;
    var body=prompt("Content text:","");
    if(body===null)return;
    site.calendarContent=site.calendarContent||{};
    site.calendarContent[section]=site.calendarContent[section]||[];
    site.calendarContent[section].push({id:"c"+Date.now(),title:title,text:body});
    render();
    msg("Content added to Calendar section "+section+". Save draft to keep it.");
  }

  function toggleDraw(){
    if(drawingCanvas){finishDraw();return;}
    var wrap=document.querySelector("#page-"+currentPage()+" .wrap");
    if(!wrap)return;
    wrap.style.position="relative";
    drawingCanvas=document.createElement("canvas");
    drawingCanvas.id="fwr-draw-layer";
    drawingCanvas.width=wrap.clientWidth;
    drawingCanvas.height=Math.max(wrap.scrollHeight,wrap.clientHeight);
    wrap.appendChild(drawingCanvas);
    drawingCtx=drawingCanvas.getContext("2d");
    drawingCtx.lineCap="round";
    drawingCtx.lineJoin="round";
    drawingCtx.strokeStyle="#ffcc00";
    drawingCtx.lineWidth=5;
    drawingCanvas.addEventListener("pointerdown",drawStart);
    drawingCanvas.addEventListener("pointermove",drawMove);
    drawingCanvas.addEventListener("pointerup",drawEnd);
    drawingCanvas.addEventListener("pointercancel",drawEnd);
    showTools("Draw on webpage",'<div class="row"><label>Pen colour<input id="fwr-pen-colour" type="color" value="#ffcc00"></label><label>Brush size<input id="fwr-pen-size" type="range" min="1" max="30" value="5"></label><label><input id="fwr-eraser" type="checkbox"> Eraser</label><button data-act="clear-draw" class="danger">Clear new drawing</button><button data-act="remove-draw" class="danger">Remove saved drawings on this page</button><button data-act="draw">Finish drawing</button></div>');
    $("#fwr-eraser").onchange=e=>drawingCtx.globalCompositeOperation=e.target.checked?"destination-out":"source-over";
    $("#fwr-pen-colour").oninput=e=>drawingCtx.strokeStyle=e.target.value;
    $("#fwr-pen-size").oninput=e=>drawingCtx.lineWidth=Number(e.target.value);
    msg("Draw mode active. Tap Finish drawing when done.");
  }

  function drawStart(e){
    drawingActive=true;
    drawingCanvas.setPointerCapture(e.pointerId);
    var r=drawingCanvas.getBoundingClientRect();
    lastPoint={x:e.clientX-r.left,y:e.clientY-r.top};
  }
  function drawMove(e){
    if(!drawingActive)return;
    var r=drawingCanvas.getBoundingClientRect();
    var p={x:e.clientX-r.left,y:e.clientY-r.top};
    drawingCtx.beginPath();
    drawingCtx.moveTo(lastPoint.x,lastPoint.y);
    drawingCtx.lineTo(p.x,p.y);
    drawingCtx.stroke();
    lastPoint=p;
  }
  function drawEnd(){drawingActive=false;lastPoint=null;}
  function clearDraw(){if(drawingCtx)drawingCtx.clearRect(0,0,drawingCanvas.width,drawingCanvas.height);}

  function finishDraw(){
    if(!drawingCanvas)return;
    var data=drawingCanvas.toDataURL("image/png");
    drawingCanvas.remove();
    drawingCanvas=null;
    var blobUrl=data;
    api("/api/upload","POST",{name:"fwr-drawing.png",type:"image/png",data:blobUrl})
      .then(function(d){
        site.drawings=site.drawings||[];
        site.drawings.push({page:currentPage(),url:d.id});
        render();
        msg("Drawing saved to the draft. Save and publish when ready.");
      }).catch(e=>msg(e.message,true));
  }

  function render(){if(window.FWR){window.FWR.setSite(site);window.FWR.render();}}

  function loadDraft(){
    return api("/api/admin/draft").then(function(d){
      if(d.site)site=d.site;
      site.mods=site.mods||{};
      site.items=site.items||{};
      site.pages=site.pages||[];
      site.faq=site.faq||[];
      site.races=site.races||[];
      site.dropdowns=site.dropdowns||[];
      site.extents=site.extents||{};
      site.drawings=site.drawings||[];
      site.calendarContent=site.calendarContent||{};
      render();
    });
  }

  function saveDraft(){
    msg("Saving draft…");
    api("/api/admin/draft","POST",{site:site})
      .then(()=>msg("Draft saved privately. Not published."))
      .catch(e=>msg(e.message,true));
  }

  function publish(){
    if(!confirm("Publish the last saved draft to the live website? Unsaved changes will not be included."))return;
    msg("Publishing…");
    api("/api/admin/publish","POST",{})
      .then(d=>msg(d.message||"Published."))
      .catch(e=>msg(e.message,true));
  }

  function logout(){
    api("/api/auth/logout","POST",{}).finally(function(){
      document.body.classList.remove("fwr-editing");
      if(toolbar)toolbar.remove();
      var t=$("#fwr-admin-tools");
      if(t)t.remove();
      try{localStorage.removeItem("fwrAdmin");}catch(e){}
      window.FWR.adminLink(false);
      editing=false;
      location.hash="#home";
      msg("Signed out.");
    });
  }

  function boot(){
    api("/api/auth/session").then(function(d){
      if(!d.authenticated){login();return;}
      if(editing)return;
      editing=true;
      try{localStorage.setItem("fwrAdmin","1");}catch(e){}
      window.FWR.adminLink(true);
      addStyle();
      makeToolbar();
      addExistingEditing();enableDrag();
      loadDraft().then(()=>msg("Authenticated · draft loaded")).catch(e=>msg(e.message,true));
    }).catch(function(){login();});
  }

  window.FWR_ADMIN={
    start:function(){
      api("/api/auth/session").then(function(d){
        if(d.authenticated)boot();
        else login();
      }).catch(login);
    }
  };
})();
