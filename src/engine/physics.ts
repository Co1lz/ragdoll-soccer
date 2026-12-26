import {
  BallEntity,
  BoostPad,
  BotRole,
  ControlType,
  FieldDimensions,
  GoalNetWave,
  InputState,
  LimbNode,
  Particle,
  PhysicsPreset,
  PlayerEntity,
  Team,
} from '../types/game';

export const FIELD: FieldDimensions = {
  width: 1280,
  height: 760,
  marginX: 108,
  marginY: 66,
  goalWidth: 224,
  goalDepth: 68,
  goalHeightZ: 86,
  cornerRadius: 56,
};

export interface PhysicsPresetConfig {
  gravity: number;
  knockbackMult: number;
  ragdollDurationMult: number;
  ballRestitution: number;
  ballMaxSpeed: number;
}

export const PHYSICS_PRESETS: Record<PhysicsPreset, PhysicsPresetConfig> = {
  classic: {
    gravity: 980,
    knockbackMult: 1.0,
    ragdollDurationMult: 1.0,
    ballRestitution: 0.74,
    ballMaxSpeed: 1080,
  },
  chaos: {
    gravity: 900,
    knockbackMult: 1.65,
    ragdollDurationMult: 1.25,
    ballRestitution: 0.84,
    ballMaxSpeed: 1250,
  },
  lowgrav: {
    gravity: 480,
    knockbackMult: 1.25,
    ragdollDurationMult: 1.1,
    ballRestitution: 0.82,
    ballMaxSpeed: 1120,
  },
};

export interface PhysicsCallbacks {
  onKick: (power: number, x: number, y: number) => void;
  onBounce: (intensity: number) => void;
  onPostClang: (x: number, y: number) => void;
  onRagdollImpact: (heavy: boolean, victim: PlayerEntity, attacker?: PlayerEntity) => void;
  onDive: (player: PlayerEntity) => void;
  onBoostPickup: (player: PlayerEntity, pad: BoostPad) => void;
  onGoalScored: (scoringTeam: Team) => void;
  onSaveDetected: (player: PlayerEntity) => void;
  onCameraShake: (amount: number) => void;
  onSpawnParticles: (particles: Particle[]) => void;
  onNetWave: (wave: GoalNetWave) => void;
}

const SKIN_TONES = ['#fbd38d', '#f6ad55', '#e2a76f', '#c68642', '#ffd6a5', '#f5cba7'];
const HAIR_COLORS = ['#1e293b', '#92400e', '#facc15', '#dc2626', '#7c3aed', '#0f766e'];

function createLimb(
  baseX: number,
  baseY: number,
  localRestX: number,
  localRestY: number,
  localRestZ: number,
  radius: number,
  stiffness: number
): LimbNode {
  return {
    x: baseX + localRestX,
    y: baseY + localRestY,
    z: localRestZ,
    vx: 0,
    vy: 0,
    vz: 0,
    localRestX,
    localRestY,
    localRestZ,
    radius,
    stiffness,
  };
}

export function createPlayer(params: {
  id: string;
  name: string;
  team: Team;
  number: number;
  control: ControlType;
  role: BotRole;
  x: number;
  y: number;
  seedIndex: number;
}): PlayerEntity {
  const facing = params.team === 'blue' ? 0 : Math.PI;
  const jerseyPrimary = params.team === 'blue' ? '#2563eb' : '#e11d48';
  const jerseyAccent = params.team === 'blue' ? '#60a5fa' : '#fda4af';

  return {
    id: params.id,
    name: params.name,
    team: params.team,
    number: params.number,
    control: params.control,
    role: params.role,
    x: params.x,
    y: params.y,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 21,
    facing,
    bodyAngle: facing,
    angularVel: 0,
    stance: 'standing',
    stanceTimer: 0,
    ragdollTimer: 0,
    kickCooldown: 0,
    diveCooldown: 0,
    kickAnim: 0,
    stamina: 100,
    isBoosting: false,
    hitFlash: 0,
    skinColor: SKIN_TONES[params.seedIndex % SKIN_TONES.length],
    hairColor: HAIR_COLORS[(params.seedIndex * 2 + 1) % HAIR_COLORS.length],
    jerseyPrimary,
    jerseyAccent,
    limbs: {
      head: createLimb(params.x, params.y, 0, 0, 34, 13, 210),
      leftArm: createLimb(params.x, params.y, 0, -18, 20, 7.5, 165),
      rightArm: createLimb(params.x, params.y, 0, 18, 20, 7.5, 165),
      leftLeg: createLimb(params.x, params.y, 0, -9, 6, 7.5, 180),
      rightLeg: createLimb(params.x, params.y, 0, 9, 6, 7.5, 180),
    },
    aiDecisionTimer: 0,
    aiTargetX: params.x,
    aiTargetY: params.y,
  };
}

export function resetPlayerToPosition(player: PlayerEntity, x: number, y: number): void {
  const facing = player.team === 'blue' ? 0 : Math.PI;
  player.x = x;
  player.y = y;
  player.z = 0;
  player.vx = 0;
  player.vy = 0;
  player.vz = 0;
  player.facing = facing;
  player.bodyAngle = facing;
  player.angularVel = 0;
  player.stance = 'standing';
  player.stanceTimer = 0;
  player.ragdollTimer = 0;
  player.kickCooldown = 0;
  player.diveCooldown = 0;
  player.kickAnim = 0;
  player.stamina = 100;
  player.isBoosting = false;
  player.hitFlash = 0;
  snapLimbsToBody(player);
}

export function snapLimbsToBody(player: PlayerEntity): void {
  const cos = Math.cos(player.facing);
  const sin = Math.sin(player.facing);
  const parts = Object.values(player.limbs);
  for (const limb of parts) {
    limb.x = player.x + limb.localRestX * cos - limb.localRestY * sin;
    limb.y = player.y + limb.localRestX * sin + limb.localRestY * cos;
    limb.z = player.z + limb.localRestZ;
    limb.vx = 0;
    limb.vy = 0;
    limb.vz = 0;
  }
}

export function createBall(): BallEntity {
  return {
    x: FIELD.width / 2,
    y: FIELD.height / 2,
    z: 60,
    vx: 0,
    vy: 0,
    vz: 0,
    radius: 16,
    spinZ: 0,
    rollAngleX: 0,
    rollAngleY: 0,
    lastTouchedById: null,
    lastTouchedByName: null,
    lastTouchedTeam: null,
    lastShotKmh: 0,
    hitFlash: 0,
    trail: [],
  };
}

export function resetBall(ball: BallEntity): void {
  ball.x = FIELD.width / 2;
  ball.y = FIELD.height / 2;
  ball.z = 72;
  ball.vx = 0;
  ball.vy = 0;
  ball.vz = 0;
  ball.spinZ = 0;
  ball.lastTouchedById = null;
  ball.lastTouchedByName = null;
  ball.lastTouchedTeam = null;
  ball.lastShotKmh = 0;
  ball.hitFlash = 0;
  ball.trail = [];
}

export function createBoostPads(): BoostPad[] {
  const cx = FIELD.width / 2;
  const cy = FIELD.height / 2;
  const offsetX = 290;
  const offsetY = 215;
  return [
    { id: 'pad-tl', x: cx - offsetX, y: cy - offsetY, radius: 18, active: true, respawnTimer: 0, pulsePhase: 0 },
    { id: 'pad-tr', x: cx + offsetX, y: cy - offsetY, radius: 18, active: true, respawnTimer: 0, pulsePhase: 1.5 },
    { id: 'pad-bl', x: cx - offsetX, y: cy + offsetY, radius: 18, active: true, respawnTimer: 0, pulsePhase: 3.1 },
    { id: 'pad-br', x: cx + offsetX, y: cy + offsetY, radius: 18, active: true, respawnTimer: 0, pulsePhase: 4.7 },
  ];
}

export function getGoalBounds(): {
  leftX: number;
  rightX: number;
  topY: number;
  bottomY: number;
  minY: number;
  maxY: number;
} {
  return {
    leftX: FIELD.marginX,
    rightX: FIELD.width - FIELD.marginX,
    topY: FIELD.marginY,
    bottomY: FIELD.height - FIELD.marginY,
    minY: FIELD.height / 2 - FIELD.goalWidth / 2,
    maxY: FIELD.height / 2 + FIELD.goalWidth / 2,
  };
}

export function triggerRagdoll(
  player: PlayerEntity,
  impulseX: number,
  impulseY: number,
  impulseZ: number,
  duration: number,
  preset: PhysicsPresetConfig,
  callbacks: PhysicsCallbacks,
  attacker?: PlayerEntity
): void {
  const heavy = Math.hypot(impulseX, impulseY) > 290;
  player.stance = 'ragdoll';
  player.ragdollTimer = Math.max(player.ragdollTimer, duration * preset.ragdollDurationMult);
  player.stanceTimer = player.ragdollTimer;
  player.vx += impulseX * preset.knockbackMult;
  player.vy += impulseY * preset.knockbackMult;
  player.vz = Math.max(player.vz, impulseZ);
  player.angularVel += (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 6);
  player.hitFlash = 1;

  // Give limbs chaotic ragdoll fling impulse
  const parts = Object.values(player.limbs);
  for (const limb of parts) {
    limb.vx += impulseX * (0.65 + Math.random() * 0.65) * preset.knockbackMult;
    limb.vy += impulseY * (0.65 + Math.random() * 0.65) * preset.knockbackMult;
    limb.vz += impulseZ * (0.7 + Math.random() * 0.6);
  }

  callbacks.onRagdollImpact(heavy, player, attacker);
  callbacks.onCameraShake(heavy ? 9 : 4.5);

  const label = heavy
    ? Math.random() > 0.5
      ? 'OOF!'
      : 'BONK!'
    : 'FLOP!';
  callbacks.onSpawnParticles([
    {
      x: player.x,
      y: player.y,
      z: player.z + 44,
      vx: (Math.random() - 0.5) * 40,
      vy: -30,
      vz: 85,
      size: heavy ? 18 : 14,
      color: heavy ? '#facc15' : '#ffffff',
      alpha: 1,
      life: 0.72,
      maxLife: 0.72,
      kind: 'text',
      rotation: (Math.random() - 0.5) * 0.3,
      rotSpeed: 0,
      text: label,
    },
  ]);
}

function spawnDustBurst(
  x: number,
  y: number,
  count: number,
  color: string,
  callbacks: PhysicsCallbacks
): void {
  const out: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 40 + Math.random() * 110;
    out.push({
      x,
      y,
      z: 4,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      vz: 20 + Math.random() * 65,
      size: 4 + Math.random() * 5,
      color,
      alpha: 0.85,
      life: 0.32 + Math.random() * 0.25,
      maxLife: 0.57,
      kind: 'dust',
      rotation: Math.random() * Math.PI,
      rotSpeed: (Math.random() - 0.5) * 5,
    });
  }
  callbacks.onSpawnParticles(out);
}

function spawnImpactSparks(
  x: number,
  y: number,
  z: number,
  color: string,
  count: number,
  callbacks: PhysicsCallbacks
): void {
  const out: Particle[] = [];
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const spd = 90 + Math.random() * 210;
    out.push({
      x,
      y,
      z,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      vz: 50 + Math.random() * 130,
      size: 3 + Math.random() * 3.5,
      color,
      alpha: 1,
      life: 0.24 + Math.random() * 0.22,
      maxLife: 0.46,
      kind: 'spark',
      rotation: a,
      rotSpeed: 0,
    });
  }
  out.push({
    x,
    y,
    z: Math.max(4, z),
    vx: 0,
    vy: 0,
    vz: 0,
    size: 16,
    color,
    alpha: 0.85,
    life: 0.28,
    maxLife: 0.28,
    kind: 'ring',
    rotation: 0,
    rotSpeed: 0,
  });
  callbacks.onSpawnParticles(out);
}

export function stepPhysics(params: {
  dt: number;
  players: PlayerEntity[];
  inputs: Map<string, InputState>;
  ball: BallEntity;
  boostPads: BoostPad[];
  presetKey: PhysicsPreset;
  allowGoalScoring: boolean;
  frozenForKickoff: boolean;
  callbacks: PhysicsCallbacks;
}): void {
  const {
    dt,
    players,
    inputs,
    ball,
    boostPads,
    presetKey,
    allowGoalScoring,
    frozenForKickoff,
    callbacks,
  } = params;

  const preset = PHYSICS_PRESETS[presetKey];
  const bounds = getGoalBounds();

  // 1. Update boost pads
  for (const pad of boostPads) {
    pad.pulsePhase += dt * 3.8;
    if (!pad.active) {
      pad.respawnTimer -= dt;
      if (pad.respawnTimer <= 0) {
        pad.active = true;
        pad.respawnTimer = 0;
      }
    }
  }

  // 2. Update players
  for (const p of players) {
    const input = inputs.get(p.id) ?? {
      moveX: 0,
      moveY: 0,
      kickPressed: false,
      kickHeld: false,
      divePressed: false,
      boostHeld: false,
    };

    p.kickCooldown = Math.max(0, p.kickCooldown - dt);
    p.diveCooldown = Math.max(0, p.diveCooldown - dt);
    p.kickAnim = Math.max(0, p.kickAnim - dt * 4.5);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 3.5);

    if (frozenForKickoff) {
      // Allow players to face input direction subtly during countdown
      const mag = Math.hypot(input.moveX, input.moveY);
      if (mag > 0.2) {
        p.facing = lerpAngle(p.facing, Math.atan2(input.moveY, input.moveX), dt * 8);
        p.bodyAngle = p.facing;
      }
      updatePlayerLimbs(p, dt, preset, 0);
      continue;
    }

    const inputMag = Math.hypot(input.moveX, input.moveY);
    const normX = inputMag > 0.05 ? input.moveX / Math.max(1, inputMag) : 0;
    const normY = inputMag > 0.05 ? input.moveY / Math.max(1, inputMag) : 0;

    // Handle stance transitions and movement forces
    if (p.stance === 'standing') {
      p.isBoosting = input.boostHeld && inputMag > 0.15 && p.stamina > 6;
      const maxSpeed = p.isBoosting ? 425 : 305;
      const accel = p.isBoosting ? 1850 : 1420;

      if (p.isBoosting) {
        p.stamina = Math.max(0, p.stamina - 34 * dt);
        if (Math.random() < 0.35) {
          callbacks.onSpawnParticles([
            {
              x: p.x - Math.cos(p.facing) * 16,
              y: p.y - Math.sin(p.facing) * 16,
              z: 6,
              vx: -Math.cos(p.facing) * 70 + (Math.random() - 0.5) * 35,
              vy: -Math.sin(p.facing) * 70 + (Math.random() - 0.5) * 35,
              vz: 20,
              size: 5,
              color: '#38bdf8',
              alpha: 0.85,
              life: 0.22,
              maxLife: 0.22,
              kind: 'dust',
              rotation: 0,
              rotSpeed: 0,
            },
          ]);
        }
      } else {
        p.stamina = Math.min(100, p.stamina + 21 * dt);
      }

      if (inputMag > 0.05) {
        p.vx += normX * accel * dt;
        p.vy += normY * accel * dt;
        const desiredFacing = Math.atan2(normY, normX);
        p.facing = lerpAngle(p.facing, desiredFacing, Math.min(1, dt * 15));
      } else {
        // Turf traction friction
        const damp = Math.exp(-8.5 * dt);
        p.vx *= damp;
        p.vy *= damp;
      }

      // Soft speed cap preserving momentum/knockback decay
      const spd = Math.hypot(p.vx, p.vy);
      if (spd > maxSpeed) {
        const blend = Math.exp(-7 * dt);
        const targetSpd = maxSpeed + (spd - maxSpeed) * blend;
        p.vx = (p.vx / spd) * targetSpd;
        p.vy = (p.vy / spd) * targetSpd;
      }
      p.bodyAngle = lerpAngle(p.bodyAngle, p.facing, Math.min(1, dt * 14));
      p.angularVel *= Math.exp(-10 * dt);

      // Kick / Lunge action (Space)
      if (input.kickPressed && p.kickCooldown <= 0) {
        p.kickCooldown = 0.42;
        p.kickAnim = 1;
        if (p.stamina >= 16) {
          p.stamina -= 16;
          p.stance = 'lunging';
          p.stanceTimer = 0.22;
          const dirX = inputMag > 0.15 ? normX : Math.cos(p.facing);
          const dirY = inputMag > 0.15 ? normY : Math.sin(p.facing);
          p.facing = Math.atan2(dirY, dirX);
          p.vx = dirX * 525;
          p.vy = dirY * 525;
          p.vz = Math.max(p.vz, 95);
          spawnDustBurst(p.x, p.y, 5, '#e2e8f0', callbacks);
        }
        // Perform immediate kick check on nearby ball
        attemptPlayerKickBall(p, ball, preset, callbacks, true);
      }

      // Ragdoll Dive action (Shift)
      if (input.divePressed && p.diveCooldown <= 0 && p.stamina >= 22) {
        p.stamina -= 22;
        p.diveCooldown = 0.95;
        p.stance = 'diving';
        p.stanceTimer = 0.34;
        const dirX = inputMag > 0.15 ? normX : Math.cos(p.facing);
        const dirY = inputMag > 0.15 ? normY : Math.sin(p.facing);
        p.facing = Math.atan2(dirY, dirX);
        p.bodyAngle = p.facing;
        p.vx = dirX * 610;
        p.vy = dirY * 610;
        p.vz = 215;
        p.isBoosting = false;
        callbacks.onDive(p);
        spawnDustBurst(p.x, p.y, 8, '#f8fafc', callbacks);
      }
    } else if (p.stance === 'lunging') {
      p.isBoosting = false;
      p.stanceTimer -= dt;
      const damp = Math.exp(-3.4 * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.bodyAngle = p.facing;
      // Continuous strike window during lunge
      attemptPlayerKickBall(p, ball, preset, callbacks, false);
      if (p.stanceTimer <= 0) {
        p.stance = 'standing';
      }
    } else if (p.stance === 'diving') {
      p.isBoosting = false;
      p.stanceTimer -= dt;
      const damp = Math.exp(-1.5 * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.bodyAngle = p.facing;
      // Extended diving deflection check
      attemptPlayerKickBall(p, ball, preset, callbacks, false);
      if (p.stanceTimer <= 0) {
        // Transition from flying dive into comical sliding flop ragdoll!
        p.stance = 'ragdoll';
        p.ragdollTimer = 0.62 * preset.ragdollDurationMult;
        p.stanceTimer = p.ragdollTimer;
        p.angularVel = (Math.random() > 0.5 ? 1 : -1) * 4.5;
        callbacks.onRagdollImpact(false, p);
      }
    } else if (p.stance === 'ragdoll') {
      p.isBoosting = false;
      p.stamina = Math.min(100, p.stamina + 14 * dt);
      // Mashing movement speeds up ragdoll recovery slightly
      const mashBonus = inputMag > 0.3 ? 1.38 : 1.0;
      p.ragdollTimer -= dt * mashBonus;
      p.stanceTimer = p.ragdollTimer;

      // Ground skid friction vs air drift
      const damp = p.z <= 1 ? Math.exp(-3.2 * dt) : Math.exp(-0.6 * dt);
      p.vx *= damp;
      p.vy *= damp;
      p.bodyAngle += p.angularVel * dt;
      p.angularVel *= Math.exp(-2.8 * dt);

      if (p.ragdollTimer <= 0 && p.z <= 4) {
        p.stance = 'recovering';
        p.stanceTimer = 0.28;
        p.vz = 95; // Little hop back onto feet!
        spawnDustBurst(p.x, p.y, 4, '#bbf7d0', callbacks);
      }
    } else if (p.stance === 'recovering') {
      p.isBoosting = false;
      p.stamina = Math.min(100, p.stamina + 24 * dt);
      p.stanceTimer -= dt;
      p.vx *= Math.exp(-6.5 * dt);
      p.vy *= Math.exp(-6.5 * dt);
      p.bodyAngle = lerpAngle(p.bodyAngle, p.facing, Math.min(1, dt * 16));
      p.angularVel *= Math.exp(-10 * dt);
      if (p.stanceTimer <= 0) {
        p.stance = 'standing';
      }
    }

    // Integrate player 2.5D position
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vz -= preset.gravity * dt;
    p.z += p.vz * dt;
    if (p.z < 0) {
      p.z = 0;
      if (p.vz < -150) {
        const bounce = p.stance === 'ragdoll' ? 0.42 : 0.15;
        p.vz = -p.vz * bounce;
        if (p.stance === 'ragdoll') {
          spawnDustBurst(p.x, p.y, 4, '#d9f99d', callbacks);
        }
      } else {
        p.vz = 0;
      }
    }

    // Keep player inside playable stadium bounds (can enter goal boxes slightly)
    constrainPlayerToStadium(p, bounds);

    // Check boost pad pickup
    for (const pad of boostPads) {
      if (!pad.active || p.stamina >= 99) continue;
      const d = Math.hypot(p.x - pad.x, p.y - pad.y);
      if (d < p.radius + pad.radius) {
        pad.active = false;
        pad.respawnTimer = 7.0;
        p.stamina = Math.min(100, p.stamina + 48);
        callbacks.onBoostPickup(p, pad);
        spawnImpactSparks(pad.x, pad.y, 10, '#38bdf8', 9, callbacks);
      }
    }

    // Update articulated spring-ragdoll limbs
    updatePlayerLimbs(p, dt, preset, inputMag);
  }

  // 3. Player vs Player collisions (tackles, shoves, ragdoll knockouts!)
  if (!frozenForKickoff) {
    resolvePlayerCollisions(players, preset, callbacks);
  }

  // 4. Update soccer ball
  if (!frozenForKickoff) {
    stepBallPhysics(ball, players, dt, preset, bounds, allowGoalScoring, callbacks);
  } else {
    // Gentle hover bounce on kickoff spot
    ball.vz -= preset.gravity * dt;
    ball.z += ball.vz * dt;
    if (ball.z < 0) {
      ball.z = 0;
      if (Math.abs(ball.vz) > 40) {
        ball.vz = -ball.vz * 0.55;
      } else {
        ball.vz = 0;
      }
    }
  }
}

function updatePlayerLimbs(
  p: PlayerEntity,
  dt: number,
  preset: PhysicsPresetConfig,
  inputMag: number
): void {
  const isLoose = p.stance === 'ragdoll';
  const isDiving = p.stance === 'diving';
  const speed = Math.hypot(p.vx, p.vy);
  const stridePhase = performance.now() * 0.015;
  const runAmp = p.stance === 'standing' ? Math.min(1, speed / 260) : 0;

  const angle = isLoose ? p.bodyAngle : p.facing;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  const limbEntries: Array<[keyof PlayerEntity['limbs'], LimbNode]> = [
    ['head', p.limbs.head],
    ['leftArm', p.limbs.leftArm],
    ['rightArm', p.limbs.rightArm],
    ['leftLeg', p.limbs.leftLeg],
    ['rightLeg', p.limbs.rightLeg],
  ];

  for (const [name, limb] of limbEntries) {
    let targetLocalX = limb.localRestX;
    let targetLocalY = limb.localRestY;
    let targetLocalZ = limb.localRestZ;

    if (isDiving) {
      // Superman horizontal dive pose!
      if (name === 'head') {
        targetLocalX = 20;
        targetLocalZ = 16;
      } else if (name === 'leftArm') {
        targetLocalX = 26;
        targetLocalY = -12;
        targetLocalZ = 15;
      } else if (name === 'rightArm') {
        targetLocalX = 26;
        targetLocalY = 12;
        targetLocalZ = 15;
      } else if (name === 'leftLeg') {
        targetLocalX = -22;
        targetLocalY = -7;
        targetLocalZ = 13;
      } else if (name === 'rightLeg') {
        targetLocalX = -22;
        targetLocalY = 7;
        targetLocalZ = 13;
      }
    } else if (!isLoose) {
      // Running stride & kick swing
      const swing = Math.sin(stridePhase) * 10 * runAmp;
      const armSwing = -swing * 0.9;
      if (name === 'head') {
        targetLocalX = p.stance === 'lunging' ? 8 : 2 * runAmp;
        targetLocalZ = 34 + Math.abs(Math.cos(stridePhase)) * 3 * runAmp;
      } else if (name === 'leftArm') {
        targetLocalX = armSwing + (p.stance === 'lunging' ? 10 : 0);
      } else if (name === 'rightArm') {
        targetLocalX = -armSwing + (p.stance === 'lunging' ? 10 : 0);
      } else if (name === 'leftLeg') {
        targetLocalX = swing;
      } else if (name === 'rightLeg') {
        targetLocalX = -swing + p.kickAnim * 20;
        targetLocalZ = 6 + p.kickAnim * 10;
      }
    } else {
      // Ragdoll: stretched floppy offsets flat near turf
      if (name === 'head') {
        targetLocalX = 16;
        targetLocalZ = 10;
      } else if (name === 'leftArm') {
        targetLocalX = 4;
        targetLocalY = -20;
        targetLocalZ = 8;
      } else if (name === 'rightArm') {
        targetLocalX = 4;
        targetLocalY = 20;
        targetLocalZ = 8;
      } else if (name === 'leftLeg') {
        targetLocalX = -18;
        targetLocalY = -10;
        targetLocalZ = 7;
      } else if (name === 'rightLeg') {
        targetLocalX = -18;
        targetLocalY = 10;
        targetLocalZ = 7;
      }
    }

    const targetX = p.x + targetLocalX * cos - targetLocalY * sin;
    const targetY = p.y + targetLocalX * sin + targetLocalY * cos;
    const targetZ = Math.max(4, p.z + targetLocalZ);

    const k = isLoose ? limb.stiffness * 0.17 : limb.stiffness;
    const damping = isLoose ? 5.2 : 17.5;

    // Spring acceleration toward animated anchor
    const ax = (targetX - limb.x) * k - (limb.vx - p.vx) * damping;
    const ay = (targetY - limb.y) * k - (limb.vy - p.vy) * damping;
    const az = (targetZ - limb.z) * k - (limb.vz - p.vz) * damping - (isLoose ? preset.gravity * 0.35 : 0);

    limb.vx += ax * dt;
    limb.vy += ay * dt;
    limb.vz += az * dt;

    limb.x += limb.vx * dt;
    limb.y += limb.vy * dt;
    limb.z += limb.vz * dt;

    if (limb.z < 3) {
      limb.z = 3;
      if (limb.vz < -50) limb.vz = -limb.vz * 0.35;
      else limb.vz = 0;
    }

    // Distance constraint so limbs never detach from torso!
    const maxDist = name === 'head' ? 24 : 30;
    const dx = limb.x - p.x;
    const dy = limb.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist > maxDist) {
      const ratio = maxDist / dist;
      limb.x = p.x + dx * ratio;
      limb.y = p.y + dy * ratio;
      // Add slight extra wiggle when recovering
      if (isLoose && inputMag > 0.2) {
        limb.vx += (Math.random() - 0.5) * 40 * dt;
        limb.vy += (Math.random() - 0.5) * 40 * dt;
      }
    }
  }
}

function constrainPlayerToStadium(
  p: PlayerEntity,
  bounds: ReturnType<typeof getGoalBounds>
): void {
  const inGoalY = p.y > bounds.minY + p.radius * 0.6 && p.y < bounds.maxY - p.radius * 0.6;
  const minX = inGoalY ? bounds.leftX - FIELD.goalDepth + p.radius : bounds.leftX + p.radius;
  const maxX = inGoalY ? bounds.rightX + FIELD.goalDepth - p.radius : bounds.rightX - p.radius;
  const minY = bounds.topY + p.radius;
  const maxY = bounds.bottomY - p.radius;
  const bounce = p.stance === 'ragdoll' ? 0.6 : 0.2;

  if (p.x < minX) {
    p.x = minX;
    p.vx = Math.abs(p.vx) * bounce;
  } else if (p.x > maxX) {
    p.x = maxX;
    p.vx = -Math.abs(p.vx) * bounce;
  }

  if (p.y < minY) {
    p.y = minY;
    p.vy = Math.abs(p.vy) * bounce;
  } else if (p.y > maxY) {
    p.y = maxY;
    p.vy = -Math.abs(p.vy) * bounce;
  }
}

function resolvePlayerCollisions(
  players: PlayerEntity[],
  preset: PhysicsPresetConfig,
  callbacks: PhysicsCallbacks
): void {
  for (let i = 0; i < players.length; i++) {
    for (let j = i + 1; j < players.length; j++) {
      const a = players[i];
      const b = players[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = a.radius + b.radius + (a.stance === 'diving' || b.stance === 'diving' ? 5 : 0);

      if (dist <= 0.001 || dist >= minDist) continue;
      if (Math.abs(a.z - b.z) > 48) continue;

      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;

      // Separate bodies
      a.x -= nx * overlap * 0.52;
      a.y -= ny * overlap * 0.52;
      b.x += nx * overlap * 0.52;
      b.y += ny * overlap * 0.52;

      const rvx = b.vx - a.vx;
      const rvy = b.vy - a.vy;
      const relNormal = rvx * nx + rvy * ny;

      const aAggressive = a.stance === 'lunging' || a.stance === 'diving';
      const bAggressive = b.stance === 'lunging' || b.stance === 'diving';

      if (aAggressive && !bAggressive && b.stance !== 'ragdoll') {
        const power = a.stance === 'diving' ? 470 : 390;
        triggerRagdoll(b, nx * power, ny * power, 210, 0.95, preset, callbacks, a);
        a.vx *= 0.45;
        a.vy *= 0.45;
        spawnImpactSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 22, '#facc15', 10, callbacks);
      } else if (bAggressive && !aAggressive && a.stance !== 'ragdoll') {
        const power = b.stance === 'diving' ? 470 : 390;
        triggerRagdoll(a, -nx * power, -ny * power, 210, 0.95, preset, callbacks, b);
        b.vx *= 0.45;
        b.vy *= 0.45;
        spawnImpactSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 22, '#facc15', 10, callbacks);
      } else if (aAggressive && bAggressive) {
        // Mutual mid-air ragdoll collision!
        triggerRagdoll(a, -nx * 360, -ny * 360, 230, 0.85, preset, callbacks, b);
        triggerRagdoll(b, nx * 360, ny * 360, 230, 0.85, preset, callbacks, a);
        spawnImpactSparks((a.x + b.x) / 2, (a.y + b.y) / 2, 26, '#fb923c', 16, callbacks);
      } else if (relNormal < 0) {
        // Standard shoulder-to-shoulder elastic bump
        const jImp = -relNormal * 0.65;
        a.vx -= nx * jImp;
        a.vy -= ny * jImp;
        b.vx += nx * jImp;
        b.vy += ny * jImp;

        // Very high speed sprint collision can cause a light stumble ragdoll in Chaos mode
        if (Math.abs(relNormal) > 460 && preset.knockbackMult > 1.3) {
          triggerRagdoll(b, nx * 240, ny * 240, 140, 0.55, preset, callbacks, a);
        }
      }
    }
  }
}

function attemptPlayerKickBall(
  p: PlayerEntity,
  ball: BallEntity,
  preset: PhysicsPresetConfig,
  callbacks: PhysicsCallbacks,
  explicitPress: boolean
): void {
  const reach = p.stance === 'diving' ? p.radius + ball.radius + 20 : p.radius + ball.radius + 16;
  const dx = ball.x - p.x;
  const dy = ball.y - p.y;
  const dist = Math.hypot(dx, dy);

  if (dist > reach || Math.abs(ball.z - p.z) > 58) return;

  // Check if ball is generally in front of player (or very close during dive)
  const dirX = Math.cos(p.facing);
  const dirY = Math.sin(p.facing);
  const ndx = dist > 0.01 ? dx / dist : dirX;
  const ndy = dist > 0.01 ? dy / dist : dirY;
  const dot = ndx * dirX + ndy * dirY;
  if (!explicitPress && dot < -0.15) return;

  // Detect goalkeeper save if ball was moving rapidly toward player's own goal
  const ownGoalLeft = p.team === 'blue';
  const headingToOwnGoal = ownGoalLeft ? ball.vx < -280 && ball.x < FIELD.width * 0.34 : ball.vx > 280 && ball.x > FIELD.width * 0.66;
  if (headingToOwnGoal && ball.lastTouchedTeam && ball.lastTouchedTeam !== p.team) {
    callbacks.onSaveDetected(p);
  }

  // Compute directional kick vector blending player facing & ball offset
  const kickDirX = dirX * 0.72 + ndx * 0.28;
  const kickDirY = dirY * 0.72 + ndy * 0.28;
  const kickLen = Math.hypot(kickDirX, kickDirY) || 1;
  const kx = kickDirX / kickLen;
  const ky = kickDirY / kickLen;

  const isPowerShot = explicitPress || p.stance === 'lunging';
  const baseSpeed = p.stance === 'diving' ? 680 : isPowerShot ? 760 : 540;
  const speedCarry = Math.hypot(p.vx, p.vy) * 0.32;
  const totalSpeed = Math.min(preset.ballMaxSpeed, baseSpeed + speedCarry);

  ball.vx = kx * totalSpeed;
  ball.vy = ky * totalSpeed;
  ball.vz = Math.max(ball.vz, isPowerShot ? 165 + Math.random() * 55 : 110);

  // Magnus curve spin based on lateral angle & player sideways velocity!
  const cross = dirX * ndy - dirY * ndx;
  const lateralVel = -p.vx * ky + p.vy * kx;
  ball.spinZ = clamp(cross * 11 + lateralVel * 0.025, -16, 16);

  ball.lastTouchedById = p.id;
  ball.lastTouchedByName = p.name;
  ball.lastTouchedTeam = p.team;
  ball.lastShotKmh = Math.round(Math.hypot(ball.vx, ball.vy) * 0.145);
  ball.hitFlash = 1;

  // Separate ball cleanly to avoid multi-frame double hits
  const pushDist = p.radius + ball.radius + 4;
  if (dist < pushDist) {
    ball.x = p.x + ndx * pushDist;
    ball.y = p.y + ndy * pushDist;
  }

  callbacks.onKick(totalSpeed / 650, ball.x, ball.y);
  callbacks.onCameraShake(isPowerShot ? 6 : 3);
  spawnImpactSparks(
    ball.x,
    ball.y,
    ball.z + 10,
    p.team === 'blue' ? '#60a5fa' : '#fb7185',
    isPowerShot ? 12 : 7,
    callbacks
  );
}

function stepBallPhysics(
  ball: BallEntity,
  players: PlayerEntity[],
  dt: number,
  preset: PhysicsPresetConfig,
  bounds: ReturnType<typeof getGoalBounds>,
  allowGoalScoring: boolean,
  callbacks: PhysicsCallbacks
): void {
  ball.hitFlash = Math.max(0, ball.hitFlash - dt * 4);

  // Magnus curve force perpendicular to horizontal velocity
  const horizSpeed = Math.hypot(ball.vx, ball.vy);
  if (horizSpeed > 40 && Math.abs(ball.spinZ) > 0.15) {
    const magnusStrength = 26 * ball.spinZ;
    const perpX = -ball.vy / horizSpeed;
    const perpY = ball.vx / horizSpeed;
    ball.vx += perpX * magnusStrength * dt;
    ball.vy += perpY * magnusStrength * dt;
  }

  // Gravity & vertical bounce
  ball.vz -= preset.gravity * 0.92 * dt;
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.z += ball.vz * dt;

  if (ball.z <= 0) {
    ball.z = 0;
    if (ball.vz < -90) {
      callbacks.onBounce(Math.min(1, Math.abs(ball.vz) / 520));
      ball.vz = -ball.vz * preset.ballRestitution;
      spawnDustBurst(ball.x, ball.y, 3, '#dcfce7', callbacks);
    } else {
      ball.vz = 0;
    }
    // Turf rolling friction
    const groundDrag = Math.exp(-1.12 * dt);
    ball.vx *= groundDrag;
    ball.vy *= groundDrag;
    ball.spinZ *= Math.exp(-1.8 * dt);
  } else {
    // Air drag
    const airDrag = Math.exp(-0.28 * dt);
    ball.vx *= airDrag;
    ball.vy *= airDrag;
    ball.spinZ *= Math.exp(-0.65 * dt);
  }

  // Clamp max ball speed
  const newSpd = Math.hypot(ball.vx, ball.vy);
  if (newSpd > preset.ballMaxSpeed) {
    ball.vx = (ball.vx / newSpd) * preset.ballMaxSpeed;
    ball.vy = (ball.vy / newSpd) * preset.ballMaxSpeed;
  }

  // Visual soccer ball panel rotation
  ball.rollAngleX += (ball.vx * dt) / ball.radius;
  ball.rollAngleY += (ball.vy * dt) / ball.radius;

  // Speed trail when shot hard or curved
  if (newSpd > 380) {
    ball.trail.push({
      x: ball.x,
      y: ball.y,
      z: ball.z,
      life: 1,
      color:
        ball.lastTouchedTeam === 'blue'
          ? '#60a5fa'
          : ball.lastTouchedTeam === 'red'
            ? '#fb7185'
            : '#facc15',
    });
    if (ball.trail.length > 16) ball.trail.shift();
  }
  for (let i = ball.trail.length - 1; i >= 0; i--) {
    ball.trail[i].life -= dt * 4.2;
    if (ball.trail[i].life <= 0) ball.trail.splice(i, 1);
  }

  // Player-to-Ball passive dribble & ragdoll body collisions
  for (const p of players) {
    const dx = ball.x - p.x;
    const dy = ball.y - p.y;
    const dist = Math.hypot(dx, dy);
    const minDist = p.radius + ball.radius;
    if (dist < minDist && dist > 0.001 && Math.abs(ball.z - p.z) < 46) {
      const nx = dx / dist;
      const ny = dy / dist;
      const overlap = minDist - dist;
      ball.x += nx * overlap;
      ball.y += ny * overlap;

      const rvx = ball.vx - p.vx;
      const rvy = ball.vy - p.vy;
      const vn = rvx * nx + rvy * ny;

      if (vn < 0) {
        const restitution = p.stance === 'ragdoll' ? 0.68 : 0.45;
        ball.vx -= (1 + restitution) * vn * nx;
        ball.vy -= (1 + restitution) * vn * ny;
        // Add dribble carry momentum
        ball.vx += p.vx * 0.42;
        ball.vy += p.vy * 0.42;
        if (p.stance === 'ragdoll' || p.stance === 'diving') {
          ball.vz = Math.max(ball.vz, 95);
        }
        ball.lastTouchedById = p.id;
        ball.lastTouchedByName = p.name;
        ball.lastTouchedTeam = p.team;
        ball.lastShotKmh = Math.round(Math.hypot(ball.vx, ball.vy) * 0.145);

        if (Math.abs(vn) > 130) {
          callbacks.onKick(Math.min(0.8, Math.abs(vn) / 480), ball.x, ball.y);
        }
      }
    }
  }

  // Stadium wall, rounded corner, goalpost, and goal net collisions
  resolveBallStadiumCollisions(ball, bounds, preset, allowGoalScoring, callbacks);
}

function resolveBallStadiumCollisions(
  ball: BallEntity,
  bounds: ReturnType<typeof getGoalBounds>,
  preset: PhysicsPresetConfig,
  allowGoalScoring: boolean,
  callbacks: PhysicsCallbacks
): void {
  const r = ball.radius;
  const inGoalMouthY = ball.y > bounds.minY + r * 0.35 && ball.y < bounds.maxY - r * 0.35;

  // 4 Goalposts (circular solid aluminum posts!)
  const posts = [
    { x: bounds.leftX, y: bounds.minY },
    { x: bounds.leftX, y: bounds.maxY },
    { x: bounds.rightX, y: bounds.minY },
    { x: bounds.rightX, y: bounds.maxY },
  ];
  const postRadius = 9;

  for (const post of posts) {
    const dx = ball.x - post.x;
    const dy = ball.y - post.y;
    const dist = Math.hypot(dx, dy);
    if (dist < r + postRadius && dist > 0.001 && ball.z < FIELD.goalHeightZ + 12) {
      const nx = dx / dist;
      const ny = dy / dist;
      ball.x = post.x + nx * (r + postRadius);
      ball.y = post.y + ny * (r + postRadius);
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= 1.85 * vn * nx;
        ball.vy -= 1.85 * vn * ny;
        ball.spinZ += (Math.random() - 0.5) * 8;
        callbacks.onPostClang(post.x, post.y);
        callbacks.onCameraShake(5.5);
        spawnImpactSparks(post.x, post.y, ball.z + 8, '#fde047', 12, callbacks);
      }
    }
  }

  // Top & Bottom sidelines
  if (ball.y - r < bounds.topY) {
    ball.y = bounds.topY + r;
    ball.vy = Math.abs(ball.vy) * preset.ballRestitution;
    callbacks.onBounce(Math.min(0.8, Math.abs(ball.vy) / 500));
  } else if (ball.y + r > bounds.bottomY) {
    ball.y = bounds.bottomY - r;
    ball.vy = -Math.abs(ball.vy) * preset.ballRestitution;
    callbacks.onBounce(Math.min(0.8, Math.abs(ball.vy) / 500));
  }

  // Left end wall & Left Goal (Blue defends left goal -> Red scores here!)
  if (ball.x - r < bounds.leftX) {
    if (inGoalMouthY && ball.z <= FIELD.goalHeightZ) {
      // Inside left goal net area
      const backWall = bounds.leftX - FIELD.goalDepth;
      if (ball.y - r < bounds.minY) {
        ball.y = bounds.minY + r;
        ball.vy = Math.abs(ball.vy) * 0.4;
      } else if (ball.y + r > bounds.maxY) {
        ball.y = bounds.maxY - r;
        ball.vy = -Math.abs(ball.vy) * 0.4;
      }
      if (ball.x - r < backWall) {
        ball.x = backWall + r;
        ball.vx = Math.abs(ball.vx) * 0.28;
        callbacks.onNetWave({ side: 'blue', impactY: ball.y, intensity: 1, phase: 0 });
      }
      // Full ball crossed the goal line!
      if (allowGoalScoring && ball.x + r * 0.35 < bounds.leftX) {
        callbacks.onNetWave({ side: 'blue', impactY: ball.y, intensity: 1.2, phase: 0 });
        callbacks.onGoalScored('red');
      }
    } else {
      ball.x = bounds.leftX + r;
      ball.vx = Math.abs(ball.vx) * preset.ballRestitution;
      callbacks.onBounce(Math.min(0.8, Math.abs(ball.vx) / 500));
    }
  }

  // Right end wall & Right Goal (Red defends right goal -> Blue scores here!)
  if (ball.x + r > bounds.rightX) {
    if (inGoalMouthY && ball.z <= FIELD.goalHeightZ) {
      const backWall = bounds.rightX + FIELD.goalDepth;
      if (ball.y - r < bounds.minY) {
        ball.y = bounds.minY + r;
        ball.vy = Math.abs(ball.vy) * 0.4;
      } else if (ball.y + r > bounds.maxY) {
        ball.y = bounds.maxY - r;
        ball.vy = -Math.abs(ball.vy) * 0.4;
      }
      if (ball.x + r > backWall) {
        ball.x = backWall - r;
        ball.vx = -Math.abs(ball.vx) * 0.28;
        callbacks.onNetWave({ side: 'red', impactY: ball.y, intensity: 1, phase: 0 });
      }
      if (allowGoalScoring && ball.x - r * 0.35 > bounds.rightX) {
        callbacks.onNetWave({ side: 'red', impactY: ball.y, intensity: 1.2, phase: 0 });
        callbacks.onGoalScored('blue');
      }
    } else {
      ball.x = bounds.rightX - r;
      ball.vx = -Math.abs(ball.vx) * preset.ballRestitution;
      callbacks.onBounce(Math.min(0.8, Math.abs(ball.vx) / 500));
    }
  }

  // Rounded corner deflectors so the ball never gets stuck in 90-degree corners!
  const cornerBevel = FIELD.cornerRadius;
  const corners = [
    { cx: bounds.leftX + cornerBevel, cy: bounds.topY + cornerBevel, sx: -1, sy: -1 },
    { cx: bounds.rightX - cornerBevel, cy: bounds.topY + cornerBevel, sx: 1, sy: -1 },
    { cx: bounds.leftX + cornerBevel, cy: bounds.bottomY - cornerBevel, sx: -1, sy: 1 },
    { cx: bounds.rightX - cornerBevel, cy: bounds.bottomY - cornerBevel, sx: 1, sy: 1 },
  ];
  for (const c of corners) {
    const inCornerQuadrant =
      (ball.x - c.cx) * c.sx > 0 && (ball.y - c.cy) * c.sy > 0;
    if (!inCornerQuadrant) continue;
    const dx = ball.x - c.cx;
    const dy = ball.y - c.cy;
    const dist = Math.hypot(dx, dy);
    const maxDist = cornerBevel - r;
    if (dist > maxDist && dist > 0.001) {
      const nx = -dx / dist;
      const ny = -dy / dist;
      ball.x = c.cx + (dx / dist) * maxDist;
      ball.y = c.cy + (dy / dist) * maxDist;
      const vn = ball.vx * nx + ball.vy * ny;
      if (vn < 0) {
        ball.vx -= (1 + preset.ballRestitution) * vn * nx;
        ball.vy -= (1 + preset.ballRestitution) * vn * ny;
      }
    }
  }
}

export function lerpAngle(a: number, b: number, t: number): number {
  let diff = ((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}
