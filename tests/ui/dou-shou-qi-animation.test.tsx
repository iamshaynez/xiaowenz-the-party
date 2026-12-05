import { describe, expect, it } from 'vitest';
import { douShouQiGame } from '@party/games';
import type { DouShouQiAnimal, DouShouQiView } from '@party/games';
import {
  DOU_SHOU_QI_JUMP_DURATION_MS,
  DOU_SHOU_QI_WALK_DURATION_MS,
  DouShouQiAnimationTimeline,
  sampleDouShouQiAnimalInteraction,
  sampleDouShouQiMove,
} from '../../apps/web/src/components/dou-shou-qi/moveAnimation';

const PLAYERS = ['red', 'blue'];

function createState() {
  return douShouQiGame.create({ playerIds: PLAYERS, rounds: 1, now: 1_000, rng: () => 0 });
}

function viewOf(state: ReturnType<typeof createState>) {
  return douShouQiGame.view(state, 'red') as DouShouQiView;
}

function move(state: ReturnType<typeof createState>, playerId: string, from: number, to: number) {
  douShouQiGame.act(state, {
    playerId, isOwner: playerId === 'red', now: 1_000, rng: () => 0,
    action: { type: 'move-animal', from, to },
  });
}

describe('斗兽棋动画 · 快照生命周期', () => {
  it('首次挂载与重复 ready/room 只同步终态，不补播旧动画', () => {
    const state = createState();
    move(state, 'red', 48, 47);
    const current = viewOf(state);
    const timeline = new DouShouQiAnimationTimeline(current);
    expect(timeline.active).toBeNull();
    expect(timeline.sync(current, 5_000)).toBe('duplicate');
    expect(timeline.sync({ ...current }, 5_100)).toBe('duplicate');
    expect(timeline.active).toBeNull();
  });

  it('只有前后棋盘吻合的 N→N+1 才播放，并保留完整被吃棋子', () => {
    const state = createState();
    const initial = viewOf(state);
    const timeline = new DouShouQiAnimationTimeline(initial);
    move(state, 'red', 48, 47);
    const next = viewOf(state);
    expect(timeline.sync(next, 2_000)).toBe('move');
    expect(timeline.active?.move).toMatchObject({ from: 48, to: 47, pieceId: '0:rat' });
    expect(timeline.active?.movingPiece.id).toBe('0:rat');
    expect(timeline.active?.capturedPiece).toBeNull();
    expect(timeline.sync(next, 2_100)).toBe('duplicate');

    const captureState = createState();
    captureState.board = new Array(63).fill(null);
    captureState.board[21] = { id: '0:lion', seat: 0, animal: 'lion' };
    captureState.board[24] = { id: '1:tiger', seat: 1, animal: 'tiger' };
    captureState.board[6] = { id: '1:elephant', seat: 1, animal: 'elephant' };
    const beforeCapture = viewOf(captureState);
    const captureTimeline = new DouShouQiAnimationTimeline(beforeCapture);
    move(captureState, 'red', 21, 24);
    expect(captureTimeline.sync(viewOf(captureState), 3_000)).toBe('move');
    expect(captureTimeline.active?.capturedPiece).toEqual({ id: '1:tiger', seat: 1, animal: 'tiger' });
  });

  it('跨多步或前后棋盘不连续时吸附最新权威状态，不补放历史', () => {
    const state = createState();
    const timeline = new DouShouQiAnimationTimeline(viewOf(state));
    move(state, 'red', 48, 47);
    move(state, 'blue', 20, 19);
    expect(timeline.sync(viewOf(state), 2_000)).toBe('snap');
    expect(timeline.active).toBeNull();

    const invalid = viewOf(createState());
    const validNextState = createState();
    move(validNextState, 'red', 48, 47);
    const invalidNext = { ...viewOf(validNextState), board: [...viewOf(validNextState).board] };
    invalidNext.board[24] = { id: '0:rat', seat: 0, animal: 'rat' };
    const second = new DouShouQiAnimationTimeline(invalid);
    expect(second.sync(invalidNext, 4_000)).toBe('snap');
    expect(second.active).toBeNull();
  });

  it('快速连走会替换上一段动画，不会排队生成重复棋子', () => {
    const state = createState();
    const timeline = new DouShouQiAnimationTimeline(viewOf(state));
    move(state, 'red', 48, 47);
    timeline.sync(viewOf(state), 2_000);
    const first = timeline.active;
    move(state, 'blue', 20, 19);
    expect(timeline.sync(viewOf(state), 2_100)).toBe('move');
    expect(timeline.active).not.toBe(first);
    expect(timeline.active?.movingPiece.id).toBe('1:elephant');
    expect(timeline.active?.move.from).toBe(20);
  });

  it('再来一局和 finished→playing 都清空动画与捕获残影', () => {
    const state = createState();
    state.board = new Array(63).fill(null);
    state.board[10] = { id: '0:rat', seat: 0, animal: 'rat' };
    const timeline = new DouShouQiAnimationTimeline(viewOf(state));
    move(state, 'red', 10, 3);
    timeline.sync(viewOf(state), 2_000);
    expect(timeline.active).not.toBeNull();
    douShouQiGame.act(state, {
      playerId: 'red', isOwner: true, now: 9_000, rng: () => 0, action: { type: 'play-again' },
    });
    expect(timeline.sync(viewOf(state), 9_000)).toBe('reset');
    expect(timeline.active).toBeNull();
    expect(timeline.moveCount).toBe(0);
  });
});

describe('斗兽棋动画 · 可采样运动时间线', () => {
  it('普通移动和狮虎跳河在任意采样顺序下确定，终点精确落稳', () => {
    const walkStart = sampleDouShouQiMove({ elapsedMs: 0, jump: false, capture: false, reducedMotion: false });
    const walkMiddle = sampleDouShouQiMove({ elapsedMs: DOU_SHOU_QI_WALK_DURATION_MS * 0.5, jump: false, capture: false, reducedMotion: false });
    const walkEnd = sampleDouShouQiMove({ elapsedMs: DOU_SHOU_QI_WALK_DURATION_MS * 2, jump: false, capture: false, reducedMotion: false });
    expect(walkStart.travel).toBe(0);
    expect(walkStart.lift).toBe(0);
    expect(walkMiddle.travel).toBeGreaterThan(0);
    expect(walkMiddle.travel).toBeLessThan(1);
    expect(walkMiddle.lift).toBeGreaterThan(0);
    expect(walkEnd.travel).toBe(1);
    expect(walkEnd.lift).toBe(0);
    expect(walkEnd.finished).toBe(true);

    const jump = sampleDouShouQiMove({ elapsedMs: DOU_SHOU_QI_JUMP_DURATION_MS * 0.5, jump: true, capture: false, reducedMotion: false });
    expect(DOU_SHOU_QI_JUMP_DURATION_MS).toBeGreaterThan(DOU_SHOU_QI_WALK_DURATION_MS);
    expect(jump.lift).toBeGreaterThan(walkMiddle.lift);
    expect(sampleDouShouQiMove({ elapsedMs: DOU_SHOU_QI_JUMP_DURATION_MS * 0.5, jump: true, capture: false, reducedMotion: false })).toEqual(jump);
  });

  it('吃子先保留对方，再眩晕缩小；粒子与终点都有界', () => {
    const early = sampleDouShouQiMove({ elapsedMs: 100, jump: false, capture: true, reducedMotion: false });
    const impact = sampleDouShouQiMove({ elapsedMs: DOU_SHOU_QI_WALK_DURATION_MS * 0.65, jump: false, capture: true, reducedMotion: false });
    const end = sampleDouShouQiMove({ elapsedMs: DOU_SHOU_QI_WALK_DURATION_MS, jump: false, capture: true, reducedMotion: false });
    expect(early.capturedScale).toBe(1);
    expect(impact.capturedScale).toBeLessThan(1);
    expect(impact.capturedScale).toBeGreaterThan(0);
    expect(impact.capturedSpin).not.toBe(0);
    expect(impact.particleAmount).toBeGreaterThan(0);
    expect(end.capturedScale).toBe(0);
    expect(end.capturedOpacity).toBe(0);
    expect(end.particleAmount).toBe(0);
    expect(end.finished).toBe(true);
  });

  it('减少动效缩短位移且关闭粒子，但最终状态一致', () => {
    const reduced = sampleDouShouQiMove({ elapsedMs: 500, jump: true, capture: true, reducedMotion: true });
    expect(reduced.finished).toBe(true);
    expect(reduced.travel).toBe(1);
    expect(reduced.lift).toBe(0);
    expect(reduced.capturedScale).toBe(0);
    expect(reduced.particleAmount).toBe(0);
  });
});

describe('斗兽棋动画 · 八种专属 interaction', () => {
  const animals: DouShouQiAnimal[] = ['elephant', 'lion', 'tiger', 'leopard', 'wolf', 'dog', 'cat', 'rat'];

  it('每种动物都有不同攻击风格、部件通道和特效类型', () => {
    const samples = animals.map((animal) => sampleDouShouQiAnimalInteraction(animal, 0.5, false));
    expect(new Set(samples.map((sample) => sample.style)).size).toBe(8);
    expect(new Set(samples.map((sample) => sample.effect)).size).toBe(8);
    expect(samples[0]).toMatchObject({ style: 'stomp', effect: 'dust' });
    expect(samples[0]!.trunkLift).toBeGreaterThan(0);
    expect(samples[0]!.impact).toBeGreaterThan(0);
    expect(samples[1]).toMatchObject({ style: 'roar', effect: 'roar' });
    expect(samples[1]!.maneBristle).toBeGreaterThan(0);
    expect(samples[1]!.roar).toBeGreaterThan(0);
    expect(samples[2]).toMatchObject({ style: 'claw', effect: 'claw' });
    expect(samples[2]!.strike).toBeGreaterThan(0);
    expect(samples[3]).toMatchObject({ style: 'dash', effect: 'dash' });
    expect(samples[3]!.crouch).toBeGreaterThan(0);
    expect(samples[3]!.lateral).not.toBe(0);
    expect(samples[4]).toMatchObject({ style: 'howl', effect: 'howl' });
    expect(samples[4]!.roar).toBeGreaterThan(0);
    expect(samples[5]).toMatchObject({ style: 'play', effect: 'hearts' });
    expect(samples[5]!.crouch).toBeGreaterThan(0);
    expect(samples[5]!.tailWag).not.toBe(0);
    expect(samples[6]).toMatchObject({ style: 'paws', effect: 'paws' });
    expect(samples[6]!.pawLeft).not.toBe(samples[6]!.pawRight);
    expect(samples[7]).toMatchObject({ style: 'tickle', effect: 'bubbles' });
    expect(samples[7]!.somersault).toBeGreaterThan(1);
  });

  it('附加动作在终点精确归零，减少动效时只保留公共落点', () => {
    for (const animal of animals) {
      const end = sampleDouShouQiAnimalInteraction(animal, 1, false);
      expect(end.crouch).toBe(0);
      expect(end.strike).toBe(0);
      expect(end.impact).toBe(0);
      expect(end.lateral).toBe(0);
      expect(end.victimKnockback).toBe(0);
      expect(end.victimRoll).toBe(0);
      expect(end.trunkLift).toBe(0);
      expect(end.maneBristle).toBe(0);
      expect(end.roar).toBe(0);
      expect(end.pawLeft).toBe(0);
      expect(end.pawRight).toBe(0);
      expect(end.tailWag).toBe(0);
      expect(end.earPin).toBe(0);
      expect(end.somersault).toBe(0);
      const reduced = sampleDouShouQiAnimalInteraction(animal, 0.5, true);
      expect(reduced.crouch).toBe(0);
      expect(reduced.strike).toBe(0);
      expect(reduced.impact).toBe(0);
      expect(reduced.lateral).toBe(0);
      expect(reduced.somersault).toBe(0);
    }
  });

  it('同一进度多次和乱序采样完全一致，被吃者反应有界', () => {
    for (const animal of animals) {
      const atThirty = sampleDouShouQiAnimalInteraction(animal, 0.3, false);
      const atEighty = sampleDouShouQiAnimalInteraction(animal, 0.8, false);
      expect(sampleDouShouQiAnimalInteraction(animal, 0.3, false)).toEqual(atThirty);
      expect(sampleDouShouQiAnimalInteraction(animal, 0.8, false)).toEqual(atEighty);
      for (const sample of [atThirty, atEighty]) {
        expect(Math.abs(sample.lateral)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(sample.victimKnockback)).toBeLessThanOrEqual(0.5);
        expect(sample.crouch).toBeGreaterThanOrEqual(0);
        expect(sample.crouch).toBeLessThanOrEqual(1);
        expect(sample.impact).toBeGreaterThanOrEqual(0);
        expect(sample.impact).toBeLessThanOrEqual(1);
      }
    }
  });
});
