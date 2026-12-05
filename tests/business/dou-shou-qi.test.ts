import { describe, expect, it } from 'vitest';
import type { GameActionContext } from '@party/game-core';
import { gameActionSchema } from '@party/protocol';
import {
  DOU_SHOU_QI_ANIMAL_RANK,
  DOU_SHOU_QI_MOVE_TIMEOUT_MS,
  douShouQiGame,
  douShouQiTerrain,
} from '@party/games';
import type { DouShouQiAnimal, DouShouQiView } from '@party/games';

const PLAYERS = ['red-player', 'blue-player'];
const ANIMALS = ['rat', 'cat', 'dog', 'wolf', 'leopard', 'tiger', 'lion', 'elephant'] as const;

function createGame(now = 1_000) {
  return douShouQiGame.create({ playerIds: [...PLAYERS], rounds: 1, now, rng: () => 0.42 });
}

type TestState = ReturnType<typeof createGame>;
type Point = readonly [x: number, y: number];

const indexOf = ([x, y]: Point) => y * 7 + x;

function context(playerId: string, now = 1_000, isOwner = false): GameActionContext {
  return { now, rng: () => 0.42, playerId, isOwner, action: { type: 'move-animal', from: 0, to: 0 } };
}

function move(state: TestState, playerId: string, from: Point, to: Point, now = 1_000) {
  douShouQiGame.act(state, {
    ...context(playerId, now),
    action: { type: 'move-animal', from: indexOf(from), to: indexOf(to) },
  });
}

function view(state: TestState, playerId = PLAYERS[0]!): DouShouQiView {
  return douShouQiGame.view(state, playerId) as DouShouQiView;
}

function emptyGame(turnSeat: 0 | 1 = 0) {
  const state = createGame();
  state.board = new Array(63).fill(null);
  state.turnSeat = turnSeat;
  return state;
}

function put(state: TestState, seat: 0 | 1, animal: DouShouQiAnimal, point: Point) {
  state.board[indexOf(point)] = { id: `${seat}:${animal}`, seat, animal };
}

function expectIllegal(state: TestState, playerId: string, from: Point, to: Point, code = 'ILLEGAL_MOVE') {
  const before = JSON.stringify(state);
  expect(() => move(state, playerId, from, to)).toThrowError(expect.objectContaining({ code }));
  expect(JSON.stringify(state)).toBe(before);
}

describe('斗兽棋 · 标准开局与行动权限', () => {
  it('7×9 棋盘按标准布阵摆放双方各八种动物，红方先行', () => {
    const state = createGame();
    const current = view(state);
    expect(current.id).toBe('dou-shou-qi');
    expect(current.board).toHaveLength(63);
    expect(current.board.filter((piece) => piece !== null)).toHaveLength(16);
    expect(current.seats).toEqual(PLAYERS);
    expect(current.turnSeat).toBe(0);
    expect(current.deadlineAt).toBe(1_000 + DOU_SHOU_QI_MOVE_TIMEOUT_MS);
    for (const seat of [0, 1] as const) {
      const pieces = current.board.filter((piece) => piece?.seat === seat);
      expect(pieces).toHaveLength(8);
      expect(new Set(pieces.map((piece) => piece!.animal))).toEqual(new Set(ANIMALS));
    }
    const expected: Record<string, Point> = {
      '0:elephant': [0, 6], '0:wolf': [2, 6], '0:leopard': [4, 6], '0:rat': [6, 6],
      '0:cat': [1, 7], '0:dog': [5, 7], '0:tiger': [0, 8], '0:lion': [6, 8],
      '1:lion': [0, 0], '1:tiger': [6, 0], '1:dog': [1, 1], '1:cat': [5, 1],
      '1:rat': [0, 2], '1:leopard': [2, 2], '1:wolf': [4, 2], '1:elephant': [6, 2],
    };
    for (const [id, point] of Object.entries(expected)) {
      expect(current.board[indexOf(point)]?.id).toBe(id);
    }
    expect(new Set(current.board.filter((piece) => piece !== null).map((piece) => piece!.id)).size).toBe(16);
  });

  it('标准地形 golden：两片 2×3 河流、六陷阱与双方兽穴位置固定', () => {
    const traps = new Map([[2, 1], [4, 1], [10, 1], [58, 0], [60, 0], [52, 0]]);
    const dens = new Map([[3, 1], [59, 0]]);
    const rivers = new Set([3, 4, 5].flatMap((y) => [1, 2, 4, 5].map((x) => y * 7 + x)));
    for (let index = 0; index < 63; index += 1) {
      const terrain = douShouQiTerrain(index);
      if (traps.has(index)) expect(terrain).toEqual({ kind: 'trap', seat: traps.get(index) });
      else if (dens.has(index)) expect(terrain).toEqual({ kind: 'den', seat: dens.get(index) });
      else if (rivers.has(index)) expect(terrain).toEqual({ kind: 'river', seat: null });
      else expect(terrain).toEqual({ kind: 'land', seat: null });
    }
    expect(traps.size).toBe(6);
    expect(rivers.size).toBe(12);
  });

  it('只允许两名参与者和单场开局', () => {
    for (const playerIds of [[], ['one'], ['one', 'two', 'three']]) {
      expect(() => douShouQiGame.create({ playerIds, rounds: 1, now: 1, rng: () => 0 }))
        .toThrowError(expect.objectContaining({ code: 'INVALID_PLAYER_COUNT' }));
    }
    expect(() => douShouQiGame.create({ playerIds: [...PLAYERS], rounds: 3, now: 1, rng: () => 0 }))
      .toThrowError(expect.objectContaining({ code: 'INVALID_ROUNDS' }));
  });

  it('共享协议只接受 0–62 的整数索引和严格动作字段', () => {
    expect(gameActionSchema.safeParse({ type: 'move-animal', from: 48, to: 47 }).success).toBe(true);
    for (const action of [
      { type: 'move-animal', from: -1, to: 0 },
      { type: 'move-animal', from: 0, to: 63 },
      { type: 'move-animal', from: 1.5, to: 2 },
      { type: 'move-animal', from: 0, to: 1, animal: 'rat' },
    ]) expect(gameActionSchema.safeParse(action).success).toBe(false);
  });

  it('只能在自己的回合操作自己的棋子，旁观者和斜走均被拒绝', () => {
    const state = emptyGame();
    put(state, 0, 'dog', [3, 2]);
    expectIllegal(state, 'stranger', [3, 2], [3, 3], 'NOT_A_PARTICIPANT');
    expectIllegal(state, PLAYERS[1]!, [3, 2], [3, 3], 'NOT_YOUR_TURN');
    put(state, 1, 'cat', [5, 1]);
    expectIllegal(state, PLAYERS[0]!, [5, 1], [5, 2], 'NOT_YOUR_PIECE');
    expectIllegal(state, PLAYERS[0]!, [3, 2], [4, 3]);
    expectIllegal(state, PLAYERS[0]!, [2, 2], [3, 2], 'EMPTY_CELL');
  });

  it('普通棋子可上下左右走一格，不能吃己方棋子', () => {
    for (const to of [[2, 2], [4, 2], [3, 1], [3, 3]] as const) {
      const state = emptyGame();
      put(state, 0, 'dog', [3, 2]);
      put(state, 1, 'elephant', [6, 0]);
      move(state, PLAYERS[0]!, [3, 2], to);
      expect(view(state).board[indexOf(to)]?.animal).toBe('dog');
      expect(view(state).turnSeat).toBe(1);
    }
    const state = emptyGame();
    put(state, 0, 'dog', [3, 2]);
    put(state, 0, 'cat', [4, 2]);
    expectIllegal(state, PLAYERS[0]!, [3, 2], [4, 2]);
  });
});

describe('斗兽棋 · 等级、鼠象与陷阱', () => {
  it('完整八级吃子矩阵：同级或高吃低，仅岸上鼠额外克象，象不能吃鼠', () => {
    for (const attacker of ANIMALS) {
      for (const defender of ANIMALS) {
        const state = emptyGame();
        put(state, 0, attacker, [3, 2]);
        put(state, 1, defender, [4, 2]);
        const allowed = attacker === 'rat' && defender === 'elephant'
          ? true
          : attacker === 'elephant' && defender === 'rat'
            ? false
            : DOU_SHOU_QI_ANIMAL_RANK[attacker] >= DOU_SHOU_QI_ANIMAL_RANK[defender];
        if (allowed) {
          move(state, PLAYERS[0]!, [3, 2], [4, 2]);
          expect(view(state).board[indexOf([4, 2])]?.animal, `${attacker} 应能吃 ${defender}`).toBe(attacker);
        } else {
          expectIllegal(state, PLAYERS[0]!, [3, 2], [4, 2]);
        }
      }
    }
  });

  it('己方陷阱中的敌棋等级为零，甚至象可以吃陷困的鼠', () => {
    const state = emptyGame();
    put(state, 0, 'elephant', [2, 7]);
    put(state, 1, 'rat', [3, 7]);
    move(state, PLAYERS[0]!, [2, 7], [3, 7]);
    expect(view(state).board[indexOf([3, 7])]?.animal).toBe('elephant');
  });

  it('进入敌方陷阱后会被压制，离开后恢复原有等级', () => {
    const trapped = emptyGame();
    put(trapped, 0, 'dog', [3, 1]);
    put(trapped, 1, 'cat', [2, 1]);
    expectIllegal(trapped, PLAYERS[0]!, [3, 1], [2, 1]);

    const restored = emptyGame();
    put(restored, 0, 'dog', [3, 1]);
    put(restored, 1, 'cat', [4, 2]);
    put(restored, 1, 'lion', [0, 0]);
    move(restored, PLAYERS[0]!, [3, 1], [3, 2]);
    move(restored, PLAYERS[1]!, [0, 0], [1, 0]);
    move(restored, PLAYERS[0]!, [3, 2], [4, 2]);
    expect(view(restored).board[indexOf([4, 2])]?.animal).toBe('dog');
  });
});

describe('斗兽棋 · 河流与狮虎跳跃', () => {
  it('只有鼠能进入河流，水中鼠可以回到空岸格', () => {
    for (const animal of ANIMALS.filter((animal) => animal !== 'rat')) {
      const state = emptyGame();
      put(state, 0, animal, [0, 3]);
      expectIllegal(state, PLAYERS[0]!, [0, 3], [1, 3]);
    }
    const state = emptyGame();
    put(state, 0, 'rat', [0, 3]);
    move(state, PLAYERS[0]!, [0, 3], [1, 3]);
    expect(view(state).board[indexOf([1, 3])]?.animal).toBe('rat');

    const returning = emptyGame();
    put(returning, 0, 'rat', [1, 3]);
    move(returning, PLAYERS[0]!, [1, 3], [0, 3]);
    expect(view(returning).board[indexOf([0, 3])]?.animal).toBe('rat');
  });

  it('水陆之间不能直接吃子，水中鼠可互吃但不能上岸吃象', () => {
    const cases: Array<{ attacker: DouShouQiAnimal; defender: DouShouQiAnimal; from: Point; to: Point; allowed: boolean }> = [
      { attacker: 'rat', defender: 'rat', from: [0, 3], to: [1, 3], allowed: false },
      { attacker: 'rat', defender: 'rat', from: [1, 3], to: [0, 3], allowed: false },
      { attacker: 'rat', defender: 'rat', from: [1, 3], to: [1, 2], allowed: false },
      { attacker: 'elephant', defender: 'rat', from: [0, 3], to: [1, 3], allowed: false },
      { attacker: 'rat', defender: 'elephant', from: [1, 3], to: [0, 3], allowed: false },
      { attacker: 'rat', defender: 'rat', from: [1, 3], to: [2, 3], allowed: true },
    ];
    for (const entry of cases) {
      const state = emptyGame();
      put(state, 0, entry.attacker, entry.from);
      put(state, 1, entry.defender, entry.to);
      if (entry.allowed) {
        move(state, PLAYERS[0]!, entry.from, entry.to);
        expect(view(state).board[indexOf(entry.to)]?.animal).toBe(entry.attacker);
      } else {
        expectIllegal(state, PLAYERS[0]!, entry.from, entry.to);
      }
    }
  });

  it('狮虎都能横向或纵向越过完整河流', () => {
    const jumps: Array<{ animal: 'lion' | 'tiger'; from: Point; to: Point }> = [
      { animal: 'lion', from: [0, 3], to: [3, 3] },
      { animal: 'tiger', from: [3, 3], to: [6, 3] },
      { animal: 'lion', from: [1, 2], to: [1, 6] },
      { animal: 'tiger', from: [4, 6], to: [4, 2] },
    ];
    for (const jump of jumps) {
      const state = emptyGame();
      put(state, 0, jump.animal, jump.from);
      move(state, PLAYERS[0]!, jump.from, jump.to);
      expect(view(state).board[indexOf(jump.to)]?.animal).toBe(jump.animal);
    }
  });

  it('其他动物不能跳河，河格里的双方鼠都阻挡狮虎', () => {
    const leopard = emptyGame();
    put(leopard, 0, 'leopard', [0, 3]);
    expectIllegal(leopard, PLAYERS[0]!, [0, 3], [3, 3]);
    for (const blockerSeat of [0, 1] as const) {
      const horizontal = emptyGame();
      put(horizontal, 0, 'lion', [0, 3]);
      put(horizontal, blockerSeat, 'rat', [2, 3]);
      expectIllegal(horizontal, PLAYERS[0]!, [0, 3], [3, 3]);
      const vertical = emptyGame();
      put(vertical, 0, 'tiger', [1, 2]);
      put(vertical, blockerSeat, 'rat', [1, 4]);
      expectIllegal(vertical, PLAYERS[0]!, [1, 2], [1, 6]);
    }
  });

  it('跳河落点不能是己方棋子，也不能借此越级吃子', () => {
    const own = emptyGame();
    put(own, 0, 'lion', [0, 3]);
    put(own, 0, 'cat', [3, 3]);
    expectIllegal(own, PLAYERS[0]!, [0, 3], [3, 3]);
    const stronger = emptyGame();
    put(stronger, 0, 'lion', [0, 3]);
    put(stronger, 1, 'elephant', [3, 3]);
    expectIllegal(stronger, PLAYERS[0]!, [0, 3], [3, 3]);
    const legal = emptyGame();
    put(legal, 0, 'lion', [0, 3]);
    put(legal, 1, 'tiger', [3, 3]);
    move(legal, PLAYERS[0]!, [0, 3], [3, 3]);
    expect(view(legal).lastMove?.captured).toBe('tiger');
  });
});

describe('斗兽棋 · 胜负、重开与恢复', () => {
  it('不能进入己方兽穴，进入对方兽穴立即获胜', () => {
    const ownDen = emptyGame();
    put(ownDen, 0, 'lion', [3, 7]);
    expectIllegal(ownDen, PLAYERS[0]!, [3, 7], [3, 8]);

    const state = emptyGame();
    put(state, 0, 'rat', [3, 1]);
    move(state, PLAYERS[0]!, [3, 1], [3, 0], 8_000);
    const current = view(state);
    expect(current.phase).toBe('finished');
    expect(current.winnerId).toBe(PLAYERS[0]);
    expect(current.winReason).toBe('den');
    expect(current.turnSeat).toBeNull();
    expect(current.deadlineAt).toBeNull();
    expect(douShouQiGame.isFinished(state)).toBe(true);
    expectIllegal(state, PLAYERS[1]!, [3, 0], [3, 1], 'INVALID_PHASE');
  });

  it('吃光对方全部棋子立即获胜，并记录最后吃子', () => {
    const state = emptyGame();
    put(state, 0, 'dog', [3, 2]);
    put(state, 1, 'cat', [4, 2]);
    move(state, PLAYERS[0]!, [3, 2], [4, 2]);
    expect(view(state).phase).toBe('finished');
    expect(view(state).winnerId).toBe(PLAYERS[0]);
    expect(view(state).winReason).toBe('elimination');
    expect(view(state).lastMove?.captured).toBe('cat');
  });

  it('没有合法着法时托管会明确结束，不会卡住或反复触发', () => {
    const state = emptyGame(1);
    expect(douShouQiGame.advanceTime(state, { now: 1_000 + DOU_SHOU_QI_MOVE_TIMEOUT_MS, rng: () => 0 })).toBe(true);
    expect(view(state).winnerId).toBe(PLAYERS[0]);
    expect(view(state).winReason).toBe('no-move');
    expect(douShouQiGame.advanceTime(state, { now: 99_000, rng: () => 0 })).toBe(false);
  });

  it('超时由服务端按稳定棋盘顺序走第一步合法着法', () => {
    const state = createGame();
    expect(douShouQiGame.advanceTime(state, { now: 1_000 + DOU_SHOU_QI_MOVE_TIMEOUT_MS - 1, rng: () => 0 })).toBe(false);
    expect(douShouQiGame.advanceTime(state, { now: 1_000 + DOU_SHOU_QI_MOVE_TIMEOUT_MS + 20_000, rng: () => 0 })).toBe(true);
    const current = view(state);
    expect(current.lastMove).toMatchObject({ from: indexOf([0, 6]), to: indexOf([0, 5]), captured: null });
    expect(current.turnSeat).toBe(1);
    expect(current.deadlineAt).toBe(1_000 + DOU_SHOU_QI_MOVE_TIMEOUT_MS * 2);
  });

  it('完整双人对局可沿合法路径进入兽穴，不依赖测试改状态', () => {
    const state = createGame();
    const play = (playerId: string, from: number, to: number) => {
      douShouQiGame.act(state, { ...context(playerId), action: { type: 'move-animal', from, to } });
    };
    play(PLAYERS[0]!, 48, 47);
    play(PLAYERS[1]!, 20, 19);
    const lionPath = [55, 48, 41, 34, 27, 20, 13, 12, 11, 10, 3];
    let lionFrom = 62;
    let fillerFrom = 0;
    for (let index = 0; index < lionPath.length; index += 1) {
      const lionTo = lionPath[index]!;
      play(PLAYERS[0]!, lionFrom, lionTo);
      lionFrom = lionTo;
      if (index === lionPath.length - 1) continue;
      const fillerTo = fillerFrom === 0 ? 1 : 0;
      play(PLAYERS[1]!, fillerFrom, fillerTo);
      fillerFrom = fillerTo;
    }
    expect(view(state).phase).toBe('finished');
    expect(view(state).winReason).toBe('den');
    expect(view(state).moveCount).toBe(23);
    expect(view(state).board[3]?.id).toBe('0:lion');
  });

  it('狮子可在完整对局中纵跳河流吃狼，再转入兽穴获胜', () => {
    const state = createGame();
    const play = (playerId: string, from: number, to: number) => {
      douShouQiGame.act(state, { ...context(playerId), action: { type: 'move-animal', from, to } });
    };
    play(PLAYERS[0]!, 48, 41);
    play(PLAYERS[1]!, 0, 1);
    const lionPath = [55, 48, 47, 19, 18, 17, 10, 3];
    let lionFrom = 62;
    let fillerFrom = 1;
    for (let index = 0; index < lionPath.length; index += 1) {
      const lionTo = lionPath[index]!;
      play(PLAYERS[0]!, lionFrom, lionTo);
      lionFrom = lionTo;
      if (index === lionPath.length - 1) continue;
      const fillerTo = fillerFrom === 0 ? 1 : 0;
      play(PLAYERS[1]!, fillerFrom, fillerTo);
      fillerFrom = fillerTo;
    }
    expect(view(state).phase).toBe('finished');
    expect(view(state).moveCount).toBe(17);
    expect(view(state).winReason).toBe('den');
  });

  it('只有房主能在终局再来一局，所有赛事状态完整重置', () => {
    const state = emptyGame();
    put(state, 0, 'rat', [3, 1]);
    expect(() => douShouQiGame.act(state, { ...context(PLAYERS[0]!, 9_000, true), action: { type: 'play-again' } }))
      .toThrowError(expect.objectContaining({ code: 'INVALID_PHASE' }));
    move(state, PLAYERS[0]!, [3, 1], [3, 0]);
    expect(() => douShouQiGame.act(state, { ...context(PLAYERS[0]!, 9_000, false), action: { type: 'play-again' } }))
      .toThrowError(expect.objectContaining({ code: 'OWNER_ONLY' }));
    douShouQiGame.act(state, { ...context(PLAYERS[0]!, 9_000, true), action: { type: 'play-again' } });
    const current = view(state);
    expect(current.phase).toBe('playing');
    expect(current.board.filter((piece) => piece !== null)).toHaveLength(16);
    expect(current.turnSeat).toBe(0);
    expect(current.lastMove).toBeNull();
    expect(current.winnerId).toBeNull();
    expect(current.winReason).toBeNull();
    expect(current.moveCount).toBe(0);
    expect(current.deadlineAt).toBe(9_000 + DOU_SHOU_QI_MOVE_TIMEOUT_MS);
  });

  it('JSON 与 structuredClone 快照都能恢复并继续对局，视图不泄露可变引用', () => {
    const state = createGame();
    move(state, PLAYERS[0]!, [6, 6], [5, 6]);
    const restored = JSON.parse(JSON.stringify(state)) as TestState;
    move(restored, PLAYERS[1]!, [6, 2], [5, 2]);
    expect(view(restored).board[indexOf([5, 2])]?.animal).toBe('elephant');
    const cloned = structuredClone(state);
    move(cloned, PLAYERS[1]!, [6, 2], [5, 2]);
    expect(view(cloned).lastMove?.to).toBe(indexOf([5, 2]));
    const publicView = view(state);
    publicView.board[indexOf([6, 6])] = null;
    publicView.seats[0] = 'changed';
    expect(view(state).board[indexOf([6, 6])]).toBeNull();
    expect(view(state).seats).toEqual(PLAYERS);
  });

  it('其他游戏的动作会被拒绝且不修改棋盘', () => {
    const state = createGame();
    const before = JSON.stringify(state);
    expect(() => douShouQiGame.act(state, { ...context(PLAYERS[0]!), action: { type: 'roll-dice' } as never }))
      .toThrowError(expect.objectContaining({ code: 'INVALID_ACTION' }));
    expect(JSON.stringify(state)).toBe(before);
  });
});
