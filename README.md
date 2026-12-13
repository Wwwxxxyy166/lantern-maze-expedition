# Lantern Maze Expedition

A polished offline maze game where your lantern reveals only a few steps ahead: chart the dark across three seeded, procedurally generated mazes, watch the minimap fill in as you explore, gather lanterns and coins, find the brass key, and reach the glowing exit gate before your oil runs out on the hardest trail. Move with WASD or the arrow keys, or click any reachable cell to auto-walk there along the shortest path; P pauses, R restarts, and M mutes the generated WebAudio bleeps.

[![make.fun](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Wwwxxxyy166/lantern-maze-expedition/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Wwwxxxyy166/lantern-maze-expedition/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200)

## How to play

- Pick a trail on the title screen: Ember Trail (15×11), Misty Hollow (19×15, locked gate + brass key), or The Deep Lantern (25×19, key plus a burning oil timer that lanterns refill).
- Fog hides the maze beyond your lantern light; explored cells stay revealed and the sidebar minimap fills in, with the exit gate shown as a green beacon.
- HUD tracks time, steps, lanterns, coins, score, best time and oil. Finishing shows a star rating with Next Level / Replay.
- Fully static and offline: open `game/index.html`, or run `node serve.ts` and visit the local address it prints.
