'use strict';
// Arena: every state is run by an engine. Engines talk to the game only through the `game` object made here.
(() => {
const $ = s => document.querySelector(s);
const engines = {};                 // id -> engine
let loading = null;                 // file being loaded, so an engine knows its id
window.Arena = {
  engine(def){
    if (!def || !def.name) throw new Error('Arena.engine({...}) needs a name');
    const id = loading || def.name.toLowerCase().replace(/\W+/g, '-');
    engines[id] = {...def, id, errors:0, lastError:''};
  }
};

/* ---------- the game object handed to engines ---------- */
let W, AI, assign = {}, memory = {}, wins = {}, over = false;
const DEFAULT_MIND = {aggression:.5, caution:.5, industry:.55, diplomacy:.5};
const engineOf = id => engines[assign[id]] || engines.normal || Object.values(engines)[0];
const ids = () => ROSTER.map(r => r.id);
const color = id => R(id).cols[0];

function makeGame(me){
  const n = () => W.nations[me];
  const known = id => id !== me && W.nations[id] && W.nations[id].alive;
  const mine = () => W.units.filter(u => u.o === me);
  const free = () => mine().filter(u => !u.path.length && u.fight == null && u.type !== 'air');
  const value = t => (W.cityTiles.has(t) ? 4 : 0) + (W.capTile[W.REG[t].s] === t ? 6 : 0) + (W.fact.has(t) ? 2 : 0);
  const best = (list, score) => list.slice().sort((a, b) => score(b) - score(a))[0] || null;
  const send = (u, t) => W.order(u, t, {strict:true});
  const g = {
    /* about me */
    me, index:ids().indexOf(me), name:NAME(me),
    get day(){ return W.day; },
    get money(){ return n().money; },
    get politicalPower(){ return n().pp; },
    get manpower(){ return n().mp; },
    get memory(){ return memory[me] || (memory[me] = {}); },
    divisions:() => W.divisions(me),
    factories:() => W.factoryCount(me),
    cities:() => W.citiesOf(me).length,
    regions:() => W.tilesOf(me).length,
    income:() => W.income(me),
    capital:() => W.capitalOf(me),
    random:() => W.rng(),
    log:text => console.log(`[${NAME(me)}] ${text}`),
    /* about others */
    states:() => W.alive().map(x => x.id).filter(x => x !== me),
    stateName:id => NAME(id),
    isAlive:id => !!(W.nations[id] && W.nations[id].alive),
    neighbors:() => W.neighbours(me),
    enemies:() => [...n().wars],
    allies:() => W.alliesOf(me),
    isAtWar:id => id ? n().wars.has(id) : n().wars.size > 0,
    peace:id => W.getPeace(me, id),
    strength:(id = me) => AI.power(id),
    threat:id => AI.threat(me, id),
    worth:id => AI.worth(id),
    weakestNeighbor:() => best(W.neighbours(me).filter(x => !W.allied(me, x)), x => -AI.power(x)),
    strongestNeighbor:() => best(W.neighbours(me), x => AI.power(x)),
    mostHostileNeighbor:() => best(W.neighbours(me).filter(x => !W.allied(me, x)), x => -W.getPeace(me, x)),
    biggestThreat:() => AI.threats(me)[0]?.id || null,
    /* economy */
    canAfford:type => n().money >= UT(type).cost && n().mp >= UT(type).mp,
    recruit(type = 'inf', count = 1){
      let made = 0;
      while (made < count){ const t = AI.musterTile(me); if (t == null || !W.recruit(me, type, t)) break; made++; }
      return made;
    },
    buildFactory(){ const t = AI.factorySite(me); return t != null && W.buildFactory(me, t); },
    buildPort(){ const t = W.tilesOf(me).find(x => W.canPort(me, x)); return t != null && W.buildPort(me, t); },
    annexAll(){ for (const st in n().occ) W.annex(me, st); },
    autoEconomy(){ AI.homefront(me); },
    /* diplomacy */
    justifyWar:id => known(id) && W.startGoal(me, id),
    hasWarGoal:id => !!n().goals[id],
    warGoalReady:id => !!n().goals[id]?.done,
    isJustifying:() => Object.keys(n().goals).length > 0,
    declareWar(id){
      if (!known(id) || !W.canDeclare(me, id) || !AI.borders(me, id)) return false;
      const ready = !!n().goals[id]?.done;
      if (!ready){ if (n().pp < COST_WAR) return false; n().pp -= COST_WAR; }
      return W.declareWar(me, id, {cause:ready ? 'goal' : 'none'});
    },
    offerPeace:id => known(id) && W.atWar(me, id) && AI.accepts(id, me, 'peace') && W.makePeace(me, id),
    proposePact:id => known(id) && !W.atWar(me, id) && !W.allied(me, id) && W.alliesOf(me).length < 2 && AI.accepts(id, me, 'pact') && W.formPact(me, id),
    breakPact:id => W.breakPact(me, id),
    improveRelations(id){
      if (!known(id) || W.atWar(me, id) || n().pp < COST_IMPROVE) return false;
      n().pp -= COST_IMPROVE; W.addPeace(me, id, 10); return true;
    },
    autoDiplomacy(){ AI.statecraft(me); },
    /* military */
    units:() => mine().map(u => ({id:u.id, type:u.type, count:u.n, tile:u.tile, readiness:u.org, moving:u.path.length > 0, fighting:u.fight != null})),
    move(unitId, tile){ const u = mine().find(x => x.id === unitId); return !!u && tile >= 0 && tile < W.N && send(u, tile); },
    borderTiles:id => [...(AI.frontier(me)[id] || [])],
    targetTiles:id => [...(AI.frontier(id)[me] || [])],
    autoFight(){ AI.command(me); },
    attack(id){
      if (!W.atWar(me, id)) return 0;
      let targets = g.targetTiles(id); if (!targets.length) targets = W.tilesOf(id).slice();
      targets.sort((a, b) => (value(b) - W.unitsAt(b).length*3) - (value(a) - W.unitsAt(a).length*3));
      targets = targets.slice(0, 2);
      let sent = 0;
      free().filter(u => u.org > .55).forEach((u, i) => { if (targets.length && send(u, targets[i % targets.length])) sent++; });
      return sent;
    },
    defendCapital(share = .4){
      const cap = W.capitalOf(me); if (cap == null) return;
      const list = free(), want = Math.ceil(list.length*share);
      list.slice(0, want).forEach(u => u.tile !== cap && send(u, cap));
    },
    guardBorder(id){
      const posts = g.borderTiles(id).sort((a, b) => value(b) - value(a)).slice(0, 5); if (!posts.length) return;
      free().forEach((u, i) => { if (!posts.includes(u.tile)) send(u, posts[i % posts.length]); });
    },
    retreatTired(){
      const home = W.capitalOf(me);
      for (const u of mine()) if (u.org < .4 && u.fight == null && !u.path.length && home != null && u.tile !== home) send(u, home);
    }
  };
  return g;
}

/* ---------- running the engines ---------- */
function run(id, hook, ...args){
  const e = engineOf(id);
  if (e.errors > 20) return undefined;                    // a broken engine sits idle
  try { return e[hook](makeGame(id), ...args); }
  catch (err){ e.errors++; e.lastError = `${hook}: ${err.message}`; showErrors(); return undefined; }
}
function setMind(id){
  const e = engineOf(id);
  AI.minds[id] = {...DEFAULT_MIND, ...(e.personality || {}), title:e.name};
}
function director(){
  ids().forEach((id, i) => {
    const n = W.nations[id]; if (!n.alive) return;
    const e = engineOf(id), slot = (W.hi + i) % 24;
    if (n.wars.size ? (W.hi + i) % 4 === 0 : slot % 12 === 3){
      if (e.everyFewHours) run(id, 'everyFewHours'); else AI.command(id);
    }
    if (slot === 0){
      if (e.everyDay) run(id, 'everyDay');
      else { if ((W.day + i) % 2 === 0) AI.homefront(id); if ((W.day + i) % 4 === 0) AI.statecraft(id); }
    }
  });
}
function newGame(){
  W = createWorld(GEOM, {player:null}); W.populate(); AI = createAI(W);
  const builtIn = AI.accepts;
  AI.accepts = (them, from, what) => {
    const hook = what === 'peace' ? 'acceptPeace' : what === 'pact' ? 'acceptPact' : null;
    if (hook && engineOf(them)[hook]) return !!run(them, hook, from);
    return builtIn(them, from, what);
  };
  AI.hour = director; memory = {}; over = false;
  ids().forEach(setMind);
  $('#result').textContent = '';
  draw(); panel();
}
function step(hours){
  for (let h = 0; h < hours && !over; h++){
    W.march(W.hi + 1); W.hourTick();
    const alive = W.alive();
    if (alive.length === 1 || W.day >= 1500){
      over = true;
      const win = alive.slice().sort((a, b) => W.tilesOf(b.id).length - W.tilesOf(a.id).length)[0].id, e = engineOf(win);
      wins[e.name] = (wins[e.name] || 0) + 1;
      $('#result').textContent = `${NAME(win)} (${e.name}) wins on day ${W.day}.`;
      if ($('#rematch').checked) setTimeout(() => { if (over) newGame(); }, 2500);
    }
  }
}

/* ---------- map ---------- */
const [GW, GH, GM] = GEOM.grid, LAB = new Uint8Array(GW*GH);
{ const bin = atob(GEOM.labels); let p = 0;
  for (let i = 0; i < bin.length; i += 3){ const c = bin.charCodeAt(i+1) | (bin.charCodeAt(i+2) << 8); LAB.fill(bin.charCodeAt(i), p, p+c); p += c; } }
let X0 = GW, Y0 = GH, X1 = 0, Y1 = 0;             // crop the view to the land itself
for (let i = 0; i < LAB.length; i++) if (LAB[i]){ const x = i % GW, y = i/GW | 0; X0 = Math.min(X0, x); X1 = Math.max(X1, x); Y0 = Math.min(Y0, y); Y1 = Math.max(Y1, y); }
const small = document.createElement('canvas'); small.width = GW; small.height = GH;
const sx = small.getContext('2d'), img = sx.createImageData(GW, GH);
const rgb = h => [1,3,5].map(i => parseInt(h.slice(i, i+2), 16));
let drawnVer = -1, drawnWorld = null;
function paintLand(){
  if (drawnVer === W.ver && drawnWorld === W) return; drawnVer = W.ver; drawnWorld = W;
  const cols = W.own.map(o => rgb(color(o))), d = img.data, REG = W.REG;
  for (let y = 0; y < GH; y++) for (let x = 0; x < GW; x++){
    const i = y*GW + x, l = LAB[i]; if (!l) continue;
    let k = 1;
    for (const j of [x+1 < GW ? i+1 : i, y+1 < GH ? i+GW : i]){
      const m = LAB[j]; if (m === l) continue;
      if (!m || REG[m-1].s !== REG[l-1].s) k = Math.min(k, .25); else k = Math.min(k, .8);
    }
    const c = cols[l-1]; d[i*4] = c[0]*k; d[i*4+1] = c[1]*k; d[i*4+2] = c[2]*k; d[i*4+3] = 255;
  }
  sx.putImageData(img, 0, 0);
}
function draw(){
  paintLand();
  const cv = $('#map'), w = cv.clientWidth, h = cv.clientHeight, dpr = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(w*dpr) || cv.height !== Math.round(h*dpr)){ cv.width = Math.round(w*dpr); cv.height = Math.round(h*dpr); }
  const x = cv.getContext('2d'), s = Math.min(w/((X1-X0+3)*GM), h/((Y1-Y0+3)*GM)), ox = (w - (X0+X1+1)*GM*s)/2, oy = (h - (Y0+Y1+1)*GM*s)/2;
  x.setTransform(dpr,0,0,dpr,0,0); x.clearRect(0, 0, w, h); x.imageSmoothingEnabled = true;
  x.drawImage(small, ox, oy, GW*GM*s, GH*GM*s);
  const at = t => [ox + W.REG[t].x*s, oy + W.REG[t].y*s];
  x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 10px sans-serif';
  const stacks = new Map();
  for (const u of W.units){ const k = u.o + ':' + W.tileOfUnit(u); stacks.set(k, (stacks.get(k) || 0) + u.n); }
  for (const [k, count] of stacks){
    const [o, t] = k.split(':'), [px, py] = at(+t);
    x.fillStyle = color(o); x.fillRect(px-9, py-7, 18, 14); x.strokeStyle = '#fff'; x.lineWidth = 1; x.strokeRect(px-9, py-7, 18, 14);
    x.fillStyle = '#fff'; x.fillText(count, px, py+1);
  }
  x.strokeStyle = '#ff3b30'; x.lineWidth = 2;
  for (const t of W.battles.keys()){ const [px, py] = at(t); x.beginPath(); x.arc(px, py, 12, 0, 7); x.stroke(); }
  for (const c of W.CITIES) if (c.cap){ const [px, py] = at(c.p); x.fillStyle = '#fff'; x.fillText(c.s, px, py+15); }
}

/* ---------- side panel ---------- */
const esc = s => String(s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const options = sel => Object.values(engines).map(e => `<option value="${esc(e.id)}"${e.id === sel ? ' selected' : ''}>${esc(e.name)}</option>`).join('');
function buildRoster(){
  $('#roster').innerHTML = ROSTER.map(r => `<tr data-id="${r.id}"><td><i style="background:${r.cols[0]}"></i>${r.name}</td><td><select aria-label="Engine for ${r.name}">${options(assign[r.id])}</select></td><td class="num"></td><td class="num"></td><td class="war"></td></tr>`).join('');
  $('#all').innerHTML = '<option value="">Give every state…</option>' + options('');
}
function panel(){
  $('#day').textContent = 'Day ' + W.day;
  for (const tr of $('#roster').children){
    const id = tr.dataset.id, alive = W.nations[id].alive;
    tr.className = alive ? '' : 'dead';
    const [, , a, b, c] = tr.children;
    a.textContent = W.tilesOf(id).length; b.textContent = W.divisions(id);
    c.textContent = [...W.nations[id].wars].join(' ');
  }
  $('#news').innerHTML = W.news.slice(0, 20).map(n => `<li>Day ${n.day}: ${esc(n.text)}</li>`).join('');
  $('#wins').textContent = Object.entries(wins).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · ') || 'No finished games yet';
}
function showErrors(){
  $('#errors').textContent = Object.values(engines).filter(e => e.lastError).map(e => `${e.name} – ${e.lastError}`).join('\n');
}
function shuffle(){
  const list = Object.keys(engines), start = Math.floor(Math.random()*list.length);
  ids().sort(() => Math.random() - .5).forEach((id, i) => assign[id] = list[(start + i) % list.length]);
}

/* ---------- loading engines ---------- */
function loadFile(name){
  return new Promise(res => {
    const s = document.createElement('script'); loading = name.replace(/\.js$/, '');
    s.src = 'assets/engines/' + name;
    s.onload = res; s.onerror = () => { $('#errors').textContent += `Could not load ${name}\n`; res(); };
    document.head.appendChild(s);
  });
}
async function discover(){
  const files = new Set(window.ENGINE_FILES || []);
  const m = location.hostname.match(/^([\w-]+)\.github\.io$/);       // on GitHub Pages, read the folder itself
  if (m){
    try {
      const repo = location.pathname.split('/')[1] || location.hostname;
      const r = await fetch(`https://api.github.com/repos/${m[1]}/${repo}/contents/assets/engines`);
      if (r.ok) for (const f of await r.json()) if (f.name.endsWith('.js') && f.name !== 'manifest.js' && !f.name.startsWith('_')) files.add(f.name);
    } catch (e){ /* the manifest is enough */ }
  }
  for (const f of files) await loadFile(f);
  loading = null;
}
$('#upload').addEventListener('change', async e => {
  for (const file of e.target.files){
    try {
      loading = file.name.replace(/\.js$/, '');
      new Function('Arena', await file.text())(window.Arena);
      if (!engines[loading]) throw new Error('the file never called Arena.engine');
      $('#errors').textContent = `Loaded ${engines[loading].name}. Pick it for a state in the table.`;
    } catch (err){ $('#errors').textContent = `${file.name}: ${err.message}`; }
    loading = null;
  }
  e.target.value = ''; buildRoster(); panel();
});

/* ---------- controls ---------- */
let speed = 24, last = 0, acc = 0, sinceUi = 0;
$('#speed').addEventListener('change', e => speed = +e.target.value);
$('#restart').addEventListener('click', newGame);
$('#shuffle').addEventListener('click', () => { shuffle(); buildRoster(); newGame(); });
$('#roster').addEventListener('change', e => { const id = e.target.closest('tr').dataset.id; assign[id] = e.target.value; memory[id] = {}; setMind(id); });
$('#all').addEventListener('change', e => { if (!e.target.value) return; ids().forEach(id => assign[id] = e.target.value); buildRoster(); newGame(); });
function loop(t){
  const dt = Math.min(.1, (t - last)/1000 || 0); last = t;
  acc += dt*speed; const hours = Math.floor(acc); acc -= hours;
  if (hours && !over){ step(hours); draw(); }
  if ((sinceUi += dt) > .3){ sinceUi = 0; panel(); }
  requestAnimationFrame(loop);
}
addEventListener('resize', () => draw());
discover().then(() => {
  if (!Object.keys(engines).length){ $('#errors').textContent = 'No engines found in assets/engines.'; return; }
  shuffle(); buildRoster(); newGame(); requestAnimationFrame(loop);
  window.__arena = {step, get W(){ return W; }, engines};
});
})();
