// Only ever attacks states less than half its strength. Backs down from anyone bigger.
Arena.engine({
  name: 'Bully',
  personality: { aggression: 0.7, caution: 0.8, industry: 0.5, diplomacy: 0.3 },
  everyFewHours(game) { game.autoFight(); },
  everyDay(game) {
    game.autoEconomy();
    const victim = game.weakestNeighbor();
    if (!game.isAtWar() && victim && game.strength() > game.strength(victim) * 2) {
      if (!game.declareWar(victim)) game.justifyWar(victim);
    }
    const scary = game.strongestNeighbor();
    if (scary && game.strength(scary) > game.strength()) game.improveRelations(scary);
  },
  acceptPeace(game, from) { return game.strength(from) >= game.strength() * 0.6; }
});
