# ⚽ RAGDOLL SOCCER — Blox Pitch Arena

A complete, playable, browser-based 2.5D physics web replica of **Roblox Ragdoll Soccer**, built with **TypeScript + Vite + HTML5 Canvas + Web Audio API**. Runs at a locked 60 FPS with zero external image or audio assets that can 404, and deploys directly to **GitHub Pages**.

## ✨ Features

- **Articulated Spring-Ragdoll Players**: Each blocky Roblox-inspired avatar simulates a 5-limb damped spring ragdoll (head, left/right arms, left/right legs) coupled to a 2.5D physical torso with momentum, knockback tackles, flying horizontal dives, dizzy-star knockout states, and mash-to-recover hops.
- **2.5D Soccer Ball Physics**: Real height (`z`), bounce restitution, turf friction, Magnus curve spin (with visual spin halo), rotating pentagon soccer panels, metallic goalpost *CLANG!* deflections, animated goal nets, and slow-motion goal explosions with confetti.
- **4 Playable Game Modes & Smart AI**:
  - `1v1 Bot` — Duel an AI rival.
  - `2v2 Bots` — Play alongside an AI goalkeeper/sweeper against 2 opponents.
  - `1v1 Local 2P` — Shared-keyboard head-to-head match.
  - `2v2 Local Co-op` — Team up locally on one keyboard against 2 bots.
  - 3 AI tiers (**Rookie**, **Pro**, **Blox Legend**) and 3 Physics Mutators (**Classic**, **Mega Chaos**, **Low-Grav**).
- **Synthesized Web Audio SFX**: Procedural Web Audio API synthesizer generates leather kick thumps, power shots, ragdoll bonks, flying dive whooshes, pea-whistle trills, aluminum post clangs, and stadium goal horns—no external `.mp3` files required.
- **Integrated Companion Hub & HUD**:
  - Live 2v2 bot showcase running in the background behind the arcade hub.
  - Broadcast scorebug, overtime Golden Goal sudden death, kickoff countdown banner, goal celebration radar (`km/h`), stamina/boost meter, and ragdoll state indicator.
  - Remappable Player 1 controls, persistent `localStorage` leaderboard & match history, patch notes, and responsive mobile virtual touch controls.
- **Optional Multiplayer Scaffolding (`src/net/multiplayer.ts`)**: Typed WebSocket + WebRTC DataChannel scaffolding with room codes and a built-in Local Loopback Test (clearly labeled as optional since GitHub Pages hosts static frontend assets only).

---

## 🎮 Default Controls

| Action | Player 1 (Remappable) | Player 2 (Local 2P / Co-op) |
| --- | --- | --- |
| Move | `W` `A` `S` `D` (or Arrow Keys in 1P mode) | `↑` `↓` `←` `→` |
| Kick / Power Lunge | `Space` | `Enter` or `Numpad 0` |
| Flying Ragdoll Dive | `Left Shift` | `Right Shift` or `/` |
| Sprint Boost | `E` | `Right Ctrl` or `.` |
| Pause Match | `Esc` or `P` | `Esc` or `P` |

> On mobile or touch screens, a virtual thumbstick and `KICK` / `DIVE` / `BOOST` arcade buttons appear automatically (or can be forced on/off in **Match Settings**).

---

## 🛠️ Local Development

### Prerequisites
- [Node.js](https://nodejs.org/) 18+ (Node 20 LTS recommended)
- `npm`

### Install & Run Locally
```bash
npm install
npm run dev
```
Open the local URL printed by Vite (default: `http://localhost:5173`).

### Typecheck & Production Build
```bash
npm run typecheck
npm run build
npm run preview
```

---

## 🚀 Pushing to GitHub & Deploying to GitHub Pages

Vite is pre-configured with `base: './'` in `vite.config.ts`, and `.github/workflows/deploy.yml` automatically builds and deploys the `dist/` folder to GitHub Pages on every push to `main`.

1. **Create a new empty repository on GitHub** (e.g. `ragdoll-soccer`).
2. **Initialize Git and push from this folder**:
   ```bash
   git init
   git add .
   git commit -m "Initial commit: Ragdoll Soccer web arena"
   git branch -M main
   git remote add origin https://github.com/<your-username>/<your-repo-name>.git
   git push -u origin main
   ```
3. **Enable GitHub Pages via GitHub Actions**:
   - Open your repository on GitHub → **Settings** → **Pages**.
   - Under **Build and deployment → Source**, select **GitHub Actions**.
   - The **Deploy Ragdoll Soccer to GitHub Pages** workflow will run automatically on push to `main` (or trigger it manually from the **Actions** tab).
   - Once complete, your live game URL will appear under **Settings → Pages** (`https://<your-username>.github.io/<your-repo-name>/`).

---

## 📁 Project Structure

```text
ragdoll-soccer/
├── .github/
│   └── workflows/
│       └── deploy.yml          # Automated GitHub Pages build & deploy
├── public/
│   └── favicon.svg             # Vector soccer ball favicon
├── src/
│   ├── audio/
│   │   └── soundEngine.ts      # Procedural Web Audio API SFX synthesizer
│   ├── engine/
│   │   ├── ai.ts               # Tactical 1v1 / 2v2 bot AI (striker & sweeper)
│   │   ├── gameEngine.ts       # Fixed-timestep loop, match state machine & input
│   │   ├── physics.ts          # 2.5D spring-ragdoll & Magnus soccer ball physics
│   │   └── renderer.ts         # Stylized 2.5D Roblox stadium Canvas renderer
│   ├── net/
│   │   └── multiplayer.ts      # Optional WebSocket / WebRTC multiplayer scaffold
│   ├── storage/
│   │   └── persistence.ts      # localStorage settings, keybinds & leaderboard
│   ├── types/
│   │   └── game.ts             # Shared TypeScript interfaces & entity types
│   ├── ui/
│   │   └── app.ts              # Arcade hub, HUD, modals & touch controls
│   ├── main.ts                 # App bootstrap
│   └── styles.css              # Roblox-inspired arcade styling
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

## 📄 License

MIT — feel free to fork, mod the physics presets, or wire up your own WebSocket relay server!
