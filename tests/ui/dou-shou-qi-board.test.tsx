import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { douShouQiGame } from '@party/games';
import type { DouShouQiAnimal, DouShouQiSeat, DouShouQiView } from '@party/games';
import { DouShouQiBoard } from '../../apps/web/src/components/dou-shou-qi/DouShouQiBoard';
import {
  cellCenter,
  douShouQiPoint,
  fromDisplayPoint,
  nextKeyboardCell,
  toDisplayPoint,
} from '../../apps/web/src/components/dou-shou-qi/boardGeometry';

const PLAYERS = ['owner', 'p2'];
const cell = (index: number) => screen.getByRole('button', { name: new RegExp(`第 ${Math.floor(index / 7) + 1} 行第 ${index % 7 + 1} 列`) });

function initialView() {
  return douShouQiGame.view(douShouQiGame.create({ playerIds: PLAYERS, rounds: 1, now: 1_000, rng: () => 0 }), 'owner') as DouShouQiView;
}

function customView(pieces: Array<{ seat: DouShouQiSeat; animal: DouShouQiAnimal; index: number }>): DouShouQiView {
  const state = douShouQiGame.create({ playerIds: PLAYERS, rounds: 1, now: 1_000, rng: () => 0 });
  state.board = new Array(63).fill(null);
  for (const piece of pieces) state.board[piece.index] = { id: `${piece.seat}:${piece.animal}`, ...piece };
  return douShouQiGame.view(state, 'owner') as DouShouQiView;
}

function renderBoard(game: DouShouQiView, playerId = 'owner', pending = false) {
  const onMove = vi.fn();
  render(<DouShouQiBoard game={game} playerId={playerId} pending={pending} onMove={onMove} />);
  return onMove;
}

describe('斗兽棋棋盘 · 地形与视角', () => {
  it('直接渲染 63 格、12 河格、6 陷阱、2 兽穴与 16 枚原创动物', () => {
    renderBoard(initialView());
    expect(screen.getAllByTestId('dsq-cell')).toHaveLength(63);
    expect(screen.getAllByTestId('dsq-piece')).toHaveLength(16);
    expect(screen.getAllByTestId('dsq-cell').filter((node) => node.getAttribute('data-terrain') === 'river')).toHaveLength(12);
    expect(screen.getAllByTestId('dsq-cell').filter((node) => node.getAttribute('data-terrain') === 'trap')).toHaveLength(6);
    expect(screen.getAllByTestId('dsq-cell').filter((node) => node.getAttribute('data-terrain') === 'den')).toHaveLength(2);
    expect(new Set(screen.getAllByTestId('dsq-piece').map((node) => node.getAttribute('data-animal'))).size).toBe(8);
  });

  it('双方坐标映射互逆，自己的兽穴始终位于下方，动物不被倒置', () => {
    for (let index = 0; index < 63; index += 1) {
      for (const seat of [0, 1] as const) {
        const display = toDisplayPoint(index, seat);
        expect(fromDisplayPoint(display, seat)).toBe(index);
        expect(cellCenter(index, seat)).toEqual({ x: display.x + 0.5, y: display.y + 0.5 });
      }
    }
    expect(toDisplayPoint(59, 0)).toEqual({ x: 3, y: 8 });
    expect(toDisplayPoint(3, 1)).toEqual({ x: 3, y: 8 });
    expect(douShouQiPoint(62)).toEqual({ x: 6, y: 8 });
    expect(nextKeyboardCell(0, 'ArrowLeft', 1)).toBe(1);
    expect(nextKeyboardCell(0, 'ArrowRight', 1)).toBe(0);

    renderBoard({ ...initialView(), turnSeat: 1 }, 'p2');
    expect(screen.getByTestId('dsq-board')).toHaveAttribute('data-own-seat', '1');
    expect(cell(20)).toHaveAttribute('data-display-x', '0');
    expect(cell(20)).toHaveAttribute('data-display-y', '6');
  });
});

describe('斗兽棋棋盘 · 指针与键盘', () => {
  it('选子不联网，可取消选择，只有合法目的地提交 from/to', async () => {
    const user = userEvent.setup();
    const onMove = renderBoard(initialView());
    await user.click(cell(48));
    expect(cell(48)).toHaveAttribute('data-selected', 'true');
    expect(screen.getAllByTestId('dsq-destination')).toHaveLength(3);
    expect(onMove).not.toHaveBeenCalled();
    await user.keyboard('{Escape}');
    expect(cell(48)).toHaveAttribute('data-selected', 'false');

    await user.click(cell(48));
    await user.click(cell(0));
    expect(onMove).not.toHaveBeenCalled();
    await user.click(cell(48));
    await user.click(cell(47));
    expect(onMove).toHaveBeenCalledWith(48, 47);
  });

  it('方向键按视觉方向移动，Enter 依次选择鼠和目标格', async () => {
    const user = userEvent.setup();
    const onMove = renderBoard(initialView());
    cell(62).focus();
    await user.keyboard('{ArrowUp}{ArrowUp}{Enter}');
    expect(cell(48)).toHaveAttribute('data-selected', 'true');
    await user.keyboard('{ArrowUp}{Enter}');
    expect(onMove).toHaveBeenCalledWith(48, 41);
  });

  it('非本人回合、pending 和旁观者都不能操作', async () => {
    const user = userEvent.setup();
    const waiting = renderBoard({ ...initialView(), turnSeat: 1 });
    await user.click(cell(48));
    expect(waiting).not.toHaveBeenCalled();
    expect(cell(48)).toHaveAttribute('aria-disabled', 'true');
  });

  it('pending 时即使轮到本人也不发动作', async () => {
    const user = userEvent.setup();
    const onMove = renderBoard(initialView(), 'owner', true);
    await user.click(cell(48));
    expect(onMove).not.toHaveBeenCalled();
    expect(cell(48)).toHaveAttribute('data-selected', 'false');
  });

  it('旁观者可以看到公开棋盘，但不能选中任何动物', async () => {
    const user = userEvent.setup();
    const onMove = renderBoard(initialView(), 'spectator');
    await user.click(cell(48));
    expect(onMove).not.toHaveBeenCalled();
    expect(screen.getByTestId('dsq-board')).toHaveAttribute('data-own-seat', '0');
  });
});

describe('斗兽棋棋盘 · 跳河与反馈', () => {
  it('狮子显示跨河落点和弧线；河中鼠出现后跳跃消失', async () => {
    const user = userEvent.setup();
    const open = customView([
      { seat: 0, animal: 'lion', index: 21 },
      { seat: 1, animal: 'elephant', index: 6 },
    ]);
    const onMove = renderBoard(open);
    await user.click(cell(21));
    expect(cell(24)).toHaveClass('is-destination');
    expect(document.querySelectorAll('.dsq-jump-guide')).toHaveLength(1);
    await user.click(cell(24));
    expect(onMove).toHaveBeenCalledWith(21, 24);
  });

  it('双方鼠都阻挡跳河，合法吃子显示捕获环', async () => {
    const user = userEvent.setup();
    const blocked = customView([
      { seat: 0, animal: 'lion', index: 21 },
      { seat: 1, animal: 'rat', index: 22 },
      { seat: 1, animal: 'elephant', index: 6 },
    ]);
    renderBoard(blocked);
    await user.click(cell(21));
    expect(cell(24)).not.toHaveClass('is-destination');
    expect(document.querySelectorAll('.dsq-jump-guide')).toHaveLength(0);
  });

  it('最近移动和吃子都有稳定标记，捕获目标使用圆环而非仅靠颜色', async () => {
    const user = userEvent.setup();
    const capture = customView([
      { seat: 0, animal: 'lion', index: 21 },
      { seat: 1, animal: 'tiger', index: 24 },
      { seat: 1, animal: 'elephant', index: 6 },
    ]);
    capture.lastMove = { from: 14, to: 21, pieceId: '0:lion', captured: null };
    capture.moveCount = 1;
    const onMove = renderBoard(capture);
    expect(cell(14)).toHaveAttribute('data-last-move', 'from');
    expect(cell(21)).toHaveAttribute('data-last-move', 'to');
    await user.click(cell(21));
    expect(cell(24)).toHaveClass('is-capture');
    await user.click(cell(24));
    expect(onMove).toHaveBeenCalledWith(21, 24);
  });

  it('吃子快照出现短暂的本地粒子反馈，不改变棋子数据', () => {
    const captured = customView([
      { seat: 0, animal: 'lion', index: 24 },
      { seat: 1, animal: 'elephant', index: 6 },
    ]);
    captured.lastMove = { from: 21, to: 24, pieceId: '0:lion', captured: 'tiger' };
    captured.moveCount = 2;
    renderBoard(captured);
    expect(screen.getByTestId('dsq-capture-burst')).toBeInTheDocument();
    expect(screen.getAllByTestId('dsq-piece')).toHaveLength(2);
    expect(new Set(screen.getAllByTestId('dsq-piece').map((node) => node.getAttribute('data-piece-id')))).toEqual(new Set(['0:lion', '1:elephant']));
  });
});
