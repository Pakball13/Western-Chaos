'use strict';
// AI engine that runs every computer-controlled state (no DOM)
/* ================= AI: temperament ================= */
// Every computer state gets traits from its ideology plus some luck, so no two games play the same way.
const TEMPERAMENT = {
  Liberal:     {aggression:.30, caution:.60, industry:.70, diplomacy:.75},
  Conservative:{aggression:.55, caution:.55, industry:.55, diplomacy:.50},
  Libertarian: {aggression:.35, caution:.70, industry:.65, diplomacy:.40},
  Populist:    {aggression:.75, caution:.35, industry:.40, diplomacy:.35},
  Nonaligned:  {aggression:.45, caution:.50, industry:.60, diplomacy:.60}
};
function makePersonality(id, rng){
  const base = TEMPERAMENT[R(id).ideo], p = {};
  for (const k in base) p[k] = Math.max(.05, Math.min(.95, base[k] + (rng() - .5)*.3));
  p.title = p.aggression > .62 ? 'Expansionist' : p.diplomacy > .65 ? 'Diplomat' : p.industry > .65 ? 'Builder' : p.caution > .62 ? 'Guarded' : 'Opportunist';
  return p;
}

/* ================= AI: reading the situation ================= */
function installAssessment(W, AI){
  // Military weight of a nation: the army it has, plus a smaller share for what its economy can raise.
  AI.army = id => W.strength(W.units.filter(u => u.o === id));
  AI.potential = id => { const n = W.nations[id];
    return Math.min(n.money, 8)*.8 + W.factoryCount(id)*.5 + W.citiesOf(id).length*.4; };
  AI.power = id => AI.army(id) + AI.potential(id);
  AI.sidePower = ids => ids.reduce((s, i) => s + AI.power(i), 0);
  AI.side = (id, against) => [id, ...W.alliesOf(id).filter(a => a !== against && !W.allied(a, against))];
  AI.borders = (a, b) => (W.borderMap(a)[b] || 0) > 0;

  // 0 = harmless, 1+ = could hurt us badly. Counts strength, closeness, hostility and whether they are preparing.
  AI.threat = (me, them) => {
    const ratio = AI.power(them)/Math.max(1, AI.power(me));
    const close = AI.borders(me, them) ? 1 : .2;
    const hostility = (100 - W.getPeace(me, them))/100;
    let t = ratio*close*hostility;
    if (W.nations[them].goals[me]) t += .8;
    if (W.atWar(me, them)) t += 1.5;
    if (W.allied(me, them)) t = 0;
    return t;
  };
  AI.threats = me => W.neighbours(me).map(id => ({id, t:AI.threat(me, id)})).sort((a, b) => b.t - a.t);

  // What taking a state is worth: cities, industry, land.
  AI.worth = id => W.citiesOf(id).length*2 + W.factoryCount(id)*1.2 + W.portCount(id)*1.5 + W.tilesOf(id).length*.15;

  // Tiles of `id` that touch someone else, grouped by neighbour.
  AI.frontier = id => {
    const by = {};
    for (const t of W.tilesOf(id)) for (const j of W.REG[t].a){
      const o = W.own[j]; if (o === id) continue;
      (by[o] = by[o] || new Set()).add(t);
    }
    return by;
  };
  // Tile steps from a set of seed tiles, through land `id` may walk on.
  AI.distances = (id, seeds) => {
    const d = new Int16Array(W.N).fill(999), q = [...seeds];
    for (const s of q) d[s] = 0;
    for (let i = 0; i < q.length; i++) for (const v of W.REG[q[i]].a)
      if (d[v] === 999 && W.permitted(id, W.own[v])){ d[v] = d[q[i]] + 1; q.push(v); }
    return d;
  };
}

/* ================= AI: statecraft — goodwill, pacts, war goals, declarations, peace ================= */
function installStatecraft(W, AI){
  const PLAYER_GRACE = 75, AI_GRACE = 20;       // nobody starts scheming on day one

  /* would `them` accept a proposal from `from`? used for AI-to-AI and for the player's buttons */
  AI.accepts = (them, from, what) => {
    const p = AI.mind(them), peace = W.getPeace(them, from), n = W.nations[them];
    if (W.atWar(them, from) && what !== 'peace') return false;
    if (what === 'access') return peace >= 48 && !n.goals[from];
    if (what === 'pact') return !n.goals[from] && peace >= 84 - p.diplomacy*12 - (AI.commonThreat(them, from) ? 12 : 0)
                             + ([...W.nations[from].wars].some(f => f !== them && !W.atWar(them, f)) ? 8 : 0)      // signing means joining their war
                             && W.alliesOf(them).length < 2 && W.alliesOf(from).length < 3;
    if (what === 'peace') return AI.peaceWish(them, from) > 0;
    return false;
  };
  AI.commonThreat = (a, b) => W.alive().some(n => n.id !== a && n.id !== b && AI.threat(a, n.id) > .55 && AI.threat(b, n.id) > .4);

  /* how much `me` wants to stop fighting `foe` (positive = yes) */
  AI.peaceWish = (me, foe) => {
    const info = W.warOf(me, foe); if (!info) return 1;
    const age = W.day - info.start, p = AI.mind(me);
    if (age < 20) return -1;
    const ratio = AI.sidePower(AI.side(me, foe))/Math.max(1, AI.sidePower(AI.side(foe, me)));
    const won = info.taken[me] || 0, lost = info.taken[foe] || 0;
    let wish = (1 - ratio)*1.6 + (lost - won)*.08 + Math.max(0, age - 75)*.006 - p.aggression*.25;
    if (W.nations[me].wars.size > 1) wish += .4;
    if (won > 4 && ratio > 1.1) wish -= .8;                       // winning: press on
    if (W.citiesOf(foe).length <= 1 && ratio > 1.3) wish -= 1;     // finish them
    return wish;
  };

  /* score a possible war. Returns -Infinity when it would be foolish. */
  AI.warAppetite = (me, them) => {
    const p = AI.mind(me), peace = W.getPeace(me, them), n = W.nations[me];
    const limit = 30 + p.aggression*22;                             // only hostile relations lead to war
    if (peace > limit || !W.canDeclare(me, them) || !AI.borders(me, them)) return -Infinity;
    if (W.isPlayer(them) && W.day < PLAYER_GRACE) return -Infinity;
    if (W.isPlayer(them) && (W.nations[them].wars.size || W.alive().some(o => o.id !== me && o.goals[them]))) return -Infinity;   // never gang up on the player
    const mine = AI.sidePower(AI.side(me, them));
    let theirs = AI.sidePower(AI.side(them, me));
    if (W.nations[them].wars.size) theirs *= .65;                   // they are busy elsewhere
    const ratio = mine/Math.max(1, theirs);
    const need = 1.05 + p.caution*.55;
    if (ratio < need) return -Infinity;
    const dogpile = W.alive().filter(o => o.id !== me && (W.atWar(o.id, them) || o.goals[them])).length;
    const exposed = AI.threats(me).filter(x => x.id !== them && x.t > .7).length;
    return (limit - peace)/18 + Math.min(1.5, ratio - need) + AI.worth(them)/30 + p.aggression - exposed*.5
      - dogpile*(W.isPlayer(them) ? .7 : .25) - n.wars.size*2;
  };

  AI.statecraft = me => {
    const n = W.nations[me], p = AI.mind(me), threats = AI.threats(me);

    /* 1. ongoing wars: look for a way out when it stops paying */
    for (const foe of [...n.wars]){
      const wish = AI.peaceWish(me, foe);
      if (wish <= .15) continue;
      if (W.isPlayer(foe)){
        if (W.day - (n.lastOffer || -99) >= 30){ n.lastOffer = W.day; W.emit('offer', {kind:'peace', from:me}); }
      } else if (AI.accepts(foe, me, 'peace')) W.makePeace(me, foe);
    }

    /* 2. a war goal in hand: declare if it still makes sense, otherwise hold it */
    for (const t in n.goals){
      const g = n.goals[t];
      if (W.getPeace(me, t) >= 55){ delete n.goals[t]; W.log(`${NAME(me)} dropped its claim against ${NAME(t)}.`, [me, t]); continue; }
      if (!g.done || n.wars.size) continue;
      const ratio = AI.sidePower(AI.side(me, t))/Math.max(1, AI.sidePower(AI.side(t, me))*(W.nations[t].wars.size ? .65 : 1));
      if (ratio >= .95 + p.caution*.35 && AI.borders(me, t)) W.declareWar(me, t, {cause:'goal'});
    }

    /* 3. pick a new war goal, one at a time */
    if (!n.wars.size && !Object.keys(n.goals).length && W.day >= AI_GRACE && n.pp >= COST_JUSTIFY){
      const schemers = W.alive().filter(o => Object.keys(o.goals).length).length;
      let best = null, score = .6;
      for (const t of W.neighbours(me)){
        const s = AI.warAppetite(me, t) + (W.rng() - .5)*.3;
        if (s > score){ score = s; best = t; }
      }
      if (best && schemers < 4 && W.rng() < .25 + p.aggression*.5) W.startGoal(me, best);
    }

    if (Object.keys(n.occ).length && n.pp < COST_ANNEX + 30) return;        // save political power to annex conquests

    /* 4. afraid of someone: make friends, or calm them down */
    const top = threats[0];
    if (top && top.t > .45){
      const friend = W.alive().filter(o => o.id !== me && o.id !== top.id && !W.allied(me, o.id) && !W.atWar(me, o.id))
        .sort((a, b) => W.getPeace(me, b.id) - W.getPeace(me, a.id))
        .find(o => AI.threat(o.id, top.id) > .25 || AI.borders(o.id, top.id));
      if (friend && W.alliesOf(me).length < 2){
        if (W.isPlayer(friend.id)){
          if (W.getPeace(me, friend.id) >= 65 && W.day - (n.lastOffer || -99) >= 45){ n.lastOffer = W.day; W.emit('offer', {kind:'pact', from:me, against:top.id}); }
        } else if (AI.accepts(friend.id, me, 'pact') && AI.accepts(me, friend.id, 'pact')) W.formPact(me, friend.id);
        else if (n.pp >= COST_IMPROVE + 20){ n.pp -= COST_IMPROVE; W.addPeace(me, friend.id, 8 + p.diplomacy*6); }
      }
      const weaker = AI.power(me) < AI.power(top.id)*.8;
      if (weaker && !W.atWar(me, top.id) && n.pp >= COST_IMPROVE + 10 && W.rng() < p.diplomacy){
        n.pp -= COST_IMPROVE; W.addPeace(me, top.id, 6 + p.diplomacy*6);
      }
    }

    /* 5. goodwill visits for the diplomatically minded */
    if (n.pp > 140 && W.rng() < p.diplomacy*.3){
      const near = W.neighbours(me).filter(o => !W.atWar(me, o) && !n.goals[o]).sort((a, b) => W.getPeace(me, b) - W.getPeace(me, a));
      if (near.length){ n.pp -= COST_IMPROVE; W.addPeace(me, near[0], 6); }
    }
  };
}

/* ================= AI: industry and recruitment ================= */
function installHomefront(W, AI){
  // How many divisions a state is willing to keep under arms.
  AI.armyCap = id => {
    const n = W.nations[id], tense = n.wars.size ? 1.35 : (AI.threats(id)[0]?.t > .6 || Object.keys(n.goals).length) ? 1.15 : .85;
    return Math.round((4 + W.factoryCount(id)*1.3 + W.tilesOf(id).length*.18 + W.citiesOf(id).length*.6)*tense);
  };

  // Choose the unit type that moves the army furthest from its ideal mix.
  AI.wantedType = id => {
    const n = W.nations[id], count = {inf:0, arm:0, art:0, air:0}; let total = 0;
    for (const u of W.units) if (u.o === id){ count[u.type] += u.n; total += u.n; }
    const mix = {inf:.6, arm:.2, art:.15, air:.05};
    let rough = 0, tiles = 0;                                  // mountains and deserts favour guns and boots over armour
    for (const foe of (n.wars.size ? n.wars : AI.threats(id).slice(0, 1).map(x => x.id)))
      for (const t of W.tilesOf(foe)){ tiles++; if (W.REG[t].b === 4 || W.REG[t].b === 3) rough++; }
    if (tiles && rough/tiles > .5){ mix.arm = .12; mix.art = .2; mix.inf = .63; }
    if (W.factoryCount(id) < 3) mix.air = 0;
    return Object.keys(mix).sort((a, b) => (mix[b] - count[b]/Math.max(1, total)) - (mix[a] - count[a]/Math.max(1, total)))[0];
  };

  // New troops appear at a safe city closest to where they are needed.
  AI.musterTile = id => {
    const n = W.nations[id];
    const spots = [...new Set([...W.citiesOf(id).filter(c => W.claim[c.s] === id).map(c => c.p), W.capitalOf(id)])]
      .filter(t => t != null && !W.hostilesAt(id, t).length);
    if (!spots.length) return null;
    const foe = n.wars.size ? [...n.wars][0] : AI.threats(id)[0]?.id;
    const front = foe ? AI.frontier(id)[foe] : null;
    if (!front) return spots[0];
    const d = AI.distances(id, front);
    return spots.sort((a, b) => Math.abs(d[a] - 2) - Math.abs(d[b] - 2))[0];
  };

  AI.factorySite = id => {
    const front = new Set(Object.values(AI.frontier(id)).flatMap(s => [...s]));
    const free = W.tilesOf(id).filter(t => W.canFactory(id, t));
    const safe = free.filter(t => !front.has(t));
    const occupied = free.filter(t => W.claim[W.REG[t].s] !== id);        // building there speeds up annexation
    const n = W.nations[id];
    const urgent = occupied.filter(t => (n.occ[W.REG[t].s] ?? 100) < ANNEX_STAB && W.holdsAll(id, W.REG[t].s));
    const pool = urgent.length ? urgent : safe.length ? safe : free;
    return pool.length ? pool[Math.floor(W.rng()*pool.length)] : null;
  };

  AI.homefront = me => {
    const n = W.nations[me], p = AI.mind(me);
    let divs = W.divisions(me);
    const cap = AI.armyCap(me), danger = n.wars.size > 0 || (AI.threats(me)[0]?.t > .8);

    /* occupied states nearly ready to annex get factories first */
    for (const st in n.occ) if (W.holdsAll(me, st) && n.occ[st] < ANNEX_STAB && n.money >= FACT_COST + .2){
      const site = W.stateTiles[st].find(t => W.canFactory(me, t));
      if (site != null) W.buildFactory(me, site);
    }
    /* peacetime investment */
    const factories = W.factoryCount(me), wantFactory = factories < 4 + p.industry*10;
    if (!danger && wantFactory && n.money >= FACT_COST + .25 && W.rng() < p.industry){
      const site = AI.factorySite(me); if (site != null) W.buildFactory(me, site);
    }
    if (W.tilesOf(me).some(t => W.canPort(me, t)) && n.money > PORT_COST + 1.5 && !danger){
      W.buildPort(me, W.tilesOf(me).find(t => W.canPort(me, t)));
    }
    /* recruit: as fast as money allows in danger, slowly otherwise */
    let orders = danger ? 3 : 1;
    while (orders-- > 0 && divs < cap){
      let type = AI.wantedType(me);
      if (n.money < UT(type).cost) type = 'inf';
      const tile = AI.musterTile(me);
      if (tile == null || !W.recruit(me, type, tile)) break;
      divs++;
    }
    /* rich and fully armed: keep building */
    if (divs >= cap && n.money > 3){ const site = AI.factorySite(me); if (site != null) W.buildFactory(me, site); }
    /* factory allocation: war favours arms, peace favours construction */
    const total = n.fac.mil + n.fac.civ + n.fac.sup + n.fac.free;
    const mil = Math.round(total*(n.wars.size ? .6 : .3));
    n.fac = {mil, civ:total - mil, sup:0, free:0};
    /* integrate conquered states */
    for (const st in n.occ) if (W.canAnnex(me, st)) W.annex(me, st);
  };
}

/* ================= AI: the general staff ================= */
// Runs every few hours: falls back with tired troops, defends what matters, masses against weak points and strikes.
function installGeneralStaff(W, AI){
  const REG = W.REG;
  const tileValue = t => (W.cityTiles.has(t) ? 4 : 0) + (W.capTile[REG[t].s] === t ? 6 : 0) + (W.fact.has(t) ? 2 : 0) + (W.ports.has(t) ? 2 : 0);

  const busy = u => u.fight != null || u.path.length > 0;
  const goalOf = u => u.path.length ? u.path[u.path.length - 1] : u.tile;
  const march = (me, u, dest) => goalOf(u) === dest || W.order(u, dest, {strict:true});

  /* split big stacks so the army can be in more than one place */
  function organise(me, units, size){
    for (const u of [...units]){
      if (busy(u) || u.type === 'air') continue;
      while (u.n > size + 1){ const part = Math.min(size, u.n - size); u.n -= part; const nu = W.newUnit(me, u.type, u.tile, part); nu.org = u.org; units.push(nu); }
    }
    const seen = new Map();                                      // and merge remnants standing together
    for (const u of [...units]){
      if (busy(u)) continue;
      const k = u.tile + u.type, o = seen.get(k);
      if (o && o.n + u.n <= size){ o.org = (o.org*o.n + u.org*u.n)/(o.n + u.n); o.n += u.n; W.removeUnit(u); units.splice(units.indexOf(u), 1); }
      else seen.set(k, u);
    }
  }

  /* send the nearest free troops to a tile until it has `need` strength */
  function reinforce(me, pool, tile, need, dist){
    let have = W.strength(W.units.filter(u => u.o === me && !pool.has(u) && goalOf(u) === tile));
    const order = [...pool].sort((a, b) => dist[a.tile] - dist[b.tile]);
    for (const u of order){
      if (have >= need) break;
      if (dist[u.tile] >= 999) continue;
      if (march(me, u, tile)){ have += W.strength([u]); pool.delete(u); }
    }
    return have;
  }

  function airOps(me, air, foes){
    const targets = W.units.filter(u => foes.has(u.o) && u.type !== 'air');
    for (const a of air){
      if (a.org < .5){ const home = W.capitalOf(me); if (home != null && a.tile !== home) march(me, a, home); continue; }
      if (busy(a) || !targets.length) continue;
      targets.sort((x, y) => (Number(W.battles.has(y.tile)) - Number(W.battles.has(x.tile))) || y.n*UT(y.type).atk - x.n*UT(x.type).atk);
      if (W.strikeTile(a) != null) continue;                        // already has something in range
      W.orderStrike(a, targets[0].tile);
    }
  }

  AI.command = me => {
    const n = W.nations[me], p = AI.mind(me);
    const units = W.unitsOf(me); if (!units.length) return;
    const atWar = n.wars.size > 0;
    organise(me, units, atWar ? 4 : 5);
    const air = units.filter(u => u.type === 'air');
    const ground = units.filter(u => u.type !== 'air');

    if (!atWar) return peacetime(me, ground, air);

    const foes = n.wars;
    const foeUnits = W.units.filter(u => foes.has(u.o) && u.type !== 'air');
    const at = new Map(); for (const u of foeUnits) (at.get(u.tile) || at.set(u.tile, []).get(u.tile)).push(u);
    airOps(me, air, foes);

    /* tired units pull back one tile to recover */
    const pool = new Set();
    for (const u of ground){
      if (u.fight != null){ if (u.org < .35){ W.stop(u); } continue; }
      if (u.org < .45){
        if (!u.path.length && REG[u.tile].a.some(j => at.has(j))){
          const back = REG[u.tile].a.find(j => W.own[j] === me && !REG[j].a.some(k => at.has(k)));
          if (back != null) march(me, u, back);
        }
        continue;
      }
      if (W.day - (u.retreated ?? -9) < 3) continue;          // just routed: regroup before going back in
      pool.add(u);
    }

    const enemyFront = new Set(), ourFront = new Set();
    for (const t of W.tilesOf(me)) for (const j of REG[t].a) if (foes.has(W.own[j])){ ourFront.add(t); enemyFront.add(j); }
    const distTo = t => AI.distances(me, [t]);

    /* 1. retake lost cities and keep a guard on the capital */
    const cap = W.capitalOf(me);
    if (cap != null){
      const danger = foeUnits.filter(u => REG[cap].a.includes(u.tile) || u.tile === cap || goalOf(u) === cap);
      const need = Math.max(1.2, W.strength(danger)*.9);
      reinforce(me, pool, cap, need, distTo(cap));
    }

    /* 2. hold the front where the enemy actually presses, cities first */
    const pressed = [...ourFront].map(t => {
      const near = REG[t].a.flatMap(j => at.get(j) || []);
      return {t, near:W.strength(near), v:tileValue(t)};
    }).filter(x => x.near > 0).sort((a, b) => (b.v*2 + b.near) - (a.v*2 + a.near));
    const defensive = AI.sidePower([me]) < AI.sidePower([...foes])*(.75 + p.caution*.2);
    for (const x of pressed.slice(0, defensive ? 8 : 4)){
      if (!pool.size) break;
      reinforce(me, pool, x.t, x.near*(defensive ? .8 : .45), distTo(x.t));
    }

    /* 3. attack: choose targets worth having that we can actually overwhelm */
    const targets = [...enemyFront].map(t => {
      const def = at.get(t) || [], dp = W.defencePower(def, t);
      const friends = REG[t].a.filter(j => W.own[j] === me).length;          // encircling ground is easier to take and hold
      const capitalBonus = W.capTile[W.claim[REG[t].s]] === t ? 8 : 0;
      const reclaim = W.claim[REG[t].s] === me ? 3 : 0;
      return {t, def, dp, score:(2 + tileValue(t) + capitalBonus + reclaim + friends*1.3)/(1 + dp*.7)};
    }).sort((a, b) => b.score - a.score);
    const edge = 1.15 + p.caution*.35;
    let fronts = 0;
    for (const tg of targets){
      if (!pool.size || fronts >= 4) break;
      const d = AI.distances(me, REG[tg.t].a.filter(j => W.own[j] === me || W.permitted(me, W.own[j])));
      d[tg.t] = 0;
      const ready = [...pool].filter(u => d[u.tile] <= 7).sort((a, b) => d[a.tile] - d[b.tile]);
      if (!ready.length) continue;
      if (!tg.def.length){                                     // empty tile: one fast unit is enough
        const u = ready.slice(0, 4).sort((a, b) => d[a.tile] - d[b.tile] || UT(b.type).spd - UT(a.type).spd)[0];
        if (W.order(u, tg.t, {strict:true})){ pool.delete(u); fronts += .34; }
        continue;
      }
      const force = []; let ap = 0;
      for (const u of ready){ force.push(u); ap += W.attackPower([u], tg.t); if (ap >= tg.dp*edge*1.25) break; }
      if (ap < tg.dp*edge && defensive) continue;
      if (ap < tg.dp*edge){                                    // not enough yet: gather next to the target first
        const stage = REG[tg.t].a.filter(j => W.own[j] === me).sort((a, b) => tileValue(b) - tileValue(a))[0];
        if (stage != null){ for (const u of force){ march(me, u, stage); pool.delete(u); } fronts++; }
        continue;
      }
      const near = force.filter(u => d[u.tile] <= 2);
      const nearPower = W.attackPower(near, tg.t);
      if (nearPower >= tg.dp*edge){ for (const u of force) if (W.order(u, tg.t, {strict:true})) pool.delete(u); }
      else {                                                   // march up together, then strike
        const stage = REG[tg.t].a.filter(j => W.own[j] === me)[0];
        for (const u of force){ march(me, u, stage ?? tg.t); pool.delete(u); }
      }
      fronts++;
    }

    /* 4. everyone left over moves up toward the fighting */
    const lines = [...ourFront];
    if (lines.length){
      lines.sort((a, b) => tileValue(b) - tileValue(a));
      let i = 0;
      for (const u of pool){ if (!busy(u) && !ourFront.has(u.tile)) march(me, u, lines[i++ % lines.length]); }
    }
  };

  /* peacetime: garrison the capital, face the most worrying neighbour */
  function peacetime(me, ground, air){
    const n = W.nations[me];
    const threats = AI.threats(me).filter(x => x.t > .25 || n.goals[x.id]);
    const home = W.capitalOf(me);
    for (const a of air) if (!busy(a) && home != null && a.tile !== home) march(me, a, home);
    const idle = ground.filter(u => !busy(u)); if (!idle.length) return;
    const goalTargets = Object.keys(n.goals);
    const watch = goalTargets.length ? goalTargets : threats.slice(0, 2).map(x => x.id);
    if (!watch.length) return;
    const front = AI.frontier(me);
    const posts = watch.flatMap(id => [...(front[id] || [])]).sort((a, b) => tileValue(b) - tileValue(a)).slice(0, 5);
    if (!posts.length) return;
    let i = 0;
    for (const u of idle){
      if (u.tile === home && ground.filter(x => x.tile === home).length <= 1) continue;    // leave a guard
      if (posts.includes(u.tile)) continue;
      march(me, u, posts[i++ % posts.length]);
    }
  }
}

/* ================= AI: director — one brain per computer state, taking turns ================= */
function createAI(W){
  const AI = {minds:{}};
  for (const r of ROSTER) AI.minds[r.id] = makePersonality(r.id, W.rng);
  AI.mind = id => AI.minds[id];
  installAssessment(W, AI);
  installStatecraft(W, AI);
  installHomefront(W, AI);
  installGeneralStaff(W, AI);

  const order = ROSTER.map(r => r.id);
  AI.hour = () => {                             // spread the work over the day so no single frame does everything
    order.forEach((id, i) => {
      const n = W.nations[id]; if (!n.alive || W.isPlayer(id)) return;
      const slot = (W.hi + i) % 24;
      if (n.wars.size ? (W.hi + i) % 4 === 0 : slot % 12 === 3) AI.command(id);
      if (slot === 0 && (W.day + i) % 2 === 0) AI.homefront(id);
      if (slot === 12 && (W.day + i) % 4 === 0) AI.statecraft(id);
    });
  };
  W.ai = AI;
  return AI;
}

