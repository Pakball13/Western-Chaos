# Western Chaos

**A strategy game of fractured America.**

Federal authority over the Western United States has collapsed. Seventeen states — from California to the Dakotas — are on their own, each led by its own government, army, and ambitions. You take control of one state and have to make it through: build your economy, raise an army, and decide through diplomacy or conquest whether your neighbors become allies, subjects, or memories.

Every other state is run by its own AI, with its own temperament, war goals, and grudges. Peace doesn't hold forever — watch the world around you, because someone is always drawing up a reason to invade.

▶️ [Play Western Chaos](https://pakball13.github.io/Western-Chaos/)

## Features

- **17 playable states**, each with its own starting army, factories, ideology, and borders, rendered on a hand-tiled province map.
- **Living AI nations** — every state you don't play has its own personality (Expansionist, Diplomat, Builder, Guarded, Opportunist) driving real decisions: who to befriend, who to fear, and who to invade.
- **Diplomacy that matters** — peace levels drift with border incidents, trade, and history; states justify war goals before declaring, propose defensive pacts, request military access, and sue for peace when a war turns against them.
- **Real battles** — organization, retreat, encirclement, terrain bonuses (mountains and cities favor the defender), and a home-soil advantage. Armor, artillery, infantry, and air wings each play differently.
- **Occupation and annexation** — capturing land doesn't make it yours outright. Hold it, stabilize it, then annex it outright — or make peace and hand it back.
- **Territorial capture, factories and ports** — build industry to arm yourself and stabilize occupied territory faster.
- **Air strikes** — air wings hit enemy troops within 4 tiles of their base.
- **Save and load** — export your game as a readable `.wcgamestate` file and load it from the title screen.
- **Sound** — music, ambience and effects that follow what is happening on the map.
- **A world that reacts** — a news feed and a World tab tracking every nation's peace level, wars, and temperament, so you always know who's coming for you.

## Roadmap / what we're aiming for next

- [ ] Alliance blocs and multi-nation factions (beyond one-on-one pacts)
- [ ] Deeper economy: trade routes, resource scarcity, and sanctions
- [ ] More unit types and combined-arms tactics
- [ ] Events and flavor text tied to each state's unique history/ideology
- [ ] Cloud saves and multiplayer-style "hotseat" support
- [ ] Balance passes based on playtesting (the AI is young — expect it to get smarter and fairer over time)
- [ ] Mobile-friendly controls pass

## Starting data

State populations are 2024 Census estimates. Starting armies, reserves and factories are fictional gameplay figures scaled from population (0.3% active, 0.5% reserve), not real military counts.

## Controls

| Key | Action |
| --- | --- |
| Space or `>` | Show or hide the command panel |
| `P` | Pause or resume |
| `+` / `-` | Speed up or slow down |
| Esc | Clear the selection |

## Engine Arena

Open `arena.html` to watch AI engines fight each other, or upload your own. See [ENGINES.md](ENGINES.md).

## Tech

Plain HTML, CSS and JavaScript on a canvas, with no build step.

| File | What's in it |
| --- | --- |
| `index.html` | Page layout |
| `css/style.css` | Styles |
| `js/data.js` | Map geometry and icons |
| `js/game-logic.js` | World, diplomacy, movement, combat and rules |
| `js/ai-engine.js` | The AI that runs every state you don't play |
| `js/ui.js` | Rendering, input, menus and the game clock |
| `js/audio.js` | Music, ambience and sound effects |
| `js/save.js` | Saving and loading `.wcgamestate` files |

## Credits

The port icon is from [Twemoji](https://github.com/twitter/twemoji) (CC-BY 4.0), via SVG Repo. The factory icon is from SVG Repo.

## Contributing

Issues and PRs welcome — especially around AI behavior tuning, new events, and balance.
