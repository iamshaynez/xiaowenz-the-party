import type { DouShouQiAnimal, DouShouQiLastMove, DouShouQiPiece, DouShouQiView } from '@party/games';
import { isDouShouQiJump } from './boardGeometry';

export const DOU_SHOU_QI_WALK_DURATION_MS = 650;
export const DOU_SHOU_QI_JUMP_DURATION_MS = 850;
export const DOU_SHOU_QI_REDUCED_DURATION_MS = 180;

export interface DouShouQiActiveAnimation {
  move: DouShouQiLastMove;
  movingPiece: DouShouQiPiece;
  capturedPiece: DouShouQiPiece | null;
  startedAtMs: number;
}

export type DouShouQiSyncResult = 'duplicate' | 'move' | 'snap' | 'reset';

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function smooth(value: number) {
  const t = clamp01(value);
  return t * t * (3 - 2 * t);
}

export interface DouShouQiMoveSample {
  progress: number;
  durationMs: number;
  travel: number;
  lift: number;
  squash: number;
  attackerSpin: number;
  capturedScale: number;
  capturedSpin: number;
  capturedOpacity: number;
  particleProgress: number;
  particleAmount: number;
  cheer: number;
  finished: boolean;
}

/** 纯绝对时间采样：调用顺序、帧率与后台暂停都不影响最终姿态。 */
export function sampleDouShouQiMove({ elapsedMs, jump, capture, reducedMotion }: {
  elapsedMs: number;
  jump: boolean;
  capture: boolean;
  reducedMotion: boolean;
}): DouShouQiMoveSample {
  const durationMs = reducedMotion ? DOU_SHOU_QI_REDUCED_DURATION_MS : jump ? DOU_SHOU_QI_JUMP_DURATION_MS : DOU_SHOU_QI_WALK_DURATION_MS;
  const progress = clamp01(elapsedMs / durationMs);
  const travelLinear = clamp01((progress - 0.12) / 0.68);
  const travel = smooth(travelLinear);
  const motionStrength = reducedMotion ? 0 : 1;
  const lift = travelLinear === 0 || travelLinear === 1
    ? 0
    : Math.sin(travelLinear * Math.PI) * (jump ? 1.55 : 0.34) * motionStrength;
  const anticipation = Math.sin(clamp01(progress / 0.16) * Math.PI) * 0.15;
  const landing = Math.sin(clamp01((progress - 0.78) / 0.22) * Math.PI) * 0.1;
  const captureProgress = smooth((progress - 0.48) / 0.4);
  const particleProgress = clamp01((progress - 0.48) / 0.52);
  return {
    progress,
    durationMs,
    travel,
    lift,
    squash: (anticipation + landing) * motionStrength,
    attackerSpin: Math.sin(progress * Math.PI) * (jump ? 0.32 : 0.08) * motionStrength,
    capturedScale: capture ? 1 - captureProgress : 0,
    capturedSpin: capture ? captureProgress * Math.PI * 4 * motionStrength : 0,
    capturedOpacity: capture ? clamp01(1 - (progress - 0.62) / 0.28) : 0,
    particleProgress,
    particleAmount: capture && !reducedMotion && progress < 1 ? Math.sin(particleProgress * Math.PI) : 0,
    cheer: smooth((progress - 0.76) / 0.24),
    finished: progress >= 1,
  };
}

export type DouShouQiAttackStyle = 'stomp' | 'roar' | 'claw' | 'dash' | 'howl' | 'play' | 'paws' | 'tickle';
export type DouShouQiEffectKind = 'dust' | 'roar' | 'claw' | 'dash' | 'howl' | 'hearts' | 'paws' | 'bubbles';

export interface DouShouQiAnimalInteractionSample {
  style: DouShouQiAttackStyle;
  effect: DouShouQiEffectKind;
  crouch: number;
  strike: number;
  impact: number;
  lateral: number;
  victimKnockback: number;
  victimRoll: number;
  bodyPitch: number;
  bodyYaw: number;
  bodyRoll: number;
  trunkLift: number;
  maneBristle: number;
  roar: number;
  pawLeft: number;
  pawRight: number;
  tailWag: number;
  earPin: number;
  somersault: number;
}

const ATTACK_PRESENTATION: Record<DouShouQiAnimal, { style: DouShouQiAttackStyle; effect: DouShouQiEffectKind }> = {
  elephant: { style: 'stomp', effect: 'dust' },
  lion: { style: 'roar', effect: 'roar' },
  tiger: { style: 'claw', effect: 'claw' },
  leopard: { style: 'dash', effect: 'dash' },
  wolf: { style: 'howl', effect: 'howl' },
  dog: { style: 'play', effect: 'hearts' },
  cat: { style: 'paws', effect: 'paws' },
  rat: { style: 'tickle', effect: 'bubbles' },
};

function pulse(progress: number, center: number, width: number) {
  return Math.sin(clamp01(1 - Math.abs(progress - center) / width) * Math.PI * 0.5);
}

/** 动物专属附加动作：只依赖攻击者与归一化进度，不产生随机数或新资源。 */
export function sampleDouShouQiAnimalInteraction(
  animal: DouShouQiAnimal,
  progress: number,
  reducedMotion: boolean,
): DouShouQiAnimalInteractionSample {
  const presentation = ATTACK_PRESENTATION[animal];
  const p = clamp01(progress);
  if (reducedMotion || p >= 1) {
    return {
      ...presentation,
      crouch: 0, strike: 0, impact: 0, lateral: 0, victimKnockback: 0, victimRoll: 0,
      bodyPitch: 0, bodyYaw: 0, bodyRoll: 0, trunkLift: 0, maneBristle: 0, roar: 0,
      pawLeft: 0, pawRight: 0, tailWag: 0, earPin: 0, somersault: 0,
    };
  }
  const impact = pulse(p, 0.56, 0.24);
  const strike = pulse(p, 0.5, 0.27);
  const crouch = pulse(p, 0.25, 0.3);
  const roar = pulse(p, 0.4, 0.3);
  const lateral = animal === 'leopard' ? Math.sin(p * Math.PI * 3) * 0.22 * (1 - p)
    : animal === 'wolf' ? Math.sin(p * Math.PI * 2) * 0.2
      : animal === 'rat' ? Math.sin(p * Math.PI * 4) * 0.14 * (1 - p) : 0;
  const somersault = animal === 'rat' ? p * Math.PI * 2 : 0;
  const knockbackScale = animal === 'tiger' ? 0.42 : animal === 'elephant' ? 0.36 : animal === 'leopard' ? 0.18 : 0.3;
  const rollScale = animal === 'dog' ? 0.8 : animal === 'tiger' ? 0.55 : 0.32;
  const pawCombo = animal === 'cat';
  return {
    ...presentation,
    crouch: animal === 'dog' || animal === 'leopard' || animal === 'cat' || animal === 'tiger' ? crouch : 0,
    strike: animal === 'rat' ? 0 : strike,
    impact,
    lateral,
    victimKnockback: impact * knockbackScale,
    victimRoll: impact * rollScale,
    bodyPitch: animal === 'elephant' ? -impact * 0.12
      : animal === 'lion' ? strike * 0.14 - roar * 0.18
        : animal === 'tiger' ? crouch * 0.28 - strike * 0.22
          : animal === 'leopard' ? crouch * 0.3
            : animal === 'wolf' ? -roar * 0.24
              : animal === 'dog' ? crouch * 0.24 - impact * 0.12
                : animal === 'cat' ? crouch * 0.22 : -somersault * 0.12,
    bodyYaw: lateral * 2.2,
    bodyRoll: animal === 'wolf' || animal === 'dog' ? impact * 0.18 : 0,
    trunkLift: animal === 'elephant' ? roar : 0,
    maneBristle: animal === 'lion' ? roar : 0,
    roar: animal === 'lion' || animal === 'wolf' || animal === 'dog' ? roar : 0,
    pawLeft: pawCombo ? Math.max(0, Math.sin(p * Math.PI * 6 + 0.4)) * strike : strike,
    pawRight: pawCombo ? Math.max(0, Math.sin(p * Math.PI * 6 + Math.PI + 0.4)) * strike : strike * 0.55,
    tailWag: animal === 'dog' ? Math.sin(p * Math.PI * 6 + 0.4) : Math.sin(p * Math.PI * 4 + 0.2) * 0.35,
    earPin: animal === 'cat' || animal === 'tiger' || animal === 'leopard' ? crouch : 0,
    somersault,
  };
}

/**
 * 只让连续且前后棋盘吻合的快照触发动画。协议没有 movedAt/matchId，
 * 因此挂载、跳帧和跨局恢复都宁可吸附终态，也不猜测或补放历史。
 */
export class DouShouQiAnimationTimeline {
  private current: DouShouQiView;
  private activeAnimation: DouShouQiActiveAnimation | null = null;

  constructor(initial: DouShouQiView) {
    this.current = initial;
  }

  get active() {
    return this.activeAnimation;
  }

  get moveCount() {
    return this.current.moveCount;
  }

  sync(next: DouShouQiView, nowMs: number): DouShouQiSyncResult {
    const previous = this.current;
    const replay = next.phase === 'playing'
      && (next.moveCount === 0 && (previous.moveCount !== 0 || previous.phase === 'finished') || previous.phase === 'finished');
    if (replay) {
      this.activeAnimation = null;
      this.current = next;
      return 'reset';
    }
    if (next.moveCount === previous.moveCount) {
      this.current = next;
      return 'duplicate';
    }
    this.activeAnimation = null;
    if (previous.phase !== 'playing' || next.moveCount !== previous.moveCount + 1 || !next.lastMove) {
      this.current = next;
      return 'snap';
    }
    const move = next.lastMove;
    const movingPiece = previous.board[move.from];
    const capturedPiece = previous.board[move.to] ?? null;
    const movedPiece = next.board[move.to];
    const unchangedElsewhere = previous.board.every((piece, index) =>
      index === move.from || index === move.to || piece?.id === next.board[index]?.id);
    const continuous = movingPiece?.id === move.pieceId
      && movedPiece?.id === move.pieceId
      && next.board[move.from] === null
      && (capturedPiece?.animal ?? null) === move.captured
      && unchangedElsewhere;
    if (continuous && movingPiece && movedPiece) {
      this.activeAnimation = {
        move: { ...move },
        movingPiece: { ...movingPiece },
        capturedPiece: capturedPiece ? { ...capturedPiece } : null,
        startedAtMs: nowMs,
      };
    }
    this.current = next;
    return this.activeAnimation ? 'move' : 'snap';
  }

  finish() {
    this.activeAnimation = null;
  }

  isJump() {
    return this.activeAnimation ? isDouShouQiJump(this.activeAnimation.move.from, this.activeAnimation.move.to) : false;
  }
}
