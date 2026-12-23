// Makes friends with strong neighbours, builds its economy, and only strikes when the odds are clearly good.
Arena.engine({
  name: 'Warlord',
  personality: { aggression: 0.55, caution: 0.4, industry: 0.9, diplomacy: 0.8 },
  everyDay(game) {
    game.annexAll();
    game.autoEconomy();
    if (game.isAtWar()) { game.recruit('inf', 2); game.recruit('art', 1); }
    // make friends with the neighbours who would be most dangerous as enemies
    for (const id of game.neighbors().sort((a, b) => game.strength(b) - game.strength(a))) game.proposePact(id);
    if ((game.day + game.index) % 4 === 0) game.autoDiplomacy();
    if (game.isAtWar() || game.day < 30) return;
    // strike only when the odds are clearly good
    const prey = game.neighbors()
      .filter(id => !game.allies().includes(id) && game.strength() > game.strength(id) * 1.5)
      .sort((a, b) => game.worth(b) / game.strength(b) - game.worth(a) / game.strength(a))[0];
    if (!prey) return;
    if (game.warGoalReady(prey)) game.declareWar(prey);
    else if (!game.isJustifying()) game.justifyWar(prey);
  },
  everyFewHours(game) { game.autoFight(); },
  acceptPeace(game, from) { return game.strength(from) > game.strength() * 0.9; },
  acceptPact() { return true; }
});
