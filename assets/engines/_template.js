// MY ENGINE. Copy this file, rename it (for example my-engine.js), and edit it.
// Everything you can do with `game` is listed in ENGINES.md.
Arena.engine({
  name: 'My Engine',

  // numbers from 0 to 1. They steer the built-in helpers (autoFight, autoEconomy, autoDiplomacy).
  personality: { aggression: 0.5, caution: 0.5, industry: 0.5, diplomacy: 0.5 },

  // runs once every game day: money, troops and diplomacy go here
  everyDay(game) {
    game.autoEconomy();                       // build and recruit sensibly
    game.annexAll();                          // keep what we conquer

    const target = game.weakestNeighbor();    // a state id like 'NE', or null
    if (!game.isAtWar() && target && game.day > 30) {
      if (game.warGoalReady(target)) game.declareWar(target);
      else if (!game.isJustifying()) game.justifyWar(target);
    }
  },

  // runs every few hours: move your army here
  everyFewHours(game) {
    game.autoFight();
  },

  // someone offers peace or a pact: return true to accept, false to refuse
  acceptPeace(game, from) {
    return game.strength(from) > game.strength();   // accept if they're stronger
  },
  acceptPact(game, from) {
    return game.peace(from) > 60;                   // accept friends only
  }
});
