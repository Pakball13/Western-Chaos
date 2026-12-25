'use strict';
// Sound: music and ambience follow the game state, effects are called from ui.js. To swap a sound, replace the file in assets/audio.
/* ================= files (more than one name = one is picked at random) ================= */
const SOUND_FILES = {
  click:['click-1','click-2','click-3'], newgame:['newgame'], treaty:['treaty-1','treaty-2'], build:['build-1','build-2'],
  battle:['battle-1','battle-2','battle-3'], artillery:['artillery'], air:['air-1','air-2'],
  armorShort:['armor-short'], armorLong:['armor-long'], move:['move']
};
const LOOPS = {                                  // vol 0..1, once = play through without repeating
  startup:{file:'startup', vol:.6, fallback:'peace'}, peace:{file:'music-peace', vol:.45}, war:{file:'music-war', vol:.5},
  defeat:{file:'music-defeat', vol:.6}, victory:{file:'music-victory', vol:.6, once:true},
  front:{file:'front', vol:.35}, unrest:{file:'unrest', vol:.35}
};
const LONG_MOVE = 3;                             // armour and artillery moving more than this many tiles uses the long clip

const Sound = (() => {
  const path = n => `assets/audio/${n}.mp3`;
  const missing = new Set();                     // files that are not in the folder: skipped quietly
  let on = true, unlocked = false, outcome = null;
  try{ on = localStorage.getItem('wc-sound') !== 'off'; }catch(e){}

  function start(name, vol){
    if (missing.has(name)) return null;
    const a = new Audio(path(name)); a.volume = vol;
    a.onerror = () => missing.add(name);
    a.play().catch(() => {});
    return a;
  }

  /* ---- effects ---- */
  const last = {}, lastAt = {};
  function play(key, vol = .8, gap = 120){
    const list = SOUND_FILES[key].filter(n => !missing.has(n)), now = performance.now();
    if (!on || !unlocked || !list.length || now - (lastAt[key] || 0) < gap) return null;
    const choices = list.length > 1 ? list.filter(n => n !== last[key]) : list;      // never the same take twice running
    last[key] = choices[Math.floor(Math.random()*choices.length)]; lastAt[key] = now;
    return start(last[key], vol);
  }

  /* ---- loops: a new copy fades in as the old one ends, so the seam is hidden ---- */
  const FADE = 1.2, live = {};                   // key -> {cur, level, want}
  function step(key, want){
    const def = LOOPS[key], s = live[key] || (live[key] = {cur:null, old:null, level:0});
    s.level = Math.max(0, Math.min(1, s.level + (want ? .1 : -.1)));
    if (!want && s.level === 0){ s.cur?.pause(); s.old?.pause(); s.cur = s.old = null; return; }
    if (want && !s.cur) s.cur = start(def.file, 0);
    const a = s.cur; if (!a) return;
    if (a.paused && !a.ended) a.play().catch(() => {});
    const d = a.duration;
    if (!def.once && want && d && (a.ended || d - a.currentTime <= FADE)){ s.old = a; s.cur = start(def.file, 0); }
    const t = s.cur ? s.cur.currentTime : 0, mix = s.old ? Math.min(1, t/FADE) : 1;
    if (s.cur) s.cur.volume = def.vol*s.level*mix;
    if (s.old){ s.old.volume = def.vol*s.level*(1 - mix); if (mix >= 1){ s.old.pause(); s.old = null; } }
  }

  /* ---- what should be playing right now ---- */
  let fight = null;                              // the battle clip currently sounding
  const seen = new Set();                        // tiles whose battle has already been announced
  function wanted(){
    const w = {};
    if (!on || !unlocked || document.hidden) return w;
    let music = outcome || (S.mode === 'game' ? (S.wars.size ? 'war' : 'peace') : 'startup');
    if (missing.has(LOOPS[music].file) && LOOPS[music].fallback) music = LOOPS[music].fallback;
    w[music] = true;
    if (S.mode !== 'game' || S.speed === 0 || S.evOpen || S.over){ fight?.pause(); return w; }
    let ours = false, far = false;
    for (const [tl, f] of W.battles){
      const mine = [...f.att, ...f.def].some(u => u.o === S.player);
      if (mine){ ours = true; if (!seen.has(tl) && [...f.att, ...f.def].some(u => u.type === 'art')) play('artillery', .7, 3000); seen.add(tl); }
      else far = true;
    }
    for (const tl of seen) if (!W.battles.has(tl)) seen.delete(tl);
    if (ours && (!fight || fight.ended || fight.paused)) fight = play('battle', .7, 0);
    if (!ours){ fight?.pause(); fight = null; }
    if (W.units.some(u => u.o === S.player && u.striking != null)) play('air', .5, 9000);
    if (far && !ours) w.front = true;
    if (S.sstab < 45 || S.stab < 25) w.unrest = true;
    return w;
  }
  setInterval(() => { const w = wanted(); for (const key in LOOPS) step(key, !!w[key]); }, 100);

  // browsers only allow sound after the first click or key press
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { unlocked = true; }, {capture:true});
  addEventListener('click', e => { if (e.target.closest('button, canvas#map, [data-id]')) play('click', .6, 40); }, {capture:true});

  const label = () => { const b = document.getElementById('btnSound'); if (b){ b.textContent = on ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', String(on)); } };
  document.getElementById('btnSound')?.addEventListener('click', () => { on = !on; try{ localStorage.setItem('wc-sound', on ? 'on' : 'off'); }catch(e){} if (!on) fight?.pause(); label(); });
  label();

  return {
    newGame(){ outcome = null; seen.clear(); play('newgame', .8); },
    title(){ outcome = null; },
    outcome(which){ outcome = which; },
    treaty(){ play('treaty', .9, 500); },
    build(){ play('build', .8); },
    recruit(type){ const k = {arm:'armorShort', art:'armorShort', air:'air'}[type]; if (k) play(k, .8); },
    move(units){                                 // one sound per order: armour and artillery first, then aircraft, then boots
      const tanks = units.filter(u => u.type === 'arm' || u.type === 'art');
      if (tanks.length) play(Math.max(...tanks.map(u => u.path.length)) > LONG_MOVE ? 'armorLong' : 'armorShort', .8, 600);
      else if (units.some(u => u.type === 'air')) play('air', .7, 600);
      else play('move', .8, 300);
    }
  };
})();
