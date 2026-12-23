// Rolls dice for everything. Useful as a wildcard and as a baseline to beat.
Arena.engine({
  name: 'Chaotic',
  personality: { aggression: 0.6, caution: 0.1, industry: 0.5, diplomacy: 0.5 },
  everyDay(game) {
    const near = game.neighbors();
    const someone = near[Math.floor(game.random() * near.length)];
    const roll = game.random();
    if (roll < 0.4) game.recruit(['inf', 'arm', 'art', 'air'][Math.floor(game.random() * 4)], 2);
    else if (roll < 0.55) game.buildFactory();
    else if (someone && roll < 0.57) game.declareWar(someone);
    else if (someone && roll < 0.62) game.justifyWar(someone);
    else if (someone && roll < 0.66) game.proposePact(someone);
    game.annexAll();
  }
});
