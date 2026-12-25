'use strict';
// Local save files (.wcgamestate): readable JSON, economy first, then countries, provinces, diplomacy and troops.
const SAVE_VERSION = 1;

/* short lists and records stay on one line so the file is easy to read and edit */
function pretty(v, pad = ''){
  const flat = JSON.stringify(v);
  if (v === null || typeof v !== 'object' || flat.length <= 100) return flat;
  const inner = pad + '  ';
  if (Array.isArray(v)) return '[\n' + v.map(x => inner + pretty(x, inner)).join(',\n') + '\n' + pad + ']';
  return '{\n' + Object.entries(v).filter(([, x]) => x !== undefined).map(([k, x]) => inner + JSON.stringify(k) + ': ' + pretty(x, inner)).join(',\n') + '\n' + pad + '}';
}

function makeSave(){
  const list = s => [...s], tileName = t => `${t} ${REG[t].n}`, p = me();
  const countries = {}, provinces = {};
  for (const n of Object.values(W.nations)){
    countries[n.id] = {name:NAME(n.id), alive:n.alive, politicalPower:n.pp, manpower:n.mp, money:n.money, stability:n.sstab, factories:n.fac,
      legalStates:Object.keys(W.claim).filter(st => W.claim[st] === n.id), occupation:n.occ, warGoals:n.goals, militaryAccess:list(n.access), provincesLost:n.lost, lastOffer:n.lastOffer};
    if (n.alive) provinces[n.id] = W.tilesOf(n.id).map(tileName);
  }
  return {
    format:'wcgamestate', version:SAVE_VERSION,
    about:`${NAME(S.player)}, ${S.date.getUTCDate()} ${MONTHS[S.date.getUTCMonth()]} ${S.date.getUTCFullYear()}`,
    player:{country:S.player, money:p.money, factories:p.fac, factoriesBuilt:W.factoryCount(S.player), manpower:p.mp, politicalPower:p.pp, stability:p.sstab, americanStability:S.stab,
      ideology:S.dot, faction:S.faction, focus:S.focus, decisions:list(S.decDone), research:{done:list(S.done), active:S.active, progress:S.progress, selected:S.techSel}},
    countries, provinces,
    factories:list(W.fact).map(tileName), ports:list(W.ports).map(tileName),
    pacts:list(W.pacts).map(k => [k.slice(0, 2), k.slice(2)]),
    wars:W.warInfo, truces:W.truce, relations:W.peace, relationsBaseline:W.baseline, envoys:improvedAt.get(W) || {},
    units:W.units.map(u => ({id:u.id, owner:u.o, type:u.type, tile:u.tile, strength:u.n, readiness:u.org, loss:u.loss, path:u.path, t0:u.t0, stepT:u.stepT, fight:u.fight,
      strike:u.strike ?? null, resting:u.resting, retreated:u.retreated, rolled:u.ord ? list(u.ord.rolled) : null})),
    clock:{hour:S.hi, exact:S.hf, day:W.day, speed:S.speed || S.prevSpeed, nextIncident:W.nextIncident, nextUnitId:W.nextUid},
    view:{map:S.map, showUnits:S.showUnits, showCities:S.showCities, openCards:list(S.openCards)},
    ai:AI.minds, news:W.news
  };
}

/* throws with a readable reason if the file can't be used; nothing is changed until it passes */
function readSave(text){
  if (text.includes('<')) throw new Error('This file contains characters a save never has.');
  let d; try{ d = JSON.parse(text); }catch(e){ throw new Error('This is not a readable save file.'); }
  if (d?.format !== 'wcgamestate') throw new Error('This is not a Western Chaos save.');
  if (d.version > SAVE_VERSION) throw new Error('This save is from a newer version of the game.');
  const state = id => ROSTER.some(r => r.id === id), tile = t => Number.isInteger(t) && t >= 0 && t < REG.length;
  const owned = new Array(REG.length).fill(null);
  for (const [id, tiles] of Object.entries(d.provinces || {})) for (const s of tiles){ const t = parseInt(s, 10); if (!state(id) || !tile(t)) throw new Error('The province list is damaged.'); owned[t] = id; }
  if (owned.includes(null)) throw new Error('Some provinces have no owner in this save.');
  if (!state(d.player?.country) || !ROSTER.every(r => d.countries?.[r.id])) throw new Error('Some countries are missing from this save.');
  if (!Array.isArray(d.units) || !d.units.every(u => state(u.owner) && UT(u.type) && tile(u.tile) && u.strength > 0 && (u.path || []).every(tile))) throw new Error('The troop list is damaged.');
  if (!d.clock || !d.ai || !d.wars || !d.relations || !Array.isArray(d.pacts)) throw new Error('Parts of this save are missing.');
  d.owned = owned; return d;
}

function loadGame(d){
  S.sel = d.player.country; startGame();                       // builds a fresh world, which the save then overwrites
  const num = x => parseInt(x, 10);
  W.own = d.owned; W.ver++;
  for (const n of Object.values(W.nations)){
    const c = d.countries[n.id];
    Object.assign(n, {alive:c.alive, pp:+c.politicalPower, mp:+c.manpower, money:+c.money, sstab:+c.stability, fac:{...c.factories}, occ:{...c.occupation}, goals:{...c.warGoals}, access:new Set(c.militaryAccess), lost:+c.provincesLost, lastOffer:c.lastOffer, wars:new Set()});
    for (const st of c.legalStates) W.claim[st] = n.id;
  }
  for (const k in d.wars){ const a = k.slice(0, 2), b = k.slice(2); W.nations[a].wars.add(b); W.nations[b].wars.add(a); }
  W.warInfo = d.wars; W.truce = d.truces; W.peace = d.relations; W.baseline = d.relationsBaseline; improvedAt.set(W, d.envoys || {});
  W.pacts = new Set(d.pacts.map(([a, b]) => a < b ? a + b : b + a));
  W.fact = new Set(d.factories.map(num)); W.ports = new Set(d.ports.map(num));
  W.units = d.units.map(u => ({id:u.id, o:u.owner, type:u.type, tile:u.tile, n:u.strength, org:u.readiness, loss:u.loss || 0, path:u.path || [], t0:u.t0, stepT:u.stepT, fight:u.fight,
    strike:u.strike, resting:u.resting, retreated:u.retreated, ord:u.rolled ? {rolled:new Set(u.rolled)} : null}));
  const c = d.clock, p = d.player, v = d.view || {};
  W.day = c.day; W.hi = c.hour; W.hf = c.exact; W.nextIncident = c.nextIncident; W.nextUid = c.nextUnitId; W.news = d.news || [];
  Object.assign(AI.minds, d.ai); W.battles = new Map();
  Object.assign(S, {hi:c.hour, hf:c.exact, date:new Date(START + c.hour*3600e3), speed:0, prevSpeed:c.speed || 3, stab:p.americanStability, dot:p.ideology, faction:p.faction, focus:p.focus,
    decDone:new Set(p.decisions), done:new Set(p.research.done), active:p.research.active, progress:p.research.progress, techSel:p.research.selected,
    map:v.map || 'country', showUnits:v.showUnits !== false, showCities:v.showCities !== false, openCards:new Set(v.openCards), queue:[]});
  closeEvent();
  updateBar(); refreshInfo(); renderLegend(); updateTip(); refreshSInfo(); renderOpts(); renderContent(); renderAct(); setModeBtns(); paintTime(); render();
  toast(`Loaded ${NAME(S.player)}. Paused: press P or + to continue.`);
}

/* ---- buttons ---- */
let artifactSave = null;                                    // inside a claude.ai artifact, files can only be saved through this
if (window.claude?.use) window.claude.use('downloads').then(d => { artifactSave = d; }).catch(() => {});

async function saveGame(){
  const text = pretty(makeSave()), d = S.date;
  const base = `western-chaos-${S.player}-${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  try{
    if (artifactSave) await artifactSave.save({filename:base + '.wcgamestate.json', data:text});     // that host does not allow custom extensions
    else {
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], {type:'application/json'})); a.download = base + '.wcgamestate';
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    }
    toast('Game saved.');
  }catch(e){ toast('The game was not saved.'); }
}
$('#btnSave').onclick = saveGame;
$('#btnLoad').onclick = () => $('#loadFile').click();
$('#loadFile').onchange = async e => {
  const file = e.target.files[0]; e.target.value = ''; if (!file) return;
  try{ const d = readSave(await file.text()); loadGame(d); }
  catch(err){ toast(err.message || 'That save could not be loaded.'); if (S.mode === 'game') show('title'); }
};
