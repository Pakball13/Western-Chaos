// Booms quietly for half a year, then turns that economy into an invasion army.
Arena.engine({
  name: 'Economy First, War Later',
  personality: { aggression: 0.7, caution: 0.55, industry: 0.9, diplomacy: 0.4 },
  everyFewHours(game) { game.autoFight(); },
  everyDay(game) {
    if (game.day < 180 && !game.isAtWar()) {
      game.buildFactory();
      if (game.divisions() < 7) game.recruit('inf', 1);
      return;
    }
    game.annexAll();
    game.recruit('arm', 2);
    game.recruit('art', 1);
    game.recruit('inf', 2);
    const target = game.weakestNeighbor();
    if (!game.isAtWar() && target) {
      if (game.warGoalReady(target)) game.declareWar(target);
      else if (!game.isJustifying()) game.justifyWar(target);
    }
  }
});
