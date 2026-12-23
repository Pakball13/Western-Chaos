// The AI the main game uses: a bit of everything.
Arena.engine({
  name: 'Normal',
  personality: { aggression: 0.5, caution: 0.5, industry: 0.55, diplomacy: 0.5 },
  everyFewHours(game) { game.autoFight(); },
  everyDay(game) {
    if ((game.day + game.index) % 2 === 0) game.autoEconomy();
    if ((game.day + game.index) % 4 === 0) game.autoDiplomacy();
  }
});
