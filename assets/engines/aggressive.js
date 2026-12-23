// Always preparing the next war. Picks on the neighbour it can reach and beat.
Arena.engine({
  name: 'Aggressive',
  personality: { aggression: 0.95, caution: 0.15, industry: 0.3, diplomacy: 0.1 },
  everyFewHours(game) { game.autoFight(); },
  everyDay(game) {
    game.autoEconomy();
    game.recruit('inf', 1);
    if (!game.isAtWar()) {
      const target = game.weakestNeighbor();
      if (!target || game.day < 15) return;
      if (game.warGoalReady(target)) game.declareWar(target);
      else if (!game.isJustifying()) game.justifyWar(target);
    }
  },
  acceptPeace(game, from) { return game.strength(from) > game.strength() * 1.5; }
});
