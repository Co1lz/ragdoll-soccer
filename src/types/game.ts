export type Team = 'blue' | 'red';

export type GameMode = '1v1-bot' | '2v2-bot' | '1v1-local' | '2v2-coop';

export type BotDifficulty = 'rookie' | 'pro' | 'legend';

export type PhysicsPreset = 'classic' | 'chaos' | 'lowgrav';

export type MatchPhase =
  | 'attract'
  | 'kickoff'
  | 'playing'
  | 'goal'
  | 'paused'
  | 'fulltime';

export type PlayerStance =
  | 'standing'
  | 'lunging'
  | 'diving'
  | 'ragdoll'
  | 'recovering';

export type ControlType = 'human1' | 'human2' | 'bot';

export type BotRole = 'striker' | 'sweeper';

export type KeyAction =
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'kick'
  | 'dive'
  | 'boost';

export type KeyBindings = Record<KeyAction, string>;

export interface MatchSettings {
  mode: GameMode;
  difficulty: BotDifficulty;
  durationSeconds: number;
  physicsPreset: PhysicsPreset;
  playerName: string;
  soundEnabled: boolean;
  masterVolume: number;
  showTouchControls: 'auto' | 'on' | 'off';
  keyBindings: KeyBindings;
}

export interface InputState {
  moveX: number;
  moveY: number;
  kickPressed: boolean;
  kickHeld: boolean;
  divePressed: boolean;
  boostHeld: boolean;
}

export interface LimbNode {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  localRestX: number;
  localRestY: number;
  localRestZ: number;
  radius: number;
  stiffness: number;
}

export interface PlayerEntity {
  id: string;
  name: string;
  team: Team;
  number: number;
  control: ControlType;
  role: BotRole;
  // Core 2.5D body state
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  facing: number; // radians
  bodyAngle: number; // visual tumble angle during ragdoll
  angularVel: number;
  // Gameplay states
  stance: PlayerStance;
  stanceTimer: number;
  ragdollTimer: number;
  kickCooldown: number;
  diveCooldown: number;
  kickAnim: number; // 0..1 visual leg swing
  stamina: number; // 0..100
  isBoosting: boolean;
  hitFlash: number;
  // Roblox-inspired avatar appearance
  skinColor: string;
  hairColor: string;
  jerseyPrimary: string;
  jerseyAccent: string;
  // Articulated spring-ragdoll body parts
  limbs: {
    head: LimbNode;
    leftArm: LimbNode;
    rightArm: LimbNode;
    leftLeg: LimbNode;
    rightLeg: LimbNode;
  };
  // AI memory
  aiDecisionTimer: number;
  aiTargetX: number;
  aiTargetY: number;
}

export interface BallTrailPoint {
  x: number;
  y: number;
  z: number;
  life: number;
  color: string;
}

export interface BallEntity {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  spinZ: number; // Magnus curve spin (rad/s)
  rollAngleX: number;
  rollAngleY: number;
  lastTouchedById: string | null;
  lastTouchedByName: string | null;
  lastTouchedTeam: Team | null;
  lastShotKmh: number;
  hitFlash: number;
  trail: BallTrailPoint[];
}

export interface BoostPad {
  id: string;
  x: number;
  y: number;
  radius: number;
  active: boolean;
  respawnTimer: number;
  pulsePhase: number;
}

export interface Particle {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'spark' | 'dust' | 'confetti' | 'ring' | 'text';
  rotation: number;
  rotSpeed: number;
  text?: string;
}

export interface GoalNetWave {
  side: Team; // 'blue' = left goal, 'red' = right goal
  impactY: number;
  intensity: number;
  phase: number;
}

export interface GoalBannerData {
  scoringTeam: Team;
  scorerName: string;
  isOwnGoal: boolean;
  shotSpeedKmh: number;
}

export interface MatchStats {
  blueGoals: number;
  redGoals: number;
  playerGoals: number;
  tacklesLanded: number;
  ragdollsCaused: number;
  savesMade: number;
  topShotKmh: number;
  overtime: boolean;
}

export interface HudSnapshot {
  phase: MatchPhase;
  blueScore: number;
  redScore: number;
  timeRemaining: number;
  overtime: boolean;
  kickoffNumber: number; // 3, 2, 1, 0 (KICKOFF!)
  playerStamina: number;
  playerStance: PlayerStance;
  playerRagdollPct: number;
  p2Stamina?: number;
  p2Stance?: PlayerStance;
  goalBanner: GoalBannerData | null;
  stats: MatchStats;
  mode: GameMode;
  difficulty: BotDifficulty;
  fps: number;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  wins: number;
  goals: number;
  ragdolls: number;
  topShotKmh: number;
  rating: number;
  isHuman: boolean;
  updatedAt: string;
}

export interface MatchHistoryRecord {
  id: string;
  date: string;
  mode: GameMode;
  difficulty: BotDifficulty;
  blueScore: number;
  redScore: number;
  result: 'WIN' | 'LOSS' | 'DRAW';
  topShotKmh: number;
  ragdollsCaused: number;
}

export interface FieldDimensions {
  width: number;
  height: number;
  marginX: number;
  marginY: number;
  goalWidth: number;
  goalDepth: number;
  goalHeightZ: number;
  cornerRadius: number;
}
