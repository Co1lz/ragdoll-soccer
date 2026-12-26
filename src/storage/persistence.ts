import {
  KeyBindings,
  LeaderboardEntry,
  MatchHistoryRecord,
  MatchSettings,
} from '../types/game';

const SETTINGS_KEY = 'ragdoll_soccer_settings_v1';
const LEADERBOARD_KEY = 'ragdoll_soccer_leaderboard_v1';
const HISTORY_KEY = 'ragdoll_soccer_history_v1';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  up: 'KeyW',
  down: 'KeyS',
  left: 'KeyA',
  right: 'KeyD',
  kick: 'Space',
  dive: 'ShiftLeft',
  boost: 'KeyE',
};

export const DEFAULT_SETTINGS: MatchSettings = {
  mode: '2v2-bot',
  difficulty: 'pro',
  durationSeconds: 180,
  physicsPreset: 'classic',
  playerName: 'BloxStriker',
  soundEnabled: true,
  masterVolume: 0.75,
  showTouchControls: 'auto',
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

const SEED_LEADERBOARD: LeaderboardEntry[] = [
  {
    id: 'bot-blox-king',
    name: 'NoobMessi99',
    wins: 18,
    goals: 54,
    ragdolls: 71,
    topShotKmh: 118,
    rating: 1640,
    isHuman: false,
    updatedAt: '2026-12-20',
  },
  {
    id: 'bot-flop-master',
    name: 'FlopStar_RBX',
    wins: 14,
    goals: 39,
    ragdolls: 88,
    topShotKmh: 112,
    rating: 1490,
    isHuman: false,
    updatedAt: '2026-12-21',
  },
  {
    id: 'bot-stud-keeper',
    name: 'StudWall_GK',
    wins: 11,
    goals: 22,
    ragdolls: 45,
    topShotKmh: 105,
    rating: 1360,
    isHuman: false,
    updatedAt: '2026-12-22',
  },
  {
    id: 'bot-ragdoll-ron',
    name: 'RagdollRon',
    wins: 7,
    goals: 25,
    ragdolls: 53,
    topShotKmh: 99,
    rating: 1210,
    isHuman: false,
    updatedAt: '2026-12-23',
  },
  {
    id: 'bot-turbo-brick',
    name: 'TurboBrick',
    wins: 4,
    goals: 13,
    ragdolls: 29,
    topShotKmh: 91,
    rating: 1080,
    isHuman: false,
    updatedAt: '2026-12-24',
  },
];

export function loadSettings(): MatchSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
    const parsed = JSON.parse(raw) as Partial<MatchSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      keyBindings: {
        ...DEFAULT_KEY_BINDINGS,
        ...(parsed.keyBindings ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
  }
}

export function saveSettings(settings: MatchSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota / private mode failures
  }
}

export function loadLeaderboard(): LeaderboardEntry[] {
  try {
    const raw = localStorage.getItem(LEADERBOARD_KEY);
    if (!raw) {
      localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(SEED_LEADERBOARD));
      return [...SEED_LEADERBOARD];
    }
    const parsed = JSON.parse(raw) as LeaderboardEntry[];
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [...SEED_LEADERBOARD];
    }
    return parsed.sort((a, b) => b.rating - a.rating);
  } catch {
    return [...SEED_LEADERBOARD];
  }
}

export function recordMatchToLeaderboard(params: {
  playerName: string;
  won: boolean;
  goalsScored: number;
  ragdollsCaused: number;
  topShotKmh: number;
  difficulty: MatchSettings['difficulty'];
}): LeaderboardEntry[] {
  const entries = loadLeaderboard();
  const cleanName = params.playerName.trim() || 'BloxStriker';
  const id = `human-${cleanName.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const diffMult =
    params.difficulty === 'legend' ? 1.5 : params.difficulty === 'pro' ? 1.2 : 1.0;

  let entry = entries.find((e) => e.id === id);
  const deltaRating = Math.round(
    (params.won ? 45 : -15) * diffMult +
      params.goalsScored * 8 +
      params.ragdollsCaused * 2
  );

  if (!entry) {
    entry = {
      id,
      name: cleanName,
      wins: params.won ? 1 : 0,
      goals: params.goalsScored,
      ragdolls: params.ragdollsCaused,
      topShotKmh: Math.round(params.topShotKmh),
      rating: Math.max(900, 1000 + deltaRating),
      isHuman: true,
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    entries.push(entry);
  } else {
    entry.name = cleanName;
    entry.wins += params.won ? 1 : 0;
    entry.goals += params.goalsScored;
    entry.ragdolls += params.ragdollsCaused;
    entry.topShotKmh = Math.max(entry.topShotKmh, Math.round(params.topShotKmh));
    entry.rating = Math.max(800, entry.rating + deltaRating);
    entry.updatedAt = new Date().toISOString().slice(0, 10);
  }

  entries.sort((a, b) => b.rating - a.rating);
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(entries.slice(0, 15)));
  } catch {
    // ignore
  }
  return entries;
}

export function loadMatchHistory(): MatchHistoryRecord[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as MatchHistoryRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveMatchHistoryRecord(record: MatchHistoryRecord): MatchHistoryRecord[] {
  const history = loadMatchHistory();
  history.unshift(record);
  const trimmed = history.slice(0, 12);
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
  } catch {
    // ignore
  }
  return trimmed;
}

export function resetAllLocalStats(): void {
  try {
    localStorage.setItem(LEADERBOARD_KEY, JSON.stringify(SEED_LEADERBOARD));
    localStorage.removeItem(HISTORY_KEY);
  } catch {
    // ignore
  }
}

export function formatKeyCode(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map: Record<string, string> = {
    Space: 'SPACE',
    ShiftLeft: 'L-SHIFT',
    ShiftRight: 'R-SHIFT',
    ControlLeft: 'L-CTRL',
    ControlRight: 'R-CTRL',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Enter: 'ENTER',
    Tab: 'TAB',
  };
  return map[code] ?? code.toUpperCase();
}
