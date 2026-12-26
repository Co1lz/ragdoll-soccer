import { SoundEngine } from '../audio/soundEngine';
import {
  BallEntity,
  BoostPad,
  GoalBannerData,
  GoalNetWave,
  HudSnapshot,
  InputState,
  MatchPhase,
  MatchSettings,
  MatchStats,
  Particle,
  PlayerEntity,
  Team,
} from '../types/game';
import { computeBotInput } from './ai';
import {
  createBall,
  createBoostPads,
  createPlayer,
  FIELD,
  PhysicsCallbacks,
  resetBall,
  resetPlayerToPosition,
  stepPhysics,
} from './physics';
import { StadiumRenderer } from './renderer';

export interface EngineListeners {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMatchFinished: (stats: MatchStats, settings: MatchSettings) => void;
  onPauseToggled: (paused: boolean) => void;
}

const FIXED_DT = 1 / 60;

export class RagdollSoccerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new StadiumRenderer();
  private sound: SoundEngine;
  private listeners: EngineListeners;
  private settings: MatchSettings;

  private players: PlayerEntity[] = [];
  private ball: BallEntity = createBall();
  private boostPads: BoostPad[] = createBoostPads();
  private particles: Particle[] = [];
  private netWaves: GoalNetWave[] = [];

  private phase: MatchPhase = 'attract';
  private timeRemaining = 180;
  private kickoffTimer = 0;
  private lastCountdownInt = 4;
  private goalCelebrateTimer = 0;
  private goalBanner: GoalBannerData | null = null;
  private goalFlashTeam: Team | null = null;
  private goalFlashAlpha = 0;
  private cameraShake = 0;

  private stats: MatchStats = this.createEmptyStats();

  // Loop timing
  private rafId: number | null = null;
  private lastFrameTime = 0;
  private accumulator = 0;
  private totalTimeSec = 0;
  private hudEmitTimer = 0;
  private fps = 60;

  // Input state
  private keysDown = new Set<string>();
  private p1KickQueued = false;
  private p1DiveQueued = false;
  private p2KickQueued = false;
  private p2DiveQueued = false;
  private touchState = {
    moveX: 0,
    moveY: 0,
    kickQueued: false,
    diveQueued: false,
    boostHeld: false,
  };

  private resizeObserver: ResizeObserver;

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    settings: MatchSettings,
    listeners: EngineListeners
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.sound = sound;
    this.settings = settings;
    this.listeners = listeners;

    this.resizeCanvas();
    this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
    this.resizeObserver.observe(this.canvas);

    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);

    this.startAttractDemo();
  }

  public startLoop(): void {
    if (this.rafId !== null) return;
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.frame);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.resizeObserver.disconnect();
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
  }

  public updateSettings(newSettings: MatchSettings): void {
    this.settings = {
      ...newSettings,
      keyBindings: { ...newSettings.keyBindings },
    };
    this.sound.setEnabled(this.settings.soundEnabled);
    this.sound.setVolume(this.settings.masterVolume);
  }

  public startAttractDemo(): void {
    this.phase = 'attract';
    this.goalBanner = null;
    this.goalFlashAlpha = 0;
    this.particles = [];
    this.netWaves = [];
    this.stats = this.createEmptyStats();
    this.boostPads = createBoostPads();
    this.players = [
      createPlayer({
        id: 'demo-b1',
        name: 'BloxBot',
        team: 'blue',
        number: 10,
        control: 'bot',
        role: 'striker',
        x: FIELD.width * 0.36,
        y: FIELD.height * 0.44,
        seedIndex: 0,
      }),
      createPlayer({
        id: 'demo-b2',
        name: 'StudGK',
        team: 'blue',
        number: 1,
        control: 'bot',
        role: 'sweeper',
        x: FIELD.width * 0.2,
        y: FIELD.height * 0.54,
        seedIndex: 2,
      }),
      createPlayer({
        id: 'demo-r1',
        name: 'NoobStar',
        team: 'red',
        number: 9,
        control: 'bot',
        role: 'striker',
        x: FIELD.width * 0.64,
        y: FIELD.height * 0.56,
        seedIndex: 3,
      }),
      createPlayer({
        id: 'demo-r2',
        name: 'FlopKing',
        team: 'red',
        number: 7,
        control: 'bot',
        role: 'sweeper',
        x: FIELD.width * 0.8,
        y: FIELD.height * 0.46,
        seedIndex: 5,
      }),
    ];
    resetBall(this.ball);
    this.emitHud();
  }

  public startMatch(settings: MatchSettings): void {
    this.updateSettings(settings);
    this.sound.unlock();
    this.stats = this.createEmptyStats();
    this.timeRemaining = this.settings.durationSeconds;
    this.goalBanner = null;
    this.goalFlashAlpha = 0;
    this.particles = [];
    this.netWaves = [];
    this.boostPads = createBoostPads();

    this.spawnMatchRoster();
    this.beginKickoff();
  }

  public togglePause(): void {
    if (this.phase === 'playing' || this.phase === 'kickoff') {
      this.phase = 'paused';
      this.keysDown.clear();
      this.listeners.onPauseToggled(true);
      this.emitHud();
    } else if (this.phase === 'paused') {
      this.phase = this.kickoffTimer > 0 ? 'kickoff' : 'playing';
      this.listeners.onPauseToggled(false);
      this.emitHud();
    }
  }

  public setPaused(paused: boolean): void {
    if (paused && (this.phase === 'playing' || this.phase === 'kickoff')) {
      this.phase = 'paused';
      this.keysDown.clear();
      this.listeners.onPauseToggled(true);
      this.emitHud();
    } else if (!paused && this.phase === 'paused') {
      this.phase = this.kickoffTimer > 0 ? 'kickoff' : 'playing';
      this.listeners.onPauseToggled(false);
      this.emitHud();
    }
  }

  public getPhase(): MatchPhase {
    return this.phase;
  }

  public setTouchMove(moveX: number, moveY: number): void {
    this.touchState.moveX = moveX;
    this.touchState.moveY = moveY;
  }

  public triggerTouchKick(): void {
    this.sound.unlock();
    this.touchState.kickQueued = true;
  }

  public triggerTouchDive(): void {
    this.sound.unlock();
    this.touchState.diveQueued = true;
  }

  public setTouchBoost(active: boolean): void {
    this.touchState.boostHeld = active;
  }

  private createEmptyStats(): MatchStats {
    return {
      blueGoals: 0,
      redGoals: 0,
      playerGoals: 0,
      tacklesLanded: 0,
      ragdollsCaused: 0,
      savesMade: 0,
      topShotKmh: 0,
      overtime: false,
    };
  }

  private spawnMatchRoster(): void {
    const p1Name = this.settings.playerName.trim() || 'BloxStriker';
    const mode = this.settings.mode;

    if (mode === '1v1-bot') {
      this.players = [
        createPlayer({
          id: 'p1',
          name: p1Name,
          team: 'blue',
          number: 10,
          control: 'human1',
          role: 'striker',
          x: FIELD.width * 0.34,
          y: FIELD.height * 0.5,
          seedIndex: 0,
        }),
        createPlayer({
          id: 'bot-r1',
          name: 'NoobMessi99',
          team: 'red',
          number: 9,
          control: 'bot',
          role: 'striker',
          x: FIELD.width * 0.66,
          y: FIELD.height * 0.5,
          seedIndex: 3,
        }),
      ];
    } else if (mode === '1v1-local') {
      this.players = [
        createPlayer({
          id: 'p1',
          name: p1Name,
          team: 'blue',
          number: 10,
          control: 'human1',
          role: 'striker',
          x: FIELD.width * 0.34,
          y: FIELD.height * 0.5,
          seedIndex: 0,
        }),
        createPlayer({
          id: 'p2',
          name: 'Player 2',
          team: 'red',
          number: 7,
          control: 'human2',
          role: 'striker',
          x: FIELD.width * 0.66,
          y: FIELD.height * 0.5,
          seedIndex: 4,
        }),
      ];
    } else if (mode === '2v2-coop') {
      this.players = [
        createPlayer({
          id: 'p1',
          name: p1Name,
          team: 'blue',
          number: 10,
          control: 'human1',
          role: 'striker',
          x: FIELD.width * 0.36,
          y: FIELD.height * 0.4,
          seedIndex: 0,
        }),
        createPlayer({
          id: 'p2',
          name: 'Player 2',
          team: 'blue',
          number: 4,
          control: 'human2',
          role: 'sweeper',
          x: FIELD.width * 0.22,
          y: FIELD.height * 0.6,
          seedIndex: 1,
        }),
        createPlayer({
          id: 'bot-r1',
          name: 'FlopStar_RBX',
          team: 'red',
          number: 9,
          control: 'bot',
          role: 'striker',
          x: FIELD.width * 0.64,
          y: FIELD.height * 0.6,
          seedIndex: 3,
        }),
        createPlayer({
          id: 'bot-r2',
          name: 'StudWall_GK',
          team: 'red',
          number: 1,
          control: 'bot',
          role: 'sweeper',
          x: FIELD.width * 0.78,
          y: FIELD.height * 0.4,
          seedIndex: 5,
        }),
      ];
    } else {
      // 2v2-bot (Default Roblox Ragdoll Soccer experience)
      this.players = [
        createPlayer({
          id: 'p1',
          name: p1Name,
          team: 'blue',
          number: 10,
          control: 'human1',
          role: 'striker',
          x: FIELD.width * 0.36,
          y: FIELD.height * 0.42,
          seedIndex: 0,
        }),
        createPlayer({
          id: 'bot-b2',
          name: 'TurboBrick',
          team: 'blue',
          number: 1,
          control: 'bot',
          role: 'sweeper',
          x: FIELD.width * 0.21,
          y: FIELD.height * 0.56,
          seedIndex: 2,
        }),
        createPlayer({
          id: 'bot-r1',
          name: 'NoobMessi99',
          team: 'red',
          number: 9,
          control: 'bot',
          role: 'striker',
          x: FIELD.width * 0.64,
          y: FIELD.height * 0.58,
          seedIndex: 3,
        }),
        createPlayer({
          id: 'bot-r2',
          name: 'StudWall_GK',
          team: 'red',
          number: 5,
          control: 'bot',
          role: 'sweeper',
          x: FIELD.width * 0.79,
          y: FIELD.height * 0.44,
          seedIndex: 5,
        }),
      ];
    }
  }

  private resetPositionsForKickoff(): void {
    const blues = this.players.filter((p) => p.team === 'blue');
    const reds = this.players.filter((p) => p.team === 'red');

    if (blues.length === 1) {
      resetPlayerToPosition(blues[0], FIELD.width * 0.34, FIELD.height * 0.5);
    } else if (blues.length >= 2) {
      resetPlayerToPosition(blues[0], FIELD.width * 0.37, FIELD.height * 0.42);
      resetPlayerToPosition(blues[1], FIELD.width * 0.21, FIELD.height * 0.56);
    }

    if (reds.length === 1) {
      resetPlayerToPosition(reds[0], FIELD.width * 0.66, FIELD.height * 0.5);
    } else if (reds.length >= 2) {
      resetPlayerToPosition(reds[0], FIELD.width * 0.63, FIELD.height * 0.58);
      resetPlayerToPosition(reds[1], FIELD.width * 0.79, FIELD.height * 0.44);
    }

    resetBall(this.ball);
    for (const pad of this.boostPads) {
      pad.active = true;
      pad.respawnTimer = 0;
    }
  }

  private beginKickoff(): void {
    this.resetPositionsForKickoff();
    this.phase = 'kickoff';
    this.kickoffTimer = 2.45;
    this.lastCountdownInt = 4;
    this.goalBanner = null;
    this.emitHud();
  }

  private resizeCanvas(): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(rect.width * dpr);
    this.canvas.height = Math.round(rect.height * dpr);
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT')
    ) {
      return;
    }

    // Prevent page scrolling on Space / Arrow keys during active gameplay
    if (
      this.phase !== 'attract' &&
      (e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight')
    ) {
      e.preventDefault();
    }

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (this.phase === 'playing' || this.phase === 'kickoff' || this.phase === 'paused') {
        this.togglePause();
      }
      return;
    }

    const wasDown = this.keysDown.has(e.code);
    this.keysDown.add(e.code);

    if (!wasDown) {
      const kb = this.settings.keyBindings;
      if (e.code === kb.kick) this.p1KickQueued = true;
      if (e.code === kb.dive || (kb.dive === 'ShiftLeft' && e.code === 'ShiftRight' && !this.hasPlayer2())) {
        this.p1DiveQueued = true;
      }
      if (this.hasPlayer2()) {
        if (e.code === 'Enter' || e.code === 'Numpad0' || e.code === 'KeyM') {
          this.p2KickQueued = true;
        }
        if (e.code === 'ShiftRight' || e.code === 'Slash' || e.code === 'NumpadDecimal') {
          this.p2DiveQueued = true;
        }
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keysDown.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    this.keysDown.clear();
  };

  private hasPlayer2(): boolean {
    return this.settings.mode === '1v1-local' || this.settings.mode === '2v2-coop';
  }

  private gatherInputs(dt: number): Map<string, InputState> {
    const map = new Map<string, InputState>();
    const kb = this.settings.keyBindings;
    const p2Active = this.hasPlayer2();

    for (const p of this.players) {
      if (p.control === 'human1') {
        let mx = 0;
        let my = 0;
        if (this.keysDown.has(kb.left) || (!p2Active && this.keysDown.has('ArrowLeft'))) mx -= 1;
        if (this.keysDown.has(kb.right) || (!p2Active && this.keysDown.has('ArrowRight'))) mx += 1;
        if (this.keysDown.has(kb.up) || (!p2Active && this.keysDown.has('ArrowUp'))) my -= 1;
        if (this.keysDown.has(kb.down) || (!p2Active && this.keysDown.has('ArrowDown'))) my += 1;

        if (Math.hypot(this.touchState.moveX, this.touchState.moveY) > 0.08) {
          mx = this.touchState.moveX;
          my = this.touchState.moveY;
        }

        const kickPressed = this.p1KickQueued || this.touchState.kickQueued;
        const divePressed = this.p1DiveQueued || this.touchState.diveQueued;
        this.p1KickQueued = false;
        this.p1DiveQueued = false;
        this.touchState.kickQueued = false;
        this.touchState.diveQueued = false;

        map.set(p.id, {
          moveX: mx,
          moveY: my,
          kickPressed,
          kickHeld: this.keysDown.has(kb.kick),
          divePressed,
          boostHeld: this.keysDown.has(kb.boost) || this.touchState.boostHeld,
        });
      } else if (p.control === 'human2') {
        let mx = 0;
        let my = 0;
        if (this.keysDown.has('ArrowLeft')) mx -= 1;
        if (this.keysDown.has('ArrowRight')) mx += 1;
        if (this.keysDown.has('ArrowUp')) my -= 1;
        if (this.keysDown.has('ArrowDown')) my += 1;

        const kickPressed = this.p2KickQueued;
        const divePressed = this.p2DiveQueued;
        this.p2KickQueued = false;
        this.p2DiveQueued = false;

        map.set(p.id, {
          moveX: mx,
          moveY: my,
          kickPressed,
          kickHeld: this.keysDown.has('Enter') || this.keysDown.has('Numpad0'),
          divePressed,
          boostHeld: this.keysDown.has('ControlRight') || this.keysDown.has('Period'),
        });
      } else {
        map.set(
          p.id,
          computeBotInput({
            bot: p,
            players: this.players,
            ball: this.ball,
            boostPads: this.boostPads,
            difficulty: this.phase === 'attract' ? 'pro' : this.settings.difficulty,
            dt,
          })
        );
      }
    }

    return map;
  }

  private frame = (now: number): void => {
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
    this.lastFrameTime = now;
    this.fps = Math.round(this.fps * 0.9 + (1 / rawDt) * 0.1);

    if (this.phase !== 'paused') {
      // Subtle slow-motion effect right after a goal is scored!
      const timeScale = this.phase === 'goal' && this.goalCelebrateTimer > 1.85 ? 0.35 : 1.0;
      this.accumulator += rawDt * timeScale;
      while (this.accumulator >= FIXED_DT) {
        this.stepSimulation(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
    }

    this.renderer.render(this.ctx, this.canvas.width, this.canvas.height, {
      players: this.players,
      ball: this.ball,
      boostPads: this.boostPads,
      particles: this.particles,
      netWaves: this.netWaves,
      cameraShake: this.cameraShake,
      timeSec: this.totalTimeSec,
      goalFlashTeam: this.goalFlashTeam,
      goalFlashAlpha: this.goalFlashAlpha,
    });

    this.hudEmitTimer += rawDt;
    if (this.hudEmitTimer >= 0.06) {
      this.hudEmitTimer = 0;
      this.emitHud();
    }

    this.rafId = requestAnimationFrame(this.frame);
  };

  private stepSimulation(dt: number): void {
    this.totalTimeSec += dt;
    this.cameraShake = Math.max(0, this.cameraShake - dt * 24);
    this.goalFlashAlpha = Math.max(0, this.goalFlashAlpha - dt * 1.1);

    // Update net ripple animations
    for (let i = this.netWaves.length - 1; i >= 0; i--) {
      this.netWaves[i].phase += dt;
      this.netWaves[i].intensity -= dt * 1.4;
      if (this.netWaves[i].intensity <= 0) {
        this.netWaves.splice(i, 1);
      }
    }

    // Update particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.z += pt.vz * dt;
      pt.rotation += pt.rotSpeed * dt;
      if (pt.kind === 'confetti') {
        pt.vz -= 210 * dt;
        pt.vx *= Math.exp(-0.9 * dt);
        pt.vy *= Math.exp(-0.9 * dt);
      } else if (pt.kind === 'spark' || pt.kind === 'dust') {
        pt.vz -= 420 * dt;
      }
      if (pt.z < 0) {
        pt.z = 0;
        pt.vz = Math.abs(pt.vz) * 0.35;
      }
    }

    const inputs = this.gatherInputs(dt);

    // Phase state timers
    if (this.phase === 'kickoff') {
      this.kickoffTimer -= dt;
      const countdownInt = Math.ceil(this.kickoffTimer);
      if (countdownInt < this.lastCountdownInt && countdownInt >= 1) {
        this.lastCountdownInt = countdownInt;
        this.sound.playCountdownBeep(false);
        this.emitHud();
      }
      if (this.kickoffTimer <= 0) {
        this.phase = 'playing';
        this.sound.playCountdownBeep(true);
        this.sound.playWhistle('kickoff');
        this.emitHud();
      }
    } else if (this.phase === 'playing') {
      if (!this.stats.overtime) {
        this.timeRemaining = Math.max(0, this.timeRemaining - dt);
        if (this.timeRemaining <= 0) {
          if (this.stats.blueGoals === this.stats.redGoals) {
            // Sudden-death Golden Goal Overtime!
            this.stats.overtime = true;
            this.sound.playWhistle('kickoff');
            this.spawnFloatingBannerText('OVERTIME! GOLDEN GOAL!', '#facc15');
            this.emitHud();
          } else {
            this.finishMatch();
          }
        }
      }
    } else if (this.phase === 'goal') {
      this.goalCelebrateTimer -= dt;
      if (this.goalCelebrateTimer <= 0) {
        if (this.stats.overtime) {
          this.finishMatch();
        } else {
          this.beginKickoff();
        }
      }
    }

    const isAttract = this.phase === 'attract';
    const callbacks: PhysicsCallbacks = {
      onKick: (power) => {
        if (!isAttract) this.sound.playKick(power);
        if (this.ball.lastShotKmh > this.stats.topShotKmh) {
          this.stats.topShotKmh = this.ball.lastShotKmh;
        }
      },
      onBounce: (intensity) => {
        if (!isAttract && intensity > 0.18) this.sound.playBounce(intensity);
      },
      onPostClang: (x, y) => {
        if (!isAttract) this.sound.playPostClang();
        this.particles.push({
          x,
          y,
          z: 36,
          vx: 0,
          vy: -25,
          vz: 70,
          size: 16,
          color: '#fde047',
          alpha: 1,
          life: 0.75,
          maxLife: 0.75,
          kind: 'text',
          rotation: 0,
          rotSpeed: 0,
          text: 'CLANG!',
        });
      },
      onRagdollImpact: (heavy, victim, attacker) => {
        if (!isAttract) this.sound.playRagdollBonk(heavy);
        if (attacker && attacker.team !== victim.team) {
          if (attacker.control === 'human1' || attacker.control === 'human2') {
            this.stats.tacklesLanded += 1;
            this.stats.ragdollsCaused += 1;
          }
        }
      },
      onDive: () => {
        if (!isAttract) this.sound.playDiveWhoosh();
      },
      onBoostPickup: () => {
        if (!isAttract) this.sound.playBoostPickup();
      },
      onSaveDetected: (player) => {
        if (player.control === 'human1' || player.control === 'human2') {
          this.stats.savesMade += 1;
        }
        this.particles.push({
          x: player.x,
          y: player.y,
          z: 48,
          vx: 0,
          vy: -20,
          vz: 85,
          size: 17,
          color: '#38bdf8',
          alpha: 1,
          life: 0.85,
          maxLife: 0.85,
          kind: 'text',
          rotation: 0,
          rotSpeed: 0,
          text: 'EPIC SAVE!',
        });
      },
      onGoalScored: (scoringTeam) => {
        if (isAttract) {
          this.spawnGoalConfetti(scoringTeam);
          resetBall(this.ball);
          return;
        }
        this.handleGoalScored(scoringTeam);
      },
      onCameraShake: (amount) => {
        if (!isAttract) {
          this.cameraShake = Math.max(this.cameraShake, amount);
        }
      },
      onSpawnParticles: (newParticles) => {
        if (this.particles.length < 220) {
          this.particles.push(...newParticles);
        }
      },
      onNetWave: (wave) => {
        const existing = this.netWaves.find((w) => w.side === wave.side);
        if (existing) {
          existing.intensity = Math.max(existing.intensity, wave.intensity);
          existing.phase = 0;
        } else {
          this.netWaves.push(wave);
        }
      },
    };

    stepPhysics({
      dt,
      players: this.players,
      inputs,
      ball: this.ball,
      boostPads: this.boostPads,
      presetKey: this.phase === 'attract' ? 'classic' : this.settings.physicsPreset,
      allowGoalScoring: this.phase === 'playing' || this.phase === 'attract',
      frozenForKickoff: this.phase === 'kickoff',
      callbacks,
    });
  }

  private handleGoalScored(scoringTeam: Team): void {
    this.phase = 'goal';
    this.goalCelebrateTimer = 2.65;
    this.goalFlashTeam = scoringTeam;
    this.goalFlashAlpha = 1;
    this.cameraShake = 14;

    if (scoringTeam === 'blue') {
      this.stats.blueGoals += 1;
    } else {
      this.stats.redGoals += 1;
    }

    const isOwnGoal =
      this.ball.lastTouchedTeam !== null && this.ball.lastTouchedTeam !== scoringTeam;
    const scorerName = this.ball.lastTouchedByName ?? (scoringTeam === 'blue' ? 'Blue Team' : 'Red Team');
    const shotKmh = Math.max(24, this.ball.lastShotKmh || Math.round(Math.hypot(this.ball.vx, this.ball.vy) * 0.145));

    if (!isOwnGoal && this.ball.lastTouchedById === 'p1') {
      this.stats.playerGoals += 1;
    }
    if (shotKmh > this.stats.topShotKmh) {
      this.stats.topShotKmh = shotKmh;
    }

    this.goalBanner = {
      scoringTeam,
      scorerName,
      isOwnGoal,
      shotSpeedKmh: shotKmh,
    };

    // Blast all nearby players outward in hilarious Roblox goal explosion!
    for (const p of this.players) {
      const dx = p.x - this.ball.x;
      const dy = p.y - this.ball.y;
      const d = Math.hypot(dx, dy) || 1;
      const force = Math.max(240, 680 - d * 0.45);
      p.stance = 'ragdoll';
      p.ragdollTimer = 1.6;
      p.vx += (dx / d) * force;
      p.vy += (dy / d) * force;
      p.vz = 260 + Math.random() * 120;
      p.angularVel = (Math.random() > 0.5 ? 1 : -1) * 9;
    }

    this.spawnGoalConfetti(scoringTeam);
    this.sound.playGoalCelebration();
    this.emitHud();
  }

  private spawnGoalConfetti(scoringTeam: Team): void {
    const palette =
      scoringTeam === 'blue'
        ? ['#3b82f6', '#60a5fa', '#facc15', '#ffffff', '#38bdf8']
        : ['#e11d48', '#fb7185', '#facc15', '#ffffff', '#fb923c'];

    const originX = scoringTeam === 'blue' ? FIELD.width - FIELD.marginX : FIELD.marginX;
    const originY = FIELD.height / 2;

    for (let i = 0; i < 65; i++) {
      const angle =
        (scoringTeam === 'blue' ? Math.PI : 0) + (Math.random() - 0.5) * 2.1;
      const spd = 120 + Math.random() * 420;
      this.particles.push({
        x: originX,
        y: originY + (Math.random() - 0.5) * 140,
        z: 30 + Math.random() * 50,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        vz: 140 + Math.random() * 240,
        size: 5 + Math.random() * 5,
        color: palette[i % palette.length],
        alpha: 1,
        life: 1.4 + Math.random() * 1.0,
        maxLife: 2.4,
        kind: 'confetti',
        rotation: Math.random() * Math.PI * 2,
        rotSpeed: (Math.random() - 0.5) * 14,
      });
    }
  }

  private spawnFloatingBannerText(text: string, color: string): void {
    this.particles.push({
      x: FIELD.width / 2,
      y: FIELD.height / 2,
      z: 60,
      vx: 0,
      vy: -20,
      vz: 45,
      size: 26,
      color,
      alpha: 1,
      life: 1.6,
      maxLife: 1.6,
      kind: 'text',
      rotation: 0,
      rotSpeed: 0,
      text,
    });
  }

  private finishMatch(): void {
    this.phase = 'fulltime';
    this.sound.playWhistle('fulltime');
    this.emitHud();
    this.listeners.onMatchFinished({ ...this.stats }, { ...this.settings });
  }

  private emitHud(): void {
    const p1 = this.players.find((p) => p.control === 'human1') ?? this.players[0];
    const p2 = this.players.find((p) => p.control === 'human2');

    this.listeners.onHudUpdate({
      phase: this.phase,
      blueScore: this.stats.blueGoals,
      redScore: this.stats.redGoals,
      timeRemaining: this.timeRemaining,
      overtime: this.stats.overtime,
      kickoffNumber: this.phase === 'kickoff' ? Math.max(0, Math.ceil(this.kickoffTimer)) : 0,
      playerStamina: p1 ? p1.stamina : 100,
      playerStance: p1 ? p1.stance : 'standing',
      playerRagdollPct: p1 && p1.stance === 'ragdoll' ? Math.min(1, p1.ragdollTimer / 1.1) : 0,
      p2Stamina: p2?.stamina,
      p2Stance: p2?.stance,
      goalBanner: this.goalBanner,
      stats: { ...this.stats },
      mode: this.settings.mode,
      difficulty: this.settings.difficulty,
      fps: this.fps,
    });
  }
}
