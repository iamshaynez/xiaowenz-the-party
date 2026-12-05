import { DOU_SHOU_QI_CELL_COUNT, DOU_SHOU_QI_COLUMNS, DOU_SHOU_QI_ROWS } from '@party/protocol';
import type { DouShouQiSeat } from '@party/games';

export interface DouShouQiPoint {
  x: number;
  y: number;
}

export function douShouQiPoint(index: number): DouShouQiPoint {
  return { x: index % DOU_SHOU_QI_COLUMNS, y: Math.floor(index / DOU_SHOU_QI_COLUMNS) };
}

export function douShouQiIndex(point: DouShouQiPoint) {
  return point.y * DOU_SHOU_QI_COLUMNS + point.x;
}

/** 只旋转坐标，不旋转 SVG 本身，因此动物与等级文字始终正立。 */
export function toDisplayPoint(index: number, ownSeat: DouShouQiSeat): DouShouQiPoint {
  const point = douShouQiPoint(index);
  return ownSeat === 1
    ? { x: DOU_SHOU_QI_COLUMNS - 1 - point.x, y: DOU_SHOU_QI_ROWS - 1 - point.y }
    : point;
}

export function fromDisplayPoint(point: DouShouQiPoint, ownSeat: DouShouQiSeat) {
  const canonical = ownSeat === 1
    ? { x: DOU_SHOU_QI_COLUMNS - 1 - point.x, y: DOU_SHOU_QI_ROWS - 1 - point.y }
    : point;
  return douShouQiIndex(canonical);
}

export function cellCenter(index: number, ownSeat: DouShouQiSeat): DouShouQiPoint {
  const point = toDisplayPoint(index, ownSeat);
  return { x: point.x + 0.5, y: point.y + 0.5 };
}

export function nextKeyboardCell(index: number, key: string, ownSeat: DouShouQiSeat) {
  const delta = key === 'ArrowUp' ? { x: 0, y: -1 }
    : key === 'ArrowRight' ? { x: 1, y: 0 }
      : key === 'ArrowDown' ? { x: 0, y: 1 }
        : key === 'ArrowLeft' ? { x: -1, y: 0 }
          : null;
  if (!delta) return index;
  const current = toDisplayPoint(index, ownSeat);
  const next = { x: current.x + delta.x, y: current.y + delta.y };
  if (next.x < 0 || next.x >= DOU_SHOU_QI_COLUMNS || next.y < 0 || next.y >= DOU_SHOU_QI_ROWS) return index;
  return fromDisplayPoint(next, ownSeat);
}

export function isDouShouQiJump(from: number, to: number) {
  if (from < 0 || from >= DOU_SHOU_QI_CELL_COUNT || to < 0 || to >= DOU_SHOU_QI_CELL_COUNT) return false;
  const a = douShouQiPoint(from);
  const b = douShouQiPoint(to);
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1;
}
