/* Go — Maps + Waze.  Concept developed by SanthoshP.
   No external libraries, no trackers, no analytics.
   Everything below runs only on this device. The only network calls are:
     - the two map <iframe>s (Google, Waze)
     - one place-name lookup to nominatim.openstreetmap.org when you tap GO   */
(function(){
  "use strict";

  // Refuse to run inside someone else's frame (clickjacking guard).
  try{
    if(window.top !== window.self){
      document.documentElement.textContent = "This app refuses to run inside another page.";
      try{ window.top.location = window.self.location; }catch(e){}
      return;
    }
  }catch(e){
    document.documentElement.textContent = "This app refuses to run inside another page.";
    return;
  }

  var SANDBOX = "allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox allow-forms";
  var STORE_KEY = "gomaps.v1";

  var S = {
    lat: 25.2048, lon: 55.2708,          // current / map centre
    dlat: null, dlon: null, dname: "",   // destination
    olat: null, olon: null,              // trip start
    zg: 12, zw: 16,
    layer: "h", key: "", link: false, vert: true, ratio: 0.5, hide: false,
    gmode: "free", wfollow: "me", autoWaze: false, autoGps: true, sandbox: true,
    gmin: 1, gmax: 21, wmin: 3, wmax: 17
  };
  var recents = [];

  var $ = function(id){ return document.getElementById(id); };
  var stack=$("stack"), mapG=$("mapG"), mapW=$("mapW"),
      paneG=$("paneG"), paneW=$("paneW"), divi=$("div"),
      zG=$("zG"), zW=$("zW"), vG=$("vG"), vW=$("vW"), zbG=$("zbG"), zbW=$("zbW");

  function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }
  function hasDest(){ return S.dlat!==null && S.dlon!==null; }
  function hasOrigin(){ return S.olat!==null && S.olon!==null; }

  /* ---------- persistence: hash first, then local store ---------- */
  function safeGet(){ try{ return localStorage.getItem(STORE_KEY); }catch(e){ return null; } }
  function safeSet(v){ try{ localStorage.setItem(STORE_KEY, v); }catch(e){} }
  function safeWipe(){ try{ localStorage.removeItem(STORE_KEY); }catch(e){} }

  function applyPairs(str){
    if(!str) return false;
    var seen=false;
    str.split("&").forEach(function(p){
      var i=p.indexOf("="); if(i<0) return;
      var k=p.slice(0,i), v;
      try{ v=decodeURIComponent(p.slice(i+1)); }catch(e){ v=p.slice(i+1); }
      seen=true;
      if(k==="ll"){ var c=v.split(","); if(c.length===2){ S.lat=+c[0]; S.lon=+c[1]; } }
      else if(k==="dd"){ var d=v.split(","); if(d.length===2){ S.dlat=+d[0]; S.dlon=+d[1]; } }
      else if(k==="dn") S.dname=v.slice(0,120);
      else if(k==="oo"){ var o=v.split(","); if(o.length===2){ S.olat=+o[0]; S.olon=+o[1]; } }
      else if(k==="zg") S.zg=+v; else if(k==="zw") S.zw=+v;
      else if(k==="ly") S.layer=/^[hkpm]$/.test(v)?v:"h";
      else if(k==="key") S.key=v.replace(/[^A-Za-z0-9._\-]/g,"").slice(0,80);
      else if(k==="lk") S.link=(v==="1"); else if(k==="vt") S.vert=(v==="1");
      else if(k==="rt") S.ratio=+v; else if(k==="hd") S.hide=(v==="1");
      else if(k==="gm") S.gmode=(v==="route"?"route":"free");
      else if(k==="wf") S.wfollow=(v==="dest"||v==="mid")?v:"me";
      else if(k==="aw") S.autoWaze=(v==="1"); else if(k==="ag") S.autoGps=(v==="1");
      else if(k==="sb") S.sandbox=(v!=="0");
      else if(k==="lim"){ var m=v.split(","); if(m.length===4){ S.gmin=+m[0];S.gmax=+m[1];S.wmin=+m[2];S.wmax=+m[3]; } }
    });
    // reject anything that arrived as NaN
    ["lat","lon","zg","zw","ratio","gmin","gmax","wmin","wmax"].forEach(function(k){
      if(typeof S[k]!=="number" || isNaN(S[k])) S[k]=0;
    });
    if(S.dlat!==null && isNaN(S.dlat)) { S.dlat=S.dlon=null; }
    if(S.olat!==null && isNaN(S.olat)) { S.olat=S.olon=null; }
    return seen;
  }

  function serialise(){
    return "ll=" + S.lat.toFixed(5) + "," + S.lon.toFixed(5) +
           "&zg=" + S.zg + "&zw=" + S.zw + "&ly=" + S.layer +
           "&gm=" + S.gmode + "&wf=" + S.wfollow +
           "&lk=" + (S.link?1:0) + "&vt=" + (S.vert?1:0) + "&rt=" + S.ratio.toFixed(2) +
           "&hd=" + (S.hide?1:0) + "&aw=" + (S.autoWaze?1:0) + "&ag=" + (S.autoGps?1:0) +
           "&sb=" + (S.sandbox?1:0) +
           "&lim=" + [S.gmin,S.gmax,S.wmin,S.wmax].join(",") +
           (hasDest() ? "&dd=" + S.dlat.toFixed(5) + "," + S.dlon.toFixed(5) : "") +
           (S.dname ? "&dn=" + encodeURIComponent(S.dname) : "") +
           (hasOrigin() ? "&oo=" + S.olat.toFixed(5) + "," + S.olon.toFixed(5) : "") +
           (S.key ? "&key=" + encodeURIComponent(S.key) : "");
  }
  function persist(){
    var h = serialise();
    try{ history.replaceState(null, "", "#" + h); }catch(e){}
    safeSet(h);
    return location.href.split("#")[0] + "#" + h;
  }

  /* ---------- map urls ---------- */
  function routeMode(){ return S.gmode==="route" && hasDest(); }

  function googleURL(){
    var o = hasOrigin() ? (S.olat + "," + S.olon) : (S.lat + "," + S.lon);
    var sat = (S.layer==="m"||S.layer==="p") ? "roadmap" : "satellite";
    if(routeMode()){
      var d = S.dlat + "," + S.dlon;
      if(S.key){
        return "https://www.google.com/maps/embed/v1/directions?key=" + encodeURIComponent(S.key) +
               "&origin=" + o + "&destination=" + d + "&mode=driving&maptype=" + sat;
      }
      return "https://maps.google.com/maps?saddr=" + o + "&daddr=" + d +
             "&dirflg=d&t=" + S.layer + "&ie=UTF8&output=embed";
    }
    var c = S.lat + "," + S.lon;
    if(S.key){
      return "https://www.google.com/maps/embed/v1/view?key=" + encodeURIComponent(S.key) +
             "&center=" + c + "&zoom=" + S.zg + "&maptype=" + sat;
    }
    return "https://maps.google.com/maps?q=" + c +
           "&t=" + S.layer + "&z=" + S.zg + "&ie=UTF8&iwloc=&output=embed";
  }

  // Waze's official embed can only centre + drop a pin. It cannot draw a route.
  function wazeCentre(){
    if(S.wfollow==="dest" && hasDest()) return [S.dlat, S.dlon];
    if(S.wfollow==="mid" && hasDest()){
      var a = hasOrigin() ? [S.olat,S.olon] : [S.lat,S.lon];
      return [(a[0]+S.dlat)/2, (a[1]+S.dlon)/2];
    }
    return [S.lat, S.lon];
  }
  function wazeURL(){
    var c = wazeCentre();
    return "https://embed.waze.com/iframe?zoom=" + S.zw +
           "&lat=" + c[0].toFixed(6) + "&lon=" + c[1].toFixed(6) + "&pin=1";
  }

  function setFrame(frame, url){
    var sb = S.sandbox ? SANDBOX : null;
    var changed = (frame.getAttribute("sandbox") || null) !== sb;
    if(changed){
      if(sb) frame.setAttribute("sandbox", sb); else frame.removeAttribute("sandbox");
    }
    if(changed || frame.getAttribute("src") !== url) frame.setAttribute("src", url);
  }

  /* ---------- render ---------- */
  var t1=null;
  var W_LABEL = { me:"ON ME", dest:"ON DESTINATION", mid:"MIDWAY" };
  function render(quick){
    clearTimeout(t1);
    var rm = routeMode();
    $("tagG").textContent = "GOOGLE · " + (rm ? "ROUTE" : "EARTH VIEW");
    $("tagW").textContent = "WAZE · " + W_LABEL[S.wfollow];
    zbG.textContent = rm ? "auto-fit" : ("z"+S.zg);
    zbW.textContent = "z"+S.zw;
    $("rowG").classList.toggle("off", rm);
    zG.min=S.gmin; zG.max=S.gmax; zW.min=S.wmin; zW.max=S.wmax;
    zG.value=S.zg; zW.value=S.zw; vG.textContent=S.zg; vW.textContent=S.zw;

    $("lockPill").classList.toggle("on", hasDest());
    $("wazeNote").classList.toggle("on", hasDest());
    var t=$("tripTxt");
    while(t.firstChild) t.removeChild(t.firstChild);
    if(hasDest()){
      t.appendChild(document.createTextNode("→ "));
      var b=document.createElement("b");
      b.textContent = S.dname || (S.dlat.toFixed(4)+","+S.dlon.toFixed(4));
      t.appendChild(b);
    } else {
      t.textContent = "Type a place and tap GO — both maps set themselves.";
    }

    persist();
    var go=function(){ setFrame(mapG, googleURL()); setFrame(mapW, wazeURL()); };
    if(quick) t1=setTimeout(go, 450); else go();
  }

  /* ---------- layout ---------- */
  function applyLayout(){
    stack.className = S.vert ? "v" : "h";
    var a = clamp(S.ratio, 0.12, 0.88);
    paneG.style.flex = a + " 1 0";
    paneW.style.flex = (1-a) + " 1 0";
    $("flipBtn").textContent = S.vert ? "⇅" : "⇄";
  }
  var dragId=null, lastTapT=0;
  function startDrag(e){
    dragId = (e.pointerId===undefined) ? 1 : e.pointerId;
    stack.classList.add("dragging"); $("shield").classList.add("on");
    document.body.style.userSelect="none";
    var now=Date.now();
    if(now-lastTapT < 320){ S.ratio=0.5; applyLayout(); persist(); }
    lastTapT=now;
  }
  function onDrag(e){
    if(dragId===null) return;
    var pt = e.touches ? e.touches[0] : e;
    var r = stack.getBoundingClientRect();
    S.ratio = S.vert ? (pt.clientY-r.top)/r.height : (pt.clientX-r.left)/r.width;
    S.ratio = clamp(S.ratio, 0.12, 0.88);
    applyLayout();
    if(e.type==="touchmove" && e.cancelable) e.preventDefault();
  }
  function endDrag(){
    if(dragId===null) return;
    dragId=null; stack.classList.remove("dragging"); $("shield").classList.remove("on");
    document.body.style.userSelect=""; persist();
  }
  if(window.PointerEvent){
    divi.addEventListener("pointerdown", startDrag);
    window.addEventListener("pointermove", onDrag, {passive:false});
    window.addEventListener("pointerup", endDrag);
    window.addEventListener("pointercancel", endDrag);
  } else {
    divi.addEventListener("touchstart", startDrag, {passive:true});
    divi.addEventListener("mousedown", startDrag);
    window.addEventListener("touchmove", onDrag, {passive:false});
    window.addEventListener("mousemove", onDrag);
    window.addEventListener("touchend", endDrag);
    window.addEventListener("mouseup", endDrag);
  }

  /* ---------- toast ---------- */
  var tt=null;
  function toast(msg){
    var el=$("toast"); el.textContent=msg; el.classList.add("show");
    clearTimeout(tt); tt=setTimeout(function(){ el.classList.remove("show"); }, 2600);
  }

  /* ---------- zoom ---------- */
  function setZoom(which, val, quick){
    val = Math.round(val);
    if(which==="g"){
      var d = val - S.zg;
      S.zg = clamp(val, S.gmin, S.gmax);
      if(S.link) S.zw = clamp(S.zw + d, S.wmin, S.wmax);
      if(routeMode()){ S.gmode="free"; toast("Google pane → free Earth view"); }
    } else {
      var d2 = val - S.zw;
      S.zw = clamp(val, S.wmin, S.wmax);
      if(S.link) S.zg = clamp(S.zg + d2, S.gmin, S.gmax);
    }
    render(quick);
  }
  zG.addEventListener("input", function(){ setZoom("g", +zG.value, true); });
  zW.addEventListener("input", function(){ setZoom("w", +zW.value, true); });
  Array.prototype.forEach.call(document.querySelectorAll(".step"), function(b){
    b.addEventListener("click", function(){
      var w=b.getAttribute("data-z"), d=+b.getAttribute("data-d");
      setZoom(w, (w==="g"?S.zg:S.zw)+d, false);
    });
  });
  $("lockBtn").addEventListener("click", function(){
    S.link=!S.link;
    this.textContent="🔗 Link "+(S.link?"ON":"OFF");
    this.classList.toggle("on", S.link);
    persist();
  });
  $("presetBtn").addEventListener("click", function(){
    S.zg=clamp(12,S.gmin,S.gmax); S.zw=clamp(16,S.wmin,S.wmax);
    S.gmode = hasDest() ? "route" : "free";
    render(false);
  });

  /* ---------- pane label toggles ---------- */
  $("tagG").addEventListener("click", function(){
    if(!hasDest()){ toast("Set a destination first"); return; }
    S.gmode = (S.gmode==="route") ? "free" : "route"; render(false);
  });
  $("tagW").addEventListener("click", function(){
    if(!hasDest()){ toast("Set a destination first"); return; }
    S.wfollow = S.wfollow==="me" ? "dest" : (S.wfollow==="dest" ? "mid" : "me");
    render(false);
  });
  $("lockPill").addEventListener("click", function(){
    S.gmode = "route"; render(false);
    toast("Both maps re-locked to " + (S.dname || "the destination"));
  });

  /* ---------- gps ---------- */
  var watchId=null;
  function startWatch(){
    if(!navigator.geolocation){ toast("No GPS in this browser"); return; }
    watchId = navigator.geolocation.watchPosition(function(p){
      var first = !$("gpsBtn").classList.contains("on");
      $("gpsBtn").classList.add("on");
      var nlat=p.coords.latitude, nlon=p.coords.longitude;
      var moved = Math.abs(nlat-S.lat)>0.0004 || Math.abs(nlon-S.lon)>0.0004;
      S.lat=nlat; S.lon=nlon;
      if(S.autoGps && !hasDest()){ S.olat=nlat; S.olon=nlon; }
      if(moved) render(true); else persist();
      if(first) toast("Following your GPS");
    }, function(){
      watchId=null; $("gpsBtn").classList.remove("on");
      toast("GPS unavailable — set 'Start from' in ☰");
    }, {enableHighAccuracy:true, maximumAge:5000, timeout:20000});
  }
  $("gpsBtn").addEventListener("click", function(){
    if(watchId!==null){
      navigator.geolocation.clearWatch(watchId); watchId=null;
      this.classList.remove("on"); toast("GPS follow off"); return;
    }
    toast("Getting your location…"); startWatch();
  });
  function getPositionOnce(){
    return new Promise(function(res){
      if(!navigator.geolocation) return res(null);
      navigator.geolocation.getCurrentPosition(
        function(p){ res([p.coords.latitude, p.coords.longitude]); },
        function(){ res(null); },
        {enableHighAccuracy:true, maximumAge:15000, timeout:8000});
    });
  }

  /* ---------- geocode (the only outbound request this app makes) ---------- */
  function geocode(q){
    var m=q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
    if(m){
      var la=+m[1], lo=+m[2];
      if(Math.abs(la)>90 || Math.abs(lo)>180) return Promise.resolve(null);
      return Promise.resolve({lat:la, lon:lo, name:la.toFixed(4)+","+lo.toFixed(4)});
    }
    var url="https://nominatim.openstreetmap.org/search?format=json&limit=1&q="+encodeURIComponent(q);
    return fetch(url, {headers:{"Accept":"application/json"}, referrerPolicy:"no-referrer", cache:"no-store"})
      .then(function(r){ return r.ok ? r.json() : null; })
      .then(function(j){
        if(!j || !j.length) return null;
        var la=parseFloat(j[0].lat), lo=parseFloat(j[0].lon);
        if(isNaN(la)||isNaN(lo)) return null;
        return {lat:la, lon:lo, name:String(j[0].display_name||q).split(",").slice(0,2).join(",").slice(0,80)};
      })
      .catch(function(){ return null; });
  }

  /* ---------- THE ONE GO ---------- */
  function pushRecent(name){
    if(!name) return;
    recents = [name].concat(recents.filter(function(x){ return x!==name; })).slice(0,8);
    var dl=$("recents");
    while(dl.firstChild) dl.removeChild(dl.firstChild);
    recents.forEach(function(n){
      var o=document.createElement("option"); o.value=n; dl.appendChild(o);
    });
  }
  var going=false;
  function doGo(){
    if(going) return;
    var q = $("dest").value.trim();
    if(!q){ $("dest").focus(); toast("Type where you want to go"); return; }
    going=true; $("goBtn").classList.add("busy"); $("goBtn").textContent="…";
    $("dest").blur();
    toast("Finding " + q + "…");

    Promise.all([ geocode(q), S.autoGps ? getPositionOnce() : Promise.resolve(null) ])
    .then(function(r){
      var d=r[0], me=r[1];
      going=false; $("goBtn").classList.remove("busy"); $("goBtn").textContent="GO";
      if(!d){ toast("Couldn't find that — try lat,lon"); return; }

      S.dlat=d.lat; S.dlon=d.lon; S.dname=d.name;
      pushRecent(d.name);

      if(me){ S.lat=me[0]; S.lon=me[1]; S.olat=me[0]; S.olon=me[1]; }
      else if(!hasOrigin()){ S.olat=S.lat; S.olon=S.lon; }

      S.gmode="route";                        // Google locks onto the route
      if(!me && S.wfollow==="me") S.wfollow="dest";  // no GPS → Waze locks onto the destination
      render(false);
      if(watchId===null && S.autoGps) startWatch();

      toast(me ? "Both maps locked → " + d.name : "Both maps locked (no GPS) → " + d.name);
      if(S.autoWaze) openWaze();
    });
  }
  $("goBtn").addEventListener("click", doGo);
  $("dest").addEventListener("keydown", function(e){ if(e.key==="Enter") doGo(); });

  /* ---------- outgoing links (always noopener) ---------- */
  function open(url){ window.open(url, "_blank", "noopener,noreferrer"); }
  function openWaze(){
    var c = hasDest() ? [S.dlat,S.dlon] : [S.lat,S.lon];
    open("https://www.waze.com/ul?ll=" + c[0] + "%2C" + c[1] + "&navigate=yes&zoom=17");
  }
  function openGoogleNav(){
    var c = hasDest() ? [S.dlat,S.dlon] : [S.lat,S.lon];
    var u = "https://www.google.com/maps/dir/?api=1&destination=" + c[0] + "," + c[1] + "&travelmode=driving";
    if(hasOrigin()) u += "&origin=" + S.olat + "," + S.olon;
    open(u);
  }
  $("navW").addEventListener("click", openWaze);
  $("navG").addEventListener("click", openGoogleNav);
  $("wazeRoute").addEventListener("click", function(){
    if(!hasDest()){ toast("Set a destination first"); return; }
    var u = "https://www.waze.com/live-map/directions?to=ll." + S.dlat + "%2C" + S.dlon;
    if(hasOrigin()) u += "&from=ll." + S.olat + "%2C" + S.olon;
    open(u);
  });
  $("earthBtn").addEventListener("click", function(){
    var c = hasDest() ? [S.dlat,S.dlon] : [S.lat,S.lon];
    open("https://earth.google.com/web/@" + c[0] + "," + c[1] + ",0a,3000d,35y,0h,60t,0r");
  });
  $("openG").addEventListener("click", function(){ open(googleURL()); });
  $("openW").addEventListener("click", function(){ open(wazeURL()); });

  /* ---------- sheet ---------- */
  function openSheet(){
    $("layer").value=S.layer; $("gmode").value=S.gmode; $("wfollow").value=S.wfollow;
    $("autoWaze").checked=S.autoWaze; $("autoGps").checked=S.autoGps; $("sandboxOn").checked=S.sandbox;
    $("fromIn").value = (hasOrigin() && !S.autoGps) ? (S.olat+","+S.olon) : "";
    $("keyIn").value=S.key; $("limIn").value=S.gmin+"-"+S.gmax+" / "+S.wmin+"-"+S.wmax;
    $("sheet").classList.add("open");
  }
  function closeSheet(){ $("sheet").classList.remove("open"); }
  $("menuBtn").addEventListener("click", openSheet);
  $("closeBtn").addEventListener("click", closeSheet);
  $("sheet").addEventListener("click", function(e){ if(e.target===this) closeSheet(); });

  $("applyBtn").addEventListener("click", function(){
    S.layer=$("layer").value; S.gmode=$("gmode").value; S.wfollow=$("wfollow").value;
    S.autoWaze=$("autoWaze").checked; S.autoGps=$("autoGps").checked; S.sandbox=$("sandboxOn").checked;
    S.key=$("keyIn").value.trim().replace(/[^A-Za-z0-9._\-]/g,"").slice(0,80);
    var f=$("fromIn").value.trim();
    if(f){
      var fm=f.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
      if(fm && Math.abs(+fm[1])<=90 && Math.abs(+fm[2])<=180){
        S.olat=+fm[1]; S.olon=+fm[2]; S.autoGps=false; $("autoGps").checked=false;
      } else toast("Start point must be lat,lon");
    }
    var lm=$("limIn").value.match(/(\d+)\s*-\s*(\d+)\D+(\d+)\s*-\s*(\d+)/);
    if(lm){
      S.gmin=clamp(+lm[1],1,21); S.gmax=clamp(+lm[2],S.gmin,21);
      S.wmin=clamp(+lm[3],3,17); S.wmax=clamp(+lm[4],S.wmin,17);
      S.zg=clamp(S.zg,S.gmin,S.gmax); S.zw=clamp(S.zw,S.wmin,S.wmax);
    }
    render(false); closeSheet(); toast("Applied");
  });
  $("clearBtn").addEventListener("click", function(){
    S.dlat=S.dlon=null; S.dname=""; S.gmode="free"; S.wfollow="me";
    $("dest").value=""; render(false); closeSheet(); toast("Trip cleared");
  });
  $("wipeBtn").addEventListener("click", function(){
    safeWipe();
    try{ history.replaceState(null, "", location.pathname); }catch(e){}
    closeSheet(); toast("Saved settings erased — reopen the app for a clean start");
  });
  $("saveBtn").addEventListener("click", function(){
    var url=persist();
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(url).then(function(){ toast("Setup link copied (it contains your coordinates)"); },
                                             function(){ toast("Link is in the address bar"); });
    } else toast("Link is in the address bar");
  });

  $("flipBtn").addEventListener("click", function(){ S.vert=!S.vert; applyLayout(); persist(); });
  $("zbToggle").addEventListener("click", function(){
    S.hide=!S.hide;
    $("zoombar").style.display = S.hide ? "none" : "";
    this.textContent = S.hide ? "▴" : "▾";
    persist();
  });

  /* ---------- boot ---------- */
  if(!applyPairs(location.hash.replace(/^#/,""))) applyPairs(safeGet());
  S.zg=clamp(S.zg||12,S.gmin,S.gmax); S.zw=clamp(S.zw||16,S.wmin,S.wmax);
  if(!S.lat && !S.lon){ S.lat=25.2048; S.lon=55.2708; }
  if(!hasDest() && S.gmode==="route") S.gmode="free";
  if(S.dname){ $("dest").value=S.dname; pushRecent(S.dname); }
  $("lockBtn").textContent="🔗 Link "+(S.link?"ON":"OFF");
  $("lockBtn").classList.toggle("on", S.link);
  if(S.hide){ $("zoombar").style.display="none"; $("zbToggle").textContent="▴"; }
  applyLayout();
  render(false);
  window.addEventListener("resize", applyLayout);

  if("serviceWorker" in navigator && /^https?:$/.test(location.protocol)){
    window.addEventListener("load", function(){
      try{ navigator.serviceWorker.register("sw.js").catch(function(){}); }catch(e){}
    });
  }
})();
