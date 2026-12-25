'use strict';
// Interface: rendering, input, menus, game clock
/* ================= state ================= */
let W = null, AI = null;
const me = () => W.nations[S.player];
const S = {
  sel:'CO', player:null, inspect:null, hover:null, hoverRegion:null, map:'country',
  tab:'decisions', mode:'title', speed:3, prevSpeed:3, date:new Date(START), hf:0, hi:0,
  faction:'None', focus:'None', dot:{x:.5,y:.5},
  done:new Set(), active:null, progress:0, techSel:'g1',
  units:[], selU:new Set(), preview:null, hoverTile:null, nextUid:1, armed:null, build:null, facT:new Set(), ports:new Set(), showUnits:true, showCities:true, fac:{mil:0,civ:0,sup:0,free:0}, decDone:new Set(),
  pp:20, mp:0, money:0, sstab:60, stab:40, access:new Set(), wars:new Set(), members:new Set(),
  queue:[], evOpen:false, target:null, over:false, panel:false
};
// The player's economy and relations live in the world engine; these keep the interface code reading them as S.*
function bindPlayer(){
  const own = (k, get, set) => Object.defineProperty(S, k, {configurable:true, enumerable:true, get, set:set || (() => {})});
  for (const k of ['pp','mp','money','sstab','fac']) own(k, () => me()[k], v => { me()[k] = v; });
  own('wars', () => me().wars); own('access', () => me().access);
  own('units', () => W.unitsOf(S.player)); own('facT', () => W.fact); own('occStab', () => me().occ);
  own('ports', () => new Set([...W.ports].filter(t => W.own[t] === S.player)));
  own('members', () => new Set(W.alliesOf(S.player)));
}
const clamp01 = v => Math.max(.06, Math.min(.94, v));
const clampP = v => Math.max(0, Math.min(100, v));
function nudge(dx,dy){ S.dot = {x:clamp01(S.dot.x+dx), y:clamp01(S.dot.y+dy)}; }
const myIdeo = () => ideoLabel(S.dot);

/* ================= images, province grid, rendering ================= */
const IMG = {}; let BORDER = null, BIO = null;
const STATES = GEOM.states;
const loadImg = src => new Promise((res,rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Could not load ' + src)); i.src = src; });
const stById = id => STATES.find(s => s.id === id);

const LAB = new Uint8Array(GW*GH);       // province id (index+1) per grid cell, 0 = sea
(() => { const bin = atob(GEOM.labels); let p = 0;
  for (let i = 0; i < bin.length; i += 3){ const v = bin.charCodeAt(i), n = bin.charCodeAt(i+1) | (bin.charCodeAt(i+2) << 8); LAB.fill(v, p, p+n); p += n; } })();

function buildBio(){      // one coloured cell per province cell, thin lines between provinces of one state
  BIO = document.createElement('canvas'); BIO.width = GW; BIO.height = GH;
  const cx = BIO.getContext('2d'), im = cx.createImageData(GW, GH), d = im.data;
  const rgb = BIOMES.map(b => [1,3,5].map(i => parseInt(b.col.slice(i, i+2), 16)));
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++){
    const i = y*GW + x, l = LAB[i]; if (!l) continue;
    const r = REG[l-1], c = rgb[r.b]; let k = 1;
    if (x+1 < GW){ const l2 = LAB[i+1]; if (l2 && l2 !== l && REG[l2-1].s === r.s) k = .7; }
    if (y+1 < GH){ const l2 = LAB[i+GW]; if (l2 && l2 !== l && REG[l2-1].s === r.s) k = .7; }
    d[i*4] = c[0]*k; d[i*4+1] = c[1]*k; d[i*4+2] = c[2]*k; d[i*4+3] = 255;
  }
  cx.putImageData(im, 0, 0);
}
const CAPPROV = {}; CITIES.forEach(c => { if (c.cap) CAPPROV[c.s] = c.p; });
let LINES = null; const PB = [];            // PB[i] = bounding box of province i in grid cells
function buildTiles(){
  for (let i = 0; i < REG.length; i++) PB[i] = {x0:1e9, y0:1e9, x1:-1, y1:-1};
  LINES = document.createElement('canvas'); LINES.width = GW; LINES.height = GH;
  const cx = LINES.getContext('2d'), im = cx.createImageData(GW, GH), d = im.data;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++){
    const i = y*GW + x, l = LAB[i]; if (!l) continue;
    const b = PB[l-1]; if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
    let line = false;
    if (x+1 < GW){ const l2 = LAB[i+1]; if (l2 && l2 !== l && REG[l2-1].s === REG[l-1].s) line = true; }
    if (y+1 < GH){ const l2 = LAB[i+GW]; if (l2 && l2 !== l && REG[l2-1].s === REG[l-1].s) line = true; }
    if (line) d[i*4+3] = 95;
  }
  cx.putImageData(im, 0, 0);
}
const ovCache = new Map();
function provOverlay(i, col){
  const key = i + col; let c = ovCache.get(key); if (c) return c;
  const b = PB[i], w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
  c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data, rgb = [1,3,5].map(k => parseInt(col.slice(k, k+2), 16));
  for (let yy = 0; yy < h; yy++) for (let xx = 0; xx < w; xx++)
    if (LAB[(b.y0+yy)*GW + b.x0 + xx] === i+1){ const o = (yy*w + xx)*4; d[o] = rgb[0]; d[o+1] = rgb[1]; d[o+2] = rgb[2]; d[o+3] = 255; }
  x.putImageData(im, 0, 0); ovCache.set(key, c); return c;
}
function drawProv(ctx, i, col, alpha){
  const b = PB[i]; ctx.save(); ctx.globalAlpha = alpha; ctx.imageSmoothingEnabled = false;
  ctx.drawImage(provOverlay(i, col), b.x0*GM, b.y0*GM, (b.x1-b.x0+1)*GM, (b.y1-b.y0+1)*GM); ctx.restore();
}
const baseCache = new Map(), tintCache = new Map();
function baseCanvas(id, base){
  const key = id + base; let c = baseCache.get(key); if (c) return c;
  const img = IMG[id]; c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0);
  if (base === 'biome'){   // biome colours clipped to the state's own shape, terrain shading kept
    const st = stById(id); x.globalCompositeOperation = 'source-atop'; x.imageSmoothingEnabled = false; x.globalAlpha = .9;
    x.drawImage(BIO, st.x/GM, st.y/GM, st.w/GM, st.h/GM, 0, 0, c.width, c.height);
  }
  baseCache.set(key, c); return c;
}
function tinted(id, layers, base = 'raw'){
  const b = baseCanvas(id, base); if (!layers.length) return b;
  const key = id + base + JSON.stringify(layers); let c = tintCache.get(key); if (c) return c;
  c = document.createElement('canvas'); c.width = b.width; c.height = b.height;
  const x = c.getContext('2d'); x.drawImage(b, 0, 0); x.globalCompositeOperation = 'source-atop';
  for (const [col,a] of layers){ x.globalAlpha = a; x.fillStyle = col; x.fillRect(0, 0, c.width, c.height); }
  tintCache.set(key, c); return c;
}
const fitView = (w,h,v) => { const s = Math.min(w/v[2], h/v[3]); return {s, ox:(w-v[2]*s)/2 - v[0]*s, oy:(h-v[3]*s)/2 - v[1]*s}; };
const NEUTRAL = ['#27374d', .36];

// style(id) -> {layers, glow, base}. The border PNG is drawn above every state image.
function drawMap(ctx, w, h, dpr, view, o){
  ctx.setTransform(1,0,0,1,0,0);
  ctx.fillStyle = '#1b2330'; ctx.fillRect(0, 0, w*dpr, h*dpr);
  ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
  ctx.setTransform(view.s*dpr, 0, 0, view.s*dpr, view.ox*dpr, view.oy*dpr);
  const glowIds = [];
  for (const st of STATES){
    const sty = o.style(st.id), cv = tinted(st.id, sty.layers, sty.base);
    ctx.drawImage(cv, st.x, st.y, st.w, st.h);
    if (sty.glow) glowIds.push([st, cv]);
  }
  for (const [st,cv] of glowIds){
    ctx.save(); ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 14*dpr; ctx.drawImage(cv, st.x, st.y, st.w, st.h); ctx.restore();
  }
  if (o.mid) o.mid(ctx);
  const b = GEOM.border;
  ctx.drawImage(BORDER, b.x, b.y, b.w, b.h);
  if (o.after){ ctx.setTransform(dpr,0,0,dpr,0,0); o.after(ctx, view); }
}

/* stage canvas */
const stage = $('#stage'), cv = $('#map'), cx2 = cv.getContext('2d');
let view = null, baseV = null, vbox = [0,0,CW,CH], zoom = 1, cssW = 0, cssH = 0, dprS = 1, raf = 0;
function applyMode(){ stage.classList.toggle('wide', Math.min(innerWidth - 32, (innerHeight - 24) * CW / CH) >= 1000); }
function layoutStage(){
  if (stage.hidden) return;
  const r = cv.getBoundingClientRect(); if (!r.width) return;
  dprS = Math.min(devicePixelRatio || 1, 2); cssW = r.width; cssH = r.height;
  cv.width = Math.round(cssW*dprS); cv.height = Math.round(cssH*dprS);
  fitStage(); view = {...baseV}; zoom = 1; setTouch();
  render();
}
let left = 0;                                               // screen px hidden behind the command panel
function fitStage(){
  const wide = stage.classList.contains('wide'), game = stage.dataset.mode === 'game';
  left = wide && game && S.panel ? cssW*.421 : 0;
  vbox = wide && !game ? [0,0,CW,CH] : [158,129,2352,2562];
  baseV = fitView(cssW - left, cssH, vbox); baseV.ox += left;
}
function togglePanel(open = !S.panel){
  S.panel = open; stage.classList.toggle('open', open);
  const b = $('#btnPanel'); b.textContent = open ? '<' : '>'; b.setAttribute('aria-expanded', String(open));
  if (!view) return;
  if (!stage.classList.contains('wide')){ $('#panel').scrollIntoView && open && $('#panel').scrollIntoView({behavior:'smooth', block:'nearest'}); return; }
  const mid = (cssW + left)/2, mx = (mid - view.ox)/view.s, my = (cssH/2 - view.oy)/view.s;      // keep the same spot centred
  fitStage(); view.s = baseV.s*zoom; view.ox = (cssW + left)/2 - mx*view.s; view.oy = cssH/2 - my*view.s;
  if (zoom <= 1.01) view = {...baseV};
  clampView(); render();
}
function clampView(){
  const ax = (o, lo, hi, from, len) => { const a = from - lo*view.s, b = from + len - hi*view.s; return (hi-lo)*view.s <= len ? (a+b)/2 : Math.min(a, Math.max(b, o)); };
  view.ox = ax(view.ox, vbox[0], vbox[0]+vbox[2], left, cssW - left); view.oy = ax(view.oy, vbox[1], vbox[1]+vbox[3], 0, cssH);
}
function setTouch(){ cv.style.touchAction = (stage.classList.contains('wide') || zoom > 1.01) ? 'none' : 'pan-y'; }
function zoomAt(f, mx, my){
  if (!baseV) return;
  const k = Math.max(1, Math.min(6, zoom*f)); f = k/zoom; if (f === 1) return;
  view.ox = mx - (mx - view.ox)*f; view.oy = my - (my - view.oy)*f; view.s = baseV.s*k; zoom = k; clampView(); setTouch(); render();
}
const zoomBtn = f => zoomAt(f, (cssW + left)/2, cssH/2);
function render(){ if (raf) return; raf = requestAnimationFrame(() => { raf = 0; drawStage(); }); }
function stageStyle(id){
  if (S.mode !== 'game') return {layers:[NEUTRAL], glow:false, base:'raw'};
  const r = R(id); let layers, base = 'raw';
  if (S.map === 'biome'){ base = 'biome'; layers = []; }
  else if (S.map === 'alliance'){ const c = W.claim[id], mine = S.faction !== 'None' && (c === S.player || S.members.has(c)); layers = [mine ? [FACTION_COL, .72] : W.alliesOf(c).length ? [R(c).cols[0], .6] : NEUTRAL]; }
  else if (S.map === 'ideology') layers = [[IDEO_COL[W.claim[id] === S.player ? myIdeo() : R(W.claim[id]).ideo], .62]];
  else {
    const c = W.claim[id];                    // annexed land wears its new owner's colour, and is never tinted as an enemy of itself
    layers = [[R(c).cols[0], c === S.player ? .74 : .55]]; if (c !== S.player && S.wars.has(c)) layers.push(['#e03c31', .4]);
  }
  return {layers, glow:id === S.inspect, base};
}
const unitAt = u => W.tileOfUnit(u);                         // tile a unit counts as being in
const ownerOf = tl => W ? W.own[tl] : REG[tl].s;
const occStabOf = st => S.occStab[st] ?? null;
function noteInspect(id){            // route a newly inspected state to the right panel: home button, its own persistent card, or a one-off scout card
  if (!id) return;
  if (id === S.player) S.showHome = true;
  else if (id in S.occStab) S.openCards.add(id);
  else S.scout = id;
}
const unitsAt = t => S.showUnits ? S.units.filter(u => unitAt(u) === t) : [];
const selTiles = () => S.showUnits ? new Set(S.units.filter(u => S.selU.has(u.id)).map(unitAt)) : new Set();
function unitXY(u, v){
  const a = REG[u.tile]; let x = a.x, y = a.y;
  if (u.path.length && u.fight == null){ const b = REG[u.path[0]], p = Math.max(0, Math.min(1, (S.hf - u.t0)/(u.stepT || W.stepCost(u, u.path[0])))); x += (b.x - a.x)*p; y += (b.y - a.y)*p; }
  return [v.ox + x*v.s, v.oy + y*v.s];
}
function drawStage(){
  if (!view || stage.hidden) return;
  const game = S.mode === 'game';
  drawMap(cx2, cssW, cssH, dprS, view, {
    style:stageStyle,
    mid:ctx => {
      if (!game) return;
      if (S.map !== 'biome'){ ctx.save(); ctx.imageSmoothingEnabled = true; ctx.drawImage(LINES, 0, 0, GW*GM, GH*GM); ctx.restore(); }
      overlays(ctx);
      for (let tl = 0; tl < REG.length; tl++){ const who = W.own[tl]; if (who !== W.claim[REG[tl].s] && S.map === 'country') drawProv(ctx, tl, R(who).cols[0], .72); }
      if (S.preview && S.showUnits) S.preview.path.forEach((p,k) => drawProv(ctx, p, S.preview.ok[k] ? '#5fe08a' : '#ff5a5a', .4));
      for (const t of selTiles()) drawProv(ctx, t, '#e8c34a', .34);
      if (S.hoverTile != null){ const ok = hoverOk(S.hoverTile); drawProv(ctx, S.hoverTile, ok === false ? '#ff5a5a' : ok ? '#8fe39a' : '#ffffff', ok == null ? .28 : .45); }
    },
    after:(ctx,v) => {
      if (!game) return;
      const font = (w, s) => `${w} ${s}px "Helvetica Neue",Arial,sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = font(700, 11); ctx.fillStyle = 'rgba(10,16,24,.34)';
      for (const st of STATES) ctx.fillText(st.id, v.ox + st.lx*v.s, v.oy + st.ly*v.s);
      // cities and capitals
      for (const c of (S.showCities ? CITIES : [])){
        const px = v.ox + c.x*v.s, py = v.oy + c.y*v.s, mine = c.s === S.player;
        if (c.cap){
          ctx.font = font(700, 15); ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(8,12,20,.9)'; ctx.strokeText('\u2605', px, py);
          ctx.fillStyle = mine ? '#e8c34a' : '#ffffff'; ctx.fillText('\u2605', px, py);
        } else {
          ctx.beginPath(); ctx.arc(px, py, 3, 0, 7); ctx.fillStyle = '#ffffff'; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = '#0a0e14'; ctx.stroke();
        }
        ctx.font = font(c.cap ? 700 : 400, 10); ctx.lineWidth = 2.6; ctx.strokeStyle = 'rgba(8,12,20,.85)'; ctx.fillStyle = '#ffffff';
        ctx.strokeText(c.n, px, py + 11); ctx.fillText(c.n, px, py + 11);
      }
      infraGlyphs(ctx, v, font);
      MK.length = 0;
      if (!S.showUnits) return;
      const groups = new Map();
      for (const u of W.units){
        const mine = u.o === S.player, moving = u.path.length > 0 && u.fight == null;
        const key = moving ? `m${u.o}:${u.tile}>${u.path[0]}@${u.t0}${mine ? u.type : ''}` : `i${u.o}:${u.tile}${mine ? u.type : ''}`;
        let g = groups.get(key); if (!g){ g = {us:[], mv:moving, type:u.type, o:u.o, mine, tile:u.tile}; groups.set(key, g); } g.us.push(u);
      }
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      // routes: the player's whole path in green; other armies only show the step they are taking
      for (const g of groups.values()) if (g.mv){
        const u0 = g.us[0], a = REG[u0.tile], [px, py] = unitXY(u0, v), ax = v.ox + a.x*v.s, ay = v.oy + a.y*v.s;
        if (g.mine){
          const sel = g.us.some(u => S.selU.has(u.id));
          ctx.beginPath(); ctx.moveTo(ax, ay); for (const tl of u0.path) ctx.lineTo(v.ox + REG[tl].x*v.s, v.oy + REG[tl].y*v.s);
          ctx.lineWidth = 11; ctx.strokeStyle = sel ? '#e8c34a' : 'rgba(0,0,0,.8)'; ctx.stroke();
          ctx.lineWidth = 8; ctx.strokeStyle = '#1b8a3c'; ctx.stroke();
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(px, py); ctx.lineWidth = 5; ctx.strokeStyle = '#b6ff1a'; ctx.stroke();
        } else {
          const b = REG[u0.path[0]];
          ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(v.ox + b.x*v.s, v.oy + b.y*v.s);
          ctx.lineWidth = 4; ctx.strokeStyle = S.wars.has(g.o) ? 'rgba(255,82,82,.9)' : 'rgba(255,255,255,.35)'; ctx.stroke();
        }
      }
      for (const [tl, f] of W.battles){
        const b = REG[tl], bx = v.ox + b.x*v.s, by = v.oy + b.y*v.s;
        for (const u of f.att){ const a = REG[u.tile]; if (u.tile === tl) continue; ctx.beginPath(); ctx.moveTo(v.ox + a.x*v.s, v.oy + a.y*v.s); ctx.lineTo(bx, by); ctx.lineWidth = 5; ctx.strokeStyle = '#ff3b30'; ctx.stroke(); }
        ctx.beginPath(); ctx.arc(bx, by + 14, 9, 0, 7); ctx.fillStyle = '#ff3b30'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(bx - 4, by + 10); ctx.lineTo(bx + 4, by + 18); ctx.moveTo(bx + 4, by + 10); ctx.lineTo(bx - 4, by + 18); ctx.stroke();
      }
      for (const u of W.units){                         // air strikes: a jet shuttles from its base to the target
        if (u.striking == null) continue;
        const [ax, ay] = unitXY(u, v), b = REG[u.striking], bx = v.ox + b.x*v.s, by = v.oy + b.y*v.s;
        const k = ((S.hf/3 + u.id*.37) % 1), jx = ax + (bx - ax)*k, jy = ay + (by - ay)*k, mine = u.o === S.player;
        ctx.setLineDash([6, 6]); ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineWidth = 2; ctx.strokeStyle = mine ? '#ffd24a' : 'rgba(255,90,80,.8)'; ctx.stroke(); ctx.setLineDash([]);
        ctx.save(); ctx.translate(jx, jy); ctx.rotate(Math.atan2(by - ay, bx - ax));
        ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(-7, -8); ctx.lineTo(-3, 0); ctx.lineTo(-7, 8); ctx.closePath();
        ctx.fillStyle = mine ? '#ffd24a' : R(u.o).cols[0]; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = '#000'; ctx.stroke(); ctx.restore();
        if (k > .75){ ctx.beginPath(); ctx.arc(bx, by, 4 + (k - .75)*36, 0, 7); ctx.fillStyle = `rgba(255,150,40,${(1 - k)*3})`; ctx.fill(); }
      }
      const slots = new Map();
      for (const g of groups.values()){ const [px, py] = unitXY(g.us[0], v), k = Math.round(px/10) + ',' + Math.round(py/10); if (!slots.has(k)) slots.set(k, []); slots.get(k).push({g, px, py}); }
      for (const arr of slots.values()){
        const sizes = arr.map(m => m.g.mine ? [50, 28] : [34, 18]), total = sizes.reduce((a, z) => a + z[0] + 3, -3);
        let left = arr.reduce((a, m) => a + m.px, 0)/arr.length - total/2;
        arr.forEach((m, i) => {
          const [mw, mh] = sizes[i], x = left + mw/2, y = m.py - (m.g.mine ? 20 : 16); left += mw + 3;
          if (m.g.mine) drawUnitMarker(ctx, x, y, mw, mh, m.g, font); else drawForeignMarker(ctx, x, y, mw, mh, m.g, font);
          MK.push({x:x - mw/2, y:y - mh/2, w:mw, h:mh, ids:m.g.us.map(u => u.id), o:m.g.o, tile:unitAt(m.g.us[0])});
        });
      }
    }
  });
}
const ownTiles = () => { const a = []; for (let i = 0; i < REG.length; i++) if (ownerOf(i) === S.player) a.push(i); return a; };
function hoverOk(tl){          // true/false in placement and build modes, null otherwise
  if (S.armed) return ownerOf(tl) === S.player;
  if (S.build === 'factory') return W.canFactory(S.player, tl);
  if (S.build === 'port') return W.canPort(S.player, tl);
  return null;
}
function overlays(ctx){        // state overlays for placement and the two build modes
  if (S.armed){ for (const i of ownTiles()) drawProv(ctx, i, '#8fe39a', .16); return; }
  if (!S.build) return;
  for (const i of ownTiles()){
    if (S.build === 'factory'){
      if (S.facT.has(i)) drawProv(ctx, i, '#9cf0a6', .85);                          // light green: factory built
      else if (CAPT.has(i) || MAJT.has(i)) drawProv(ctx, i, '#f5d84a', .85);        // yellow: capital + the 2 major cities
      else drawProv(ctx, i, '#ffffff', .07);
    } else {
      if (S.ports.has(i)) drawProv(ctx, i, '#9cf0a6', .85);
      else if (COAST.has(i)) drawProv(ctx, i, '#4cc9f0', .8);                       // valid coastal tile
      else drawProv(ctx, i, '#ffffff', .05);
    }
  }
}
const GLYPH = {};                                            // factory and port artwork, loaded at boot
function badge(ctx, x, y, kind){
  const s = 20;
  ctx.fillStyle = '#000'; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x - s/2, y - s/2, s, s, 5) : ctx.rect(x - s/2, y - s/2, s, s); ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.stroke();
  ctx.drawImage(GLYPH[kind], x - 7.5, y - 7.5, 15, 15);
}
function infraGlyphs(ctx, v, font){
  for (const i of S.facT) badge(ctx, v.ox + REG[i].x*v.s - 17, v.oy + REG[i].y*v.s + 3, 'factory');
  for (const i of W.ports){ const c = COAST.get(i); badge(ctx, v.ox + c.x*v.s, v.oy + c.y*v.s, 'port'); }
  if (S.build === 'port') for (const i of ownTiles()) if (COAST.has(i) && !S.ports.has(i)){
    const c = COAST.get(i); ctx.beginPath(); ctx.arc(v.ox + c.x*v.s, v.oy + c.y*v.s, 5, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = '#4cc9f0'; ctx.stroke();
  }
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
}
function hit(cxp, cyp){
  const x = Math.floor(cxp/GM), y = Math.floor(cyp/GM);
  if (x < 0 || y < 0 || x >= GW || y >= GH) return null;
  const l = LAB[y*GW + x]; return l ? {s:REG[l-1].s, r:l-1} : null;
}
function pick(e){
  const r = cv.getBoundingClientRect();
  return hit((e.clientX - r.left - view.ox)/view.s, (e.clientY - r.top - view.oy)/view.s);
}
const ptrs = new Map(); let drag = null, dragMoved = false, pinch0 = null;
const cvPos = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
cv.addEventListener('pointerdown', e => {
  if (S.mode !== 'game' || e.button > 0) return;
  ptrs.set(e.pointerId, cvPos(e));
  if (ptrs.size === 1){ drag = {id:e.pointerId, p:cvPos(e), moved:false}; dragMoved = false; }
  else if (ptrs.size === 2){ const [a, b] = [...ptrs.values()]; pinch0 = {d:Math.hypot(a[0]-b[0], a[1]-b[1]) || 1, k:zoom}; dragMoved = true; drag = null; }
});
cv.addEventListener('pointermove', e => {
  if (S.mode !== 'game' || !view) return;
  if (ptrs.has(e.pointerId)){
    const p = cvPos(e), old = ptrs.get(e.pointerId); ptrs.set(e.pointerId, p);
    if (ptrs.size === 2 && pinch0){
      const [a, b] = [...ptrs.values()], d = Math.hypot(a[0]-b[0], a[1]-b[1]) || 1;
      zoomAt(pinch0.k*d/pinch0.d/zoom, (a[0]+b[0])/2, (a[1]+b[1])/2); return;
    }
    if (drag && drag.id === e.pointerId){
      if (!drag.moved && Math.hypot(p[0]-drag.p[0], p[1]-drag.p[1]) > 6){ drag.moved = true; dragMoved = true; try { cv.setPointerCapture(e.pointerId); } catch (_) {} }
      if (drag.moved){ view.ox += p[0]-old[0]; view.oy += p[1]-old[1]; clampView(); cv.style.cursor = 'grabbing'; render(); return; }
    }
  }
  const h = pick(e), id = h ? h.s : null, rg = h ? h.r : null;
  if (rg !== S.hoverTile){ S.hover = id; S.hoverTile = rg; computePreview(e.shiftKey); updateTip(); refreshSInfo(); render(); }
  cv.style.cursor = (S.armed || S.build) ? 'crosshair' : h ? 'pointer' : 'default';
});
const endPtr = e => { ptrs.delete(e.pointerId); if (ptrs.size < 2) pinch0 = null; if (drag && drag.id === e.pointerId) drag = null; if (!ptrs.size) setTimeout(() => { dragMoved = false; }, 0); };
cv.addEventListener('pointerup', endPtr); cv.addEventListener('pointercancel', endPtr);
cv.addEventListener('pointerleave', () => { if (S.hoverTile != null){ S.hover = null; S.hoverTile = null; S.preview = null; updateTip(); refreshSInfo(); render(); } });
cv.addEventListener('click', e => { if (dragMoved){ dragMoved = false; return; } handleClick(e, false); });
cv.addEventListener('contextmenu', e => { e.preventDefault(); handleClick(e, true); });
cv.addEventListener('wheel', e => {
  if (S.mode !== 'game' || !view) return;
  if (!stage.classList.contains('wide') && !e.ctrlKey) return;      // stacked layout: let the page scroll unless pinching
  e.preventDefault(); const [x, y] = cvPos(e); zoomAt(Math.exp(-e.deltaY*(e.ctrlKey ? .01 : .0016)), x, y);
}, {passive:false});

/* ---- orders (rules live in the engine) ---- */
function computePreview(force){
  S.preview = null;
  if (!S.selU.size || S.hoverTile == null) return;
  const u = S.units.find(x => S.selU.has(x.id)); if (!u) return;
  const anchor = u.path.length && u.fight == null ? u.path[0] : u.tile; if (anchor === S.hoverTile) return;
  S.preview = W.planRoute(S.player, anchor, S.hoverTile, force) || {path:[], ok:[], none:true};
  if (!S.preview.none) S.preview.eta = Math.max(...S.units.filter(x => S.selU.has(x.id)).map(u => S.preview.path.reduce((h, tl) => h + W.stepCost(u, tl), 0)))/24;
}
function issueMove(dest, force){
  const us = S.units.filter(u => S.selU.has(u.id)); if (!us.length) return;
  const ord = {rolled:new Set()}; let days = 0, failed = 0, sent = 0, jets = 0;
  const risky = !W.route(S.player, us[0].tile, dest, true), target = W.hostilesAt(S.player, dest).length > 0;
  for (const u of us){
    if (u.type === 'air' && target){ if (W.orderStrike(u, dest)) jets++; else failed++; continue; }
    if (u.type === 'air') u.strike = null;
    if (!W.order(u, dest, {force, ord})){ failed++; continue; }
    if (u.path.length){ sent++; days = Math.max(days, W.etaDays(u)); }
  }
  if (failed && !sent && !jets) toast('No route to that tile.');
  else if (jets && !sent) toast(`Air strike ordered on ${REG[dest].n}.`);
  else if (sent){
    Sound.move(us.filter(u => u.path.length));
    const fighting = us.some(u => u.fight != null);
    toast(fighting ? `Attacking ${REG[dest].n}.` : `${sent} unit${sent > 1 ? 's' : ''} moving to ${REG[dest].n}, about ${fmtEta(days)}.` + (risky ? ' Crossing land without access risks war.' : ''));
  }
  if (jets && !sent) Sound.move(us.filter(u => u.type === 'air'));
  S.preview = null; renderContent(); render();
}
function handleClick(e, right){
  if (S.mode !== 'game' || !view || S.evOpen) return;
  const h = pick(e); closeModeMenu();
  if (right && (S.armed || S.build)){ cancelModes(); return; }
  if (!right && !S.armed && !S.build && S.showUnits){
    const r = cv.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
    const m = MK.find(k => mx >= k.x && mx <= k.x + k.w && my >= k.y && my <= k.y + k.h);
    if (m && m.o !== S.player){
      if (S.selU.size){ issueMove(m.tile, e.shiftKey); return; }
      S.target = m.o; S.inspect = REG[m.tile].s; noteInspect(S.inspect); updateTip(); refreshSInfo(); renderOpts(); renderContent(); render(); return;
    }
    if (m){
      const same = m.ids.length === S.selU.size && m.ids.every(id => S.selU.has(id)); S.selU = same ? new Set() : new Set(m.ids);
      const u = S.units.find(x => x.id === m.ids[0]); if (u){ S.inspect = REG[unitAt(u)].s; noteInspect(S.inspect); }
      computePreview(e.shiftKey); updateTip(); refreshSInfo(); renderOpts(); renderContent(); render(); return;
    }
  }
  if (!h) return;
  const t = h.r;
  if (!right && S.armed){ deployAt(t); return; }
  if (!right && S.build){ if (S.build === 'factory') buildFactory(t); else buildPort(t); return; }
  if (right){ if (S.selU.size) issueMove(t, e.shiftKey); return; }
  S.target = ownerOf(t);
  const here = unitsAt(t);
  if (here.length){
    const ids = here.map(u => u.id), same = ids.length === S.selU.size && ids.every(id => S.selU.has(id));
    S.selU = same ? new Set() : new Set(ids); S.inspect = h.s; noteInspect(S.inspect);
  } else if (S.selU.size){ issueMove(t, e.shiftKey); return; }
  else { S.inspect = h.s; noteInspect(S.inspect); }
  computePreview(e.shiftKey); updateTip(); refreshSInfo(); renderOpts(); renderContent(); render();
}
const fmtEta = d => d < .95 ? `${Math.max(1, Math.round(d*24))} hours` : `${Math.ceil(d - 1e-6)} day${Math.ceil(d - 1e-6) > 1 ? 's' : ''}`;
const iconSVG = id => `<svg class="ui" viewBox="0 0 ${UICON[id].w} ${UICON[id].h}" aria-hidden="true"><use href="#u-${id}"/></svg>`;
const UPATH = {}; for (const k in UICON) UPATH[k] = new Path2D(UICON[k].d);
document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true">' + Object.entries(UICON).map(([k, v]) => `<symbol id="u-${k}" viewBox="0 0 ${v.w} ${v.h}"><g transform="translate(0,${v.h}) scale(.1,-.1)"><path d="${v.d}"/></g></symbol>`).join('') + '</svg>');
const MK = [];                                              // clickable unit markers from the last frame (screen px)
function drawUnitMarker(ctx, x, y, W, H, g, font){
  const sel = g.us.some(u => S.selU.has(u.id)), n = g.us.reduce((a, u) => a + u.n, 0), ic = UICON[g.type];
  ctx.fillStyle = sel ? '#e8c34a' : '#000'; ctx.fillRect(x - W/2, y - H/2, W, H);
  ctx.lineWidth = 1.8; ctx.strokeStyle = sel ? '#000' : '#fff'; ctx.strokeRect(x - W/2 + .9, y - H/2 + .9, W - 1.8, H - 1.8);
  const aw = 28, ah = H - 8, sc = Math.min(aw/ic.w, ah/ic.h);
  ctx.save(); ctx.translate(x - W/2 + 4 + (aw - ic.w*sc)/2, y - H/2 + 4 + (ah - ic.h*sc)/2); ctx.scale(sc, sc); ctx.translate(0, ic.h); ctx.scale(.1, -.1);
  ctx.fillStyle = sel ? '#000' : '#fff'; ctx.fill(UPATH[g.type]); ctx.restore();
  ctx.fillStyle = sel ? '#000' : '#fff'; ctx.font = font(700, 13); ctx.textAlign = 'right'; ctx.textBaseline = 'middle'; ctx.fillText(String(n), x + W/2 - 5, y + 1); ctx.textAlign = 'center';
}
function drawForeignMarker(ctx, x, y, W_, H, g, font){
  const n = g.us.reduce((a, u) => a + u.n, 0), main = g.us.reduce((a, u) => u.n > a.n ? u : a), ic = UICON[main.type], war = S.wars.has(g.o);
  ctx.fillStyle = R(g.o).cols[0]; ctx.fillRect(x - W_/2, y - H/2, W_, H);
  ctx.lineWidth = war ? 2.2 : 1; ctx.strokeStyle = war ? '#ff3b30' : 'rgba(255,255,255,.7)'; ctx.strokeRect(x - W_/2, y - H/2, W_, H);
  const aw = 14, ah = H - 4, sc = Math.min(aw/ic.w, ah/ic.h);
  ctx.save(); ctx.translate(x - W_/2 + 2 + (aw - ic.w*sc)/2, y - H/2 + 2 + (ah - ic.h*sc)/2); ctx.scale(sc, sc); ctx.translate(0, ic.h); ctx.scale(.1, -.1);
  ctx.fillStyle = '#fff'; ctx.fill(UPATH[main.type]); ctx.restore();
  ctx.fillStyle = '#fff'; ctx.font = font(700, 11); ctx.textAlign = 'right'; ctx.fillText(String(n), x + W_/2 - 3, y + 1); ctx.textAlign = 'center';
}
function cancelModes(){ S.armed = null; S.build = null; renderContent(); renderAct(); updateTip(); refreshSInfo(); render(); }
function startPlace(id){
  const u = UT(id);
  if (S.mp < u.mp){ toast(`Not enough manpower. You need ${fmtMan(u.mp)}.`); return; }
  if (S.money < u.cost){ toast(`Not enough money. You need ${fmtMoney(u.cost)}.`); return; }
  S.armed = S.armed === id ? null : id; S.build = null; renderContent(); renderAct(); render();
}
function deployAt(tl){
  const id = S.armed, u = id && UT(id); if (!u) return;
  if (ownerOf(tl) !== S.player){ toast(`New units can only be placed on your own land (${NAME(S.player)}).`); return; }
  if (S.mp < u.mp || S.money < u.cost){ S.armed = null; renderContent(); renderAct(); toast('You can no longer afford that unit.'); return; }
  if (!W.recruit(S.player, id, tl)){ toast('You cannot place a unit on a tile with enemy troops.'); return; }
  S.armed = null; Sound.recruit(id);
  updateBar(); renderContent(); renderAct(); updateTip(); refreshSInfo(); render();
  toast(`${u.name} recruited in ${REG[tl].n}. Click it to select.`);
}
function selIdle(){ return S.units.filter(u => S.selU.has(u.id) && !u.path.length && u.fight == null); }
function joinGroups(){ const m = new Map(); for (const u of selIdle()){ const k = u.tile + ':' + u.type; if (!m.has(k)) m.set(k, []); m.get(k).push(u); } return [...m.values()].filter(g => g.length > 1); }
function joinSel(){
  const gs = joinGroups(); if (!gs.length) return;
  for (const g of gs){ const keep = g[0]; for (const o of g.slice(1)){ keep.org = (keep.org*keep.n + o.org*o.n)/(keep.n + o.n); keep.n += o.n; W.removeUnit(o); S.selU.delete(o.id); } }
  renderContent(); renderAct(); updateTip(); refreshSInfo(); render();
}
function divideSel(){
  if (!selIdle().some(u => u.n >= 2)) joinSel();                 // two separate same-type stacks: join them first, then split
  const us = selIdle().filter(u => u.n >= 2); if (!us.length){ toast('Divide needs a unit of strength 2 or more.'); return; }
  for (const u of us){ const half = Math.floor(u.n/2); u.n -= half; const nu = W.newUnit(S.player, u.type, u.tile, half); nu.org = u.org; S.selU.add(nu.id); }
  renderContent(); renderAct(); updateTip(); refreshSInfo(); render();
}
function renderAct(){
  const el = $('#actbar'); if (!el) return;
  let h = '';
  if (S.mode !== 'game') { el.hidden = true; return; }
  if (S.armed) h = `<span>Placing <b>${UT(S.armed).name}</b>: click a tile in ${NAME(S.player)}.</span><button class="btn" data-act="cancel">Cancel</button>`;
  else if (S.build) h = `<span>${S.build === 'factory' ? `Build factory (${fmtMoney(FACT_COST)}): click a free tile. Not on cities or capitals.` : `Build port (${fmtMoney(PORT_COST)}): click a coastal tile.`}</span><button class="btn" data-act="cancel">Done</button>`;
  else if (S.showUnits){
    const sel = selIdle(), joins = joinGroups(), can = sel.some(u => u.n >= 2);
    if (joins.length || can){
      const tot = sel.reduce((a, u) => a + u.n, 0);
      h = `<span><b>${sel.length}</b> selected \u00b7 strength ${tot}</span><button class="btn" data-act="join"${joins.length ? '' : ' aria-disabled="true"'}>Join</button><button class="btn" data-act="divide"${(can || joins.length) ? '' : ' aria-disabled="true"'} title="${(can || joins.length) ? 'Split in two' : 'Needs strength 2 or more'}">Divide</button>`;
    }
  }
  el.innerHTML = h; el.hidden = !h;
}
$('#actbar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b || b.getAttribute('aria-disabled') === 'true') return;
  ({cancel:cancelModes, join:joinSel, divide:divideSel})[b.dataset.act]();
});
/* ---- factories and ports ---- */
function buildFactory(tl){
  if (ownerOf(tl) !== S.player){ toast('Factories can only be built on your own land.'); return; }
  if (CITYT.has(tl)){ toast('Factories cannot be built on a tile with a capital or city.'); return; }
  if (S.facT.has(tl)){ toast('This tile already has a factory.'); return; }
  if (S.money < FACT_COST){ toast(`Not enough money. A factory costs ${fmtMoney(FACT_COST)}.`); return; }
  W.buildFactory(S.player, tl); Sound.build();
  updateBar(); renderContent(); renderAct(); updateTip(); refreshSInfo(); render(); toast(`Factory built in ${REG[tl].n}. Assign it in the Industry tab.`);
}
function buildPort(tl){
  if (ownerOf(tl) !== S.player){ toast('Ports can only be built on your own land.'); return; }
  if (!COAST.has(tl)){ toast('Ports need a coastal tile: the Pacific coast (California, Oregon, Washington) or the Texas Gulf coast.'); return; }
  if (S.ports.has(tl)){ toast('This tile already has a port.'); return; }
  if (S.money < PORT_COST){ toast(`Not enough money. A port costs ${fmtMoney(PORT_COST)}.`); return; }
  W.buildPort(S.player, tl); Sound.build();
  updateBar(); renderContent(); renderAct(); updateTip(); refreshSInfo(); render(); toast(`Port built in ${REG[tl].n}.`);
}
function startBuild(k){ S.build = S.build === k ? null : k; S.armed = null; renderContent(); renderAct(); render(); }
/* ================= flags & emblems ================= */
// real state flags live in assets/flags/Flag_of_<Name>.svg
const flagImg = id => `<img src="assets/flags/Flag_of_${R(id).name.replace(/ /g, '_')}.svg" alt="" draggable="false">`;
const flagOf = flagImg;
const silCache = {};
function silhouette(id){
  if (silCache[id]) return silCache[id];
  const img = IMG[id], c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
  return silCache[id] = c;
}
function paintEmblem(canvas, id){
  const w = canvas.width, h = canvas.height, x = canvas.getContext('2d'), s = silhouette(id);
  x.clearRect(0, 0, w, h);
  const k = Math.min(w*.76/s.width, h*.76/s.height);
  x.imageSmoothingQuality = 'high';
  x.drawImage(s, (w - s.width*k)/2, (h - s.height*k)/2, s.width*k, s.height*k);
}

/* ================= Choose State ================= */
const selEl = $('#select');
function buildSelect(){
  const mj = $('#majors'), mn = $('#minors'); mj.innerHTML = ''; mn.innerHTML = '';
  for (const r of ROSTER){
    const b = document.createElement('button'); b.dataset.id = r.id; b.title = r.name;
    if (r.major){
      b.className = 'card';
      b.innerHTML = `<div class="emb"><canvas width="208" height="224"></canvas></div><div class="fl">${flagImg(r.id)}<span class="nm">${r.name}</span></div>`;
      mj.appendChild(b); paintEmblem($('canvas', b), r.id);
    } else {
      b.className = 'tile'; b.innerHTML = `${flagImg(r.id)}<span>${r.id}</span>`; mn.appendChild(b);
    }
  }
}
selEl.addEventListener('click', e => { const t = e.target.closest('[data-id]'); if (t){ S.sel = t.dataset.id; paintSelect(); } });
selEl.addEventListener('dblclick', e => { if (e.target.closest('[data-id]')) startGame(); });
function paintSelect(){
  selEl.querySelectorAll('[data-id]').forEach(el => el.classList.toggle('on', el.dataset.id === S.sel));
  const r = R(S.sel);
  $('#info').innerHTML = `Selected State: ${r.name}<br>Ideology: ${r.ideo}<br>Faction: None<br>Military: ${fmtK(r.active)} (Active), ${fmtK(r.reserve)} (Reserve)<br>Regions: ${REGC[r.id]}<br>Factories: ${r.fac}`;
  $('#dtext').innerHTML = `<b>${r.name}</b><br>Capital: ${r.cap}<br>Borders: ${r.borders.map(NAME).join(', ')}<p>Placeholder briefing. The stats and ideology here are stand-ins until each state gets its own story.</p>`;
  const mini = $('#mini'), rc = mini.getBoundingClientRect(); if (!rc.width) return;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  mini.width = Math.round(rc.width*dpr); mini.height = Math.round(rc.height*dpr);
  drawMap(mini.getContext('2d'), rc.width, rc.height, dpr, fitView(rc.width, rc.height, [158,129,2352,2562]), {
    style:id => id === S.sel ? {layers:[[r.cols[0], .8]], glow:true, base:'raw'} : {layers:[NEUTRAL], glow:false, base:'raw'}
  });
}

/* ================= screens ================= */
function show(which){
  S.mode = which;
  $('#loading').hidden = true;
  selEl.hidden = which !== 'select';
  stage.hidden = which === 'select';
  if (!stage.hidden){ stage.dataset.mode = which; applyMode(); layoutStage(); }
  if (which === 'select') paintSelect();
  $('#blWrap').hidden = which !== 'game';
  paintTime();
  window.scrollTo(0, 0);
}
let toastT = 0;
function toast(msg){
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, 2600);
}
$('#btnPanel').onclick = () => togglePanel();
$('#btnNew').onclick = () => show('select');
$('#bBack').onclick = () => show('title');
$('#bMaps').onclick = () => toast('Only the Western America map is available right now.');
$('#bMore').onclick = () => toast('More states (the rest of the country) will come later.');
$('#bStart').onclick = startGame;
$('#btnMenu').onclick = () => { Sound.title(); S.queue = []; closeEvent(); show('title'); };

/* ================= game ================= */
function startGame(){
  const r = R(S.sel);
  W = createWorld(GEOM, {player:r.id}); W.populate(); AI = createAI(W); bindPlayer(); W.on(onWorld);
  Object.assign(S, {player:r.id, inspect:r.id, target:r.id, over:false, hover:null, hoverRegion:null, hoverTile:null, preview:null, map:'country', tab:'decisions', faction:'None', focus:'None',
    dot:{...IDEO[r.ideo]}, done:new Set(), active:null, progress:0, techSel:'g1', selU:new Set(), armed:null, build:null, showUnits:true, showCities:true, showHome:false, openCards:new Set(), scout:null, decDone:new Set(),
    stab:40, queue:[], evOpen:false, speed:3, prevSpeed:3, hf:0, hi:0, date:new Date(START)});
  me().pp = 20;
  Sound.newGame();
  togglePanel(false);
  show('game'); setTab('decisions'); refreshInfo(); updateBar(); updateTip(); refreshSInfo(); renderOpts(); setModeBtns(); setZoomBtns(); closeModeMenu(); renderAct();
  toast('Press Space or > for the command panel. P pauses.');
  pushEvent({title:'Western Chaos', flags:[r.id, r.id], text:`Federal authority has failed across the West. ${r.name} must hold what it can, and every other state has plans of its own. Watch the World tab for who is turning against you.`, fx:{}});
}
const income = () => W.income(S.player);
const rpRate = () => 2 + .4*S.fac.civ;

/* ---- info bar (top left) and clock (top right) ---- */
function buildBar(){
  $('#infobar').innerHTML =
    `<span class="fl" id="ibFlag" title="Your state"></span>
     <span class="it" title="Political power"><span class="ico">${ICON.temple}</span><b id="vPP">0</b></span>
     <span class="it" title="Manpower available to recruit"><span class="ico">${ICON.person}</span><b id="vMP">0</b></span>
     <span class="it" title="Treasury"><span class="ico">$</span><b id="vMoney">$0</b></span>
     <span class="it" title="Factories"><span class="ico">${ICON.factory}</span><b id="vFac">0</b></span>
     <span class="it" title="State stability"><span class="ico">${ICON.scales}</span><b id="vSS">0%</b></span>`;
  $('#stabIcon').innerHTML = ICON.fire;
  $('#pips').innerHTML = '<i></i><i></i><i></i><i></i><i></i><em id="pz" hidden></em>';
}
function updateBar(){
  if (!S.player) return;
  $('#ibFlag').innerHTML = flagOf(S.player);
  $('#vPP').textContent = Math.floor(S.pp);
  $('#vMP').textContent = fmtMan(S.mp);
  $('#vMoney').textContent = fmtMoney(S.money);
  $('#vFac').textContent = S.fac.mil + S.fac.civ + S.fac.sup + S.fac.free;
  $('#vSS').textContent = Math.round(S.sstab) + '%';
  $('#vStab').textContent = Math.round(S.stab) + '%';
}
const pad2 = n => String(n).padStart(2, '0');
function paintTime(){
  const d = S.date;
  $('#timeLbl').textContent = `${pad2(d.getUTCHours())}:00, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}, ${d.getUTCFullYear()}`;
  $$('#pips i').forEach((p, i) => p.classList.toggle('on', i < S.speed));
  const pz = $('#pz'); if (pz){ pz.hidden = !(S.speed === 0 || S.evOpen); pz.textContent = S.speed === 0 ? 'Paused' : 'Event'; }
}
function setSpeed(v){ S.speed = Math.max(0, Math.min(5, v)); if (S.speed > 0) S.prevSpeed = S.speed; paintTime(); }
$('#spdUp').onclick = () => setSpeed(S.speed + 1);
$('#spdDn').onclick = () => setSpeed(S.speed - 1);     // at speed 1, one more click pauses
document.addEventListener('keydown', e => {
  if (S.mode !== 'game' || S.evOpen) return;
  if (e.code === 'Space' || e.key === '>' || e.key === '.'){ e.preventDefault(); if (!e.repeat) togglePanel(); }
  else if (e.key === 'p' || e.key === 'P') setSpeed(S.speed ? 0 : S.prevSpeed);
  else if (e.key === '+' || e.key === '=') setSpeed(S.speed + 1);
  else if (e.key === '-') setSpeed(S.speed - 1);
  else if (e.key === 'Escape'){ S.selU = new Set(); S.armed = null; S.build = null; S.preview = null; renderContent(); renderAct(); updateTip(); refreshSInfo(); render(); }
});
document.addEventListener('keyup', e => { if (e.code === 'Space' && S.mode === 'game') e.preventDefault(); });

/* ---- live clock: S.hf is continuous game time in hours, so unit animation follows speed and pause ---- */
let lastT = performance.now();
function loop(now){
  const dt = Math.min(now - lastT, 250)/1000; lastT = now;
  if (S.mode === 'game'){
    if (S.speed > 0 && !S.evOpen){
      S.hf += Math.min(dt*HPS[S.speed], 48);
      let n = 0; while (S.hi < Math.floor(S.hf) && n < 72 && !S.evOpen){ S.hi++; hourTick(); n++; }
      if (S.evOpen) S.hf = S.hi;
      else W.march(S.hf);
      if (W.units.some(u => u.path.length || u.striking != null)) render();
    }
  }
  requestAnimationFrame(loop);
}
function hourTick(){
  S.date = new Date(START + S.hi*3600e3); paintTime();
  W.march(S.hi); W.hourTick();
  if (W.battles.size) render();
  if (S.date.getUTCHours() === 0) dayTick();
  else if (S.hi % 6 === 0){ updateBar(); render(); }
}
function dayTick(){
  if (S.active){
    const t = techById(S.active); S.progress += rpRate();
    if (S.progress >= t.cost){ S.done.add(t.id); S.active = null; S.progress = 0; S.focus = 'None'; toast('Research complete: ' + t.name); }
  }
  updateBar(); refreshInfo(); renderOpts(); renderContent(); refreshSInfo(); render();
}

/* ---- events ---- */
function applyFx(f = {}){
  if (f.stab) S.stab = clampP(S.stab + f.stab);
  if (f.sstab) S.sstab = clampP(S.sstab + f.sstab);
  if (f.pp) S.pp += f.pp;
  if (f.money) S.money = Math.max(0, S.money + f.money);
  if (f.mp) S.mp = Math.max(0, S.mp + f.mp);
  updateBar();
}
const sgn = n => (n > 0 ? '+' : '−') + Math.abs(n);
function fxText(f = {}){
  const p = [];
  if (f.stab) p.push(`American Stability ${sgn(f.stab)}%`);
  if (f.sstab) p.push(`State stability ${sgn(f.sstab)}%`);
  if (f.pp) p.push(`Political power ${sgn(f.pp)}`);
  if (f.money) p.push(`Treasury ${f.money > 0 ? '+' : '−'}${fmtMoney(Math.abs(f.money))}`);
  if (f.mp) p.push(`Manpower ${sgn(Math.round(f.mp/1000))}k`);
  return p.join(' · ');
}
function pushEvent(ev){ applyFx(ev.fx); S.queue.push(ev); if (!S.evOpen) nextEvent(); }
function nextEvent(){
  const ev = S.queue.shift();
  if (!ev){ closeEvent(); return; }
  S.evOpen = true; paintTime();
  $('#evA').innerHTML = flagOf(ev.flags[0]); $('#evB').innerHTML = flagOf(ev.flags[1]);
  $('#evTitle').textContent = ev.title; $('#evText').textContent = ev.text;
  const fx = fxText(ev.fx); $('#evFx').textContent = fx; $('#evFx').hidden = !fx;
  evCurrent = ev;
  $('#evOk').textContent = ev.yes ? ev.yes : 'Okay'; $('#evNo').textContent = ev.no || ''; $('#evNo').hidden = !ev.yes;
  $('#event').hidden = false; $('#evOk').focus({preventScroll:true});
}
function closeEvent(){ S.evOpen = false; $('#event').hidden = true; paintTime(); }
let evCurrent = null;
const answer = yes => () => {
  const ev = evCurrent; evCurrent = null;
  if (ev){ const fn = yes ? ev.onYes : ev.onNo; if (fn) fn(); }
  if (ev && ev.end){ S.queue = []; closeEvent(); Sound.title(); show('title'); return; }
  nextEvent(); afterWorld();
};
$('#evOk').onclick = answer(true); $('#evNo').onclick = answer(false);

/* ---- news from the world engine ---- */
const atWarWithMe = id => S.wars.has(id);
let dirty = 0;
function afterWorld(){                       // several things can happen in one hour; redraw once
  if (dirty) return;
  dirty = requestAnimationFrame(() => { dirty = 0; if (S.mode !== 'game') return; updateBar(); renderOpts(); renderLegend(); renderContent(); updateTip(); refreshSInfo(); render(); });
}
const LOCAL = [['Volunteer Drive', n => `Veterans across ${n} are volunteering for the state guard.`, {mp:8000}], ['Local Elections', n => `Local elections in ${n} passed without violence.`, {stab:2, sstab:3}],
  ['Wildfire Season', n => `Wildfires are burning across ${n}.`, {stab:-1, sstab:-3}], ['Guard Mutiny', n => `Guard units in ${n} refused an order and stood down.`, {stab:-2, sstab:-4}], ['Reform Bloc', n => `A reform bloc has formed in the ${n} assembly.`, {pp:10}]];
function incidentNews(d){
  const P = S.player, mine = d.a === P || d.b === P, other = d.a === P ? d.b : d.a;
  if (d.kind === 'local'){
    if (d.a !== P) return;
    const [title, text, fx] = LOCAL[d.flavour]; pushEvent({title, flags:[P, P], text:text(NAME(P)), fx}); return;
  }
  const what = {border:['Border Incident', `Armed groups from ${NAME(d.a)} crossed into ${NAME(d.b)}.`, {stab:-1, sstab:-2}],
    water:['Water Dispute', `${NAME(d.a)} and ${NAME(d.b)} are fighting over river rights.`, {stab:-1}],
    trade:['Trade Agreement', `${NAME(d.a)} and ${NAME(d.b)} signed a trade agreement.`, {stab:1}],
    convoy:['Supply Convoy', `${NAME(d.a)} sent a supply convoy to ${NAME(d.b)}.`, d.b === P ? {money:.25} : {}]}[d.kind];
  if (mine) pushEvent({title:what[0], flags:[d.a, d.b], text:`${what[1]} Peace level with ${NAME(other)}: ${Math.round(W.getPeace(P, other))}.`, fx:what[2]});
  else S.stab = clampP(S.stab + (what[2].stab || 0)*.5);
}
function onWorld(type, d){
  const P = S.player;
  if ((type === 'peace' || type === 'pact') && (d.a === P || d.b === P)) Sound.treaty();
  if (type === 'toast') toast(d.text);
  else if (type === 'incident') incidentNews(d);
  else if (type === 'war'){
    const mine = d.a === P || d.b === P;
    const why = d.cause === 'trespass' && d.b === P ? ` after our troops crossed its border without permission` : d.cause === 'call' ? ' to honour a defensive pact' : '';
    const close = mine || W.neighbours(P).some(n => n === d.a || n === d.b);       // distant wars don't stop the clock
    if (close) pushEvent({title:`The ${NAME(d.a)}-${NAME(d.b)} War`, flags:[d.a, d.b], text:`${NAME(d.a)} has declared war on ${NAME(d.b)}${why}.`, fx:mine ? {stab:-3, sstab:-2} : {stab:-1}});
    else { S.stab = clampP(S.stab - 1); toast(`${NAME(d.a)} has declared war on ${NAME(d.b)}.`); }
  }
  else if (type === 'justify'){
    if (d.b === P) pushEvent({title:'War Goal Warning', flags:[d.a, P], text:`${NAME(d.a)} is justifying a war goal against us. It will be ready in about ${d.days} days. Improve relations above 55 to make them drop it, or prepare the border.`, fx:{}});
    else toast(`${NAME(d.a)} is justifying a war goal against ${NAME(d.b)}.`);
  }
  else if (type === 'justified'){
    if (d.a === P) toast(`Our war goal against ${NAME(d.b)} is justified.`);
    else if (d.b === P) toast(`${NAME(d.a)} now has a war goal against us.`);
  }
  else if (type === 'peace') toast(`${NAME(d.a)} and ${NAME(d.b)} made peace. Occupied land was returned.`);
  else if (type === 'pact'){ if (d.a === P || d.b === P) pushEvent({title:'Defensive Pact', flags:[d.a, d.b], text:`${NAME(d.a)} and ${NAME(d.b)} will defend each other if attacked.`, fx:{}}); else toast(`${NAME(d.a)} and ${NAME(d.b)} signed a defensive pact.`); }
  else if (type === 'capture'){
    if (d.by === P){ if (d.first){ S.openCards.add(d.state); toast(`${REG[d.tile].n} is ours. ${NAME(d.state)}'s stability under occupation starts at ${OCC_START}%.`); } else toast(`${REG[d.tile].n} is now under our control.`); }
    else if (d.from === P) toast(`${NAME(d.by)} has taken ${REG[d.tile].n} from us.`);
  }
  else if (type === 'annex'){
    S.openCards.delete(d.state); if (S.scout === d.state) S.scout = null;
    pushEvent({title:`${NAME(d.state)} Annexed`, flags:[d.by, d.state], text:`${NAME(d.by)} has formally annexed ${NAME(d.state)}.`, fx:{stab:d.by === P ? 0 : -1}});
  }
  else if (type === 'capitulate'){
    if (d.loser === P){ S.over = true; Sound.outcome('defeat'); S.queue = []; pushEvent({title:`${NAME(P)} Has Fallen`, flags:[d.victor, P], text:`${NAME(d.victor)} has overrun ${NAME(P)}. The game is over.`, fx:{}, end:true}); }
    else {
      pushEvent({title:`${NAME(d.loser)} Surrenders`, flags:[d.victor, d.loser], text:`${NAME(d.loser)} has surrendered to ${NAME(d.victor)}.` + (d.victor === P ? ' Hold all of its land and raise stability to 50% to annex it.' : ''), fx:{}});
      if (W.alive().length === 1) Sound.outcome('victory');
      if (W.alive().length === 1) pushEvent({title:'The West Is Yours', flags:[P, P], text:`${NAME(P)} is the last government standing.`, fx:{}, end:true});
    }
  }
  else if (type === 'offer'){
    if (S.over) return;
    if (d.kind === 'peace') pushEvent({title:'Peace Offer', flags:[d.from, P], text:`${NAME(d.from)} offers to end the war. Each side returns the land it has occupied.`, fx:{}, yes:'Accept', no:'Refuse', onYes:() => W.makePeace(d.from, P)});
    else if (d.kind === 'pact') pushEvent({title:'Pact Proposal', flags:[d.from, P], text:`${NAME(d.from)} is worried about ${NAME(d.against)} and proposes a defensive pact.` + ([...W.nations[d.from].wars].length ? ` Signing puts us at war with ${[...W.nations[d.from].wars].map(NAME).join(' and ')}.` : ''), fx:{}, yes:'Sign', no:'Decline', onYes:() => W.formPact(d.from, P), onNo:() => W.addPeace(d.from, P, -4)});
    else pushEvent({title:'Call to Arms', flags:[d.from, d.against], text:`Our ally ${NAME(d.from)} has been attacked by ${NAME(d.against)}. Will we join the war?`, fx:{}, yes:'Join', no:'Refuse', onYes:() => W.declareWar(P, d.against, {cause:'call'}), onNo:() => { W.breakPact(P, d.from); W.addPeace(P, d.from, -20); }});
  }
  afterWorld();
}

/* ---- options against other states ---- */
function targetState(){                       // the living government behind whatever the player last clicked
  const t = S.target; return t && t !== S.player && W.nations[t].alive ? t : null;
}
function renderOpts(){
  const t = S.mode === 'game' ? targetState() : null;
  $('#optF').hidden = $('#optA').hidden = !t; if (!t) return;
  const row = (act, label, cost) => `<button class="orow" data-opt="${act}"${S.pp < cost ? ' aria-disabled="true"' : ''}><span>${label}</span><b class="${S.pp < cost ? 'lack' : ''}">${cost}</b><span class="ico" style="flex:none">${ICON.temple}</span></button>`;
  const done = label => `<button class="orow" disabled><span>${label}</span></button>`;
  const war = S.wars.has(t), ally = W.allied(S.player, t), truce = W.truceDays(S.player, t);
  let f = done(`${NAME(t)} \u00b7 peace level ${Math.round(W.getPeace(S.player, t))}`);
  if (war) f += row('peace', 'Offer Peace', COST_PEACE);
  else {
    f += row('improve', 'Improve Relations', COST_IMPROVE);
    f += S.access.has(t) || ally ? done('Military access granted') : row('access', 'Get Military Access', COST_ACCESS);
    f += ally ? done('Defensive pact in force') : row('invite', S.faction !== 'None' ? 'Invite to ' + S.faction : 'Propose Defensive Pact', COST_INVITE);
  }
  $('#optFRows').innerHTML = f;
  const goal = me().goals[t];
  let a = '';
  if (war) a = done('At war with ' + NAME(t));
  else if (ally) a = row('unpact', 'Break Pact', 0);
  else if (truce) a = done(`Truce for ${truce} more days`);
  else {
    a = goal ? done(goal.done ? 'War goal justified' : `Justifying: ${goal.ready - W.day} days left`) : row('goal', 'Justify War Goal', COST_JUSTIFY);
    a += row('war', goal && goal.done ? 'Declare War (justified)' : 'Declare War (unprovoked)', COST_WAR);
  }
  $('#optARows').innerHTML = a;
}
const improvedAt = new WeakMap();
$('#blWrap').addEventListener('click', e => {
  const b = e.target.closest('[data-opt]'); if (!b) return;
  const t = targetState(), act = b.dataset.opt; if (!t) return;
  const cost = {access:COST_ACCESS, invite:COST_INVITE, war:COST_WAR, goal:COST_JUSTIFY, improve:COST_IMPROVE, peace:COST_PEACE, unpact:0}[act];
  if (S.pp < cost){ toast(`Not enough political power. You need ${cost}.`); return; }
  if (act === 'access' || act === 'invite'){
    if (!AI.accepts(t, S.player, act === 'access' ? 'access' : 'pact')){ toast(`${NAME(t)} refused. Improve relations first (peace level ${Math.round(W.getPeace(S.player, t))}).`); return; }
    S.pp -= cost; if (act === 'access'){ W.grantAccess(t, S.player); toast(`${NAME(t)} granted you military access.`); } else W.formPact(S.player, t);
  } else if (act === 'improve'){
    const seen = improvedAt.get(W) || {}; if (W.day - (seen[t] ?? -99) < 10){ toast('Our envoys were just there. Try again in a few days.'); return; }
    seen[t] = W.day; improvedAt.set(W, seen); S.pp -= cost; W.addPeace(S.player, t, 12); toast(`Relations with ${NAME(t)} improved.`);
  } else if (act === 'peace'){
    S.pp -= cost;
    if (AI.accepts(t, S.player, 'peace')) W.makePeace(S.player, t);
    else toast(`${NAME(t)} rejected our peace offer.`);
  } else if (act === 'goal'){ W.startGoal(S.player, t); toast(`Justifying a war goal against ${NAME(t)}.`); }
  else if (act === 'war'){ S.pp -= cost; W.declareWar(S.player, t, {cause:me().goals[t]?.done ? 'goal' : 'none'}); }
  else if (act === 'unpact'){ W.breakPact(S.player, t); W.addPeace(S.player, t, -20); }
  afterWorld();
});

/* ---- hover / selection info ---- */
function updateTip(){
  const tip = $('#tip'), t = S.hoverTile;
  if (S.mode !== 'game'){ tip.hidden = true; return; }
  const id = t != null ? ownerOf(t) : S.inspect && W.claim[S.inspect]; if (!id){ tip.hidden = true; return; }
  const r = R(id); tip.hidden = false;
  const tags = (id === S.player ? ' \u00b7 your state' : '') + (S.wars.has(id) ? ' \u00b7 at war' : W.allied(S.player, id) ? ' \u00b7 ally' : S.access.has(id) ? ' \u00b7 military access' : '');
  if (t == null){ tip.innerHTML = `${r.name} <span>\u00b7 ${r.cap}${tags}</span><br><span>Divisions ${W.divisions(id)} \u00b7 Regions ${W.tilesOf(id).length} \u00b7 Factories ${W.factoryCount(id)}</span>`; return; }
  const rg = REG[t], b = BIOMES[rg.b], cs = CITIES.filter(c => c.p === t), here = unitsAt(t);
  let h = `${rg.n} <span>\u00b7 ${r.name}${tags}</span><br><span>${b.name} \u00b7 Attack \u00d7${b.atk} \u00b7 Defense \u00d7${b.def}</span>`;
  if (cs.length) h += `<br><span>${cs.map(c => c.n + (c.cap ? ' (capital)' : '')).join(', ')}</span>`;
  const inf = [S.facT.has(t) ? 'Factory' : '', S.ports.has(t) ? 'Port' : '', COAST.has(t) ? 'Coastal' : ''].filter(Boolean); if (inf.length) h += `<br><span>${inf.join(' \u00b7 ')}</span>`;
  if (here.length) h += `<br><span>${here.length} of your unit${here.length > 1 ? 's' : ''} here</span>`;
  const others = W.unitsAt(t).filter(u => u.o !== S.player);
  if (others.length) h += `<br><span>${[...new Set(others.map(u => u.o))].map(o => `${NAME(o)}: ${unitLine(sumUnits(others.filter(u => u.o === o)))}`).join(' \u00b7 ')}</span>`;
  const fight = W.battles.get(t); if (fight) h += `<br><span style="color:#ff7272">Battle: attack ${Math.round(W.attackPower(fight.att, t))} vs defence ${Math.round(W.defencePower(fight.def, t))}</span>`;
  if (S.preview){
    if (S.preview.none) h += '<br><span style="color:#ff7272">No route to this tile</span>';
    else {
      const need = [...new Set(S.preview.path.filter((p,k) => !S.preview.ok[k]).map(p => NAME(ownerOf(p))))];
      h += `<br><span>Route: ${S.preview.path.length} tile${S.preview.path.length > 1 ? 's' : ''}, ${fmtEta(S.preview.eta)}</span>` + (need.length ? `<span style="color:#ff7272"> \u00b7 no access in ${need.join(', ')}: 60% chance of war</span>` : '');
    }
  }
  tip.innerHTML = h;
}

/* ---- map modes ---- */
const MODE_NAMES = {country:'Country', alliance:'Alliance', ideology:'Ideology', biome:'Biome'};
function setModeBtns(){
  $('#mbtns').innerHTML =
    `<button class="ic" id="bMode" aria-label="Map mode" title="Map mode">${ICON.flag}</button>
     <button class="ic" id="bPerson" aria-label="Military units">${ICON.person}</button>
     <button class="ic" id="bStar" aria-label="Cities">${ICON.star}</button>`;
  $('#bMode').onclick = () => { const m = $('#modeMenu'); m.hidden = !m.hidden; $('#bMode').classList.toggle('on', !m.hidden); };
  $('#bPerson').onclick = () => {
    S.showUnits = !S.showUnits; if (!S.showUnits){ S.selU = new Set(); S.preview = null; }
    refreshToggles(); renderContent(); renderAct(); updateTip(); refreshSInfo(); render();
  };
  $('#bStar').onclick = () => { S.showCities = !S.showCities; refreshToggles(); render(); };
  refreshToggles();
}
function refreshToggles(){
  const set = (id, on, what) => { const b = $(id); if (!b) return; b.classList.toggle('off', !on); b.setAttribute('aria-pressed', String(on)); b.title = (on ? 'Hide ' : 'Show ') + what; };
  set('#bPerson', S.showUnits, 'military units'); set('#bStar', S.showCities, 'cities');
}
function setZoomBtns(){
  $('#zbtns').innerHTML = `<button class="ic" id="zIn" aria-label="Zoom in" title="Zoom in (mouse wheel or pinch also work)"><span class="g">+</span></button>
    <button class="ic" id="zOut" aria-label="Zoom out" title="Zoom out"><span class="g">&minus;</span></button>
    <button class="ic" id="zFit" aria-label="Reset view" title="Reset view">${ICON.flag.replace(/<svg[^>]*>.*<\/svg>/, '<svg viewBox="0 0 64 64"><path d="M8 8h18v6H14v12H8zm30 0h18v18h-6V14H38zM8 38h6v12h12v6H8zm42 0h6v18H38v-6h12z"/></svg>')}</button>`;
  $('#zIn').onclick = () => zoomBtn(1.5); $('#zOut').onclick = () => zoomBtn(1/1.5); $('#zFit').onclick = () => { if (baseV){ view = {...baseV}; zoom = 1; setTouch(); render(); } };
}
function closeModeMenu(){ $('#modeMenu').hidden = true; const b = $('#bMode'); if (b) b.classList.remove('on'); }
$('#modeMenu').addEventListener('click', e => {
  const b = e.target.closest('[data-mode]'); if (!b) return;
  S.map = b.dataset.mode; closeModeMenu(); renderLegend(); updateTip(); refreshSInfo(); render();
});
function renderLegend(){
  const L = $('#legend'); let h = '';
  $$('#modeMenu [data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === S.map));
  if (S.mode !== 'game' || S.map === 'country'){ L.hidden = true; return; }
  const row = (col, name, sub) => `<div class="lg"><i style="background:${col}"></i><div>${name}${sub ? `<small>${sub}</small>` : ''}</div></div>`;
  if (S.map === 'biome'){
    h = '<div class="sub">Biomes</div>' + BIOMES.map(b => row(b.col, b.name, `Attack ×${b.atk} · Defense ×${b.def}`)).join('');
  } else if (S.map === 'ideology'){
    const cnt = {}; ROSTER.filter(r => W.nations[r.id].alive).forEach(r => { const k = r.id === S.player ? myIdeo() : r.ideo; cnt[k] = (cnt[k] || 0) + 1; });
    h = '<div class="sub">Ideologies</div>' + Object.keys(IDEO).filter(k => cnt[k]).map(k => row(IDEO_COL[k], k, cnt[k] + (cnt[k] === 1 ? ' state' : ' states'))).join('');
  } else {
    const rows = [...W.pacts].map(k => `<div class="lg"><i style="background:${R(k.slice(0, 2)).cols[0]}"></i><div>${NAME(k.slice(0, 2))} + ${NAME(k.slice(2))}</div></div>`).join('');
    h = '<div class="sub">Defensive pacts</div>' + (rows || row('#4a5d78', 'No pacts yet', 'Propose one from the options menu.'));
  }
  L.innerHTML = h; L.hidden = false;
}

/* ---- tabs & panel content ---- */
function refreshInfo(){
  $('#vFaction').textContent = S.faction;
  $('#vIdeo').textContent = myIdeo();
  $('#vFocus').textContent = S.focus;
  $('#dot').style.left = S.dot.x*100 + '%'; $('#dot').style.top = S.dot.y*100 + '%';
  if (S.player) $('#pName').textContent = NAME(S.player);
  if (S.map === 'ideology' || S.map === 'alliance') renderLegend();
}
/* ---- state/nation info bodies: a shared renderer so the home button, a persistent per-state card and a one-off scout card all look the same ---- */
function stateTiles(id){ const a = []; for (let i = 0; i < REG.length; i++) if (REG[i].s === id) a.push(i); return a; }
function stateCities(id){ return CITIES.filter(c => c.s === id); }
const sumUnits = us => us.reduce((m, u) => { m[u.type] = (m[u.type] || 0) + u.n; return m; }, {});
const unitRows = ts => sumUnits(ts.flatMap(t => unitsAt(t)));
const unitLine = m => Object.keys(m).length ? Object.entries(m).map(([k, n]) => `${UT(k).ab} \u00d7${n}`).join(', ') : 'None';
function homeBody(){
  const id = S.player, r = R(id), tiles = ownTiles(), cities = CITIES.filter(c => ownerOf(c.p) === id);
  const fac = S.fac.mil + S.fac.civ + S.fac.sup + S.fac.free;
  let h = `<div class="shead">Your nation</div>`;
  h += `<div class="srow"><span>Capital</span><b>${r.cap}</b></div>`;
  h += `<div class="slist">Cities: ${cities.map(c => c.n).join(', ') || 'None'}</div>`;
  h += `<div class="srow"><span>Provinces owned</span><b>${tiles.length}</b></div>`;
  h += `<div class="srow"><span>Political power</span><b>${Math.floor(S.pp)}</b></div>`;
  h += `<div class="srow"><span>Manpower</span><b>${fmtMan(S.mp)}</b></div>`;
  h += `<div class="srow"><span>Treasury</span><b>${fmtMoney(S.money)}</b></div>`;
  h += `<div class="srow"><span>Factories \u00b7 Ports</span><b>${fac} \u00b7 ${S.ports.size}</b></div>`;
  h += `<div class="srow"><span>Divisions</span><b>${W.divisions(id)}</b></div>`;
  h += `<div class="srow"><span>At war with</span><b>${[...S.wars].map(NAME).join(', ') || 'Nobody'}</b></div>`;
  h += `<div class="srow"><span>Pacts</span><b>${W.alliesOf(id).map(NAME).join(', ') || 'None'}</b></div>`;
  h += `<div class="srow"><span>Stability</span><b>${Math.round(S.sstab)}%</b></div><div class="sbar"><i style="width:${S.sstab}%"></i></div>`;
  return h;
}
function stateBody(id){
  const r = R(id), mine = id === S.player, claim = W.claim[id], annexed = !mine && claim === S.player;
  const tiles = stateTiles(id), held = tiles.filter(i => ownerOf(i) === S.player);
  const full = mine || annexed || (tiles.length > 0 && held.length === tiles.length);
  const cities = stateCities(id), heldCities = cities.filter(c => ownerOf(c.p) === S.player);
  let h = '';
  if (full){
    const myFac = tiles.filter(t => S.facT.has(t)).length, myPort = tiles.filter(t => S.ports.has(t)).length;
    const inc = .01*heldCities.length + .02*myPort, stab = mine ? S.sstab : (annexed ? 100 : occStabOf(id));
    h += `<div class="shead">${mine ? 'Your nation' : annexed ? 'Annexed state' : 'Fully occupied'}</div>`;
    h += `<div class="srow"><span>Capital</span><b>${r.cap}</b></div>`;
    h += `<div class="slist">Cities: ${cities.map(c => c.n).join(', ') || 'None'}</div>`;
    h += `<div class="srow"><span>Units present</span><b>${unitLine(unitRows(tiles))}</b></div>`;
    h += `<div class="srow"><span>Stability</span><b>${Math.round(stab)}%</b></div><div class="sbar"><i style="width:${stab}%"></i></div>`;
    h += `<div class="srow"><span>Income to you</span><b>${fmtMoney(inc)}/day</b></div>`;
    h += `<div class="srow"><span>Factories \u00b7 Ports</span><b>${myFac} \u00b7 ${myPort}</b></div>`;
    if (!mine && !annexed && claim !== S.player){
      const okStab = stab >= ANNEX_STAB, okPP = S.pp >= COST_ANNEX, can = okStab && okPP;
      h += `<button class="btn ann" data-act="annex" data-id="${id}"${can ? '' : ' aria-disabled="true"'} title="${can ? '' : `Needs ${ANNEX_STAB}%+ stability and ${COST_ANNEX} political power`}">Annex State \u00b7 ${COST_ANNEX} political power</button>`;
    }
  } else if (held.length){
    const stab = occStabOf(id);
    h += `<div class="shead">Partly occupied</div>`;
    h += `<div class="srow"><span>Tiles held</span><b>${held.length} / ${tiles.length}</b></div>`;
    h += `<div class="slist">Your cities there: ${heldCities.length ? heldCities.map(c => c.n).join(', ') : 'None'}</div>`;
    h += `<div class="srow"><span>Units present</span><b>${unitLine(unitRows(held))}</b></div>`;
    if (stab != null){ h += `<div class="srow"><span>Stability</span><b>${Math.round(stab)}%</b></div><div class="sbar"><i style="width:${stab}%"></i></div>`; }
  } else {
    const alive = W.nations[id].alive;
    h += `<div class="shead">${claim !== id ? 'Annexed by ' + NAME(claim) : alive ? 'Not under your control' : 'Surrendered'}</div>`;
    h += `<div class="srow"><span>Capital</span><b>${r.cap}</b></div>`;
    if (alive){
      h += `<div class="srow"><span>Divisions</span><b>${W.divisions(id)}</b></div>`;
      h += `<div class="srow"><span>Regions held</span><b>${W.tilesOf(id).length}</b></div>`;
      h += `<div class="srow"><span>Factories</span><b>${W.factoryCount(id)}</b></div>`;
      h += `<div class="srow"><span>Temperament</span><b>${AI.mind(id).title}</b></div>`;
      h += `<div class="srow"><span>Peace level</span><b>${Math.round(W.getPeace(S.player, id))}</b></div>`;
    }
  }
  return h;
}
function renderHomeInfo(){
  const el = $('#homeInfo'); if (!S.showHome || S.mode !== 'game' || !S.player){ el.hidden = true; return; }
  el.innerHTML = homeBody(); el.hidden = false;
}
function renderStateCards(){
  const box = $('#scards'); if (S.mode !== 'game'){ box.innerHTML = ''; return; }
  let ids = Object.keys(S.occStab);                                       // every state we've invaded keeps its own permanent card
  if (S.scout && S.scout !== S.player && !ids.includes(S.scout)) ids = [...ids, S.scout];
  box.innerHTML = ids.map(id => {
    const open = S.openCards.has(id);
    return `<button type="button" class="lbl insp" data-toggle="${id}">${NAME(id)}</button>` + (open ? `<div class="sinfo">${stateBody(id)}</div>` : '');
  }).join('');
}
function refreshSInfo(){ renderHomeInfo(); renderStateCards(); }
$('#pName').addEventListener('click', () => { S.showHome = !S.showHome; renderHomeInfo(); });
$('#homeInfo').addEventListener('click', e => { if (e.target.closest('[data-act="annex"]')) annexClick(e); });
$('#scards').addEventListener('click', e => {
  const tgl = e.target.closest('[data-toggle]');
  if (tgl){ const id = tgl.dataset.toggle; if (S.openCards.has(id)) S.openCards.delete(id); else S.openCards.add(id); renderStateCards(); return; }
  annexClick(e);
});
function annexClick(e){
  const b = e.target.closest('[data-act="annex"]'); if (!b || b.getAttribute('aria-disabled') === 'true') return;
  const id = b.dataset.id;
  if (S.pp < COST_ANNEX){ toast(`Not enough political power. You need ${COST_ANNEX}.`); return; }
  if (W.annex(S.player, id)) afterWorld();
}
const tabsEl = $('#tabs'), content = $('#content');
tabsEl.innerHTML = Object.entries(TABS).map(([k,t]) =>
  `<button class="ic" data-tab="${k}" aria-pressed="false" aria-label="${t.label}" title="${t.label}">${ICON[t.icon]}</button>`).join('');
tabsEl.addEventListener('click', e => { const b = e.target.closest('[data-tab]'); if (b) setTab(b.dataset.tab); });
function setTab(t){
  S.tab = t;
  tabsEl.querySelectorAll('.ic').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tab === t)));
  $('#panelTitle').textContent = TABS[t].title;
  renderContent();
}
function techStatus(t){
  if (S.done.has(t.id)) return 'done';
  if (S.active === t.id) return 'active';
  return (!t.prev || S.done.has(t.prev)) ? 'avail' : 'locked';
}
function viewDecisions(){
  return `<div class="sub">Decisions</div><div class="stack">${DECISIONS.map(d => {
    const done = S.decDone.has(d.id), lack = S.pp < d.pp;
    return `<button class="dec${done?' done':''}" data-dec="${d.id}"${done?' disabled':''}><b>${d.name}</b><span>${done?'Enacted.':d.fx}</span>${done?'':`<span class="cost${lack?' lack':''}">${d.pp}<span class="ico">${ICON.temple}</span></span>`}</button>`;
  }).join('')}</div>`;
}
function viewResearch(){
  const tree = TECH.map(b => `<div class="branch"><div class="bname">${b.branch}</div><div class="nodes">${
    b.nodes.map(n => { const t = techById(n.id), st = techStatus(t);
      return `<button class="node ${st}${S.techSel===n.id?' sel':''}" data-tech="${n.id}"><span class="nbox">${ICON[b.ico]}</span><span class="nl">${n.name}</span></button>`; }).join('')
  }</div></div>`).join('');
  const t = techById(S.techSel), st = techStatus(t); let action;
  if (st === 'done') action = '<span class="dm">Researched</span>';
  else if (st === 'active') action = `<div class="bar"><i style="width:${Math.min(100,S.progress/t.cost*100)}%"></i></div><span class="dm">${Math.floor(S.progress)} / ${t.cost} RP</span>`;
  else if (st === 'avail') action = S.active ? '<span class="dm">Another project is in progress.</span>' : '<button class="btn sm" data-act="startTech">Start Research</button>';
  else action = `<span class="dm">Requires ${techById(t.prev).name}.</span>`;
  return `<div class="sub">Research speed: ${rpRate().toFixed(1)} RP / day</div>${tree}
    <div class="detail"><div class="dt">${t.name}</div><div class="dm">Tier ${t.tier+1} · ${t.cost} RP</div><p>${t.desc}</p>${action}</div>`;
}
function viewDeploy(){
  const rows = UNITS.map(u => {
    const can = S.mp >= u.mp && S.money >= u.cost;
    return `<div class="urow"><button class="unit${S.armed===u.id?' armed':''}" data-rec="${u.id}"><span class="ab">${iconSVG(u.id)}</span><span class="un">${u.name}<small style="display:block;opacity:.65;font-size:.8em">Speed \u00d7${u.spd}</small></span><span></span></button>` +
      `<button class="rec" data-rec="${u.id}"${can?'':' aria-disabled="true"'} title="Recruit one ${u.name}, then click a tile in your territory">Recruit<small>${fmtMan(u.mp)} \u00b7 ${fmtMoney(u.cost)}</small></button></div>`;
  }).join('');
  const place = S.armed ? `Click one of your own tiles to place ${UT(S.armed).name}. Right-click or Esc to cancel.` : 'Press Recruit, then click a tile inside your territory to place the unit there.';
  const list = S.units.map(u => {
    const d = UT(u.type), mv = u.path.length, left = mv ? fmtEta(W.etaDays(u)) : '', org = Math.round(u.org*100) + '% ready';
    return `<button class="urow2${S.selU.has(u.id)?' sel':''}" data-uid="${u.id}"><span class="ab">${iconSVG(u.type)}</span><span><b>${d.name}${u.n > 1 ? ' \u00d7' + u.n : ''}</b><small>${REG[unitAt(u)].n} \u00b7 ${org}</small></span><em>${u.fight != null ? `Attacking<br>${REG[u.fight].n}` : mv ? `\u2192 ${REG[u.path[u.path.length-1]].n}<br>${left}` : 'Idle'}</em></button>`;
  }).join('');
  return `<div class="sub">Recruit</div><div class="units">${rows}</div><p class="note">${place}</p>
    <div class="sub">Your units (${S.units.length})</div>${list ? `<div class="ulist">${list}</div>` : '<p class="empty">No units on the map yet.</p>'}
    <p class="note">Click your units to select them, then click a tile to move. Moving into an enemy unit starts a battle: the side that runs out of readiness retreats, and a unit with nowhere to retreat is lost. Mountains and cities favour the defender, as does your own soil. Ground units take twice as long on enemy land. Air wings strike enemy troops within ${AIR_RANGE} tiles of their base: click an enemy unit to pick a target. They cannot capture.</p>`;
}
function viewIndustry(){
  const f = S.fac, tot = f.mil + f.civ + f.sup + f.free;
  const row = (k, name, out) => `<li><span>${name}</span><span class="rc"><button data-fac="${k}-" aria-label="Remove one factory from ${name}">\u2212</button><b>${f[k]}</b><button data-fac="${k}+" aria-label="Add one factory to ${name}">+</button></span><small>${out}</small></li>`;
  const coastal = ownTiles().some(i => COAST.has(i));
  const key = S.build === 'factory' ? `<div class="key"><span><i style="background:#9cf0a6"></i>Factory built</span><span><i style="background:#f5d84a"></i>Capital and the 2 major cities (no factories)</span></div>`
            : S.build === 'port' ? `<div class="key"><span><i style="background:#4cc9f0"></i>Valid coastal tile</span><span><i style="background:#9cf0a6"></i>Port built</span></div>` : '';
  return `<div class="stat"><span>Factories</span><b>${tot}</b></div><div class="stat"><span>Unassigned</span><b>${f.free}</b></div><div class="stat"><span>Ports</span><b>${S.ports.size}</b></div><div class="stat"><span>Income</span><b>${fmtMoney(income())} / day</b></div>
    <div class="bld"><button class="btn sm${S.build==='factory'?' on':''}" data-build="factory">${S.build==='factory'?'Stop building factories':'Build factory \u00b7 '+fmtMoney(FACT_COST)}</button>
    <button class="btn sm${S.build==='port'?' on':''}" data-build="port"${coastal?'':' aria-disabled="true"'}>${S.build==='port'?'Stop building ports':'Build port \u00b7 '+fmtMoney(PORT_COST)}</button>${key}</div>
    <p class="note">${coastal ? 'Factories cannot go on tiles with a capital or city. Ports need a coastal tile.' : NAME(S.player) + ' has no coast, so it cannot build ports. Only the Pacific coast (California, Oregon, Washington) and the Texas Gulf coast count.'}</p>
    <ul class="fac">${row('mil','Military production',`+${f.mil*4} equipment / week`)}${row('civ','Civilian construction',`+${f.civ*5}% build speed, ${rpRate().toFixed(1)} RP / day`)}${row('sup','Supply depots',`+${f.sup*3} supply`)}</ul>
    <p class="note">Take a factory off one line to assign it to another.</p>`;
}
function viewWorld(){
  const P = S.player;
  const rows = W.alive().filter(n => n.id !== P).map(n => n.id).sort((a, b) => W.getPeace(P, a) - W.getPeace(P, b)).map(id => {
    const peace = Math.round(W.getPeace(P, id)), goal = W.nations[id].goals[P], tags = [];
    if (S.wars.has(id)) tags.push('<b style="color:#ff7272">At war with you</b>');
    else if (goal) tags.push(`<b style="color:#ff7272">${goal.done ? 'Has a war goal on you' : 'Justifying against you'}</b>`);
    if (W.allied(P, id)) tags.push('<b style="color:#9fe8a0">Ally</b>');
    if (W.truceDays(P, id)) tags.push(`Truce ${W.truceDays(P, id)}d`);
    for (const o of W.nations[id].wars) if (o !== P) tags.push('Fighting ' + NAME(o));
    return `<button class="nat${S.target === id ? ' sel' : ''}" data-nat="${id}"><span class="fl">${flagOf(id)}</span><span><b>${NAME(id)}</b><small>${AI.mind(id).title} \u00b7 ${W.divisions(id)} divisions \u00b7 ${W.tilesOf(id).length} regions</small>${tags.length ? `<small>${tags.join(' \u00b7 ')}</small>` : ''}</span><em>${peace}<i class="pbar"><i style="width:${peace}%;background:${peace < 35 ? '#ff7272' : peace < 60 ? '#e8c34a' : '#9fe8a0'}"></i></i></em></button>`;
  }).join('');
  const news = W.news.slice(0, 14).map(n => `<li><span>Day ${n.day}</span>${n.text}</li>`).join('');
  return `<div class="sub">Peace levels with you</div><div class="nats">${rows}</div><div class="sub">World news</div>${news ? `<ul class="news">${news}</ul>` : '<p class="note">Quiet, for now.</p>'}`;
}
function renderContent(){
  if (S.mode !== 'game') return;
  const top = content.scrollTop;
  content.innerHTML = {decisions:viewDecisions, research:viewResearch, deploy:viewDeploy, industry:viewIndustry, world:viewWorld}[S.tab]();
  content.scrollTop = top;
  stage.classList.toggle('picking', !!(S.armed || S.build)); renderAct();
}
content.addEventListener('click', e => {
  const t = e.target.closest('button'); if (!t || t.disabled) return;
  if (t.dataset.dec){
    const d = DECISIONS.find(x => x.id === t.dataset.dec);
    if (S.pp < d.pp){ toast(`Not enough political power. You need ${d.pp}.`); return; }
    S.pp -= d.pp; d.apply(); S.decDone.add(d.id); updateBar(); refreshInfo(); renderLegend(); renderOpts(); renderContent(); render();
  } else if (t.dataset.tech){ S.techSel = t.dataset.tech; renderContent();
  } else if (t.dataset.act === 'startTech'){ S.active = S.techSel; S.progress = 0; S.focus = techById(S.techSel).name; refreshInfo(); renderContent();
  } else if (t.dataset.rec){ startPlace(t.dataset.rec);
  } else if (t.dataset.build){ if (t.getAttribute('aria-disabled') === 'true'){ toast('This state has no coast.'); return; } startBuild(t.dataset.build);
  } else if (t.dataset.nat){
    const id = t.dataset.nat; S.target = id; S.inspect = id; S.scout = id; S.openCards.add(id); renderOpts(); updateTip(); refreshSInfo(); renderContent(); render();
  } else if (t.dataset.uid){
    const id = +t.dataset.uid; S.selU = S.selU.size === 1 && S.selU.has(id) ? new Set() : new Set([id]);
    const u = S.units.find(x => x.id === id); if (u){ S.inspect = REG[unitAt(u)].s; S.target = ownerOf(unitAt(u)); noteInspect(S.inspect); }
    computePreview(false); updateTip(); refreshSInfo(); renderOpts(); renderContent(); render();
  } else if (t.dataset.fac){
    const k = t.dataset.fac.slice(0,-1), up = t.dataset.fac.endsWith('+');
    if (up && S.fac.free > 0){ S.fac[k]++; S.fac.free--; } else if (!up && S.fac[k] > 0){ S.fac[k]--; S.fac.free++; }
    renderContent();
  }
});

/* ================= boot ================= */
addEventListener('resize', () => { applyMode(); layoutStage(); if (!selEl.hidden) paintSelect(); });
buildBar();
Promise.all([...['factory', 'port'].map(k => loadImg(`assets/icons/${k}.svg`).then(i => { GLYPH[k] = i; })), ...STATES.map(st => loadImg(st.file).then(i => { IMG[st.id] = i; })), loadImg(GEOM.border.file).then(i => { BORDER = i; })])
  .then(() => { buildBio(); buildTiles(); buildSelect(); show('title'); requestAnimationFrame(loop); })
  .catch(err => { $('#loading').textContent = err.message; });

