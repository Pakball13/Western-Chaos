// Keeps to itself. Only fights when attacked and takes any peace offer.
Arena.engine({
  name: 'Passive',
  personality: { aggression: 0.05, caution: 0.8, industry: 0.4, diplomacy: 0.6 },
  everyFewHours(game) { if (game.isAtWar()) game.defendCapital(0.7); },
  everyDay(game) {
    if (game.isAtWar()) game.recruit('inf', 2);
    for (const enemy of game.enemies()) game.offerPeace(enemy);
  },
  acceptPeace() { return true; },
  acceptPact() { return true; }
});
