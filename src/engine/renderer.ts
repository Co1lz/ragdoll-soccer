import {
  BallEntity,
  BoostPad,
  GoalNetWave,
  Particle,
  PlayerEntity,
} from '../types/game';
import { FIELD, getGoalBounds } from './physics';

export interface RenderContextState {
  players: PlayerEntity[];
  ball: BallEntity;
  boostPads: BoostPad[];
  particles: Particle[];
  netWaves: GoalNetWave[];
  cameraShake: number;
  timeSec: number;
  goalFlashTeam: 'blue' | 'red' | null;
  goalFlashAlpha: number;
}

const Z_PROJECTION = 0.62; // Vertical lift per unit of Z height in 2.5D projection

export class StadiumRenderer {
  private crowdCache: Array<{ x: number; y: number; color: string; phase: number; size: number }> = [];

  constructor() {
    this.initCrowd();
  }

  private initCrowd(): void {
    const colors = [
      '#3b82f6',
      '#ef4444',
      '#facc15',
      '#22c55e',
      '#a855f7',
      '#f97316',
      '#38bdf8',
      '#f8fafc',
    ];
    // Top stands
    for (let x = 70; x < FIELD.width - 70; x += 26) {
      for (let row = 0; row < 2; row++) {
        this.crowdCache.push({
          x: x + (row % 2) * 11,
          y: 16 + row * 19,
          color: colors[(x + row * 7) % colors.length],
          phase: Math.random() * Math.PI * 2,
          size: 11,
        });
      }
    }
    // Bottom stands
    for (let x = 70; x < FIELD.width - 70; x += 26) {
      for (let row = 0; row < 2; row++) {
        this.crowdCache.push({
          x: x + (row % 2) * 11,
          y: FIELD.height - 34 + row * 19,
          color: colors[(x * 3 + row * 5) % colors.length],
          phase: Math.random() * Math.PI * 2,
          size: 11,
        });
      }
    }
  }

  public render(
    ctx: CanvasRenderingContext2D,
    canvasWidth: number,
    canvasHeight: number,
    state: RenderContextState
  ): void {
    ctx.save();

    // Dark stadium surround background
    ctx.fillStyle = '#090f1d';
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    // Compute uniform scale to fit 1280x760 stadium cleanly in any viewport
    const scale = Math.min(canvasWidth / FIELD.width, canvasHeight / FIELD.height);
    const offsetX = (canvasWidth - FIELD.width * scale) / 2;
    const offsetY = (canvasHeight - FIELD.height * scale) / 2;

    // Camera shake offset
    const shakeX =
      state.cameraShake > 0.1
        ? (Math.random() - 0.5) * 2 * state.cameraShake
        : 0;
    const shakeY =
      state.cameraShake > 0.1
        ? (Math.random() - 0.5) * 2 * state.cameraShake
        : 0;

    ctx.translate(offsetX + shakeX * scale, offsetY + shakeY * scale);
    ctx.scale(scale, scale);

    this.drawStadiumSurround(ctx, state.timeSec, state.goalFlashAlpha > 0.05);
    this.drawPitch(ctx);
    this.drawBoostPads(ctx, state.boostPads);
    this.drawGoalFloorAndBack(ctx, 'blue', state.netWaves);
    this.drawGoalFloorAndBack(ctx, 'red', state.netWaves);

    // Ground shadows first so entities cleanly layer above them
    for (const p of state.players) {
      this.drawPlayerShadow(ctx, p);
    }
    this.drawBallShadow(ctx, state.ball);

    // Ball motion trail
    this.drawBallTrail(ctx, state.ball);

    // Depth-sort players and ball by ground Y coordinate for authentic 2.5D overlap
    const drawables: Array<{ y: number; draw: () => void }> = [];
    for (const p of state.players) {
      drawables.push({
        y: p.y,
        draw: () => this.drawRagdollPlayer(ctx, p, state.timeSec),
      });
    }
    drawables.push({
      y: state.ball.y,
      draw: () => this.drawBall(ctx, state.ball),
    });

    drawables.sort((a, b) => a.y - b.y);
    for (const item of drawables) {
      item.draw();
    }

    // Draw elevated goal crossbars & roof nets above players/ball for 2.5D depth
    this.drawGoalCrossbarOverlay(ctx, 'blue', state.netWaves);
    this.drawGoalCrossbarOverlay(ctx, 'red', state.netWaves);

    // Particles (sparks, dust, confetti, comic text)
    this.drawParticles(ctx, state.particles);

    // Stadium floodlight corner glow + goal color flash
    this.drawStadiumLighting(ctx, state.goalFlashTeam, state.goalFlashAlpha);

    ctx.restore();
  }

  private drawStadiumSurround(
    ctx: CanvasRenderingContext2D,
    timeSec: number,
    excited: boolean
  ): void {
    // Outer bleacher concrete
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);

    // Roblox-style blocky crowd spectators bouncing in the stands
    const bounceSpeed = excited ? 14 : 3.6;
    const bounceAmp = excited ? 4.5 : 1.4;
    for (const fan of this.crowdCache) {
      const jump = Math.abs(Math.sin(timeSec * bounceSpeed + fan.phase)) * bounceAmp;
      // Torso block
      ctx.fillStyle = fan.color;
      ctx.fillRect(fan.x - 6, fan.y - jump, 12, 9);
      // Head block
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(fan.x - 4, fan.y - 7 - jump, 8, 7);
    }

    // Stadium advertising perimeter boards
    const b = getGoalBounds();
    ctx.save();
    ctx.fillStyle = '#1e293b';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 4;
    roundRectPath(
      ctx,
      b.leftX - 10,
      b.topY - 10,
      b.rightX - b.leftX + 20,
      b.bottomY - b.topY + 20,
      FIELD.cornerRadius + 8
    );
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawPitch(ctx: CanvasRenderingContext2D): void {
    const b = getGoalBounds();
    const pitchW = b.rightX - b.leftX;
    const pitchH = b.bottomY - b.topY;

    ctx.save();
    roundRectPath(ctx, b.leftX, b.topY, pitchW, pitchH, FIELD.cornerRadius);
    ctx.clip();

    // Crisp mowed turf stripes
    const stripeCount = 12;
    const stripeW = pitchW / stripeCount;
    for (let i = 0; i < stripeCount; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#16a34a' : '#15803d';
      ctx.fillRect(b.leftX + i * stripeW, b.topY, stripeW + 1, pitchH);
    }

    // Subtle Roblox plastic stud grid texture across the turf!
    ctx.fillStyle = 'rgba(255, 255, 255, 0.045)';
    for (let x = b.leftX + 24; x < b.rightX; x += 36) {
      for (let y = b.topY + 24; y < b.bottomY; y += 36) {
        ctx.beginPath();
        ctx.arc(x, y, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Subtle team territory tint near each goal box
    const blueGrad = ctx.createLinearGradient(b.leftX, 0, b.leftX + 220, 0);
    blueGrad.addColorStop(0, 'rgba(37, 99, 235, 0.22)');
    blueGrad.addColorStop(1, 'rgba(37, 99, 235, 0)');
    ctx.fillStyle = blueGrad;
    ctx.fillRect(b.leftX, b.topY, 220, pitchH);

    const redGrad = ctx.createLinearGradient(b.rightX, 0, b.rightX - 220, 0);
    redGrad.addColorStop(0, 'rgba(225, 29, 72, 0.22)');
    redGrad.addColorStop(1, 'rgba(225, 29, 72, 0)');
    ctx.fillStyle = redGrad;
    ctx.fillRect(b.rightX - 220, b.topY, 220, pitchH);

    // Crisp white pitch markings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.lineWidth = 4;

    // Halfway line
    ctx.beginPath();
    ctx.moveTo(FIELD.width / 2, b.topY);
    ctx.lineTo(FIELD.width / 2, b.bottomY);
    ctx.stroke();

    // Center circle & kickoff spot
    ctx.beginPath();
    ctx.arc(FIELD.width / 2, FIELD.height / 2, 92, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(FIELD.width / 2, FIELD.height / 2, 7, 0, Math.PI * 2);
    ctx.fill();

    // Left penalty box & arc
    const boxW = 160;
    const boxH = 340;
    const boxTop = FIELD.height / 2 - boxH / 2;
    ctx.strokeRect(b.leftX, boxTop, boxW, boxH);
    ctx.strokeRect(b.leftX, FIELD.height / 2 - 120, 62, 240);
    ctx.beginPath();
    ctx.arc(b.leftX + 124, FIELD.height / 2, 68, -0.92, 0.92);
    ctx.stroke();

    // Right penalty box & arc
    ctx.strokeRect(b.rightX - boxW, boxTop, boxW, boxH);
    ctx.strokeRect(b.rightX - 62, FIELD.height / 2 - 120, 62, 240);
    ctx.beginPath();
    ctx.arc(b.rightX - 124, FIELD.height / 2, 68, Math.PI - 0.92, Math.PI + 0.92);
    ctx.stroke();

    ctx.restore();

    // Outer white boundary outline (excluding goal mouths)
    ctx.save();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    roundRectPath(ctx, b.leftX, b.topY, pitchW, pitchH, FIELD.cornerRadius);
    ctx.stroke();
    ctx.restore();
  }

  private drawBoostPads(ctx: CanvasRenderingContext2D, pads: BoostPad[]): void {
    for (const pad of pads) {
      ctx.save();
      ctx.translate(pad.x, pad.y);

      // Base ring
      ctx.fillStyle = pad.active ? 'rgba(14, 165, 233, 0.25)' : 'rgba(15, 23, 42, 0.45)';
      ctx.beginPath();
      ctx.arc(0, 0, pad.radius + 4, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = pad.active ? '#38bdf8' : '#475569';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, pad.radius, 0, Math.PI * 2);
      ctx.stroke();

      if (pad.active) {
        const pulse = 1 + Math.sin(pad.pulsePhase) * 0.16;
        ctx.scale(pulse, pulse);
        // Glowing lightning chevron orb
        const grad = ctx.createRadialGradient(0, 0, 2, 0, 0, pad.radius);
        grad.addColorStop(0, '#fef08a');
        grad.addColorStop(0.55, '#38bdf8');
        grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, pad.radius, 0, Math.PI * 2);
        ctx.fill();

        // Crisp bolt icon
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(2, -9);
        ctx.lineTo(-6, 1);
        ctx.lineTo(0, 1);
        ctx.lineTo(-2, 9);
        ctx.lineTo(6, -1);
        ctx.lineTo(0, -1);
        ctx.closePath();
        ctx.fill();
      } else {
        // Cooldown refill arc
        const pct = 1 - Math.max(0, pad.respawnTimer / 7.0);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, pad.radius - 4, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawGoalFloorAndBack(
    ctx: CanvasRenderingContext2D,
    side: 'blue' | 'red',
    netWaves: GoalNetWave[]
  ): void {
    const b = getGoalBounds();
    const isLeft = side === 'blue';
    const x0 = isLeft ? b.leftX - FIELD.goalDepth : b.rightX;
    const w = FIELD.goalDepth;
    const y0 = b.minY;
    const h = FIELD.goalWidth;

    const wave = netWaves.find((nw) => nw.side === side);
    const waveShift = wave ? Math.sin(wave.phase * 18) * wave.intensity * 9 : 0;

    ctx.save();
    // Goal box interior turf
    ctx.fillStyle = isLeft ? 'rgba(37, 99, 235, 0.28)' : 'rgba(225, 29, 72, 0.28)';
    ctx.fillRect(x0, y0, w, h);

    // Goal line
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    const lineX = isLeft ? b.leftX : b.rightX;
    ctx.moveTo(lineX, y0);
    ctx.lineTo(lineX, y0 + h);
    ctx.stroke();

    // Net floor grid lines
    ctx.strokeStyle = 'rgba(226, 232, 240, 0.35)';
    ctx.lineWidth = 1.5;
    const backX = (isLeft ? x0 : x0 + w) + (isLeft ? -waveShift : waveShift);
    for (let y = y0 + 16; y < y0 + h; y += 16) {
      ctx.beginPath();
      ctx.moveTo(lineX, y);
      ctx.lineTo(backX, y);
      ctx.stroke();
    }
    for (let step = 1; step <= 4; step++) {
      const t = step / 4;
      const gx = lineX + (backX - lineX) * t;
      ctx.beginPath();
      ctx.moveTo(gx, y0);
      ctx.lineTo(gx, y0 + h);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawGoalCrossbarOverlay(
    ctx: CanvasRenderingContext2D,
    side: 'blue' | 'red',
    netWaves: GoalNetWave[]
  ): void {
    const b = getGoalBounds();
    const isLeft = side === 'blue';
    const lineX = isLeft ? b.leftX : b.rightX;
    const backX = isLeft ? b.leftX - FIELD.goalDepth : b.rightX + FIELD.goalDepth;
    const lift = 28; // visual 2.5D crossbar elevation
    const wave = netWaves.find((nw) => nw.side === side);
    const ripple = wave ? Math.sin(wave.phase * 18) * wave.intensity * 7 : 0;

    ctx.save();
    // Translucent top roof net
    ctx.fillStyle = isLeft ? 'rgba(96, 165, 250, 0.14)' : 'rgba(251, 113, 133, 0.14)';
    ctx.beginPath();
    ctx.moveTo(lineX, b.minY - lift);
    ctx.lineTo(backX + (isLeft ? -ripple : ripple), b.minY - lift * 0.6);
    ctx.lineTo(backX + (isLeft ? -ripple : ripple), b.maxY - lift * 0.6);
    ctx.lineTo(lineX, b.maxY - lift);
    ctx.closePath();
    ctx.fill();

    // Aluminum frame tubes
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Back elevated frame
    ctx.strokeStyle = isLeft ? '#60a5fa' : '#fb7185';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(lineX, b.minY - lift);
    ctx.lineTo(backX, b.minY - lift * 0.6);
    ctx.lineTo(backX, b.maxY - lift * 0.6);
    ctx.lineTo(lineX, b.maxY - lift);
    ctx.stroke();

    // Main front posts & crossbar
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(lineX, b.minY);
    ctx.lineTo(lineX, b.minY - lift);
    ctx.lineTo(lineX, b.maxY - lift);
    ctx.lineTo(lineX, b.maxY);
    ctx.stroke();

    // Post caps
    ctx.fillStyle = isLeft ? '#3b82f6' : '#f43f5e';
    for (const py of [b.minY, b.maxY]) {
      ctx.beginPath();
      ctx.arc(lineX, py, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawPlayerShadow(ctx: CanvasRenderingContext2D, p: PlayerEntity): void {
    const shadowScale = Math.max(0.55, 1 - p.z / 260);
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.36)';
    ctx.beginPath();
    ctx.ellipse(
      p.x,
      p.y + 6,
      (p.stance === 'ragdoll' || p.stance === 'diving' ? 28 : 20) * shadowScale,
      (p.stance === 'ragdoll' || p.stance === 'diving' ? 16 : 12) * shadowScale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }

  private drawRagdollPlayer(
    ctx: CanvasRenderingContext2D,
    p: PlayerEntity,
    timeSec: number
  ): void {
    const bodyScreenX = p.x;
    const bodyScreenY = p.y - p.z * Z_PROJECTION;

    ctx.save();

    // Player control indicator ring on the turf for human players
    if (p.control === 'human1' || p.control === 'human2') {
      const ringColor = p.control === 'human1' ? '#facc15' : '#38bdf8';
      ctx.save();
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = 3;
      ctx.setLineDash(p.stance === 'ragdoll' ? [5, 5] : []);
      ctx.beginPath();
      ctx.ellipse(p.x, p.y + 4, 27, 17, 0, 0, Math.PI * 2);
      ctx.stroke();

      // Forward aim chevron when standing
      if (p.stance === 'standing' || p.stance === 'lunging') {
        const ax = p.x + Math.cos(p.facing) * 34;
        const ay = p.y + Math.sin(p.facing) * 24;
        ctx.fillStyle = ringColor;
        ctx.beginPath();
        ctx.arc(ax, ay, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Helper to draw a blocky Roblox-style limb capsule/brick connected from torso to limb node
    const drawLimbBlock = (
      limb: { x: number; y: number; z: number; radius: number },
      fill: string,
      outline: string,
      thickness: number
    ): void => {
      const lx = limb.x;
      const ly = limb.y - limb.z * Z_PROJECTION;
      const angle = Math.atan2(ly - bodyScreenY, lx - bodyScreenX);
      const len = Math.max(10, Math.hypot(lx - bodyScreenX, ly - bodyScreenY));

      ctx.save();
      ctx.translate(bodyScreenX, bodyScreenY - 10);
      ctx.rotate(angle);
      ctx.fillStyle = fill;
      ctx.strokeStyle = outline;
      ctx.lineWidth = 2.4;
      roundRectPath(ctx, -2, -thickness / 2, len + 5, thickness, 4);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    };

    const outline = p.hitFlash > 0.2 ? '#ffffff' : '#0f172a';
    const legColor = p.team === 'blue' ? '#1e3a8a' : '#881337';
    const armColor = p.skinColor;

    // 1. Legs (drawn behind torso)
    drawLimbBlock(p.limbs.leftLeg, legColor, outline, 11);
    drawLimbBlock(p.limbs.rightLeg, legColor, outline, 11);

    // 2. Arms
    drawLimbBlock(p.limbs.leftArm, armColor, outline, 10);
    drawLimbBlock(p.limbs.rightArm, armColor, outline, 10);

    // 3. Blocky Roblox Torso with jersey stripes & number
    ctx.save();
    ctx.translate(bodyScreenX, bodyScreenY - 12);
    const torsoRot =
      p.stance === 'ragdoll'
        ? p.bodyAngle
        : p.stance === 'diving'
          ? p.facing
          : Math.sin(p.facing) * 0.14;
    ctx.rotate(torsoRot);

    const torsoW = p.stance === 'diving' ? 34 : 26;
    const torsoH = p.stance === 'diving' ? 22 : 24;

    // Jersey shadow bevel
    ctx.fillStyle = p.hitFlash > 0.2 ? '#ffffff' : p.jerseyPrimary;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.8;
    roundRectPath(ctx, -torsoW / 2, -torsoH / 2, torsoW, torsoH, 6);
    ctx.fill();
    ctx.stroke();

    // Jersey accent collar/stripe
    ctx.fillStyle = p.jerseyAccent;
    ctx.fillRect(-torsoW / 2 + 3, -torsoH / 2 + 2, torsoW - 6, 5);

    // Jersey number
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(p.number), 0, 3);
    ctx.restore();

    // 4. Expressive Roblox Blocky/Cylindrical Head
    const headX = p.limbs.head.x;
    const headY = p.limbs.head.y - p.limbs.head.z * Z_PROJECTION;
    ctx.save();
    ctx.translate(headX, headY);
    if (p.stance === 'ragdoll') {
      ctx.rotate(p.bodyAngle * 1.15);
    }

    // Head shape (classic slightly rounded Roblox yellow/skin head)
    ctx.fillStyle = p.hitFlash > 0.25 ? '#fef08a' : p.skinColor;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 2.6;
    roundRectPath(ctx, -12, -12, 24, 24, 8);
    ctx.fill();
    ctx.stroke();

    // Top hair / team headband accent
    ctx.fillStyle = p.hairColor;
    roundRectPath(ctx, -12, -13, 24, 8, 5);
    ctx.fill();

    // Face expressions react to ragdoll, diving, or kicking!
    const lookX = Math.cos(p.facing) * 3.5;
    const lookY = Math.sin(p.facing) * 2.2;
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;

    if (p.stance === 'ragdoll') {
      // Dizzy X_X eyes + O mouth!
      drawCrossEye(ctx, -4.5 + lookX * 0.4, -1);
      drawCrossEye(ctx, 4.5 + lookX * 0.4, -1);
      ctx.beginPath();
      ctx.arc(lookX * 0.4, 5.5, 3, 0, Math.PI * 2);
      ctx.stroke();
    } else if (p.stance === 'diving' || p.stance === 'lunging') {
      // Determined focused face >_<
      ctx.beginPath();
      ctx.arc(-4 + lookX, -1 + lookY, 2.2, 0, Math.PI * 2);
      ctx.arc(4 + lookX, -1 + lookY, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-4 + lookX, 5 + lookY);
      ctx.lineTo(4 + lookX, 5 + lookY);
      ctx.stroke();
    } else {
      // Classic Roblox happy smile :)
      ctx.beginPath();
      ctx.arc(-4 + lookX, -1 + lookY, 2, 0, Math.PI * 2);
      ctx.arc(4 + lookX, -1 + lookY, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(lookX, 2.5 + lookY, 4.2, 0.2, Math.PI - 0.2);
      ctx.stroke();
    }
    ctx.restore();

    // 5. Spinning dizzy stars above ragdolled players
    if (p.stance === 'ragdoll') {
      for (let i = 0; i < 3; i++) {
        const a = timeSec * 6.5 + (i * Math.PI * 2) / 3;
        const sx = headX + Math.cos(a) * 16;
        const sy = headY - 17 + Math.sin(a) * 5;
        ctx.fillStyle = '#facc15';
        ctx.beginPath();
        ctx.arc(sx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 6. Floating nameplate & mini stamina bar above head
    const tagY = headY - 24;
    ctx.font = '800 11px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    const label = p.name;
    const textW = ctx.measureText(label).width;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    roundRectPath(ctx, bodyScreenX - textW / 2 - 6, tagY - 9, textW + 12, 16, 6);
    ctx.fill();

    ctx.fillStyle =
      p.control === 'human1'
        ? '#fde047'
        : p.control === 'human2'
          ? '#7dd3fc'
          : '#f1f5f9';
    ctx.fillText(label, bodyScreenX, tagY + 2.5);

    ctx.restore();
  }

  private drawBallShadow(ctx: CanvasRenderingContext2D, ball: BallEntity): void {
    const scale = Math.max(0.45, 1 - ball.z / 280);
    ctx.save();
    ctx.fillStyle = 'rgba(2, 6, 23, 0.38)';
    ctx.beginPath();
    ctx.ellipse(
      ball.x,
      ball.y + 5,
      ball.radius * 1.15 * scale,
      ball.radius * 0.72 * scale,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();
    ctx.restore();
  }

  private drawBallTrail(ctx: CanvasRenderingContext2D, ball: BallEntity): void {
    if (ball.trail.length < 2) return;
    ctx.save();
    for (let i = 0; i < ball.trail.length; i++) {
      const pt = ball.trail[i];
      const r = ball.radius * 0.85 * pt.life;
      ctx.globalAlpha = pt.life * 0.35;
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y - pt.z * Z_PROJECTION, Math.max(2, r), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBall(ctx: CanvasRenderingContext2D, ball: BallEntity): void {
    const sx = ball.x;
    const sy = ball.y - ball.z * Z_PROJECTION;
    const r = ball.radius * (1 + Math.min(0.26, ball.z / 320));

    ctx.save();
    ctx.translate(sx, sy);

    // Crisp 3D-shaded white soccer sphere
    const grad = ctx.createRadialGradient(-r * 0.32, -r * 0.32, r * 0.12, 0, 0, r);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(0.7, '#e2e8f0');
    grad.addColorStop(1, '#94a3b8');

    ctx.fillStyle = ball.hitFlash > 0.25 ? '#fef9c3' : grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    // Rotating pentagon soccer pattern clipped to ball sphere
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r - 1, 0, Math.PI * 2);
    ctx.clip();

    const offsetX = Math.sin(ball.rollAngleX) * r * 0.55;
    const offsetY = Math.sin(ball.rollAngleY) * r * 0.55;
    ctx.fillStyle = '#0f172a';

    // Center rotating pentagon
    drawPentagon(ctx, offsetX, offsetY, r * 0.42, ball.rollAngleX * 0.6);

    // Outer edge patches for convincing spin readability
    const patchAngles = [0, 1.25, 2.51, 3.77, 5.02];
    for (const a of patchAngles) {
      const px = offsetX + Math.cos(a + ball.rollAngleX * 0.5) * r * 0.96;
      const py = offsetY + Math.sin(a + ball.rollAngleX * 0.5) * r * 0.96;
      drawPentagon(ctx, px, py, r * 0.32, a);
    }
    ctx.restore();

    // Subtle Magnus spin halo when curving hard!
    if (Math.abs(ball.spinZ) > 3.5) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.72)';
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.arc(0, 0, r + 4, ball.rollAngleX, ball.rollAngleX + Math.PI * 1.4);
      ctx.stroke();
    }

    // Outer crisp stroke
    ctx.setLineDash([]);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const pt of particles) {
      const ratio = Math.max(0, pt.life / pt.maxLife);
      const sx = pt.x;
      const sy = pt.y - pt.z * Z_PROJECTION;

      ctx.save();
      ctx.globalAlpha = pt.alpha * ratio;

      if (pt.kind === 'ring') {
        const radius = pt.size + (1 - ratio) * 44;
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 4 * ratio;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'confetti') {
        ctx.translate(sx, sy);
        ctx.rotate(pt.rotation);
        ctx.fillStyle = pt.color;
        ctx.fillRect(-pt.size, -pt.size * 0.5, pt.size * 2, pt.size);
      } else if (pt.kind === 'text' && pt.text) {
        ctx.translate(sx, sy);
        ctx.rotate(pt.rotation);
        ctx.font = `900 ${Math.round(pt.size)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4;
        ctx.strokeText(pt.text, 0, 0);
        ctx.fillStyle = pt.color;
        ctx.fillText(pt.text, 0, 0);
      } else if (pt.kind === 'spark') {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(sx, sy, pt.size * ratio, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(sx, sy, pt.size * (0.5 + 0.5 * ratio), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawStadiumLighting(
    ctx: CanvasRenderingContext2D,
    goalFlashTeam: 'blue' | 'red' | null,
    goalFlashAlpha: number
  ): void {
    // 4 Corner stadium floodlight soft cones
    const corners = [
      { x: 0, y: 0 },
      { x: FIELD.width, y: 0 },
      { x: 0, y: FIELD.height },
      { x: FIELD.width, y: FIELD.height },
    ];
    ctx.save();
    for (const c of corners) {
      const grad = ctx.createRadialGradient(c.x, c.y, 10, c.x, c.y, 320);
      grad.addColorStop(0, 'rgba(255, 255, 240, 0.14)');
      grad.addColorStop(1, 'rgba(255, 255, 240, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    }

    // Goal flash overlay
    if (goalFlashTeam && goalFlashAlpha > 0.01) {
      ctx.fillStyle =
        goalFlashTeam === 'blue'
          ? `rgba(59, 130, 246, ${goalFlashAlpha * 0.32})`
          : `rgba(244, 63, 94, ${goalFlashAlpha * 0.32})`;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    }
    ctx.restore();
  }
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawCrossEye(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.beginPath();
  ctx.moveTo(x - 2.4, y - 2.4);
  ctx.lineTo(x + 2.4, y + 2.4);
  ctx.moveTo(x + 2.4, y - 2.4);
  ctx.lineTo(x - 2.4, y + 2.4);
  ctx.stroke();
}

function drawPentagon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  rot: number
): void {
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = rot + (i * Math.PI * 2) / 5;
    const x = cx + Math.cos(a) * radius;
    const y = cy + Math.sin(a) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
}
