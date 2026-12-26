import { SoundEngine } from '../audio/soundEngine';
import { RagdollSoccerEngine } from '../engine/gameEngine';
import {
  ConnectionStatus,
  generateRoomCode,
  MultiplayerScaffoldClient,
} from '../net/multiplayer';
import {
  DEFAULT_KEY_BINDINGS,
  formatKeyCode,
  loadLeaderboard,
  loadMatchHistory,
  loadSettings,
  recordMatchToLeaderboard,
  resetAllLocalStats,
  saveMatchHistoryRecord,
  saveSettings,
} from '../storage/persistence';
import {
  BotDifficulty,
  GameMode,
  HudSnapshot,
  KeyAction,
  MatchSettings,
  MatchStats,
  PhysicsPreset,
} from '../types/game';

type HubTab = 'play' | 'guide' | 'settings' | 'leaderboard' | 'patchnotes' | 'online';

const PATCH_NOTES = [
  {
    version: 'v1.0.0 — Blox Pitch Launch',
    date: 'December 2026',
    highlights: [
      'Articulated 5-limb spring-ragdoll players (Head, Arms, Legs, Torso) with flying dives, knockback tackles, dizzy stars, and mash-to-recover mechanics.',
      '2.5D soccer ball physics with Magnus curve spin, ground restitution, rotating soccer panels, goalpost clangs, and animated goal net ripples.',
      '4 playable match modes: 1v1 vs Bot, 2v2 with Bots, 1v1 Local 2-Player, and 2v2 Local Co-op, plus Rookie / Pro / Blox Legend AI.',
      'Zero-asset Web Audio API synthesizer for kicks, whistles, crossbar clangs, bonks, and stadium goal horns.',
      'Persistent localStorage leaderboard, match history, remappable controls, touch controls, and optional WebSocket/WebRTC multiplayer scaffolding.',
    ],
  },
];

export class RagdollSoccerApp {
  private root: HTMLElement;
  private sound = new SoundEngine();
  private settings: MatchSettings = loadSettings();
  private engine!: RagdollSoccerEngine;

  private activeTab: HubTab = 'play';
  private listeningKeyAction: KeyAction | null = null;
  private inMatch = false;

  // Multiplayer scaffold state
  private mpClient: MultiplayerScaffoldClient;
  private mpStatus: ConnectionStatus = 'offline';
  private mpDetail = 'Offline (Local / Bot modes active)';
  private mpLatencyMs: number | null = null;
  private mpRoomCode = generateRoomCode();
  private mpServerUrl = 'wss://your-relay-server.example/ragdoll-soccer';
  private mpPacketLog: string[] = [];

  // DOM References
  private canvas!: HTMLCanvasElement;
  private hubOverlay!: HTMLElement;
  private hubNavEl!: HTMLElement;
  private hubPanelEl!: HTMLElement;
  private matchHudEl!: HTMLElement;
  private touchControlsEl!: HTMLElement;
  private pauseModalEl!: HTMLElement;
  private fulltimeModalEl!: HTMLElement;

  // HUD live elements
  private scoreBlueEl!: HTMLElement;
  private scoreRedEl!: HTMLElement;
  private clockTimeEl!: HTMLElement;
  private clockOtEl!: HTMLElement;
  private hudModeEl!: HTMLElement;
  private hudFpsEl!: HTMLElement;
  private centerBannerEl!: HTMLElement;
  private staminaBarEl!: HTMLElement;
  private staminaPctEl!: HTMLElement;
  private stanceChipEl!: HTMLElement;
  private hudHintsEl!: HTMLElement;
  private p2HudWrapEl!: HTMLElement;
  private p2StaminaBarEl!: HTMLElement;
  private p2StanceChipEl!: HTMLElement;
  private hudSoundBtn!: HTMLButtonElement;

  private lastKickoffRendered = -1;
  private lastGoalBannerKey = '';

  constructor(root: HTMLElement) {
    this.root = root;
    this.sound.setEnabled(this.settings.soundEnabled);
    this.sound.setVolume(this.settings.masterVolume);

    this.mpClient = new MultiplayerScaffoldClient({
      onStatusChange: (status, detail) => {
        this.mpStatus = status;
        this.mpDetail = detail;
        if (this.activeTab === 'online' && !this.inMatch) {
          this.renderHubTab();
        }
      },
      onPacket: (pkt) => {
        const line = `[${new Date().toLocaleTimeString()}] ${pkt.type}`;
        this.mpPacketLog = [line, ...this.mpPacketLog].slice(0, 6);
        if (this.activeTab === 'online' && !this.inMatch) {
          this.renderHubTab();
        }
      },
      onLatencyUpdate: (ms) => {
        this.mpLatencyMs = ms;
        if (this.activeTab === 'online' && !this.inMatch) {
          this.renderHubTab();
        }
      },
    });

    this.mountShell();
    this.initEngine();
    this.bindGlobalRemapListener();
    this.bindTouchControls();
    this.renderHubNav();
    this.renderHubTab();
  }

  private mountShell(): void {
    this.root.innerHTML = `
      <div class="app-shell">
        <canvas class="game-canvas" id="game-canvas"></canvas>

        <!-- COMPANION HUB OVERLAY -->
        <div class="hub-overlay" id="hub-overlay">
          <header class="hub-header">
            <div class="brand-lockup">
              <div class="brand-badge">⚽</div>
              <div>
                <h1 class="brand-title">RAGDOLL <span>SOCCER</span></h1>
                <p class="brand-subtitle">Blox Pitch Arena • 60 FPS Spring-Physics Web Edition</p>
              </div>
            </div>
            <nav class="hub-nav" id="hub-nav"></nav>
          </header>
          <main class="hub-panel" id="hub-panel"></main>
        </div>

        <!-- IN-GAME MATCH HUD -->
        <div class="match-hud hidden" id="match-hud">
          <div class="hud-top-bar">
            <div class="hud-pill-info">
              <span id="hud-mode">2V2 BOT</span>
              <span>•</span>
              <span id="hud-fps">60 FPS</span>
            </div>

            <div class="scorebug">
              <div class="score-team blue">
                <span class="score-label">BLUE</span>
                <span class="score-val" id="score-blue">0</span>
              </div>
              <div class="score-clock">
                <span class="clock-time" id="clock-time">3:00</span>
                <span class="clock-ot" id="clock-ot"></span>
              </div>
              <div class="score-team red">
                <span class="score-val" id="score-red">0</span>
                <span class="score-label">RED</span>
              </div>
            </div>

            <div class="hud-actions">
              <button class="hud-icon-btn" id="hud-sound-btn" title="Toggle Audio">🔊 SFX</button>
              <button class="hud-icon-btn" id="hud-pause-btn" title="Pause (Esc)">⏸ PAUSE</button>
            </div>
          </div>

          <div class="center-banner" id="center-banner"></div>

          <div class="hud-bottom-bar">
            <div class="stamina-widget">
              <div class="stamina-header">
                <span>P1 BOOST <span id="stamina-pct">100%</span></span>
                <span class="stance-chip" id="stance-chip">STABLE</span>
              </div>
              <div class="meter-track">
                <div class="meter-fill" id="stamina-bar"></div>
              </div>
              <div class="hud-hints" id="hud-hints"></div>
            </div>

            <div class="stamina-widget hidden" id="p2-hud-wrap">
              <div class="stamina-header">
                <span>P2 BOOST</span>
                <span class="stance-chip" id="p2-stance-chip">STABLE</span>
              </div>
              <div class="meter-track">
                <div class="meter-fill" id="p2-stamina-bar"></div>
              </div>
              <div class="hud-hints">
                <span>ARROWS: Move</span>
                <span>ENTER: Kick</span>
                <span>R-SHIFT: Dive</span>
              </div>
            </div>
          </div>
        </div>

        <!-- MOBILE VIRTUAL CONTROLS -->
        <div class="touch-controls hidden" id="touch-controls">
          <div class="joystick-zone" id="joystick-zone">
            <div class="joystick-knob" id="joystick-knob"></div>
          </div>
          <div class="touch-actions">
            <div class="touch-action-row">
              <button class="touch-btn dive" id="touch-dive">DIVE</button>
              <button class="touch-btn kick" id="touch-kick">KICK</button>
            </div>
            <button class="touch-btn boost" id="touch-boost">⚡ BOOST</button>
          </div>
        </div>

        <!-- PAUSE MODAL -->
        <div class="modal-backdrop hidden" id="pause-modal">
          <div class="modal-card">
            <h2 class="modal-title">Match Paused</h2>
            <p style="color:#94a3b8;margin:0 0 18px;font-size:0.9rem;">
              Catch your breath before diving back into the ragdoll chaos.
            </p>
            <div class="modal-btn-row">
              <button class="btn-arcade btn-primary" id="btn-resume">Resume</button>
              <button class="btn-arcade btn-secondary" id="btn-restart-pause">Restart</button>
              <button class="btn-arcade btn-danger" id="btn-quit-hub">Exit to Hub</button>
            </div>
          </div>
        </div>

        <!-- FULL-TIME SUMMARY MODAL -->
        <div class="modal-backdrop hidden" id="fulltime-modal">
          <div class="modal-card" id="fulltime-card"></div>
        </div>
      </div>
    `;

    this.canvas = this.root.querySelector('#game-canvas') as HTMLCanvasElement;
    this.hubOverlay = this.root.querySelector('#hub-overlay') as HTMLElement;
    this.hubNavEl = this.root.querySelector('#hub-nav') as HTMLElement;
    this.hubPanelEl = this.root.querySelector('#hub-panel') as HTMLElement;
    this.matchHudEl = this.root.querySelector('#match-hud') as HTMLElement;
    this.touchControlsEl = this.root.querySelector('#touch-controls') as HTMLElement;
    this.pauseModalEl = this.root.querySelector('#pause-modal') as HTMLElement;
    this.fulltimeModalEl = this.root.querySelector('#fulltime-modal') as HTMLElement;

    this.scoreBlueEl = this.root.querySelector('#score-blue') as HTMLElement;
    this.scoreRedEl = this.root.querySelector('#score-red') as HTMLElement;
    this.clockTimeEl = this.root.querySelector('#clock-time') as HTMLElement;
    this.clockOtEl = this.root.querySelector('#clock-ot') as HTMLElement;
    this.hudModeEl = this.root.querySelector('#hud-mode') as HTMLElement;
    this.hudFpsEl = this.root.querySelector('#hud-fps') as HTMLElement;
    this.centerBannerEl = this.root.querySelector('#center-banner') as HTMLElement;
    this.staminaBarEl = this.root.querySelector('#stamina-bar') as HTMLElement;
    this.staminaPctEl = this.root.querySelector('#stamina-pct') as HTMLElement;
    this.stanceChipEl = this.root.querySelector('#stance-chip') as HTMLElement;
    this.hudHintsEl = this.root.querySelector('#hud-hints') as HTMLElement;
    this.p2HudWrapEl = this.root.querySelector('#p2-hud-wrap') as HTMLElement;
    this.p2StaminaBarEl = this.root.querySelector('#p2-stamina-bar') as HTMLElement;
    this.p2StanceChipEl = this.root.querySelector('#p2-stance-chip') as HTMLElement;
    this.hudSoundBtn = this.root.querySelector('#hud-sound-btn') as HTMLButtonElement;

    this.root.querySelector('#hud-pause-btn')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.engine.togglePause();
    });

    this.hudSoundBtn.addEventListener('click', () => {
      this.settings.soundEnabled = !this.settings.soundEnabled;
      this.sound.setEnabled(this.settings.soundEnabled);
      saveSettings(this.settings);
      this.updateSoundButtonLabel();
      if (this.settings.soundEnabled) this.sound.playUiClick();
    });

    this.root.querySelector('#btn-resume')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.engine.setPaused(false);
    });

    this.root.querySelector('#btn-restart-pause')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.pauseModalEl.classList.add('hidden');
      this.launchMatch();
    });

    this.root.querySelector('#btn-quit-hub')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.returnToHub();
    });

    this.updateSoundButtonLabel();
  }

  private initEngine(): void {
    this.engine = new RagdollSoccerEngine(this.canvas, this.sound, this.settings, {
      onHudUpdate: (snap) => this.updateHud(snap),
      onMatchFinished: (stats, matchSettings) => this.showFullTimeModal(stats, matchSettings),
      onPauseToggled: (paused) => {
        this.pauseModalEl.classList.toggle('hidden', !paused);
      },
    });
    this.engine.startLoop();
  }

  private updateSoundButtonLabel(): void {
    this.hudSoundBtn.textContent = this.settings.soundEnabled ? '🔊 SFX' : '🔇 MUTED';
  }

  private launchMatch(): void {
    this.inMatch = true;
    this.listeningKeyAction = null;
    this.hubOverlay.classList.add('hidden');
    this.fulltimeModalEl.classList.add('hidden');
    this.pauseModalEl.classList.add('hidden');
    this.matchHudEl.classList.remove('hidden');

    this.updateTouchVisibility();
    this.updateHudControlHints();
    this.lastKickoffRendered = -1;
    this.lastGoalBannerKey = '';
    this.centerBannerEl.innerHTML = '';

    this.engine.startMatch(this.settings);
  }

  private returnToHub(): void {
    this.inMatch = false;
    this.pauseModalEl.classList.add('hidden');
    this.fulltimeModalEl.classList.add('hidden');
    this.matchHudEl.classList.add('hidden');
    this.touchControlsEl.classList.add('hidden');
    this.hubOverlay.classList.remove('hidden');
    this.engine.startAttractDemo();
    this.renderHubNav();
    this.renderHubTab();
  }

  private updateTouchVisibility(): void {
    const isTouchCapable =
      'ontouchstart' in window || navigator.maxTouchPoints > 0 || window.innerWidth <= 768;
    const show =
      this.inMatch &&
      (this.settings.showTouchControls === 'on' ||
        (this.settings.showTouchControls === 'auto' && isTouchCapable));
    this.touchControlsEl.classList.toggle('hidden', !show);
  }

  private updateHudControlHints(): void {
    const kb = this.settings.keyBindings;
    this.hudHintsEl.innerHTML = `
      <span>${formatKeyCode(kb.kick)}: Kick/Lunge</span>
      <span>${formatKeyCode(kb.dive)}: Ragdoll Dive</span>
      <span>${formatKeyCode(kb.boost)}: Boost</span>
    `;
  }

  private updateHud(snap: HudSnapshot): void {
    if (!this.inMatch) return;

    this.scoreBlueEl.textContent = String(snap.blueScore);
    this.scoreRedEl.textContent = String(snap.redScore);
    this.clockTimeEl.textContent = formatClock(snap.timeRemaining);
    this.clockOtEl.textContent = snap.overtime ? 'GOLDEN GOAL' : '';
    this.hudModeEl.textContent = `${snap.mode.toUpperCase()} • ${snap.difficulty.toUpperCase()}`;
    this.hudFpsEl.textContent = `${snap.fps} FPS`;

    // P1 stamina & stance
    const pct = Math.round(snap.playerStamina);
    this.staminaBarEl.style.width = `${pct}%`;
    this.staminaPctEl.textContent = `${pct}%`;
    this.stanceChipEl.className = `stance-chip ${snap.playerStance}`;
    this.stanceChipEl.textContent =
      snap.playerStance === 'ragdoll'
        ? 'RAGDOLL! MASH MOVE'
        : snap.playerStance === 'standing'
          ? 'STABLE'
          : snap.playerStance.toUpperCase();

    // P2 HUD bar in local 2-player modes
    const showP2 = snap.p2Stamina !== undefined && snap.p2Stance !== undefined;
    this.p2HudWrapEl.classList.toggle('hidden', !showP2);
    if (showP2 && snap.p2Stamina !== undefined && snap.p2Stance !== undefined) {
      this.p2StaminaBarEl.style.width = `${Math.round(snap.p2Stamina)}%`;
      this.p2StanceChipEl.className = `stance-chip ${snap.p2Stance}`;
      this.p2StanceChipEl.textContent =
        snap.p2Stance === 'standing' ? 'STABLE' : snap.p2Stance.toUpperCase();
    }

    // Center Banners (Kickoff countdown or Goal Celebration)
    if (snap.phase === 'kickoff') {
      if (snap.kickoffNumber !== this.lastKickoffRendered) {
        this.lastKickoffRendered = snap.kickoffNumber;
        this.lastGoalBannerKey = '';
        const text = snap.kickoffNumber > 0 ? String(snap.kickoffNumber) : 'KICKOFF!';
        this.centerBannerEl.innerHTML = `<div class="kickoff-pop">${text}</div>`;
      }
    } else if (snap.phase === 'goal' && snap.goalBanner) {
      const gb = snap.goalBanner;
      const key = `${gb.scoringTeam}-${gb.scorerName}-${gb.shotSpeedKmh}-${snap.blueScore}-${snap.redScore}`;
      if (key !== this.lastGoalBannerKey) {
        this.lastGoalBannerKey = key;
        this.lastKickoffRendered = -1;
        this.centerBannerEl.innerHTML = `
          <div class="goal-banner-card ${gb.scoringTeam}">
            <div class="goal-banner-title">${gb.isOwnGoal ? 'OWN GOAL!' : 'GOAL!'}</div>
            <div class="goal-banner-meta">
              ${escapeHtml(gb.scorerName)} • ⚡ ${gb.shotSpeedKmh} KM/H
            </div>
          </div>
        `;
      }
    } else if (this.centerBannerEl.innerHTML !== '') {
      this.centerBannerEl.innerHTML = '';
      this.lastKickoffRendered = -1;
      this.lastGoalBannerKey = '';
    }
  }

  private showFullTimeModal(stats: MatchStats, matchSettings: MatchSettings): void {
    const blueWon = stats.blueGoals > stats.redGoals;
    const redWon = stats.redGoals > stats.blueGoals;
    const resultText = blueWon
      ? 'BLUE TEAM VICTORY!'
      : redWon
        ? 'RED TEAM VICTORY!'
        : 'DRAW MATCH!';
    const resultColor = blueWon ? '#60a5fa' : redWon ? '#fb7185' : '#facc15';

    // Save to localStorage leaderboard & match history
    recordMatchToLeaderboard({
      playerName: matchSettings.playerName,
      won: blueWon,
      goalsScored: stats.playerGoals,
      ragdollsCaused: stats.ragdollsCaused,
      topShotKmh: stats.topShotKmh,
      difficulty: matchSettings.difficulty,
    });

    saveMatchHistoryRecord({
      id: `${Date.now()}`,
      date: new Date().toLocaleDateString(),
      mode: matchSettings.mode,
      difficulty: matchSettings.difficulty,
      blueScore: stats.blueGoals,
      redScore: stats.redGoals,
      result: blueWon ? 'WIN' : redWon ? 'LOSS' : 'DRAW',
      topShotKmh: stats.topShotKmh,
      ragdollsCaused: stats.ragdollsCaused,
    });

    const card = this.root.querySelector('#fulltime-card') as HTMLElement;
    card.innerHTML = `
      <div class="badge-beta" style="margin-bottom:8px;">
        ${stats.overtime ? 'OVERTIME GOLDEN GOAL' : 'FULL TIME'}
      </div>
      <h2 class="modal-title" style="color:${resultColor};">${resultText}</h2>
      <div style="font-size:2.4rem;font-weight:900;margin:4px 0 6px;">
        <span style="color:#60a5fa;">${stats.blueGoals}</span>
        <span style="color:#64748b;margin:0 12px;">-</span>
        <span style="color:#fb7185;">${stats.redGoals}</span>
      </div>
      <div class="stats-grid">
        <div class="stat-box">
          <div class="stat-box-val">${stats.playerGoals}</div>
          <div class="stat-box-label">Your Goals</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-val">${stats.topShotKmh} km/h</div>
          <div class="stat-box-label">Fastest Shot</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-val">${stats.ragdollsCaused}</div>
          <div class="stat-box-label">Ragdolls Caused</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-val">${stats.savesMade}</div>
          <div class="stat-box-label">Epic Saves</div>
        </div>
      </div>
      <div class="modal-btn-row">
        <button class="btn-arcade btn-play" id="btn-rematch" style="width:auto;">Rematch</button>
        <button class="btn-arcade btn-secondary" id="btn-ft-hub">Back to Hub</button>
      </div>
    `;

    card.querySelector('#btn-rematch')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.launchMatch();
    });
    card.querySelector('#btn-ft-hub')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.returnToHub();
    });

    this.fulltimeModalEl.classList.remove('hidden');
  }

  /* ==================== HUB NAVIGATION & TABS ==================== */

  private renderHubNav(): void {
    const tabs: Array<{ id: HubTab; label: string }> = [
      { id: 'play', label: 'Play Now' },
      { id: 'guide', label: 'Controls & Physics' },
      { id: 'settings', label: 'Match Settings' },
      { id: 'leaderboard', label: 'Leaderboard' },
      { id: 'patchnotes', label: 'Patch Notes' },
      { id: 'online', label: 'Online (Beta)' },
    ];

    this.hubNavEl.innerHTML = tabs
      .map(
        (t) =>
          `<button class="nav-pill ${this.activeTab === t.id ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`
      )
      .join('');

    this.hubNavEl.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.unlock();
        this.sound.playUiClick();
        this.listeningKeyAction = null;
        this.activeTab = btn.dataset.tab as HubTab;
        this.renderHubNav();
        this.renderHubTab();
      });
    });
  }

  private renderHubTab(): void {
    if (this.activeTab === 'play') this.renderPlayTab();
    else if (this.activeTab === 'guide') this.renderGuideTab();
    else if (this.activeTab === 'settings') this.renderSettingsTab();
    else if (this.activeTab === 'leaderboard') this.renderLeaderboardTab();
    else if (this.activeTab === 'patchnotes') this.renderPatchNotesTab();
    else if (this.activeTab === 'online') this.renderOnlineTab();
  }

  private renderPlayTab(): void {
    const kb = this.settings.keyBindings;
    this.hubPanelEl.innerHTML = `
      <div class="hub-grid-2">
        <div class="hero-card">
          <div>
            <div class="hero-kicker">⚡ Live 2.5D Spring-Physics Stadium</div>
            <h2 class="hero-heading" style="margin-top:12px;">
              Kick. Dive. Flop.<br/>Score Glorious Ragdoll Goals.
            </h2>
            <p class="hero-desc" style="margin-top:10px;">
              Built from scratch for smooth 60 FPS browser play. Launch head-first into flying goalkeeper saves, bend Magnus curveballs off the aluminum posts, and send rivals tumbling across the turf!
            </p>
          </div>

          <div class="quick-tags">
            <span class="tag-chip">🕹️ ${formatKeyCode(kb.up)}/${formatKeyCode(kb.left)}/${formatKeyCode(kb.down)}/${formatKeyCode(kb.right)} Move</span>
            <span class="tag-chip">⚽ ${formatKeyCode(kb.kick)} Kick / Lunge</span>
            <span class="tag-chip">🤸 ${formatKeyCode(kb.dive)} Ragdoll Dive</span>
            <span class="tag-chip">⚡ ${formatKeyCode(kb.boost)} Boost</span>
          </div>

          <button class="btn-arcade btn-play" id="btn-play-now">
            ▶ PLAY MATCH NOW
          </button>
        </div>

        <div class="setup-card">
          <h3 class="section-title">Quick Match Setup</h3>

          <div class="field-row">
            <label class="field-label" for="quick-name">Player Tag</label>
            <input class="arcade-input" id="quick-name" maxlength="16" value="${escapeHtml(this.settings.playerName)}" />
          </div>

          <div class="field-row">
            <span class="field-label">Game Mode</span>
            <div class="segmented-group" id="quick-mode-group">
              ${(
                [
                  ['1v1-bot', '1v1 Bot'],
                  ['2v2-bot', '2v2 Bots'],
                  ['1v1-local', '1v1 2P'],
                  ['2v2-coop', '2v2 Co-op'],
                ] as Array<[GameMode, string]>
              )
                .map(
                  ([val, lbl]) =>
                    `<button class="seg-btn ${this.settings.mode === val ? 'active' : ''}" data-mode="${val}">${lbl}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="field-row">
            <span class="field-label">Bot Difficulty</span>
            <div class="segmented-group" id="quick-diff-group">
              ${(
                [
                  ['rookie', 'Rookie'],
                  ['pro', 'Pro'],
                  ['legend', 'Legend'],
                ] as Array<[BotDifficulty, string]>
              )
                .map(
                  ([val, lbl]) =>
                    `<button class="seg-btn ${this.settings.difficulty === val ? 'active' : ''}" data-diff="${val}">${lbl}</button>`
                )
                .join('')}
            </div>
          </div>

          <div class="field-row">
            <span class="field-label">Physics Mutator</span>
            <div class="segmented-group" id="quick-phys-group">
              ${(
                [
                  ['classic', 'Classic'],
                  ['chaos', 'Mega Chaos'],
                  ['lowgrav', 'Low-Grav'],
                ] as Array<[PhysicsPreset, string]>
              )
                .map(
                  ([val, lbl]) =>
                    `<button class="seg-btn ${this.settings.physicsPreset === val ? 'active' : ''}" data-phys="${val}">${lbl}</button>`
                )
                .join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    this.hubPanelEl.querySelector('#btn-play-now')?.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playUiClick();
      this.launchMatch();
    });

    const nameInput = this.hubPanelEl.querySelector('#quick-name') as HTMLInputElement;
    nameInput.addEventListener('input', () => {
      this.settings.playerName = nameInput.value.slice(0, 16);
      saveSettings(this.settings);
    });

    this.hubPanelEl.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playUiClick();
        this.settings.mode = btn.dataset.mode as GameMode;
        saveSettings(this.settings);
        this.renderPlayTab();
      });
    });

    this.hubPanelEl.querySelectorAll<HTMLButtonElement>('[data-diff]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playUiClick();
        this.settings.difficulty = btn.dataset.diff as BotDifficulty;
        saveSettings(this.settings);
        this.renderPlayTab();
      });
    });

    this.hubPanelEl.querySelectorAll<HTMLButtonElement>('[data-phys]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playUiClick();
        this.settings.physicsPreset = btn.dataset.phys as PhysicsPreset;
        saveSettings(this.settings);
        this.renderPlayTab();
      });
    });
  }

  private renderGuideTab(): void {
    const kb = this.settings.keyBindings;
    this.hubPanelEl.innerHTML = `
      <h3 class="section-title">Controls & Ragdoll Physics Guide</h3>
      <p style="margin:4px 0 16px;color:#cbd5e1;font-size:0.88rem;">
        Master momentum, Magnus ball spin, and flying ragdoll tackles to dominate the Blox Pitch.
      </p>

      <div class="guide-grid">
        <div class="guide-card">
          <h4>⚽ Kick & Power Lunge (${formatKeyCode(kb.kick)})</h4>
          <p>Propels you forward into a driven strike. Strike the ball while moving diagonally to apply <strong>Magnus Curve Spin</strong> (watch for the golden spin halo!). Lunging into an opponent knocks them straight into ragdoll.</p>
        </div>
        <div class="guide-card">
          <h4>🤸 Flying Ragdoll Dive (${formatKeyCode(kb.dive)})</h4>
          <p>Launches your avatar horizontally through the air with extended hitbox reach—ideal for last-second goal-line saves or dramatic tackles. You slide out as a floppy ragdoll on landing!</p>
        </div>
        <div class="guide-card">
          <h4>💫 Ragdoll Recovery</h4>
          <p>When knocked out with dizzy stars, your limbs go loose under damped spring physics. <strong>Mash movement keys</strong> to recover ~38% faster and hop back on your feet.</p>
        </div>
        <div class="guide-card">
          <h4>⚡ Sprint Boost & Pads (${formatKeyCode(kb.boost)})</h4>
          <p>Hold Boost to outpace defenders, and run over the 4 glowing cyan stadium pads for an instant +48% stamina refill.</p>
        </div>
      </div>

      <div class="setup-card">
        <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
          <h4 style="margin:0;font-size:0.95rem;text-transform:uppercase;color:#facc15;">Remappable Controls (Player 1)</h4>
          <button class="btn-arcade btn-secondary btn-sm" id="btn-reset-keys">Reset Defaults</button>
        </div>
        <p style="margin:0;color:#94a3b8;font-size:0.8rem;">
          Click any keycap and press a new key. In 1-Player bot modes, Arrow Keys also work automatically. In Local 2P modes, Player 2 uses <strong>Arrows + Enter (Kick) + R-Shift (Dive) + R-Ctrl (Boost)</strong>.
        </p>
        <div class="keybind-list" id="keybind-list"></div>
      </div>
    `;

    this.renderKeybindRows(this.hubPanelEl.querySelector('#keybind-list') as HTMLElement);
    this.hubPanelEl.querySelector('#btn-reset-keys')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.settings.keyBindings = { ...DEFAULT_KEY_BINDINGS };
      this.listeningKeyAction = null;
      saveSettings(this.settings);
      this.engine.updateSettings(this.settings);
      this.renderGuideTab();
    });
  }

  private renderKeybindRows(container: HTMLElement): void {
    const actions: Array<{ action: KeyAction; label: string }> = [
      { action: 'up', label: 'Move Up' },
      { action: 'down', label: 'Move Down' },
      { action: 'left', label: 'Move Left' },
      { action: 'right', label: 'Move Right' },
      { action: 'kick', label: 'Kick / Lunge' },
      { action: 'dive', label: 'Ragdoll Dive' },
      { action: 'boost', label: 'Sprint Boost' },
    ];

    container.innerHTML = actions
      .map(({ action, label }) => {
        const isListening = this.listeningKeyAction === action;
        const capLabel = isListening
          ? 'PRESS KEY...'
          : formatKeyCode(this.settings.keyBindings[action]);
        return `
          <div class="keybind-row">
            <span class="keybind-label">${label}</span>
            <button class="keycap-btn ${isListening ? 'listening' : ''}" data-bind="${action}">${capLabel}</button>
          </div>
        `;
      })
      .join('');

    container.querySelectorAll<HTMLButtonElement>('[data-bind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.sound.playUiClick();
        const act = btn.dataset.bind as KeyAction;
        this.listeningKeyAction = this.listeningKeyAction === act ? null : act;
        this.renderKeybindRows(container);
      });
    });
  }

  private renderSettingsTab(): void {
    this.hubPanelEl.innerHTML = `
      <h3 class="section-title">Match & Audio Settings</h3>
      <div class="hub-grid-2" style="margin-top:12px;">
        <div class="setup-card">
          <div class="field-row">
            <label class="field-label" for="set-duration">Match Duration</label>
            <select class="arcade-select" id="set-duration">
              <option value="90" ${this.settings.durationSeconds === 90 ? 'selected' : ''}>1:30 — Blitz</option>
              <option value="180" ${this.settings.durationSeconds === 180 ? 'selected' : ''}>3:00 — Standard</option>
              <option value="300" ${this.settings.durationSeconds === 300 ? 'selected' : ''}>5:00 — Championship</option>
            </select>
          </div>

          <div class="field-row">
            <label class="field-label" for="set-touch">On-Screen Touch Controls</label>
            <select class="arcade-select" id="set-touch">
              <option value="auto" ${this.settings.showTouchControls === 'auto' ? 'selected' : ''}>Auto (Mobile / Touch Devices)</option>
              <option value="on" ${this.settings.showTouchControls === 'on' ? 'selected' : ''}>Always On</option>
              <option value="off" ${this.settings.showTouchControls === 'off' ? 'selected' : ''}>Always Off</option>
            </select>
          </div>
        </div>

        <div class="setup-card">
          <div class="field-row">
            <label class="field-label">Synthesized Web Audio SFX</label>
            <div class="segmented-group">
              <button class="seg-btn ${this.settings.soundEnabled ? 'active' : ''}" id="set-sfx-on">Enabled</button>
              <button class="seg-btn ${!this.settings.soundEnabled ? 'active' : ''}" id="set-sfx-off">Muted</button>
            </div>
          </div>

          <div class="field-row">
            <label class="field-label" for="set-vol">Master Volume: <strong id="set-vol-label">${Math.round(this.settings.masterVolume * 100)}%</strong></label>
            <input type="range" id="set-vol" min="0" max="100" value="${Math.round(this.settings.masterVolume * 100)}" />
          </div>

          <button class="btn-arcade btn-secondary btn-sm" id="btn-test-sfx">🔊 Test Whistle & Kick SFX</button>
        </div>
      </div>
    `;

    const durSel = this.hubPanelEl.querySelector('#set-duration') as HTMLSelectElement;
    durSel.addEventListener('change', () => {
      this.settings.durationSeconds = Number(durSel.value);
      saveSettings(this.settings);
    });

    const touchSel = this.hubPanelEl.querySelector('#set-touch') as HTMLSelectElement;
    touchSel.addEventListener('change', () => {
      this.settings.showTouchControls = touchSel.value as MatchSettings['showTouchControls'];
      saveSettings(this.settings);
    });

    this.hubPanelEl.querySelector('#set-sfx-on')?.addEventListener('click', () => {
      this.settings.soundEnabled = true;
      this.sound.setEnabled(true);
      this.sound.unlock();
      this.sound.playUiClick();
      saveSettings(this.settings);
      this.updateSoundButtonLabel();
      this.renderSettingsTab();
    });

    this.hubPanelEl.querySelector('#set-sfx-off')?.addEventListener('click', () => {
      this.settings.soundEnabled = false;
      this.sound.setEnabled(false);
      saveSettings(this.settings);
      this.updateSoundButtonLabel();
      this.renderSettingsTab();
    });

    const volInput = this.hubPanelEl.querySelector('#set-vol') as HTMLInputElement;
    const volLabel = this.hubPanelEl.querySelector('#set-vol-label') as HTMLElement;
    volInput.addEventListener('input', () => {
      const val = Number(volInput.value) / 100;
      this.settings.masterVolume = val;
      this.sound.setVolume(val);
      volLabel.textContent = `${Math.round(val * 100)}%`;
      saveSettings(this.settings);
    });

    this.hubPanelEl.querySelector('#btn-test-sfx')?.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playKick(1.0);
      setTimeout(() => this.sound.playWhistle('kickoff'), 180);
    });
  }

  private renderLeaderboardTab(): void {
    const entries = loadLeaderboard();
    const history = loadMatchHistory();

    this.hubPanelEl.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:12px;">
        <div>
          <h3 class="section-title" style="margin:0;">Local Stadium Leaderboard</h3>
          <p style="margin:3px 0 0;color:#94a3b8;font-size:0.8rem;">Stored locally in your browser via localStorage. Win matches to climb past Blox rivals!</p>
        </div>
        <button class="btn-arcade btn-secondary btn-sm" id="btn-reset-lb">Reset Local Stats</button>
      </div>

      <div class="hub-grid-2">
        <div class="setup-card" style="overflow-x:auto;">
          <table class="arcade-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Player</th>
                <th>Rating</th>
                <th>Wins</th>
                <th>Goals</th>
                <th>Top Shot</th>
              </tr>
            </thead>
            <tbody>
              ${entries
                .slice(0, 8)
                .map(
                  (e, i) => `
                  <tr class="${e.isHuman ? 'is-human' : ''}">
                    <td>${i + 1}</td>
                    <td>${escapeHtml(e.name)} ${e.isHuman ? '<span class="badge-beta">YOU</span>' : ''}</td>
                    <td style="color:#facc15;">${e.rating}</td>
                    <td>${e.wins}</td>
                    <td>${e.goals}</td>
                    <td>${e.topShotKmh} km/h</td>
                  </tr>
                `
                )
                .join('')}
            </tbody>
          </table>
        </div>

        <div class="setup-card" style="overflow-x:auto;">
          <h4 style="margin:0;font-size:0.9rem;text-transform:uppercase;color:#38bdf8;">Recent Match History</h4>
          ${
            history.length === 0
              ? `<p style="color:#94a3b8;font-size:0.85rem;margin:8px 0;">No matches recorded yet. Finish a match to log your score, fastest shot, and ragdoll knockouts!</p>`
              : `
                <table class="arcade-table">
                  <thead>
                    <tr>
                      <th>Result</th>
                      <th>Score</th>
                      <th>Mode</th>
                      <th>Top Shot</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${history
                      .slice(0, 6)
                      .map(
                        (h) => `
                        <tr>
                          <td class="${h.result === 'WIN' ? 'badge-win' : h.result === 'LOSS' ? 'badge-loss' : ''}">${h.result}</td>
                          <td>${h.blueScore} - ${h.redScore}</td>
                          <td>${h.mode.toUpperCase()}</td>
                          <td>${h.topShotKmh} km/h</td>
                        </tr>
                      `
                      )
                      .join('')}
                  </tbody>
                </table>
              `
          }
        </div>
      </div>
    `;

    this.hubPanelEl.querySelector('#btn-reset-lb')?.addEventListener('click', () => {
      this.sound.playUiClick();
      resetAllLocalStats();
      this.renderLeaderboardTab();
    });
  }

  private renderPatchNotesTab(): void {
    this.hubPanelEl.innerHTML = `
      <h3 class="section-title">Patch Notes & Engine Changelog</h3>
      <div style="display:flex;flex-direction:column;gap:14px;margin-top:12px;">
        ${PATCH_NOTES.map(
          (note) => `
            <div class="setup-card">
              <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px;">
                <strong style="font-size:1.05rem;color:#ffffff;">${note.version}</strong>
                <span class="badge-beta">${note.date}</span>
              </div>
              <ul style="margin:6px 0 0;padding-left:18px;color:#cbd5e1;font-size:0.88rem;line-height:1.55;">
                ${note.highlights.map((h) => `<li>${h}</li>`).join('')}
              </ul>
            </div>
          `
        ).join('')}
      </div>
    `;
  }

  private renderOnlineTab(): void {
    const statusColor =
      this.mpStatus === 'connected' || this.mpStatus === 'loopback'
        ? '#4ade80'
        : this.mpStatus === 'error'
          ? '#fb7185'
          : '#facc15';

    this.hubPanelEl.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px;">
        <h3 class="section-title" style="margin:0;">Online Multiplayer Lobby</h3>
        <span class="badge-beta">Optional Scaffold — No Hosted Backend</span>
      </div>
      <p style="margin:0 0 14px;color:#cbd5e1;font-size:0.86rem;line-height:1.45;">
        GitHub Pages serves static frontend assets only. This screen exposes our typed <code>WebSocket / WebRTC</code> networking scaffold (<code>src/net/multiplayer.ts</code>) so you can point it to your own relay server or run a zero-server <strong>Local Loopback Test</strong>.
      </p>

      <div class="hub-grid-2">
        <div class="setup-card">
          <div class="field-row">
            <label class="field-label" for="mp-url">Signaling / Relay WebSocket URL</label>
            <input class="arcade-input" id="mp-url" value="${escapeHtml(this.mpServerUrl)}" />
          </div>

          <div class="field-row">
            <label class="field-label" for="mp-room">Room Code</label>
            <div style="display:flex;gap:8px;">
              <input class="arcade-input" id="mp-room" value="${escapeHtml(this.mpRoomCode)}" />
              <button class="btn-arcade btn-secondary btn-sm" id="mp-gen-code">New</button>
            </div>
          </div>

          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn-arcade btn-primary btn-sm" id="mp-connect">Connect Relay</button>
            <button class="btn-arcade btn-secondary btn-sm" id="mp-loopback">Run Loopback Test</button>
            <button class="btn-arcade btn-danger btn-sm" id="mp-disconnect">Disconnect</button>
          </div>
        </div>

        <div class="setup-card">
          <div style="font-size:0.84rem;font-weight:800;">
            Status: <span style="color:${statusColor};text-transform:uppercase;">${this.mpStatus}</span>
            ${this.mpLatencyMs !== null ? ` • Ping: ${this.mpLatencyMs} ms` : ''}
          </div>
          <div style="font-size:0.8rem;color:#94a3b8;">${escapeHtml(this.mpDetail)}</div>
          <div style="background:#090f1d;border:1px solid #334155;border-radius:10px;padding:10px;min-height:92px;font-family:monospace;font-size:0.76rem;color:#7dd3fc;">
            ${
              this.mpPacketLog.length === 0
                ? 'Waiting for packet traffic...'
                : this.mpPacketLog.map((l) => `<div>${escapeHtml(l)}</div>`).join('')
            }
          </div>
        </div>
      </div>
    `;

    const urlInput = this.hubPanelEl.querySelector('#mp-url') as HTMLInputElement;
    const roomInput = this.hubPanelEl.querySelector('#mp-room') as HTMLInputElement;

    urlInput.addEventListener('input', () => {
      this.mpServerUrl = urlInput.value;
    });
    roomInput.addEventListener('input', () => {
      this.mpRoomCode = roomInput.value.toUpperCase();
    });

    this.hubPanelEl.querySelector('#mp-gen-code')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.mpRoomCode = generateRoomCode();
      this.renderOnlineTab();
    });

    this.hubPanelEl.querySelector('#mp-connect')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.mpClient.connectWebSocket(
        this.mpServerUrl,
        this.mpRoomCode,
        this.settings.playerName
      );
    });

    this.hubPanelEl.querySelector('#mp-loopback')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.mpClient.startLocalLoopbackTest(this.mpRoomCode);
    });

    this.hubPanelEl.querySelector('#mp-disconnect')?.addEventListener('click', () => {
      this.sound.playUiClick();
      this.mpLatencyMs = null;
      this.mpClient.disconnect();
    });
  }

  private bindGlobalRemapListener(): void {
    window.addEventListener('keydown', (e) => {
      if (!this.listeningKeyAction || this.inMatch) return;
      e.preventDefault();
      e.stopPropagation();

      if (e.code === 'Escape') {
        this.listeningKeyAction = null;
      } else {
        this.settings.keyBindings[this.listeningKeyAction] = e.code;
        this.listeningKeyAction = null;
        saveSettings(this.settings);
        this.engine.updateSettings(this.settings);
        this.sound.playUiClick();
      }
      if (this.activeTab === 'guide') {
        this.renderGuideTab();
      }
    });
  }

  private bindTouchControls(): void {
    const joyZone = this.root.querySelector('#joystick-zone') as HTMLElement;
    const joyKnob = this.root.querySelector('#joystick-knob') as HTMLElement;
    let activePointerId: number | null = null;
    const maxRadius = 42;

    const updateStick = (clientX: number, clientY: number): void => {
      const rect = joyZone.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(maxRadius, dist);
      const nx = dist > 0.01 ? dx / dist : 0;
      const ny = dist > 0.01 ? dy / dist : 0;

      joyKnob.style.transform = `translate(${nx * clamped}px, ${ny * clamped}px)`;
      this.engine.setTouchMove((nx * clamped) / maxRadius, (ny * clamped) / maxRadius);
    };

    const resetStick = (): void => {
      activePointerId = null;
      joyKnob.style.transform = 'translate(0px, 0px)';
      this.engine.setTouchMove(0, 0);
    };

    joyZone.addEventListener('pointerdown', (e) => {
      activePointerId = e.pointerId;
      joyZone.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointerId) return;
      updateStick(e.clientX, e.clientY);
    });
    joyZone.addEventListener('pointerup', resetStick);
    joyZone.addEventListener('pointercancel', resetStick);

    this.root.querySelector('#touch-kick')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.engine.triggerTouchKick();
    });
    this.root.querySelector('#touch-dive')?.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.engine.triggerTouchDive();
    });

    const boostBtn = this.root.querySelector('#touch-boost') as HTMLElement;
    boostBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.engine.setTouchBoost(true);
    });
    boostBtn.addEventListener('pointerup', () => this.engine.setTouchBoost(false));
    boostBtn.addEventListener('pointercancel', () => this.engine.setTouchBoost(false));
    boostBtn.addEventListener('pointerleave', () => this.engine.setTouchBoost(false));

    window.addEventListener('resize', () => this.updateTouchVisibility());
  }
}

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
