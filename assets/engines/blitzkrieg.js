// Armour and air power. Declares fast and drives at cities.
Arena.engine({
  name: 'Blitzkrieg',
  personality: { aggression: 0.85, caution: 0.25, industry: 0.6, diplomacy: 0.2 },
  everyFewHours(game) {
    game.retreatTired();
    const enemy = game.enemies()[0];
    if (!enemy) return;
    if (game.random() < 0.5) game.attack(enemy); else game.autoFight();
  },
  everyDay(game) {
    game.autoEconomy();
    game.recruit('arm', 2);
    game.recruit('air', 1);
    const target = game.weakestNeighbor();
    if (!game.isAtWar() && target && game.day > 30 && game.strength() > game.strength(target)) {
      if (game.warGoalReady(target)) game.declareWar(target);
      else if (!game.isJustifying()) game.justifyWar(target);
    }
  }
});
