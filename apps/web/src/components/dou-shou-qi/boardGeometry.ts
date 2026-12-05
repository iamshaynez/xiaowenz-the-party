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

export const DOU_SHOU_QI_WORLD_CELL_SIZE = 1.12;
export const DOU_SHOU_QI_WORLD_WIDTH = DOU_SHOU_QI_COLUMNS * DOU_SHOU_QI_WORLD_CELL_SIZE;
export const DOU_SHOU_QI_WORLD_DEPTH = DOU_SHOU_QI_ROWS * DOU_SHOU_QI_WORLD_CELL_SIZE;

export interface DouShouQiWorldPoint {
  x: number;
  z: number;
}

export const DOU_SHOU_QI_CAMERA_FOV = 38;

export function douShouQiCameraFraming(ownSeat: DouShouQiSeat, aspect: number) {
  const tangent = Math.tan((DOU_SHOU_QI_CAMERA_FOV * Math.PI / 180) * 0.5);
  const vertical = DOU_SHOU_QI_WORLD_DEPTH * 1.38 / (2 * tangent);
  const horizontal = DOU_SHOU_QI_WORLD_WIDTH * 1.55 / (2 * tangent * Math.max(0.1, aspect));
  return {
    fov: DOU_SHOU_QI_CAMERA_FOV,
    yaw: ownSeat === 0 ? Math.PI / 2 - 0.28 : -Math.PI / 2 + 0.28,
    pitch: 0.92,
    distance: Math.max(15.5, vertical, horizontal),
    focusY: 0.1,
  };
}

export function cellToWorld(index: number, ownSeat: DouShouQiSeat): DouShouQiWorldPoint {
  const display = toDisplayPoint(index, ownSeat);
  return {
    x: (display.x - (DOU_SHOU_QI_COLUMNS - 1) / 2) * DOU_SHOU_QI_WORLD_CELL_SIZE,
    z: (display.y - (DOU_SHOU_QI_ROWS - 1) / 2) * DOU_SHOU_QI_WORLD_CELL_SIZE,
  };
}

export function worldToCell(point: DouShouQiWorldPoint, ownSeat: DouShouQiSeat) {
  const gridX = point.x / DOU_SHOU_QI_WORLD_CELL_SIZE + (DOU_SHOU_QI_COLUMNS - 1) / 2;
  const gridY = point.z / DOU_SHOU_QI_WORLD_CELL_SIZE + (DOU_SHOU_QI_ROWS - 1) / 2;
  if (gridX < -0.5 || gridX > DOU_SHOU_QI_COLUMNS - 0.5 || gridY < -0.5 || gridY > DOU_SHOU_QI_ROWS - 0.5) return null;
  const display = { x: Math.floor(gridX + 0.5), y: Math.floor(gridY + 0.5) };
  return fromDisplayPoint(display, ownSeat);
}

export function isDouShouQiJump(from: number, to: number) {
  if (from < 0 || from >= DOU_SHOU_QI_CELL_COUNT || to < 0 || to >= DOU_SHOU_QI_CELL_COUNT) return false;
  const a = douShouQiPoint(from);
  const b = douShouQiPoint(to);
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > 1;
}
