import { DomainError } from '@party/game-core';
import type { CreateGameOptions, GameActionContext, GameDefinition } from '@party/game-core';
import { DOU_SHOU_QI_CELL_COUNT, DOU_SHOU_QI_COLUMNS, DOU_SHOU_QI_ROWS } from '@party/protocol';

export const DOU_SHOU_QI_MOVE_TIMEOUT_MS = 60_000;

export const DOU_SHOU_QI_ANIMAL_RANK = {
  rat: 1,
  cat: 2,
  dog: 3,
  wolf: 4,
  leopard: 5,
  tiger: 6,
  lion: 7,
  elephant: 8,
} as const;

export const DOU_SHOU_QI_ANIMAL_LABELS = {
  rat: '鼠',
  cat: '猫',
  dog: '犬',
  wolf: '狼',
  leopard: '豹',
  tiger: '虎',
  lion: '狮',
  elephant: '象',
} as const;

export type DouShouQiAnimal = keyof typeof DOU_SHOU_QI_ANIMAL_RANK;
export type DouShouQiSeat = 0 | 1;

export interface DouShouQiPiece {
  id: string;
  seat: DouShouQiSeat;
  animal: DouShouQiAnimal;
}

export interface DouShouQiMove {
  from: number;
  to: number;
}

export interface DouShouQiLastMove extends DouShouQiMove {
  pieceId: string;
  captured: DouShouQiAnimal | null;
}

export type DouShouQiWinReason = 'den' | 'elimination' | 'no-move';
export type DouShouQiTerrainKind = 'land' | 'river' | 'trap' | 'den';

export interface DouShouQiTerrain {
  kind: DouShouQiTerrainKind;
  /** 河流与陆地无归属；陷阱和兽穴的 seat 表示防守方。 */
  seat: DouShouQiSeat | null;
}

export interface DouShouQiView {
  id: 'dou-shou-qi';
  phase: 'playing' | 'finished';
  /** 开局时固定的红方（座位 0，下方）与蓝方（座位 1，上方）。 */
  seats: string[];
  board: Array<DouShouQiPiece | null>;
  turnSeat: DouShouQiSeat | null;
  lastMove: DouShouQiLastMove | null;
  moveCount: number;
  deadlineAt: number | null;
  winnerId: string | null;
  winReason: DouShouQiWinReason | null;
}

interface DouShouQiState {
  participantIds: string[];
  phase: DouShouQiView['phase'];
  board: Array<DouShouQiPiece | null>;
  turnSeat: DouShouQiSeat;
  lastMove: DouShouQiLastMove | null;
  moveCount: number;
  deadlineAt: number | null;
  winnerId: string | null;
  winReason: DouShouQiWinReason | null;
}

const DIRECTIONS = [[0, -1], [1, 0], [0, 1], [-1, 0]] as const;
const DEN_CELLS = [{ index: 3, seat: 1 }, { index: 8 * DOU_SHOU_QI_COLUMNS + 3, seat: 0 }] as const;
const TRAP_CELLS = [
  { index: 2, seat: 1 }, { index: 4, seat: 1 }, { index: DOU_SHOU_QI_COLUMNS + 3, seat: 1 },
  { index: 8 * DOU_SHOU_QI_COLUMNS + 2, seat: 0 },
  { index: 8 * DOU_SHOU_QI_COLUMNS + 4, seat: 0 },
  { index: 7 * DOU_SHOU_QI_COLUMNS + 3, seat: 0 },
] as const;
const RIVER_CELLS = new Set(
  [3, 4, 5].flatMap((y) => [1, 2, 4, 5].map((x) => y * DOU_SHOU_QI_COLUMNS + x)),
);

const INITIAL_PIECES = [
  [0, 'elephant', 0, 6], [0, 'wolf', 2, 6], [0, 'leopard', 4, 6], [0, 'rat', 6, 6],
  [0, 'cat', 1, 7], [0, 'dog', 5, 7], [0, 'tiger', 0, 8], [0, 'lion', 6, 8],
  [1, 'lion', 0, 0], [1, 'tiger', 6, 0], [1, 'dog', 1, 1], [1, 'cat', 5, 1],
  [1, 'rat', 0, 2], [1, 'leopard', 2, 2], [1, 'wolf', 4, 2], [1, 'elephant', 6, 2],
] as const satisfies ReadonlyArray<readonly [DouShouQiSeat, DouShouQiAnimal, number, number]>;

function inside(x: number, y: number) {
  return x >= 0 && x < DOU_SHOU_QI_COLUMNS && y >= 0 && y < DOU_SHOU_QI_ROWS;
}

function cellIndex(x: number, y: number) {
  return y * DOU_SHOU_QI_COLUMNS + x;
}

function ownerAt(cells: ReadonlyArray<{ index: number; seat: DouShouQiSeat }>, index: number) {
  return cells.find((cell) => cell.index === index)?.seat ?? null;
}

export function douShouQiTerrain(index: number): DouShouQiTerrain {
  if (RIVER_CELLS.has(index)) return { kind: 'river', seat: null };
  const denSeat = ownerAt(DEN_CELLS, index);
  if (denSeat !== null) return { kind: 'den', seat: denSeat };
  const trapSeat = ownerAt(TRAP_CELLS, index);
  if (trapSeat !== null) return { kind: 'trap', seat: trapSeat };
  return { kind: 'land', seat: null };
}

function effectiveRank(piece: DouShouQiPiece, index: number) {
  const terrain = douShouQiTerrain(index);
  return terrain.kind === 'trap' && terrain.seat !== piece.seat ? 0 : DOU_SHOU_QI_ANIMAL_RANK[piece.animal];
}

function canCapture(attacker: DouShouQiPiece, from: number, defender: DouShouQiPiece, to: number) {
  const fromRiver = douShouQiTerrain(from).kind === 'river';
  const toRiver = douShouQiTerrain(to).kind === 'river';
  // 水陆之间不能直接吃子，包括岸鼠与河鼠互吃、河鼠上岸吃象。
  if (fromRiver !== toRiver) return false;
  const attackerRank = effectiveRank(attacker, from);
  const defenderRank = effectiveRank(defender, to);
  const attackerNormal = attackerRank === DOU_SHOU_QI_ANIMAL_RANK[attacker.animal];
  const defenderNormal = defenderRank === DOU_SHOU_QI_ANIMAL_RANK[defender.animal];
  // 陷阱先把等级压到 0，再比较；因此象能吃陷困鼠，陷困鼠也不能吃象。
  if (attackerNormal && defenderNormal && attacker.animal === 'rat' && defender.animal === 'elephant') return true;
  if (attackerNormal && defenderNormal && attacker.animal === 'elephant' && defender.animal === 'rat') return false;
  return attackerRank >= defenderRank;
}

function destinationIsLegal(board: readonly (DouShouQiPiece | null)[], piece: DouShouQiPiece, from: number, to: number) {
  const terrain = douShouQiTerrain(to);
  if (terrain.kind === 'den' && terrain.seat === piece.seat) return false;
  if (terrain.kind === 'river' && piece.animal !== 'rat') return false;
  const target = board[to];
  if (target?.seat === piece.seat) return false;
  return target ? canCapture(piece, from, target, to) : true;
}

/** 同一纯函数同时服务权威校验、超时托管与前端落点提示。 */
export function douShouQiLegalTargets(board: readonly (DouShouQiPiece | null)[], from: number): number[] {
  const piece = board[from];
  if (!piece) return [];
  if (douShouQiTerrain(from).kind === 'river' && piece.animal !== 'rat') return [];
  const x = from % DOU_SHOU_QI_COLUMNS;
  const y = Math.floor(from / DOU_SHOU_QI_COLUMNS);
  const targets: number[] = [];
  for (const [dx, dy] of DIRECTIONS) {
    const nx = x + dx;
    const ny = y + dy;
    if (!inside(nx, ny)) continue;
    let to = cellIndex(nx, ny);
    if (douShouQiTerrain(to).kind === 'river' && (piece.animal === 'lion' || piece.animal === 'tiger')) {
      let jumpX = nx;
      let jumpY = ny;
      let blocked = false;
      while (inside(jumpX, jumpY) && douShouQiTerrain(cellIndex(jumpX, jumpY)).kind === 'river') {
        if (board[cellIndex(jumpX, jumpY)]?.animal === 'rat') blocked = true;
        jumpX += dx;
        jumpY += dy;
      }
      if (blocked || !inside(jumpX, jumpY)) continue;
      to = cellIndex(jumpX, jumpY);
    }
    if (destinationIsLegal(board, piece, from, to)) targets.push(to);
  }
  return targets.sort((a, b) => a - b);
}

export function douShouQiLegalMoves(board: readonly (DouShouQiPiece | null)[], seat: DouShouQiSeat): DouShouQiMove[] {
  const moves: DouShouQiMove[] = [];
  for (let from = 0; from < DOU_SHOU_QI_CELL_COUNT; from += 1) {
    if (board[from]?.seat !== seat) continue;
    for (const to of douShouQiLegalTargets(board, from)) moves.push({ from, to });
  }
  return moves;
}

function create(options: CreateGameOptions): DouShouQiState {
  if (options.playerIds.length !== 2) {
    throw new DomainError('INVALID_PLAYER_COUNT', '斗兽棋需要 2 位玩家');
  }
  if (options.rounds !== 1) throw new DomainError('INVALID_ROUNDS', '斗兽棋每次进行一场森林对决');
  const board = new Array<DouShouQiPiece | null>(DOU_SHOU_QI_CELL_COUNT).fill(null);
  for (const [seat, animal, x, y] of INITIAL_PIECES) {
    board[cellIndex(x, y)] = { id: `${seat}:${animal}`, seat, animal };
  }
  return {
    participantIds: [...options.playerIds],
    phase: 'playing',
    board,
    turnSeat: 0,
    lastMove: null,
    moveCount: 0,
    deadlineAt: options.now + DOU_SHOU_QI_MOVE_TIMEOUT_MS,
    winnerId: null,
    winReason: null,
  };
}

function finish(state: DouShouQiState, winnerSeat: DouShouQiSeat, reason: DouShouQiWinReason) {
  state.phase = 'finished';
  state.winnerId = state.participantIds[winnerSeat] ?? null;
  state.winReason = reason;
  state.deadlineAt = null;
}

// 仅在完整合法性校验后调用；此后不再抛错，避免失败动作留下半次移动。
function applyMove(state: DouShouQiState, move: DouShouQiMove, now: number) {
  const piece = state.board[move.from]!;
  const captured = state.board[move.to];
  state.board[move.from] = null;
  state.board[move.to] = piece;
  state.lastMove = { ...move, pieceId: piece.id, captured: captured?.animal ?? null };
  state.moveCount += 1;
  const opponent = (1 - piece.seat) as DouShouQiSeat;
  const terrain = douShouQiTerrain(move.to);
  if (terrain.kind === 'den' && terrain.seat === opponent) {
    finish(state, piece.seat, 'den');
    return;
  }
  if (!state.board.some((entry) => entry?.seat === opponent)) {
    finish(state, piece.seat, 'elimination');
    return;
  }
  if (douShouQiLegalMoves(state.board, opponent).length === 0) {
    finish(state, piece.seat, 'no-move');
    return;
  }
  state.turnSeat = opponent;
  state.deadlineAt = now + DOU_SHOU_QI_MOVE_TIMEOUT_MS;
}

function moveAnimal(state: DouShouQiState, playerId: string, from: number, to: number, now: number) {
  if (state.phase !== 'playing') throw new DomainError('INVALID_PHASE', '这场森林对决已经结束了');
  if (!state.participantIds.includes(playerId)) {
    throw new DomainError('NOT_A_PARTICIPANT', '旁观者将在下一局加入');
  }
  if (state.participantIds[state.turnSeat] !== playerId) {
    throw new DomainError('NOT_YOUR_TURN', '等对手走完这一步');
  }
  const piece = state.board[from];
  if (!piece) throw new DomainError('EMPTY_CELL', '这个格子里没有棋子');
  if (piece.seat !== state.turnSeat) throw new DomainError('NOT_YOUR_PIECE', '只能移动自己的动物');
  if (!douShouQiLegalTargets(state.board, from).includes(to)) {
    throw new DomainError('ILLEGAL_MOVE', '这只动物不能走到那里');
  }
  applyMove(state, { from, to }, now);
}

function act(state: DouShouQiState, context: GameActionContext) {
  switch (context.action.type) {
    case 'move-animal':
      moveAnimal(state, context.playerId, context.action.from, context.action.to, context.now);
      return;
    case 'play-again': {
      if (!context.isOwner) throw new DomainError('OWNER_ONLY', '只有房主可以再开一局');
      if (state.phase !== 'finished') throw new DomainError('INVALID_PHASE', '本局还没有结束');
      Object.assign(state, create({
        playerIds: state.participantIds,
        rounds: 1,
        now: context.now,
        rng: context.rng,
      }));
      return;
    }
    default:
      throw new DomainError('INVALID_ACTION', '这不是「斗兽棋」的动作');
  }
}

export const douShouQiGame: GameDefinition<DouShouQiState, DouShouQiView> = {
  id: 'dou-shou-qi',
  version: 1,
  name: '斗兽棋',
  emoji: '🐘',
  description: '走进绘本森林，狮虎跃河、小鼠智取大象，率先冲进对方兽穴！',
  tags: ['棋牌', '双人', '萌宠'],
  rules: ['2 人', '鼠克象，狮虎跳河', '进入兽穴或全歼获胜'],
  englishName: 'JUNGLE',
  minutesPerRound: 6,
  roundsOptions: [1],
  minPlayers: 2,
  maxPlayers: 2,
  create,
  act,
  advanceTime(state, ctx) {
    if (state.phase !== 'playing' || state.deadlineAt === null || ctx.now < state.deadlineAt) return false;
    const moves = douShouQiLegalMoves(state.board, state.turnSeat);
    const first = moves[0];
    if (!first) {
      finish(state, (1 - state.turnSeat) as DouShouQiSeat, 'no-move');
      return true;
    }
    // 固定按起点、终点棋盘顺序托管；逻辑时间使用旧期限，快照恢复不改变节奏。
    applyMove(state, first, state.deadlineAt);
    return true;
  },
  view(state): DouShouQiView {
    return {
      id: 'dou-shou-qi',
      phase: state.phase,
      seats: [...state.participantIds],
      board: state.board.map((piece) => piece ? { ...piece } : null),
      turnSeat: state.phase === 'playing' ? state.turnSeat : null,
      lastMove: state.lastMove ? { ...state.lastMove } : null,
      moveCount: state.moveCount,
      deadlineAt: state.deadlineAt,
      winnerId: state.winnerId,
      winReason: state.winReason,
    };
  },
  isFinished: (state) => state.phase === 'finished',
};
