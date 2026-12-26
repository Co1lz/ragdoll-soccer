import {
  BallEntity,
  BoostPad,
  BotDifficulty,
  InputState,
  PlayerEntity,
} from '../types/game';
import { clamp, FIELD, getGoalBounds } from './physics';

interface DifficultyProfile {
  leadTime: number;
  reactionError: number;
  boostAggression: number;
  kickAccuracyDist: number;
  diveSaveChance: number;
  tackleChance: number;
  speedScale: number;
}

const PROFILES: Record<BotDifficulty, DifficultyProfile> = {
  rookie: {
    leadTime: 0.1,
    reactionError: 42,
    boostAggression: 0.25,
    kickAccuracyDist: 62,
    diveSaveChance: 0.03,
    tackleChance: 0.015,
    speedScale: 0.82,
  },
  pro: {
    leadTime: 0.26,
    reactionError: 18,
    boostAggression: 0.65,
    kickAccuracyDist: 56,
    diveSaveChance: 0.14,
    tackleChance: 0.04,
    speedScale: 0.96,
  },
  legend: {
    leadTime: 0.38,
    reactionError: 6,
    boostAggression: 0.92,
    kickAccuracyDist: 52,
    diveSaveChance: 0.3,
    tackleChance: 0.075,
    speedScale: 1.0,
  },
};

export function computeBotInput(params: {
  bot: PlayerEntity;
  players: PlayerEntity[];
  ball: BallEntity;
  boostPads: BoostPad[];
  difficulty: BotDifficulty;
  dt: number;
}): InputState {
  const { bot, players, ball, boostPads, difficulty, dt } = params;
  const profile = PROFILES[difficulty];
  const bounds = getGoalBounds();

  const attackGoalX = bot.team === 'blue' ? bounds.rightX : bounds.leftX;
  const defendGoalX = bot.team === 'blue' ? bounds.leftX : bounds.rightX;
  const goalCenterY = FIELD.height / 2;
  const attackDir = bot.team === 'blue' ? 1 : -1;

  // If ragdolled, mash movement slightly to recover faster on higher difficulties
  if (bot.stance === 'ragdoll') {
    const mash = difficulty === 'rookie' ? 0 : 0.7;
    return {
      moveX: Math.cos(performance.now() * 0.01) * mash,
      moveY: Math.sin(performance.now() * 0.01) * mash,
      kickPressed: false,
      kickHeld: false,
      divePressed: false,
      boostHeld: false,
    };
  }

  // Predict ball position slightly ahead
  const predBallX = clamp(
    ball.x + ball.vx * profile.leadTime,
    bounds.leftX + 18,
    bounds.rightX - 18
  );
  const predBallY = clamp(
    ball.y + ball.vy * profile.leadTime,
    bounds.topY + 18,
    bounds.bottomY - 18
  );

  // Determine whether this bot should play keeper/sweeper or active attacker
  const teammates = players.filter((p) => p.team === bot.team && p.id !== bot.id);
  const ballDist = Math.hypot(ball.x - bot.x, ball.y - bot.y);
  let actAsSweeper = bot.role === 'sweeper' && teammates.length > 0;

  if (actAsSweeper) {
    const teammate = teammates[0];
    const mateDist = Math.hypot(ball.x - teammate.x, ball.y - teammate.y);
    // If sweeper is much closer to the ball or ball is in defensive third, step up!
    const ballInDefensiveThird =
      bot.team === 'blue' ? ball.x < FIELD.width * 0.42 : ball.x > FIELD.width * 0.58;
    if (ballDist + 90 < mateDist || (ballInDefensiveThird && ballDist < 220)) {
      actAsSweeper = false;
    }
  }

  // Refresh slight human-like aim jitter periodically
  bot.aiDecisionTimer -= dt;
  if (bot.aiDecisionTimer <= 0) {
    bot.aiDecisionTimer = 0.22 + Math.random() * 0.16;
    const jitterX = (Math.random() - 0.5) * profile.reactionError;
    const jitterY = (Math.random() - 0.5) * profile.reactionError;

    if (actAsSweeper) {
      // Track between our goal and the ball
      const guardX = defendGoalX + attackDir * 150;
      const targetY = clamp(
        goalCenterY + (predBallY - goalCenterY) * 0.55,
        bounds.minY - 25,
        bounds.maxY + 25
      );
      bot.aiTargetX = guardX + jitterX * 0.5;
      bot.aiTargetY = targetY + jitterY * 0.5;

      // Opportunistically grab a nearby boost pad if ball is far away
      if (bot.stamina < 45 && ballDist > 340) {
        const nearPad = boostPads.find(
          (pad) => pad.active && Math.hypot(pad.x - bot.x, pad.y - bot.y) < 210
        );
        if (nearPad) {
          bot.aiTargetX = nearPad.x;
          bot.aiTargetY = nearPad.y;
        }
      }
    } else {
      // Approach behind the ball relative to opponent goal so we shoot forward!
      const toGoalX = attackGoalX - predBallX;
      const toGoalY = goalCenterY - predBallY;
      const toGoalLen = Math.hypot(toGoalX, toGoalY) || 1;
      const gx = toGoalX / toGoalLen;
      const gy = toGoalY / toGoalLen;

      // Is the bot currently on the wrong side (between ball and opponent goal)?
      const wrongSide = (bot.x - predBallX) * attackDir > 12;

      if (wrongSide && ballDist < 190) {
        // Loop cleanly around the ball instead of knocking it toward own net
        const sideSign = bot.y < predBallY ? -1 : 1;
        bot.aiTargetX = predBallX - attackDir * 68;
        bot.aiTargetY = clamp(
          predBallY + sideSign * 78,
          bounds.topY + 45,
          bounds.bottomY - 45
        );
      } else {
        const approachOffset = ballDist > 120 ? 34 : 10;
        bot.aiTargetX = predBallX - gx * approachOffset + jitterX;
        bot.aiTargetY = predBallY - gy * approachOffset + jitterY;
      }
    }
  }

  const dx = bot.aiTargetX - bot.x;
  const dy = bot.aiTargetY - bot.y;
  const distToTarget = Math.hypot(dx, dy);

  let moveX = 0;
  let moveY = 0;
  if (distToTarget > 8) {
    moveX = (dx / distToTarget) * profile.speedScale;
    moveY = (dy / distToTarget) * profile.speedScale;
  }

  // Decide when to kick/lunge
  let kickPressed = false;
  let divePressed = false;
  let boostHeld = false;

  const toBallX = ball.x - bot.x;
  const toBallY = ball.y - bot.y;
  const ballHeadingToGoal =
    (attackGoalX - ball.x) * toBallX + (goalCenterY - ball.y) * toBallY > 0;
  const facingDot =
    (Math.cos(bot.facing) * toBallX + Math.sin(bot.facing) * toBallY) /
    (ballDist || 1);

  if (
    ballDist < profile.kickAccuracyDist &&
    facingDot > 0.45 &&
    (ballHeadingToGoal || Math.abs(ball.x - defendGoalX) < 230)
  ) {
    kickPressed = true;
  }

  // Dramatic diving save if ball is rocketing toward our goal!
  const ballThreateningOwnGoal =
    (bot.team === 'blue' ? ball.vx < -240 && ball.x < FIELD.width * 0.34 : ball.vx > 240 && ball.x > FIELD.width * 0.66) &&
    ballDist < 125 &&
    ballDist > 42;

  if (
    ballThreateningOwnGoal &&
    bot.stamina > 30 &&
    bot.diveCooldown <= 0 &&
    Math.random() < profile.diveSaveChance
  ) {
    divePressed = true;
    moveX = toBallX / (ballDist || 1);
    moveY = toBallY / (ballDist || 1);
  }

  // Cheeky ragdoll tackle on a nearby opponent holding the ball
  if (!kickPressed && !divePressed && bot.stamina > 45 && bot.diveCooldown <= 0) {
    const rival = players.find(
      (p) =>
        p.team !== bot.team &&
        p.stance === 'standing' &&
        Math.hypot(p.x - bot.x, p.y - bot.y) < 95 &&
        Math.hypot(p.x - ball.x, p.y - ball.y) < 75
    );
    if (rival && Math.random() < profile.tackleChance) {
      const rx = rival.x - bot.x;
      const ry = rival.y - bot.y;
      const rlen = Math.hypot(rx, ry) || 1;
      moveX = rx / rlen;
      moveY = ry / rlen;
      kickPressed = true;
    }
  }

  // Sprint boost when chasing down open pitch
  if (
    distToTarget > 175 &&
    bot.stamina > 35 &&
    Math.random() < profile.boostAggression
  ) {
    boostHeld = true;
  }

  return {
    moveX,
    moveY,
    kickPressed,
    kickHeld: kickPressed,
    divePressed,
    boostHeld,
  };
}
