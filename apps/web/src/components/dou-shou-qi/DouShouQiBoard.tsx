import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { DOU_SHOU_QI_CELL_COUNT } from '@party/protocol';
import {
  DOU_SHOU_QI_ANIMAL_LABELS,
  DOU_SHOU_QI_ANIMAL_RANK,
  douShouQiLegalTargets,
  douShouQiTerrain,
} from '@party/games';
import type { DouShouQiSeat, DouShouQiTerrain, DouShouQiView } from '@party/games';
import { AnimalToken } from './AnimalToken';
import { cellCenter, douShouQiPoint, isDouShouQiJump, nextKeyboardCell, toDisplayPoint } from './boardGeometry';

const CELL_FILLS: Record<DouShouQiTerrain['kind'], string> = {
  land: '#f4e7c3',
  river: '#86cec9',
  trap: '#f0c9ad',
  den: '#e6c77e',
};

function terrainLabel(terrain: DouShouQiTerrain) {
  if (terrain.kind === 'land') return '草地';
  if (terrain.kind === 'river') return '河流';
  const owner = terrain.seat === 0 ? '红方' : '蓝方';
  return `${owner}${terrain.kind === 'den' ? '兽穴' : '陷阱'}`;
}

function TrapMark({ seat }: { seat: DouShouQiSeat }) {
  const color = seat === 0 ? '#b9584d' : '#337b87';
  return (
    <g transform="translate(0.5,0.5)" fill={color} opacity={0.62}>
      <ellipse cy={0.09} rx={0.14} ry={0.11} />
      <circle cx={-0.15} cy={-0.075} r={0.06} />
      <circle cy={-0.14} r={0.06} />
      <circle cx={0.15} cy={-0.075} r={0.06} />
    </g>
  );
}

function DenMark({ seat }: { seat: DouShouQiSeat }) {
  const roof = seat === 0 ? '#b9584d' : '#337b87';
  return (
    <g transform="translate(0.5,0.5)">
      <path d="M-0.29 -0.02 Q0 -0.39 0.29 -0.02 L0.25 0.27 H-0.25 Z" fill="#a87945" stroke="#654d35" strokeWidth={0.025} />
      <path d="M-0.31 -0.035 Q0 -0.42 0.31 -0.035 Q0 -0.15 -0.31 -0.035" fill={roof} stroke="#654d35" strokeWidth={0.025} />
      <path d="M-0.12 0.27 V0.08 Q0 -0.08 0.12 0.08 V0.27" fill="#4c4032" />
      <path d="M-0.21 -0.19 Q-0.3 -0.27 -0.33 -0.17 Q-0.27 -0.12 -0.21 -0.19 M0.18 -0.2 Q0.28 -0.29 0.32 -0.18 Q0.25 -0.11 0.18 -0.2" fill="#6d9155" />
    </g>
  );
}

function RiverMark() {
  return (
    <g transform="translate(0.5,0.5)" fill="none" stroke="#e5fbf5" strokeWidth={0.035} strokeLinecap="round" opacity={0.8}>
      <path d="M-0.35 -0.17 Q-0.2 -0.25 -0.05 -0.17 T0.25 -0.17" />
      <path d="M-0.25 0.08 Q-0.1 0 0.05 0.08 T0.35 0.08" />
      <path d="M-0.34 0.28 Q-0.19 0.2 -0.04 0.28" />
    </g>
  );
}

function arcPath(from: number, to: number, ownSeat: DouShouQiSeat) {
  const a = cellCenter(from, ownSeat);
  const b = cellCenter(to, ownSeat);
  if (!isDouShouQiJump(from, to)) return `M${a.x},${a.y} L${b.x},${b.y}`;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy) || 1;
  const cx = (a.x + b.x) / 2 - (dy / length) * 0.28;
  const cy = (a.y + b.y) / 2 + (dx / length) * 0.28;
  return `M${a.x},${a.y} Q${cx},${cy} ${b.x},${b.y}`;
}

export interface DouShouQiBoardProps {
  game: DouShouQiView;
  playerId: string;
  pending: boolean;
  onMove: (from: number, to: number) => void;
}

export function DouShouQiBoard({ game, playerId, pending, onMove }: DouShouQiBoardProps) {
  const mySeat = game.seats.indexOf(playerId);
  const ownSeat: DouShouQiSeat = mySeat === 1 ? 1 : 0;
  const canMove = game.phase === 'playing' && game.turnSeat === mySeat;
  const [selected, setSelected] = useState<number | null>(null);
  const [cursor, setCursor] = useState<number>(ownSeat === 0 ? 62 : 0);
  const cellRefs = useRef<Array<SVGGElement | null>>([]);

  useEffect(() => {
    setSelected(null);
  }, [game.moveCount, game.turnSeat, game.phase]);

  useEffect(() => {
    setCursor(ownSeat === 0 ? 62 : 0);
    setSelected(null);
  }, [ownSeat]);

  const legalTargets = useMemo(
    () => selected !== null && canMove ? douShouQiLegalTargets(game.board, selected) : [],
    [game.board, selected, canMove],
  );

  const chooseCell = (index: number) => {
    if (!canMove || pending) return;
    if (selected !== null && legalTargets.includes(index)) {
      setSelected(null);
      onMove(selected, index);
      return;
    }
    const piece = game.board[index];
    if (piece?.seat === mySeat) setSelected(selected === index ? null : index);
    else setSelected(null);
  };

  const handleKeyDown = (event: KeyboardEvent<SVGGElement>, index: number) => {
    if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      const next = nextKeyboardCell(index, event.key, ownSeat);
      setCursor(next);
      cellRefs.current[next]?.focus();
      return;
    }
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      chooseCell(index);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setSelected(null);
    }
  };

  const selectedPoint = selected === null ? null : cellCenter(selected, ownSeat);
  const lastMove = game.lastMove;

  return (
    <svg
      className="dsq-board"
      viewBox="-0.28 -0.28 7.56 9.56"
      preserveAspectRatio="xMidYMid meet"
      role="group"
      aria-label="斗兽棋棋盘"
      data-testid="dsq-board"
      data-phase={game.phase}
      data-turn-seat={game.turnSeat ?? ''}
      data-own-seat={ownSeat}
    >
      <desc>七列九行斗兽棋。方向键移动光标，回车或空格选择动物与落点，Escape 取消选择。</desc>
      <rect x={-0.2} y={-0.2} width={7.4} height={9.4} rx={0.28} fill="#315b47" stroke="#203e34" strokeWidth={0.09} />
      <rect x={-0.1} y={-0.1} width={7.2} height={9.2} rx={0.2} fill="#f8edcd" stroke="#87a565" strokeWidth={0.035} />
      <g fill="#86a85f" opacity={0.9} aria-hidden="true">
        <path d="M-0.15 0.32 Q-0.34 0.08 -0.12 -0.11 Q0.06 0.1 -0.15 0.32 M7.15 8.68 Q7.34 8.92 7.12 9.11 Q6.94 8.9 7.15 8.68" />
        <path d="M7.13 0.35 Q7.36 0.1 7.12 -0.1 Q6.92 0.12 7.13 0.35 M-0.13 8.65 Q-0.36 8.9 -0.12 9.1 Q0.08 8.88 -0.13 8.65" />
      </g>

      {Array.from({ length: DOU_SHOU_QI_CELL_COUNT }, (_, index) => {
        const point = douShouQiPoint(index);
        const display = toDisplayPoint(index, ownSeat);
        const terrain = douShouQiTerrain(index);
        const piece = game.board[index] ?? null;
        const isSelected = selected === index;
        const isDestination = legalTargets.includes(index);
        const isCapture = isDestination && piece !== null && piece.seat !== mySeat;
        const lastMoveRole = lastMove?.from === index ? 'from' : lastMove?.to === index ? 'to' : null;
        const rank = piece
          ? terrain.kind === 'trap' && terrain.seat !== piece.seat ? 0 : DOU_SHOU_QI_ANIMAL_RANK[piece.animal]
          : null;
        const label = `第 ${point.y + 1} 行第 ${point.x + 1} 列，${terrainLabel(terrain)}${piece ? `，${piece.seat === 0 ? '红方' : '蓝方'}${DOU_SHOU_QI_ANIMAL_LABELS[piece.animal]}，等级 ${rank ?? 0}` : '，空格'}${isSelected ? '，已选中' : ''}${isDestination ? '，合法落点' : ''}`;
        const fill = terrain.kind === 'land' && (point.x + point.y) % 2 === 1 ? '#efdfb6' : CELL_FILLS[terrain.kind];
        return (
          <g
            key={index}
            ref={(node) => { cellRefs.current[index] = node; }}
            transform={`translate(${display.x},${display.y})`}
            className={`dsq-cell ${isSelected ? 'is-selected' : ''} ${isDestination ? 'is-destination' : ''} ${isCapture ? 'is-capture' : ''} ${lastMoveRole ? `is-last-${lastMoveRole}` : ''}`}
            data-testid="dsq-cell"
            data-index={index}
            data-x={point.x}
            data-y={point.y}
            data-display-x={display.x}
            data-display-y={display.y}
            data-terrain={terrain.kind}
            data-selected={isSelected}
            data-last-move={lastMoveRole ?? ''}
            role="button"
            tabIndex={cursor === index ? 0 : -1}
            aria-label={label}
            aria-disabled={!canMove || pending}
            aria-pressed={piece?.seat === mySeat ? isSelected : undefined}
            onFocus={() => setCursor(index)}
            onClick={() => chooseCell(index)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            <rect
              className="dsq-cell-ground"
              x={0.018} y={0.018} width={0.964} height={0.964} rx={terrain.kind === 'river' ? 0.04 : 0.12}
              fill={fill} stroke={terrain.kind === 'river' ? '#78bdb9' : '#d5c18e'} strokeWidth={0.018}
            />
            {terrain.kind === 'river' && <RiverMark />}
            {terrain.kind === 'trap' && terrain.seat !== null && <TrapMark seat={terrain.seat} />}
            {terrain.kind === 'den' && terrain.seat !== null && <DenMark seat={terrain.seat} />}
            {lastMoveRole && (
              <rect className="dsq-last-wash" x={0.055} y={0.055} width={0.89} height={0.89} rx={0.12} fill={lastMoveRole === 'from' ? '#fff2ae' : '#ffd76e'} opacity={lastMoveRole === 'from' ? 0.2 : 0.3} />
            )}
            {isDestination && !isCapture && <circle data-testid="dsq-destination" className="dsq-destination-dot" cx={0.5} cy={0.5} r={0.115} fill="#4f8762" stroke="#f7f2d8" strokeWidth={0.025} />}
            {isCapture && <circle data-testid="dsq-destination" className="dsq-capture-ring" cx={0.5} cy={0.5} r={0.455} fill="none" stroke="#d8564f" strokeWidth={0.055} strokeDasharray="0.12 0.065" />}
            <rect className="dsq-focus-ring" x={0.045} y={0.045} width={0.91} height={0.91} rx={0.13} fill="none" stroke="transparent" strokeWidth={0.055} />
          </g>
        );
      })}

      {selectedPoint !== null && selected !== null && legalTargets.filter((to) => isDouShouQiJump(selected, to)).map((to) => (
        <path key={to} className="dsq-jump-guide" d={arcPath(selected, to, ownSeat)} fill="none" stroke="#d98b45" strokeWidth={0.045} strokeDasharray="0.11 0.08" strokeLinecap="round" />
      ))}
      {lastMove && (
        <path
          key={`move-${game.moveCount}`}
          className={`dsq-last-path ${isDouShouQiJump(lastMove.from, lastMove.to) ? 'is-jump' : ''}`}
          d={arcPath(lastMove.from, lastMove.to, ownSeat)}
          fill="none" stroke="#8f7438" strokeWidth={0.04} strokeDasharray="0.08 0.065" strokeLinecap="round" opacity={0.72}
        />
      )}

      {game.board.map((piece, index) => {
        if (!piece) return null;
        const center = cellCenter(index, ownSeat);
        const terrain = douShouQiTerrain(index);
        return (
          <AnimalToken
            key={piece.id}
            piece={piece}
            x={center.x}
            y={center.y}
            selected={selected === index}
            recent={lastMove?.pieceId === piece.id}
            inWater={terrain.kind === 'river'}
            trapped={terrain.kind === 'trap' && terrain.seat !== piece.seat}
          />
        );
      })}

      {lastMove?.captured && (() => {
        const center = cellCenter(lastMove.to, ownSeat);
        return (
          <g key={`capture-${game.moveCount}`} className="dsq-capture-burst" data-testid="dsq-capture-burst" transform={`translate(${center.x},${center.y})`} pointerEvents="none">
            {Array.from({ length: 8 }, (_, index) => {
              const angle = index * Math.PI / 4;
              return <circle key={index} cx={Math.cos(angle) * 0.51} cy={Math.sin(angle) * 0.51} r={0.04} fill={index % 2 === 0 ? '#ffd76e' : '#fff5db'} />;
            })}
          </g>
        );
      })()}
    </svg>
  );
}
