# NetCraft: Network World

Explore a block-built island, learn how computer networks work, and solve packet-delivery challenges in this single-player educational game.

NetCraft turns a computer network into a walkable world. Explore OSI and TCP/IP learning zones, follow simulated packets between computers, diagnose network faults, and build networks in the construction yard. A classic 2D networking lab is also available from the main menu.

> All networking is simulated locally in the game. NetCraft does not capture or send real network traffic.

## Features

- Explore a first-person 3D voxel island with missions, discoveries, and progression.
- Learn OSI and TCP/IP layers, encapsulation, addressing, switches, routers, ports, and protocols.
- Trace packet journeys and troubleshoot broken links, addresses, gateways, and services.
- Build network topologies and test connectivity in the construction yard.
- Switch to the classic 2D lab for packet simulation, analysis, fault scenarios, and quizzes.
- Save game progress in your browser.

## Getting started

Requires Node.js and npm.

```bash
npm install
npm run dev
```

Open the local URL printed by Vite to play.

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Move |
| Mouse | Look around |
| Space | Jump |
| Shift | Sprint |
| E | Interact |
| V | Switch first- and third-person view |
| M | Missions and progress |
| G | World map |
| I | Packet inspector |
| H | Show controls help |
| Esc | Pause and release the mouse |

The construction yard has additional building controls shown in the in-game help.

## Development

```bash
npm test       # Run tests
npm run lint   # Lint the project
npm run build  # Type-check and create a production build
```

For the full mission list, game rules, and detailed controls, see [GAME.md](GAME.md).

## Built with

React, TypeScript, Vite, Three.js, React Three Fiber, and Drei.
