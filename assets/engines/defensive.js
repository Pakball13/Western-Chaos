// Never starts a war. Builds up, makes pacts, guards the border and counter-attacks when strong.
Arena.engine({
  name: 'Defensive',
  personality: { aggression: 0.1, caution: 0.9, industry: 0.6, diplomacy: 0.8 },
  everyFewHours(game) {
    const enemy = game.enemies()[0];
    if (enemy && game.strength() > game.strength(enemy) * 1.3) game.autoFight();
    else {
      game.retreatTired();
      const danger = enemy || game.biggestThreat();
      if (danger) game.guardBorder(danger);
      game.defendCapital(0.3);
    }
  },
  everyDay(game) {
    game.autoEconomy();
    game.recruit('inf', 1);
    game.recruit('art', 1);
    const friend = game.neighbors().sort((a, b) => game.peace(b) - game.peace(a))[0];
    if (friend) game.proposePact(friend);
  },
  acceptPeace() { return true; },
  acceptPact() { return true; }
});
