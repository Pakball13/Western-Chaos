// Factories and ports above all. Keeps only a modest army and buys friendship.
Arena.engine({
  name: 'Economist',
  personality: { aggression: 0.15, caution: 0.75, industry: 0.95, diplomacy: 0.7 },
  everyFewHours(game) { game.autoFight(); },
  everyDay(game) {
    if (!game.isAtWar()) {
      game.buildFactory();
      game.buildPort();
      if (game.divisions() < 6) game.recruit('inf', 1);
    } else {
      game.recruit('arm', 1);
      game.recruit('inf', 3);
    }
    game.annexAll();
    const hostile = game.mostHostileNeighbor();
    if (hostile && game.politicalPower > 120) game.improveRelations(hostile);
  },
  acceptPeace() { return true; }
});
