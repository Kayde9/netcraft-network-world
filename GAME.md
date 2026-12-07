# NetCraft: Game Guide

NetCraft ("Network World") is a single-player, first-person 3D educational game built with React, Three.js (react-three-fiber) and TypeScript. The world is a Minecraft-style voxel island that works as a **walkable computer network**. You explore districts, answer questions, send simulated packets, repair broken networks and build your own. Everything is simulated: no real network traffic is captured or sent.

The original 2D simulator is still available from the main menu as **Classic Lab**.

---

## 1. Concept

| Item | Description |
| --- | --- |
| Genre | Educational exploration / puzzle / simulation (sandbox building in one zone) |
| Perspective | First person, with optional third person (V) |
| Players | Single player; progress saved in the browser |
| Subject taught | OSI and TCP/IP models, PDUs, encapsulation, MAC vs IP addressing, switches, routers, subnets, ports, TCP vs UDP, and troubleshooting |
| Tagline | "Explore. Build. Send packets." |

**Goal:** earn XP by completing missions, floor challenges and discoveries, level up from *Packet Miner* to *Network Architect*, and finish every mission.

---

## 2. Controls

| Key | Action |
| --- | --- |
| W A S D / arrows | Walk |
| Mouse | Look around (pointer lock) |
| Space | Jump |
| Shift | Sprint |
| E | Interact with the building or device you stand next to |
| V | First / third person |
| 1 to 9 or mouse wheel | Choose hotbar item |
| M | Missions and progress |
| G | World map |
| N | Minimap on/off (during a journey, N means "next step") |
| P, N, B | Journey: pause, next step, previous step |
| [ ] | Journey speed |
| I | Packet inspector |
| H | Show/hide controls help |
| Esc | Pause menu (also releases the mouse) |

**Yard building controls:** Click uses the selected tool, Shift+click picks a device up, right click cancels, R rotates, X removes, Z undoes.

**Menus:** the title screen has Play, Missions and Progress, TCP/IP Model, an Atmosphere toggle and Classic Lab. The pause menu adds Resume, Third person, Controls help, Return to spawn and Main menu.

---

## 3. The world

The island is an ellipse about 116 by 100 blocks, with rivers, hills, gravel roads and bridges. You start in the Spawn Village facing north.

| Zone | What happens there |
| --- | --- |
| **Spawn Village** | Start point. The Welcome Board lists controls and the distance and direction to every destination. |
| **OSI Academy** | The 7-floor OSI Layer Tower, the Application Tower (compose a message) and the Transport Station (choose TCP or UDP). |
| **Packet Journey District** | The Journey Plaza: send a message from a computer through a switch and a router to a receiver. |
| **Routing and Switching District** | The IP Routing Tower (route between subnets) and the Ethernet Workshop (build a frame, spot a corrupted one). |
| **Server Village** | Servers that listen on ports. |
| **Troubleshooting Dungeon** | "Packet Detective": inspect simulated packets and fix faults. |
| **Network Construction Yard** | A fenced sandbox where you build networks from devices and cables. |
| **Harbour Lighthouse** | A landmark on the south coast. |
| Other landmarks | Hilltop Watchtower, Crossroads Arch, River Bridge (the Physical Transmission Bridge), West Footbridge. |

A yellow diamond on the map and a beam of light in the world mark your **next mission**. The minimap (N) and the full world map (G) show zones, and you can teleport to places you have already discovered.

---

## 4. Rules and progression

### 4.1 XP, levels and ranks

XP needed to reach level *n* is `50 × n × (n − 1)`: level 2 = 100, 3 = 300, 4 = 600, 5 = 1000, 6 = 1500, 7 = 2100, 8 = 2800.

| Level | Rank |
| --- | --- |
| 1 | Packet Miner |
| 2 | Frame Builder |
| 3 | Protocol Explorer |
| 4 | Routing Engineer |
| 5 and above | Network Architect |

Total XP available in the game is **3125**: missions 2800, floor challenges 175 and discoveries 150.

### 4.2 Ways to earn XP (each only once)

1. **Missions**: quiz, journey, case or build missions (see section 5). Locked until prerequisites are done.
2. **Tower floor challenges**: 2 questions per OSI layer, 25 XP each. Floor 1 (Physical) is open; completing floor *n* unlocks floor *n+1*, up to Layer 7 (Application).
3. **Discovering places**: walking within range of any of 12 locations awards 10 to 15 XP.

### 4.3 Anti-cheat and fairness rules

- A wrong or partial answer set awards nothing; you can retry. Every question must be exactly right. Some questions are "select all that apply", and the set of selected options must match exactly.
- Locked missions and already-completed missions cannot be completed or farmed.
- **Journey** missions require proof that you really followed the packet to the final step. **Case** missions require proof that you saw the failure, repaired the network and delivered the message. **Build** missions are checked by running real connectivity tests on the topology you built.
- Saved progress is sanitised on load: unknown or inconsistent entries are dropped and XP always comes from current game content.

---

## 5. Missions

### 5.1 Learning quizzes

| Mission | Difficulty | XP | Needs | Goal |
| --- | --- | --- | --- | --- |
| OSI Explorer | Easy | 100 | none | Name the layer for 7 job descriptions |
| Protocol Hunter | Medium | 150 | OSI Explorer | Place HTTP, DNS, TCP, UDP, IP and Ethernet (Ethernet spans layers 1 and 2) |
| Model Mapper | Medium | 150 | OSI Explorer | Map each OSI layer to its TCP/IP layer |
| PDU Master | Hard | 200 | Protocol Hunter, Model Mapper | Data, segment, datagram, packet, frame, bits |

### 5.2 Journey: Deliver the Data

Difficulty Hard, 250 XP, needs Protocol Hunter. In the Journey Plaza you pick a sender and a receiver, write a message, choose TCP or UDP and start the transmission. You then follow the packet step by step through every layer, the switch and the router, and answer four debrief questions (for example, the router builds a new frame, IP addresses stay the same end to end, and the TTL is lowered by one).

The four computers are Alice-PC (192.168.1.10) and Carol-PC (192.168.1.20) on Network A, and Bob-PC (10.0.0.5) and Dave-PC (10.0.0.8) on Network B. The default test is Alice to Bob, TCP, destination port 5000.

### 5.3 Troubleshooting cases (obstacles)

Each case starts with a broken network and a briefing that describes the symptom, not the cause. You walk the route, open devices to inspect them, repair the fault, deliver the message, then answer a 2-question diagnosis. Hints get more specific the more you ask. Cases are played in order.

| Case | Needs | XP | Fault | Layer |
| --- | --- | --- | --- | --- |
| The Silent Link | Deliver the Data | 150 | Switch-to-router cable unplugged; message vanishes silently | 1 Physical |
| Wrong Door | The Silent Link | 150 | Alice sends to 10.0.0.6 but Bob is 10.0.0.5; the router's ARP gets no reply | 3 Network |
| Lost on the Wrong Street | Wrong Door | 200 | Alice is 192.168.2.10 but her gateway is 192.168.1.1; different subnet | 3 Network |
| Nobody Home | Lost on the Wrong Street | 200 | Sending to port 8080 while Bob listens on 5000; connection refused | 4 Transport |
| The Leaky Cable | Nobody Home | 250 | Damaged router-to-Bob cable drops frames; no error message | 1 Physical |

### 5.4 Construction missions (Network Construction Yard)

You build in a fenced grid. Building is only possible inside the yard. Boulders mark cells that cannot be built on.

| Mission | Difficulty | XP | Needs | Objective |
| --- | --- | --- | --- | --- |
| Build: Two Computers | Easy | 100 | Protocol Hunter | Join two computers with a cable, give them addresses on one subnet and deliver a test message |
| Build: Through a Switch | Easy | 100 | Build: Two Computers | Connect two computers through a switch |
| Build: One Subnet | Medium | 150 | Build: Through a Switch | Three computers on one subnet; every pair must exchange a message |
| Build: Two Subnets and a Router | Hard | 250 | Build: One Subnet | Deliver a message between two subnets through a router with gateways set |
| Build: Diagnose a Cable | Medium | 200 | Build: Two Subnets and a Router | Pre-built network with a missing cable ("The Missing Link"): find and repair it |
| Build: Repair an IP | Hard | 200 | Build: Diagnose a Cable | Pre-built network with the server on the wrong subnet ("Wrong Subnet"): fix the address or add a router and gateways |

Every mission ends with a one-question check of what you learned.

### 5.5 Mission order at a glance

```
OSI Explorer ─┬─ Protocol Hunter ─┬─ PDU Master (also needs Model Mapper)
              │                   ├─ Deliver the Data ─ Silent Link ─ Wrong Door ─ Wrong Street ─ Nobody Home ─ Leaky Cable
              │                   └─ Build: Two Computers ─ Switch ─ One Subnet ─ Router ─ Diagnose Cable ─ Repair IP
              └─ Model Mapper
```

---

## 6. The yard: devices and tools

Hotbar slots 1 to 9 become building tools inside the yard.

| Slot | Tool | What it does |
| --- | --- | --- |
| 1 | Computer | End host with one network card (eth0) |
| 2 | Server | Host that listens on ports, for example web port 80 |
| 3 | Ethernet Switch | 4 ports; forwards frames by MAC address within one subnet |
| 4 | Router | 3 ports (eth0, eth1, eth2); forwards between subnets by IP address |
| 5 | Network Cable | Click a port, then another port; click a cabled port to unplug |
| 6 | Firewall | Transparent bridge that blocks chosen ports |
| 7 | Wireless Access Point | Bridges onto the wired network (wireless clients are not simulated) |
| 8 | Packet Inspector | Click a device to open its settings and see packet headers |
| 9 | Hint Lantern | Gives the next hint for the current mission |

A live checklist shows which parts of the current objective are done. You can run a connectivity test (source, destination, TCP/UDP, port, message) and watch the packet travel its path. The same checking code produces the checklist and the mission reward, so they never disagree.

---

## 7. Obstacles and challenges for the player

- **Locked content:** missions and tower floors unlock only in sequence.
- **Exact-answer quizzes:** one wrong choice means retry; "select all" questions need the exact set.
- **Silent and misleading failures:** the troubleshooting cases show symptoms only, so you must reason from layers (bottom-up troubleshooting) to find the cause.
- **Simulated faults:** unplugged or damaged cables, wrong IP, wrong subnet or gateway, closed ports, packet loss and corrupted frames (a flipped bit that fails the CRC-32 check).
- **Terrain:** rivers, hills and the island edge; use bridges and roads to travel. A walkable path always exists.
- **Build constraints:** boulders, a limited grid, and the physical rule that a port without a cable has no link.
- **Navigation:** an island of about 116 by 100 blocks. Use the minimap, the world map, the quest beam and teleporting to discovered places.

There are no enemies and no health or death: the challenge is knowledge, observation and correct configuration.

---

## 8. What you learn

- **OSI layers 1 to 7 and TCP/IP's 4 layers**, and the fact that Session and Presentation are conceptual roles in TCP/IP.
- **PDU names:** data, segment (TCP), datagram (UDP), packet (IP), frame (Ethernet), bits.
- **Encapsulation and decapsulation:** the transport header is added first, then IP, then the Ethernet header and trailer (FCS).
- **MAC vs IP:** MAC addresses change at each hop; IP addresses stay end to end; routers lower the TTL and recompute the checksum.
- **Switches, routers, subnets and gateways**, ARP, ports, and TCP vs UDP.
- **Systematic troubleshooting.**

---

## 9. Classic Lab (2D simulator)

A separate mode from the main menu with these pages: **Dashboard**, **OSI model** and **TCP/IP model** explorers, **Simulator** (step-through packet journey), **Packet Analyzer** (hex dump and field tables), **Fault Simulator** and **Quiz**.

Fault Simulator scenarios: incorrect destination IP, closed destination port, simulated packet loss, corrupted Ethernet frame and invalid input configuration.

Quiz categories: Layers, Protocols, PDUs, Encapsulation, TCP vs UDP, IP vs MAC and Fault diagnosis.

---

## 10. Technical overview

| Area | Folder | Notes |
| --- | --- | --- |
| Packet engine | `src/simulation/` | Headers, encapsulation, checksums, faults, quiz data |
| World generation | `src/game/world/` | Voxel terrain, zones, structures, roads, physics |
| 3D scene | `src/game/scene/` | Player, voxel world, journey scene, yard scene, labels |
| Journey | `src/game/journey/` | Network simulation, cases, evidence, playback |
| Construction | `src/game/build/` | Topology model, connectivity tests, objectives, challenges, persistence |
| Progress | `src/game/progress/` | Missions, XP, levels, saving to the browser |
| UI | `src/game/ui/` | HUD, panels, menus, map views |

Stack: React 19, TypeScript, Vite, Tailwind CSS, Three.js with react-three-fiber and drei, framer-motion and lucide-react. Tests use Vitest and Testing Library.

Run it with:

```
npm install
npm run dev
```

Other scripts: `npm run build`, `npm run lint`, `npm test`.
