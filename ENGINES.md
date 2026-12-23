# Write your own Western Chaos engine

An **engine** is a small JavaScript file that plays one state. In the [arena](arena.html) every state is run by an engine, and you watch them fight. One engine works for **any** state.

## Your first engine in 5 minutes

1. Copy `assets/engines/_template.js`.
2. Change `name`.
3. Open `arena.html`, press **Upload engine**, pick your file, then choose it for a state in the table.
4. To keep it: put the file in `assets/engines/` and add its name to `assets/engines/manifest.js`.

On GitHub Pages the arena also reads the folder itself, so a new file shows up without editing the manifest. File names starting with `_` are skipped.

## The template

```js
// MY ENGINE. Copy this file, rename it (for example my-engine.js), and edit it.
// Everything you can do with `game` is listed in ENGINES.md.
Arena.engine({
  name: 'My Engine',

  // numbers from 0 to 1. They steer the built-in helpers (autoFight, autoEconomy, autoDiplomacy).
  personality: { aggression: 0.5, caution: 0.5, industry: 0.5, diplomacy: 0.5 },

  // runs once every game day: money, troops and diplomacy go here
  everyDay(game) {
    game.autoEconomy();                       // build and recruit sensibly
    game.annexAll();                          // keep what we conquer

    const target = game.weakestNeighbor();    // a state id like 'NE', or null
    if (!game.isAtWar() && target && game.day > 30) {
      if (game.warGoalReady(target)) game.declareWar(target);
      else if (!game.isJustifying()) game.justifyWar(target);
    }
  },

  // runs every few hours: move your army here
  everyFewHours(game) {
    game.autoFight();
  },

  // someone offers peace or a pact: return true to accept, false to refuse
  acceptPeace(game, from) {
    return game.strength(from) > game.strength();   // accept if they're stronger
  },
  acceptPact(game, from) {
    return game.peace(from) > 60;                   // accept friends only
  }
});
```

## The only JavaScript you need

```js
// a comment: the computer ignores it
const target = game.weakestNeighbor();     // save a value under a name

if (game.money > 2) {                      // do something only when true
  game.buildFactory();
} else {
  game.recruit('inf', 1);
}

// && means "and", || means "or", ! means "not"
if (!game.isAtWar() && game.day > 60) { }

for (const enemy of game.enemies()) {      // repeat for each item in a list
  game.offerPeace(enemy);
}

game.memory.plan = 'attack';               // remember things between days
```

Watch your commas: each block inside `Arena.engine({ ... })` is separated by one.

## The functions in your engine

| Function | When it runs | If you leave it out |
| --- | --- | --- |
| `everyDay(game)` | once a game day | built-in economy and diplomacy |
| `everyFewHours(game)` | every 4 hours at war, 12 in peace | built-in army commander |
| `acceptPeace(game, from)` | someone offers peace | built-in judgement |
| `acceptPact(game, from)` | someone proposes a pact | built-in judgement |

If you write `everyDay` or `everyFewHours`, only your code runs for it. An empty one means your state does nothing.

## Everything on `game`

States are two-letter ids (`'CA'`, `'NE'`). Regions of the map ("tiles") are numbers.

### About you
| Use | Gives you |
| --- | --- |
| `game.me`, `game.name` | your id and name |
| `game.day` | days since the start |
| `game.money` | treasury, in millions |
| `game.politicalPower` | spent on diplomacy and annexing |
| `game.manpower` | people you can recruit |
| `game.income()` | money per day |
| `game.divisions()` | size of your army |
| `game.factories()`, `game.cities()`, `game.regions()` | what you hold |
| `game.capital()` | tile number of your capital |
| `game.memory` | your own notebook, cleared each game |
| `game.random()` | a number from 0 to 1 |
| `game.log('hello')` | writes to the browser console (F12) |

### About others
| Use | Gives you |
| --- | --- |
| `game.states()` | every other living state |
| `game.neighbors()`, `game.enemies()`, `game.allies()` | lists of ids |
| `game.isAtWar()` / `game.isAtWar('NE')` | true or false |
| `game.isAlive('NE')`, `game.stateName('NE')` | alive? / full name |
| `game.peace('NE')` | 0 (hatred) to 100 (friends) |
| `game.strength()` / `game.strength('NE')` | military and economic power |
| `game.threat('NE')` | how dangerous to you; above 1 is serious |
| `game.worth('NE')` | how valuable to conquer |
| `game.weakestNeighbor()`, `game.strongestNeighbor()`, `game.mostHostileNeighbor()`, `game.biggestThreat()` | one id, or null |

### Economy
| Use | Does | Cost |
| --- | --- | --- |
| `game.recruit('inf', 2)` | raises troops: `inf`, `arm`, `art`, `air`. Returns how many | money and manpower |
| `game.canAfford('arm')` | true or false | free |
| `game.buildFactory()` | more income | $0.5M |
| `game.buildPort()` | more income, coast only | $0.8M |
| `game.annexAll()` | annexes fully held, stable states | 100 political power each |
| `game.autoEconomy()` | does all of the above for you | |

Unit types: infantry is cheap and defends well, armor is fast and hits hard, artillery attacks well but defends badly, air wings strike but cannot capture.

### Diplomacy
| Use | Does | Cost |
| --- | --- | --- |
| `game.justifyWar('NE')` | starts preparing a war goal (takes a few weeks) | 25 |
| `game.hasWarGoal('NE')`, `game.warGoalReady('NE')`, `game.isJustifying()` | true or false | free |
| `game.declareWar('NE')` | war with a neighbour | free with a ready goal, else 25 |
| `game.offerPeace('NE')` | they may refuse | free |
| `game.proposePact('NE')`, `game.breakPact('NE')` | defend each other (2 allies at most) | free |
| `game.improveRelations('NE')` | +10 peace level | 20 |
| `game.autoDiplomacy()` | does it for you | |

### Army
| Use | Does |
| --- | --- |
| `game.autoFight()` | the built-in commander: attack, defend, regroup |
| `game.attack('NE')` | sends rested, idle units at two targets |
| `game.defendCapital(0.4)` | sends 40% of idle units home |
| `game.guardBorder('NE')` | spreads idle units along that border |
| `game.retreatTired()` | pulls worn out units back to the capital |
| `game.units()` | list of `{id, type, count, tile, readiness, moving, fighting}` |
| `game.move(unitId, tile)` | moves one unit (only through land you may enter) |
| `game.borderTiles('NE')` | your tiles touching them |
| `game.targetTiles('NE')` | their tiles touching you |

A command that isn't allowed (too expensive, not a neighbour, truce) just returns `false`.

## Recipes

**Economy first, war later**
```js
everyDay(game) {
  if (game.day < 180 && !game.isAtWar()) { game.buildFactory(); return; }
  game.autoEconomy();
  const t = game.weakestNeighbor();
  if (t && !game.declareWar(t)) game.justifyWar(t);
}
```

**Move units yourself**
```js
everyFewHours(game) {
  const enemy = game.enemies()[0];
  if (!enemy) return;
  const targets = game.targetTiles(enemy);
  for (const unit of game.units()) {
    if (!unit.moving && !unit.fighting && unit.readiness > 0.6 && targets.length) {
      game.move(unit.id, targets[0]);
    }
  }
}
```

## The included engines

Normal, Aggressive, Defensive, Passive, Economist, Economy First War Later, Opportunist, Diplomat, Blitzkrieg, Bully and Chaotic. Read them in `assets/engines/`; each is short.

## When something goes wrong

- Red text in the arena shows your engine's last error. After 20 errors it sits idle.
- `... is not a function`: check spelling and capitals.
- `Unexpected token`: usually a missing comma, `)` or `}`.
- Page freezes: you wrote a loop that never ends.

**Only upload engine files you trust.** An engine is real code running in your browser.
