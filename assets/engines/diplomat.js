// Wins friends first. Builds a pact network and only fights people everyone already dislikes.
Arena.engine({
  name: 'Diplomat',
  personality: { aggression: 0.3, caution: 0.65, industry: 0.6, diplomacy: 0.95 },
  everyDay(game) {
    game.autoEconomy();
    const near = game.neighbors().sort((a, b) => game.peace(b) - game.peace(a));
    if (near[0]) {
      if (!game.proposePact(near[0]) && game.politicalPower > 60) game.improveRelations(near[0]);
    }
    if (near.length > 1 && game.politicalPower > 150) game.improveRelations(near[1]);
    for (const enemy of game.enemies()) game.offerPeace(enemy);
    if ((game.day + game.index) % 4 === 0) game.autoDiplomacy();
  },
  acceptPeace() { return true; },
  acceptPact(game, from) { return game.peace(from) > 45; }
});
