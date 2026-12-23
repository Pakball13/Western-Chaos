// Waits for a neighbour to be busy fighting someone else, then stabs it in the back.
Arena.engine({
  name: 'Opportunist',
  personality: { aggression: 0.65, caution: 0.5, industry: 0.55, diplomacy: 0.35 },
  everyFewHours(game) { game.autoFight(); },
  everyDay(game) {
    game.autoEconomy();
    if (game.isAtWar()) return;
    // a "distracted" neighbour has a much smaller army than usual, or is weaker than us
    const target = game.neighbors().find(id => game.strength() > game.strength(id) * 1.25);
    if (!target) return;
    if (game.warGoalReady(target)) game.declareWar(target);
    else if (!game.isJustifying()) game.justifyWar(target);
  }
});
