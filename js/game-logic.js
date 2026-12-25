'use strict';
// Game logic: world, diplomacy, movement, combat, rules (no DOM)
/* ================= shared game data (no DOM in engine/ or ai/) ================= */
// biome order matches the generated province data
const BIOMES = [
 {name:'Mediterranean',     col:'#8e6bb0', atk:0.75, def:1.25},
 {name:'Temperate savanna', col:'#f6e65c', atk:1.2,  def:0.8},
 {name:'Shrubland',         col:'#c8b559', atk:0.2,  def:0.2},
 {name:'Arid desert',       col:'#b0613c', atk:0.1,  def:0.1},
 {name:'Mountains',         col:'#1e9399', atk:1,    def:2},
 {name:'Temperate forest',  col:'#8fdc4a', atk:1,    def:1}
];
// id, name, capital, major card?, flag pattern, colours, ideology, active troops (k), factories, borders, reserve (k), 2024 population, swing state?
// Starting military figures are fictional gameplay estimates scaled from 2024 Census population (0.3% active, 0.5% reserve), not real counts.
const RAW = [
 ['CA','California','Sacramento',1,'hv',['#c0392b','#f3efe4','#2e7d4f'],'Liberal',118,14,['OR','NV','AZ'],197,39431263,0],
 ['TX','Texas','Austin',1,'hv',['#1f4e9c','#f3efe4','#c0392b'],'Conservative',94,12,['NM','OK'],156,31290831,0],
 ['WA','Washington','Olympia',1,'v3',['#1e7a5a','#f3efe4','#14384f'],'Liberal',24,6,['OR','ID'],40,7958180,0],
 ['OR','Oregon','Salem',1,'cross',['#1c3f73','#e0b030','#f3efe4'],'Liberal',13,3,['WA','ID','NV','CA'],21,4272371,0],
 ['CO','Colorado','Denver',1,'disc',['#2a62b8','#f3efe4','#d9a520'],'Nonaligned',18,4,['WY','NE','KS','OK','NM','UT'],30,5957493,0],
 ['AZ','Arizona','Phoenix',1,'diag',['#d9531e','#e8c34a','#1d4a7a'],'Libertarian',23,4,['CA','NV','UT','NM'],38,7582384,1],
 ['NV','Nevada','Carson City',1,'border',['#2b4c8c','#d6d6d6','#c9a227'],'Libertarian',10,2,['OR','ID','UT','AZ','CA'],16,3267467,1],
 ['UT','Utah','Salt Lake City',1,'chev',['#a52a2a','#e8d9a0','#2f4f6f'],'Conservative',11,3,['ID','WY','CO','AZ','NV'],18,3503613,0],
 ['ID','Idaho','Boise',0,'h3',['#5a2d82','#f3efe4','#d9a520'],'Libertarian',6,1,['WA','OR','NV','UT','WY','MT'],10,2001619,0],
 ['MT','Montana','Helena',0,'disc',['#2d6b4f','#d9a520','#f3efe4'],'Populist',3,1,['ID','WY','SD','ND'],6,1137233,0],
 ['WY','Wyoming','Cheyenne',0,'cross',['#b02a37','#f3efe4','#1f3f7a'],'Conservative',2,1,['MT','ID','UT','CO','NE','SD'],3,587618,0],
 ['NM','New Mexico','Santa Fe',0,'disc',['#d6a21e','#b02a37','#f3efe4'],'Liberal',6,1,['AZ','CO','OK','TX'],11,2130256,0],
 ['ND','North Dakota','Bismarck',0,'v3',['#1f5f8b','#f3efe4','#c8a02a'],'Populist',2,1,['MT','SD'],4,796568,0],
 ['SD','South Dakota','Pierre',0,'border',['#2e8bb8','#f3efe4','#d9a520'],'Conservative',3,1,['ND','MT','WY','NE'],5,924669,0],
 ['NE','Nebraska','Lincoln',0,'diag',['#3b4a9a','#f3efe4','#c0392b'],'Conservative',6,2,['SD','WY','CO','KS'],10,2005465,1],
 ['KS','Kansas','Topeka',0,'chev',['#1d4e89','#e8c23a','#f3efe4'],'Conservative',9,2,['NE','CO','OK'],15,2970606,0],
 ['OK','Oklahoma','Oklahoma City',0,'hv',['#2e7fb8','#f3efe4','#b02a37'],'Conservative',12,3,['KS','CO','NM','TX'],20,4095393,0],
];
const ROSTER = RAW.map(([id,name,cap,major,pat,cols,ideo,active,fac,borders,reserve,pop,swing]) =>
  ({id,name,cap,major,pat,cols,ideo,active,reserve,fac,borders,pop,swing:!!swing}));
const R = id => ROSTER.find(r => r.id === id);
const NAME = id => R(id).name;

// atk/def are per division; upkeep only limits how large the AI lets its army grow
const UNITS = [
 {id:'inf',ab:'INF',name:'Infantrymen',      mp:10000,cost:0.15,spd:1,   atk:1.0,def:1.3},
 {id:'arm',ab:'ARM',name:'Armored Brigade',  mp:6000, cost:0.6, spd:2.75,atk:2.4,def:1.6},
 {id:'art',ab:'ART',name:'Artillery Battery',mp:5000, cost:0.45,spd:1.25,atk:2.2,def:0.8},
 {id:'air',ab:'AIR',name:'Air Wing',         mp:3000, cost:0.9, spd:4,   atk:1.8,def:0.5}];
const UT = id => UNITS.find(x => x.id === id);

const FACT_COST = 0.5, PORT_COST = 0.8;
const COST_ACCESS = 50, COST_INVITE = 75, COST_WAR = 25, COST_JUSTIFY = 25, COST_IMPROVE = 20, COST_PEACE = 10;
const COST_ANNEX = 100, ANNEX_STAB = 50, SPEED_STAB = 40, OCC_START = 20;
const TRUCE_DAYS = 120;
const AIR_RANGE = 4;                              // tiles an air wing can strike from its base
const FACTION = 'Western Compact', FACTION_COL = '#e8c34a';

/* ================= world: who owns what, who has which troops ================= */
function createWorld(geom, opts = {}){
  const REG = geom.regions, CITIES = geom.cities, N = REG.length;
  const W = {
    REG, CITIES, N, day:0, hi:0, hf:0, ver:0,
    rng: opts.rng || Math.random, player: opts.player || null,
    own: REG.map(r => r.s),                 // controller of each tile
    claim: {},                              // state id -> nation that the state legally belongs to (changes on annexation)
    nations: {}, units: [], nextUid: 1,
    fact: new Set(), ports: new Set(),
    listeners: [], news: []
  };
  W.cityTiles = new Set(CITIES.map(c => c.p));
  W.capTile = {}; CITIES.forEach(c => { if (c.cap) W.capTile[c.s] = c.p; });
  W.coast = new Map((geom.coast || []).map(c => [c.t, c]));
  W.stateTiles = {}; REG.forEach((r, i) => (W.stateTiles[r.s] = W.stateTiles[r.s] || []).push(i));

  for (const r of ROSTER){
    W.claim[r.id] = r.id;
    W.nations[r.id] = {id:r.id, alive:true, pp:20, mp:r.reserve*600, money:Math.round((1.5 + r.fac*.4)*100)/100,
      sstab:60, fac:{mil:0, civ:0, sup:0, free:0}, wars:new Set(), access:new Set(), occ:{}, goals:{}, lost:0};
  }
  W.alive = () => Object.values(W.nations).filter(n => n.alive);
  W.isPlayer = id => id === W.player;
  W.emit = (type, data = {}) => { for (const f of W.listeners) f(type, data); };
  W.on = f => W.listeners.push(f);
  W.log = (text, ids = []) => { W.news.unshift({day:W.day, text, ids}); if (W.news.length > 60) W.news.length = 60; };
  W.toast = (id, text) => { if (W.isPlayer(id)) W.emit('toast', {text}); };

  /* ---- cached ownership queries, rebuilt whenever a tile changes hands ---- */
  let cacheVer = -1, byOwner = {}, adj = {};
  function rebuild(){
    if (cacheVer === W.ver) return;
    cacheVer = W.ver; byOwner = {}; adj = {};
    for (const id in W.nations){ byOwner[id] = []; adj[id] = {}; }
    for (let i = 0; i < N; i++){
      const o = W.own[i]; byOwner[o].push(i);
      for (const j of REG[i].a){ const p = W.own[j]; if (p !== o) adj[o][p] = (adj[o][p] || 0) + 1; }
    }
  }
  W.tilesOf = id => (rebuild(), byOwner[id]);
  W.borderMap = id => (rebuild(), adj[id]);                 // neighbour id -> length of shared border in tile edges
  W.neighbours = id => Object.keys(W.borderMap(id)).filter(o => W.nations[o].alive);
  W.citiesOf = id => CITIES.filter(c => W.own[c.p] === id);
  W.capitalOf = id => {                                     // own capital, else any held capital or city, else any tile
    const home = W.capTile[id]; if (W.own[home] === id) return home;
    const c = CITIES.find(c => W.own[c.p] === id && W.claim[c.s] === id) || CITIES.find(c => W.own[c.p] === id);
    return c ? c.p : (W.tilesOf(id)[0] ?? null);
  };
  W.unitsOf = id => W.units.filter(u => u.o === id);
  W.tileOfUnit = u => (u.path.length && u.fight == null && W.hf - u.t0 >= (u.stepT || 1)/2) ? u.path[0] : u.tile;
  W.unitsAt = t => W.units.filter(u => W.tileOfUnit(u) === t);

  W.setOwner = (tl, id) => {
    const old = W.own[tl]; if (old === id) return;
    W.own[tl] = id; W.ver++;
    if (W.fact.has(tl)){ W.syncFac(old); W.syncFac(id); }
  };
  W.factoryCount = id => { let n = 0; for (const t of W.fact) if (W.own[t] === id) n++; return n; };
  W.portCount = id => { let n = 0; for (const t of W.ports) if (W.own[t] === id) n++; return n; };
  W.syncFac = id => {                                       // keep factory assignments equal to the factories actually held
    const f = W.nations[id].fac; let diff = W.factoryCount(id) - (f.mil + f.civ + f.sup + f.free);
    if (diff > 0){ f.free += diff; return; }
    for (const k of ['free','sup','civ','mil']){ const take = Math.min(f[k], -diff); f[k] -= take; diff += take; }
  };

  W.newUnit = (o, type, tile, n = 1) => {
    const u = {id:W.nextUid++, o, type, tile, n, org:1, loss:0, path:[], t0:W.hf, stepT:0, fight:null, ord:null};
    W.units.push(u); return u;
  };
  W.removeUnit = u => { const i = W.units.indexOf(u); if (i >= 0) W.units.splice(i, 1); W.emit('unitGone', {u}); };

  /* ---- starting position: garrisons and factories for every state ---- */
  W.populate = () => {
    for (const r of ROSTER){
      const tiles = W.tilesOf(r.id), free = tiles.filter(i => !W.cityTiles.has(i)), nf = Math.min(r.fac, free.length);
      for (let k = 0; k < nf; k++) W.fact.add(free[Math.floor((k + .5)*free.length/nf)]);
      const n = W.nations[r.id]; n.fac.mil = Math.ceil(nf/2); n.fac.civ = nf - n.fac.mil;
      const divs = Math.max(3, Math.min(15, Math.round(3 + r.active/18)));
      const arm = Math.max(1, Math.round(divs*.2)), art = divs >= 6 ? Math.round(divs*.15) : 0;
      const cap = W.capTile[r.id], others = CITIES.filter(c => c.s === r.id && !c.cap).map(c => c.p);
      const posts = [cap, ...others.slice(0, 2)];
      let inf = divs - arm - art;
      posts.forEach((p, i) => { const k = Math.ceil(inf/(posts.length - i)); if (k > 0) W.newUnit(r.id, 'inf', p, k); inf -= k; });
      W.newUnit(r.id, 'arm', cap, arm);
      if (art) W.newUnit(r.id, 'art', cap, art);
    }
  };
  installDiplomacy(W); installMovement(W); installCombat(W); installRules(W);
  return W;
}

/* ================= diplomacy: peace levels, wars, access, pacts, truces, war goals ================= */
function installDiplomacy(W){
  const key = (a, b) => a < b ? a + b : b + a;
  W.peace = {}; W.pacts = new Set(); W.truce = {}; W.warInfo = {};
  const ideoGap = (a, b) => { const x = R(a).ideo, y = R(b).ideo; return x === y ? 12 : (x === 'Nonaligned' || y === 'Nonaligned') ? 0 : -8; };
  const ids = ROSTER.map(r => r.id);
  W.baseline = {};
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++){
    const a = ids[i], b = ids[j], near = R(a).borders.includes(b);
    const v = Math.round(58 + ideoGap(a, b) - (near ? 6 : 0) + (W.rng() - .5)*(near ? 34 : 14));
    W.baseline[key(a, b)] = v; W.peace[key(a, b)] = v;
  }
  W.getPeace = (a, b) => a === b ? 100 : W.peace[key(a, b)];
  W.addPeace = (a, b, d) => { if (a !== b) W.peace[key(a, b)] = Math.max(0, Math.min(100, W.peace[key(a, b)] + d)); };

  W.atWar = (a, b) => W.nations[a].wars.has(b);
  W.allied = (a, b) => W.pacts.has(key(a, b));
  W.alliesOf = id => W.alive().map(n => n.id).filter(o => o !== id && W.allied(id, o));
  W.truceDays = (a, b) => Math.max(0, (W.truce[key(a, b)] || 0) - W.day);
  W.warAge = (a, b) => W.day - (W.warInfo[key(a, b)]?.start ?? W.day);
  W.warOf = (a, b) => W.warInfo[key(a, b)];
  W.canDeclare = (a, b) => a !== b && W.nations[a].alive && W.nations[b].alive && !W.atWar(a, b) && !W.truceDays(a, b) && !W.allied(a, b);

  W.declareWar = (a, b, o = {}) => {
    if (!W.canDeclare(a, b) && !(o.cause === 'trespass' && !W.atWar(a, b) && W.nations[b].alive)) return false;
    W.pacts.delete(key(a, b));
    W.nations[a].wars.add(b); W.nations[b].wars.add(a);
    W.nations[a].access.delete(b); W.nations[b].access.delete(a);
    W.warInfo[key(a, b)] = {start:W.day, attacker:a, taken:{[a]:0, [b]:0}};
    delete W.nations[a].goals[b]; delete W.nations[b].goals[a];
    W.addPeace(a, b, -40);
    if (o.cause !== 'call' && o.cause !== 'trespass'){                                // everyone else trusts an aggressor less, far less without a war goal
      for (const n of W.alive()) if (n.id !== a && n.id !== b) W.addPeace(n.id, a, o.cause === 'goal' ? -3 : -8);
    }
    W.log(`${NAME(a)} declared war on ${NAME(b)}.`, [a, b]);
    W.emit('war', {a, b, cause:o.cause || 'none'});
    if (o.cause !== 'call' && o.cause !== 'trespass') W.callToArms(b, a);
    return true;
  };
  W.callToArms = (victim, aggressor) => {
    for (const ally of W.alliesOf(victim)){
      if (ally === aggressor || W.atWar(ally, aggressor) || W.truceDays(ally, aggressor)) continue;
      if (W.isPlayer(ally)){ W.emit('offer', {kind:'call', from:victim, against:aggressor}); continue; }
      if (W.allied(ally, aggressor)){ W.breakPact(ally, victim); continue; }
      const honour = W.getPeace(ally, victim)/100 + .15 - (W.nations[ally].wars.size ? .4 : 0);
      if (W.rng() < honour){ W.declareWar(ally, aggressor, {cause:'call'}); W.log(`${NAME(ally)} joined the war to defend ${NAME(victim)}.`, [ally, victim]); }
      else { W.breakPact(ally, victim); W.addPeace(ally, victim, -20); }
    }
  };

  W.sendHome = (guest, host) => {                           // troops left on land they may no longer enter walk out instantly
    for (const u of W.units) if (u.o === guest){
      const bad = t => W.own[t] === host;
      if (bad(u.tile) || u.path.some(bad)){
        u.path = []; u.fight = null;
        if (bad(u.tile)) u.tile = W.nearestFriendly(u.o, u.tile) ?? u.tile;
      }
    }
  };
  W.makePeace = (a, b) => {                                 // status quo ante: occupied land goes back to whoever it belongs to
    if (!W.atWar(a, b)) return false;
    W.nations[a].wars.delete(b); W.nations[b].wars.delete(a);
    W.truce[key(a, b)] = W.day + TRUCE_DAYS; delete W.warInfo[key(a, b)];
    for (let t = 0; t < W.N; t++){
      const c = W.claim[W.REG[t].s];
      if ((W.own[t] === a && c === b) || (W.own[t] === b && c === a)) W.setOwner(t, c);
    }
    for (const u of W.units) if (u.fight != null && (u.o === a || u.o === b)){
      const foes = W.unitsAt(u.fight).filter(v => v.o === (u.o === a ? b : a));
      if (foes.length){ u.fight = null; u.path = []; }
    }
    W.sendHome(a, b); W.sendHome(b, a);
    W.addPeace(a, b, 15); W.cleanOccupation();
    W.log(`${NAME(a)} and ${NAME(b)} made peace.`, [a, b]); W.emit('peace', {a, b});
    return true;
  };

  W.formPact = (a, b) => {
    if (W.atWar(a, b) || W.allied(a, b)) return false;
    W.pacts.add(key(a, b)); W.addPeace(a, b, 10);
    delete W.nations[a].goals[b]; delete W.nations[b].goals[a];
    W.log(`${NAME(a)} and ${NAME(b)} signed a defensive pact.`, [a, b]); W.emit('pact', {a, b});
    W.joinAlly(a, b); W.joinAlly(b, a);
    return true;
  };
  W.joinAlly = (ally, friend) => {                          // a new ally is at once a belligerent in its friend's wars
    for (const foe of [...W.nations[friend].wars]){
      if (foe === ally || W.atWar(ally, foe) || !W.nations[foe].alive || !W.nations[ally].alive) continue;
      W.pacts.delete(key(ally, foe)); delete W.truce[key(ally, foe)];          // the new alliance overrides old pacts and truces
      W.declareWar(ally, foe, {cause:'call'}); W.log(`${NAME(ally)} joined ${NAME(friend)}'s war against ${NAME(foe)}.`, [ally, friend, foe]);
    }
  };
  W.breakPact = (a, b) => { if (W.pacts.delete(key(a, b))){ W.log(`The pact between ${NAME(a)} and ${NAME(b)} broke.`, [a, b]); } };
  W.grantAccess = (host, guest) => { W.nations[guest].access.add(host); };

  /* ---- war goals: justify first, then the goal stays usable for a while ---- */
  W.startGoal = (a, b) => {
    const n = W.nations[a];
    if (n.goals[b] || !W.canDeclare(a, b) || n.pp < COST_JUSTIFY) return false;
    n.pp -= COST_JUSTIFY;
    const days = Math.round(18 + W.getPeace(a, b)*.35 + W.rng()*8);
    n.goals[b] = {start:W.day, ready:W.day + days, done:false};
    W.log(`${NAME(a)} is justifying a war goal against ${NAME(b)}.`, [a, b]);
    W.emit('justify', {a, b, days});
    return true;
  };
  W.goalTick = () => {
    for (const n of W.alive()) for (const b in n.goals){
      const g = n.goals[b];
      if (!W.nations[b].alive || W.allied(n.id, b) || W.atWar(n.id, b)){ delete n.goals[b]; continue; }
      W.addPeace(n.id, b, g.done ? 0 : -.35);
      if (!g.done && W.day >= g.ready){ g.done = true; g.expires = W.day + 45; W.emit('justified', {a:n.id, b}); }
      else if (g.done && W.day > g.expires) delete n.goals[b];
    }
  };
  W.driftPeace = () => {                                    // grudges fade and friendships cool, slowly returning to the baseline
    for (const k in W.peace){
      const a = k.slice(0, 2), b = k.slice(2);
      if (W.atWar(a, b)) continue;
      const d = W.baseline[k] - W.peace[k];
      if (Math.abs(d) > 1) W.peace[k] += Math.sign(d)*.12;
      if (R(a).borders.includes(b)) W.peace[k] = Math.max(0, W.peace[k] - (W.rng() < .02 ? 3 : 0));
    }
  };
}

/* ================= movement: permission, routing, orders, marching ================= */
function installMovement(W){
  const REG = W.REG;
  W.permitted = (o, owner) => o === owner || W.atWar(o, owner) || W.nations[o].access.has(owner) || W.allied(o, owner);
  W.isForeign = (o, tl) => {                    // another state's soil, until annexed or stabilised past SPEED_STAB
    const st = REG[tl].s, c = W.claim[st];
    if (c === o || W.allied(o, c)) return false;
    return !((W.nations[o].occ[st] ?? 0) > SPEED_STAB);
  };
  W.stepCost = (u, tl) => 24/UT(u.type).spd*((u.type !== 'air' && W.isForeign(u.o, tl)) ? 2 : 1);   // game hours per tile

  W.route = (o, a, b, strict, avoidFoes = false) => {        // binary-heap Dijkstra over the tile graph
    if (a === b) return [];
    const dist = new Float64Array(W.N).fill(Infinity), prev = new Int16Array(W.N).fill(-1);
    const heap = [[0, a]]; dist[a] = 0;
    const foes = avoidFoes ? new Set(W.units.filter(u => u.type !== 'air' && W.atWar(o, u.o)).map(u => u.tile)) : null;
    const push = x => { heap.push(x); let i = heap.length - 1; while (i){ const p = (i - 1) >> 1; if (heap[p][0] <= x[0]) break; heap[i] = heap[p]; i = p; } heap[i] = x; };
    const pop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length){ let i = 0; for (;;){ let c = 2*i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c+1][0] < heap[c][0]) c++; if (heap[c][0] >= last[0]) break; heap[i] = heap[c]; i = c; } heap[i] = last; }
      return top;
    };
    while (heap.length){
      const [d, u] = pop(); if (d > dist[u]) continue; if (u === b) break;
      for (const v of REG[u].a){
        const ok = W.permitted(o, W.own[v]); if (strict && !ok) continue;
        const nd = d + 1 + (ok ? 0 : .01) + (foes && v !== b && foes.has(v) ? 4 : 0);
        if (nd < dist[v]){ dist[v] = nd; prev[v] = u; push([nd, v]); }
      }
    }
    if (dist[b] === Infinity) return null;
    const path = []; for (let c = b; c !== a; c = prev[c]) path.push(c);
    return path.reverse();
  };
  W.planRoute = (o, a, b, force) => {
    let p = force ? null : W.route(o, a, b, true), risky = false;
    if (!p){ p = W.route(o, a, b, false); risky = !!p; }
    return p ? {path:p, risky, ok:p.map(t => W.permitted(o, W.own[t]))} : null;
  };
  W.hostilesAt = (o, tl) => W.units.filter(u => u.type !== 'air' && u.tile === tl && W.atWar(o, u.o));

  W.order = (u, dest, {force = false, strict = false, ord = null} = {}) => {
    const moving = u.path.length > 0 && u.fight == null, anchor = moving ? u.path[0] : u.tile;
    if (anchor === dest){ if (moving) u.path = [u.path[0]]; else { u.path = []; u.fight = null; } return true; }
    let path;
    if (strict) path = W.route(u.o, anchor, dest, true, true);
    else { const plan = W.planRoute(u.o, anchor, dest, force); path = plan && plan.path; }
    if (!path) return false;
    u.ord = ord || {rolled:new Set()};
    if (moving) u.path = [u.path[0], ...path];
    else { u.fight = null; u.path = path; u.t0 = W.hf; u.stepT = W.stepCost(u, path[0]); W.beginStep(u); }
    return true;
  };
  W.stop = u => { u.path = []; u.fight = null; };
  W.etaDays = u => {
    if (!u.path.length) return 0;
    const cur = u.stepT || W.stepCost(u, u.path[0]), frac = u.fight != null ? 0 : Math.max(0, Math.min(1, (W.hf - u.t0)/cur));
    let h = (1 - frac)*cur;
    for (let i = 1; i < u.path.length; i++) h += W.stepCost(u, u.path[i]);
    return h/24;
  };
  W.beginStep = u => {                          // starting to walk into the next tile
    const next = u.path[0], host = W.own[next];
    if (!W.permitted(u.o, host) && u.ord && !u.ord.rolled.has(host)){
      u.ord.rolled.add(host);
      if (W.nations[host].alive && W.rng() < .6) W.declareWar(host, u.o, {cause:'trespass'});
      else W.toast(u.o, `${NAME(host)} noticed our troops crossing its land but did not declare war.`);
    }
    if (u.type !== 'air' && W.hostilesAt(u.o, next).length) u.fight = next;
  };
  W.nearestFriendly = (o, from) => {
    const seen = new Set([from]), q = [from];
    for (let i = 0; i < q.length; i++){
      for (const v of REG[q[i]].a) if (!seen.has(v)){
        if (W.own[v] === o && !W.hostilesAt(o, v).length) return v;
        seen.add(v); q.push(v);
      }
    }
    return null;
  };
  W.capture = u => {
    if (u.type === 'air') return;               // aircraft can't hold ground
    const tl = u.tile, host = W.own[tl];
    if (host === u.o || !W.atWar(u.o, host)) return;
    const st = REG[tl].s, claimant = W.claim[st];
    const to = (claimant !== host && W.allied(u.o, claimant)) ? claimant : u.o;   // liberate an ally's own land for the ally
    const first = to === u.o && claimant !== u.o && W.nations[u.o].occ[st] == null;
    W.setOwner(tl, to);
    const w = W.warOf(u.o, host); if (w) w.taken[u.o] = (w.taken[u.o] || 0) + 1;
    W.nations[host].lost++;
    if (claimant !== to && W.nations[to].occ[st] == null) W.nations[to].occ[st] = OCC_START;
    W.cleanOccupation();
    for (const a of W.units) if (a.type === 'air' && a.tile === tl && W.atWar(a.o, u.o)){ a.tile = W.nearestFriendly(a.o, tl) ?? a.tile; a.path = []; }
    W.emit('capture', {tile:tl, by:u.o, from:host, first, state:st});
    W.checkCapitulation(host, u.o);
  };
  W.march = hf => {                             // advance all marching units to continuous game time hf
    W.hf = hf;
    for (const u of [...W.units]){
      if (!u.path.length) continue;
      if (u.fight != null){
        if (W.hostilesAt(u.o, u.fight).length){ u.t0 = hf; continue; }
        u.fight = null; u.stepT = W.stepCost(u, u.path[0]); u.t0 = hf - u.stepT*.85;      // the ground is already half taken: follow through
      }
      let guard = 0;
      while (u.path.length && u.fight == null && hf >= u.t0 + (u.stepT || W.stepCost(u, u.path[0])) && guard++ < 12){
        const next = u.path[0];
        if (u.type !== 'air' && W.hostilesAt(u.o, next).length){ u.fight = next; u.t0 = hf; break; }
        u.t0 += (u.stepT || W.stepCost(u, next)); u.tile = next; u.path.shift();
        if (u.type === 'air'){ /* aircraft strike from the tile they end on */ }
        else W.capture(u);
        if (!W.units.includes(u)) break;
        if (u.path.length){
          if (!W.isPlayer(u.o) && !W.permitted(u.o, W.own[u.path[0]])){ u.path = []; break; }   // AI armies never trespass
          u.stepT = W.stepCost(u, u.path[0]); W.beginStep(u);
        }
      }
    }
  };
}

/* ================= combat: hourly battles with organisation, casualties, retreat and encirclement ================= */
function installCombat(W){
  const REG = W.REG;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const atkMod = tl => Math.sqrt(clamp(BIOMES[REG[tl].b].atk, .55, 1.3));
  const defMod = tl => Math.sqrt(clamp(BIOMES[REG[tl].b].def, .75, 2))*(W.cityTiles.has(tl) ? 1.25 : 1);
  const eff = u => .35 + .65*u.org;
  W.attackPower = (units, tl) => units.reduce((s, u) => s + u.n*UT(u.type).atk*eff(u)*(u.type === 'air' ? 1 : atkMod(tl)), 0);
  const homeMod = (u, tl) => W.claim[REG[tl].s] === u.o ? 1.3 : 1;      // defenders fight harder on their own soil
  W.defencePower = (units, tl) => units.reduce((s, u) => s + u.n*UT(u.type).def*eff(u)*defMod(tl)*homeMod(u, tl), 0);
  W.strength = units => units.reduce((s, u) => s + u.n*(UT(u.type).atk + UT(u.type).def)/2*eff(u), 0);
  W.battles = new Map();                       // tile -> {att:Set of ids, def:Set of ids, since}

  function hurt(units, power){                 // spread incoming fire over the units in proportion to their size
    const total = units.reduce((s, u) => s + u.n, 0); if (!total) return;
    for (const u of units){
      const share = power*(u.n/total);
      u.org = Math.max(0, u.org - .016*share/u.n);
      u.loss += .0075*share;
      while (u.loss >= 1 && u.n > 0){ u.loss -= 1; u.n--; }
      if (u.n <= 0) W.removeUnit(u);
    }
  }
  function retreat(u, from){
    const opts = REG[u.tile].a.filter(v => v !== from && (W.own[v] === u.o || W.allied(u.o, W.own[v])) && !W.hostilesAt(u.o, v).length);
    if (!opts.length){
      W.toast(u.o, `Our ${UT(u.type).name} were surrounded at ${REG[u.tile].n} and lost.`);
      W.removeUnit(u); return;
    }
    opts.sort((a, b) => Number(W.cityTiles.has(b)) - Number(W.cityTiles.has(a)));
    u.tile = opts[0]; u.path = []; u.fight = null; u.org = Math.max(u.org, .25); u.retreated = W.day;
  }

  const reach = new Map();                     // tile -> Map(tile within AIR_RANGE -> distance)
  W.inRange = from => {
    let d = reach.get(from); if (d) return d;
    d = new Map([[from, 0]]);
    for (const [t, n] of d) if (n < AIR_RANGE) for (const v of REG[t].a) if (!d.has(v)) d.set(v, n + 1);
    reach.set(from, d); return d;
  };
  W.strikeTile = a => {                        // the ordered target if it is still there and in range, else the best one in range
    const near = W.inRange(a.tile);
    if (a.strike != null){
      if (!W.hostilesAt(a.o, a.strike).length) a.strike = null;
      else if (near.has(a.strike)) return a.strike;
    }
    let best = null, score = Infinity;
    for (const u of W.units){
      if (u.type === 'air' || !near.has(u.tile) || !W.atWar(a.o, u.o)) continue;
      const s = near.get(u.tile) - (W.battles.has(u.tile) ? 100 : 0);        // support ground battles first
      if (s < score){ score = s; best = u.tile; }
    }
    return best;
  };
  W.orderStrike = (a, target) => {             // strike from here, or rebase to the closest friendly tile that can reach
    a.strike = target;
    if (W.inRange(a.tile).has(target)){ a.path = []; return true; }
    const from = W.inRange(a.tile), bases = [...W.inRange(target).keys()].filter(t => (W.own[t] === a.o || W.allied(a.o, W.own[t])) && !W.hostilesAt(a.o, t).length);
    const gap = t => from.get(t) ?? Math.hypot(REG[t].x - REG[a.tile].x, REG[t].y - REG[a.tile].y);
    bases.sort((x, y) => gap(x) - gap(y));
    return !!bases.length && W.order(a, bases[0]);
  };

  W.combatHour = () => {
    const fights = new Map();
    const get = t => { let f = fights.get(t); if (!f) fights.set(t, f = {att:[], def:[]}); return f; };
    for (const u of W.units){                  // hostile ground units sharing a tile (e.g. war declared while side by side)
      if (u.type === 'air' || u.fight != null || W.own[u.tile] === u.o) continue;
      if (W.atWar(u.o, W.own[u.tile]) && W.hostilesAt(u.o, u.tile).length){ u.fight = u.tile; if (!u.path.length) u.path = [u.tile]; }
    }
    for (const u of W.units) if (u.fight != null && u.type !== 'air') get(u.fight).att.push(u);
    for (const [tl, f] of fights){
      f.def = W.units.filter(d => d.type !== 'air' && d.tile === tl && d.fight !== tl && f.att.some(a => W.atWar(a.o, d.o)));
      if (!f.def.length) continue;
      const ap = W.attackPower(f.att, tl), dp = W.defencePower(f.def, tl);
      hurt(f.def, ap); hurt(f.att, dp);
      for (const u of f.att) if (W.units.includes(u) && u.org <= .25){
        u.fight = null; u.path = []; W.toast(u.o, `Our attack on ${REG[tl].n} stalled.`);
      }
      for (const u of f.def) if (W.units.includes(u) && u.org <= .2){
        const from = f.att[0]?.tile; if (u.fight != null) u.fight = null; retreat(u, from);
      }
    }
    for (const a of [...W.units]){             // air wings fly strikes against enemy ground troops within range of their base
      if (a.type !== 'air') continue;
      a.striking = null;
      if (a.org <= .3) a.resting = true; else if (a.org >= .7) a.resting = false;
      if (a.path.length || a.resting) continue;
      const tl = W.strikeTile(a); if (tl == null) continue;
      a.striking = tl;
      const foes = W.hostilesAt(a.o, tl), flak = W.defencePower(foes, tl)*.1;
      for (const u of foes) u.struck = W.hi;                    // no rest under bombardment
      hurt(foes, W.attackPower([a], tl)*3); hurt([a], flak);
      for (const u of foes) if (W.units.includes(u) && u.org <= .2 && u.fight == null) retreat(u, -1);
    }
    W.battles = new Map([...fights].filter(([, f]) => f.def.length));
    for (const u of W.units){                  // rest and refit
      if (u.fight != null || u.striking != null || u.struck === W.hi) continue;
      u.org = Math.min(1, u.org + (u.path.length ? .006 : W.own[u.tile] === u.o ? .018 : .01));
    }
  };
}

/* ================= rules: economy, building, recruiting, occupation, annexation, surrender, the clock ================= */
function installRules(W){
  const REG = W.REG;
  W.income = id => { const n = W.nations[id];
    return .02 + .03*n.fac.civ + .01*n.fac.mil + .005*n.fac.sup + .01*W.citiesOf(id).length + .02*W.portCount(id); };
  W.divisions = id => W.units.reduce((s, u) => s + (u.o === id ? u.n : 0), 0);

  W.canFactory = (id, tl) => W.own[tl] === id && !W.cityTiles.has(tl) && !W.fact.has(tl);
  W.canPort = (id, tl) => W.own[tl] === id && W.coast.has(tl) && !W.ports.has(tl);
  const bumpOcc = (id, tl, amt) => { const st = REG[tl].s, n = W.nations[id];
    if (W.claim[st] !== id) n.occ[st] = Math.min(100, (n.occ[st] ?? OCC_START) + amt); };
  W.buildFactory = (id, tl) => {
    const n = W.nations[id]; if (!W.canFactory(id, tl) || n.money < FACT_COST) return false;
    n.money -= FACT_COST; W.fact.add(tl); n.fac.free++; bumpOcc(id, tl, 5); return true;
  };
  W.buildPort = (id, tl) => {
    const n = W.nations[id]; if (!W.canPort(id, tl) || n.money < PORT_COST) return false;
    n.money -= PORT_COST; W.ports.add(tl); bumpOcc(id, tl, 5); return true;
  };
  W.recruit = (id, type, tl) => {
    const n = W.nations[id], t = UT(type);
    if (W.own[tl] !== id || n.mp < t.mp || n.money < t.cost || W.hostilesAt(id, tl).length) return null;
    n.mp -= t.mp; n.money -= t.cost; return W.newUnit(id, type, tl);
  };

  W.cleanOccupation = () => {                  // occupation stability only exists while the nation holds land there
    for (const n of Object.values(W.nations)) for (const st in n.occ){
      if (W.claim[st] === n.id || !W.stateTiles[st].some(t => W.own[t] === n.id)) delete n.occ[st];
    }
  };
  W.holdsAll = (id, st) => W.stateTiles[st].every(t => W.own[t] === id);
  W.canAnnex = (id, st) => W.claim[st] !== id && W.holdsAll(id, st) && (W.nations[id].occ[st] ?? 0) >= ANNEX_STAB && W.nations[id].pp >= COST_ANNEX;
  W.annex = (id, st) => {
    if (!W.canAnnex(id, st)) return false;
    const n = W.nations[id], loser = W.claim[st];
    n.pp -= COST_ANNEX; W.claim[st] = id; delete n.occ[st]; W.ver++;
    const old = W.nations[loser];
    if (old.alive && !Object.keys(W.claim).some(s => W.claim[s] === loser)) W.eliminate(loser, id);
    W.log(`${NAME(id)} annexed ${NAME(st)}.`, [id, st]); W.emit('annex', {by:id, state:st});
    return true;
  };

  W.eliminate = (loser, victor) => {
    const n = W.nations[loser]; if (!n.alive) return;
    for (const t of [...W.tilesOf(loser)]){
      W.setOwner(t, victor);
      const st = REG[t].s; if (W.claim[st] !== victor && W.nations[victor].occ[st] == null) W.nations[victor].occ[st] = OCC_START;
    }
    for (const u of [...W.units]) if (u.o === loser) W.removeUnit(u);
    for (const o of [...n.wars]){ n.wars.delete(o); W.nations[o].wars.delete(loser); delete W.warInfo[loser < o ? loser + o : o + loser]; }
    for (const m of Object.values(W.nations)){ delete m.goals[loser]; m.access.delete(loser); W.pacts.delete(m.id < loser ? m.id + loser : loser + m.id); }
    n.alive = false; n.goals = {}; n.occ = {}; W.cleanOccupation();
    W.log(`${NAME(loser)} surrendered to ${NAME(victor)}.`, [victor, loser]); W.emit('capitulate', {loser, victor});
  };
  W.checkCapitulation = (id, by) => {
    const n = W.nations[id]; if (!n.alive) return;
    const home = []; for (const st in W.claim) if (W.claim[st] === id) home.push(...W.stateTiles[st]);
    const held = home.filter(t => W.own[t] === id).length;
    const capLost = W.own[W.capTile[id]] !== id;
    const beaten = !W.tilesOf(id).length || (capLost && (held/Math.max(1, home.length) < .25 || !W.divisions(id)));
    if (!beaten) return;
    const count = {}; for (const t of home){ const o = W.own[t]; if (o !== id && W.atWar(id, o)) count[o] = (count[o] || 0) + 1; }
    const victor = Object.keys(count).sort((a, b) => count[b] - count[a])[0] || by;
    W.eliminate(id, victor);
  };

  /* ---- incidents: the small frictions and favours that move peace levels up and down ---- */
  W.nextIncident = 3;
  const pick = a => a[Math.floor(W.rng()*a.length)];
  W.incident = () => {
    const alive = W.alive(); if (alive.length < 2) return;
    const P = W.player && W.nations[W.player].alive ? W.player : null;
    const a = (P && W.rng() < .35) ? P : pick(alive).id, near = W.neighbours(a);
    if (!near.length) return;
    const b = pick(near), roll = W.rng(), war = W.atWar(a, b);
    let ev;
    if (roll < .36 && !W.allied(a, b)) ev = {kind:'border', a:b, b:a, peace:-9};
    else if (roll < .56 && !W.allied(a, b)) ev = {kind:'water', a, b, peace:-7};
    else if (roll < .68 && !war) ev = {kind:'trade', a, b, peace:8};
    else if (roll < .76 && !war) ev = {kind:'convoy', a:b, b:a, peace:6};
    else ev = {kind:'local', a, b:a, peace:0, flavour:Math.floor(W.rng()*5)};
    if (ev.peace) W.addPeace(ev.a, ev.b, ev.peace);
    W.emit('incident', ev);
  };

  W.dayTick = () => {
    W.day++;
    if (W.day >= W.nextIncident){ W.incident(); W.nextIncident = W.day + 3 + Math.floor(W.rng()*4); }
    for (let k = 0; k < 2; k++) if (W.rng() < .5){           // unreported frictions between other neighbours
      const a = pick(W.alive()).id, near = W.neighbours(a).filter(o => !W.isPlayer(o) && !W.isPlayer(a));
      if (near.length){ const b = pick(near); if (!W.allied(a, b) && !W.atWar(a, b)) W.addPeace(a, b, W.rng() < .68 ? -5 : 5); }
    }
    for (const n of W.alive()){
      n.pp = Math.min(400, n.pp + 2); n.money += W.income(n.id);
      n.mp += 1200 + 12*W.tilesOf(n.id).length;
      n.mp = Math.min(n.mp, 600000);
      if (W.day % 2 === 0) for (const st in n.occ) n.occ[st] = Math.min(100, n.occ[st] + 1);
      if (!W.isPlayer(n.id) && W.day % 5 === 0) n.sstab = Math.min(100, n.sstab + 1);
    }
    W.goalTick(); W.driftPeace();
  };
  W.hourTick = () => {
    W.hi++; W.combatHour();
    if (W.hi % 24 === 10) W.dayTick();          // the game starts at 14:00, so this fires at midnight
    if (W.ai) W.ai.hour();
  };
}

