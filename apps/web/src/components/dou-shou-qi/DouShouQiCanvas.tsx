import { useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from 'react';
import { RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { douShouQiLegalTargets } from '@party/games';
import type { DouShouQiSeat, DouShouQiView } from '@party/games';
import { TabletopRenderer } from '../tabletop/TabletopStage';
import { douShouQiPoint, nextKeyboardCell } from './boardGeometry';
import { DouShouQiWorld } from './DouShouQiWorld';

interface DouShouQiCanvasProps {
  game: DouShouQiView;
  playerId: string;
  pending: boolean;
  onMove: (from: number, to: number) => void;
  onFailure: () => void;
}

interface PointerState { x: number; y: number }

export function DouShouQiCanvas({ game, playerId, pending, onMove, onFailure }: DouShouQiCanvasProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<DouShouQiWorld | null>(null);
  const pointersRef = useRef(new Map<number, PointerState>());
  const gestureRef = useRef({ moved: 0, multi: false, pinch: 0 });
  const canMoveRef = useRef(false);
  const pendingRef = useRef(pending);
  const selectionVersion = `${game.moveCount}:${game.turnSeat ?? 'x'}:${game.phase}`;
  const [selection, setSelection] = useState<{ index: number | null; version: string }>({ index: null, version: selectionVersion });
  const selected = selection.version === selectionVersion ? selection.index : null;
  const setSelected = (index: number | null) => setSelection({ index, version: selectionVersion });
  const [hover, setHover] = useState<number | null>(null);
  const mySeat = game.seats.indexOf(playerId);
  const ownSeat: DouShouQiSeat = mySeat === 1 ? 1 : 0;
  const [cursor, setCursor] = useState(ownSeat === 0 ? 62 : 0);
  const canMove = game.phase === 'playing' && game.turnSeat === mySeat;
  canMoveRef.current = canMove;
  pendingRef.current = pending;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const world = new DouShouQiWorld(game, playerId, true);
    worldRef.current = world;
    let surface: TabletopRenderer | null = null;
    let rendererDisposedWorld = false;
    try {
      surface = new TabletopRenderer(host, world, 'dou-shou-qi-canvas', onFailure, Date.now);
    } catch {
      // TabletopRenderer 的 WebGL 初始化失败分支已经 dispose world，不能重复释放。
      rendererDisposedWorld = true;
      worldRef.current = null;
    }
    return () => {
      surface?.dispose();
      if (!surface && !rendererDisposedWorld) world.dispose();
      worldRef.current = null;
    };
  }, [onFailure]);

  useEffect(() => {
    worldRef.current?.setState(game);
  }, [game]);

  useEffect(() => {
    setHover(null);
  }, [game.moveCount, game.turnSeat, game.phase]);

  const targets = useMemo(
    () => selected !== null && canMove ? douShouQiLegalTargets(game.board, selected) : [],
    [game.board, selected, canMove],
  );

  useEffect(() => {
    worldRef.current?.setInteraction({ selected, targets, hover, cursor });
  }, [selected, targets, hover, cursor, game]);

  const chooseCell = (index: number) => {
    if (!canMoveRef.current || pendingRef.current) return;
    if (selected !== null && targets.includes(index)) {
      setSelected(null);
      onMove(selected, index);
      return;
    }
    const piece = game.board[index];
    if (piece?.seat === mySeat) setSelected(selected === index ? null : index);
    else setSelected(null);
  };

  const pick = (event: ReactPointerEvent<HTMLDivElement> | ReactWheelEvent<HTMLDivElement>) => {
    const world = worldRef.current;
    if (!world) return null;
    return world.pickCell(event.clientX, event.clientY, event.currentTarget.getBoundingClientRect());
  };

  const pointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.focus();
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointersRef.current.size === 1) gestureRef.current = { moved: 0, multi: false, pinch: 0 };
    else {
      gestureRef.current.multi = true;
      const [a, b] = [...pointersRef.current.values()];
      gestureRef.current.pinch = a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
    }
    event.currentTarget.style.cursor = 'grabbing';
  };

  const pointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const world = worldRef.current;
    if (!world) return;
    const previous = pointersRef.current.get(event.pointerId);
    if (!previous) {
      const cell = pick(event);
      setHover(cell);
      event.currentTarget.style.cursor = canMoveRef.current && cell !== null ? 'pointer' : 'grab';
      return;
    }
    const dx = event.clientX - previous.x;
    const dy = event.clientY - previous.y;
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const gesture = gestureRef.current;
    if (pointersRef.current.size === 1 && !gesture.multi) {
      gesture.moved += Math.abs(dx) + Math.abs(dy);
      if (gesture.moved > 2) {
        world.orbit(dx * 0.006, dy * 0.004);
        if (hostRef.current) hostRef.current.dataset.cameraInteracted = 'true';
      }
    } else if (pointersRef.current.size >= 2) {
      gesture.multi = true;
      const [a, b] = [...pointersRef.current.values()];
      if (a && b) {
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (gesture.pinch > 0) world.zoom((gesture.pinch - distance) * 0.025);
        gesture.pinch = distance;
      }
    }
  };

  const pointerUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const wasClick = pointersRef.current.size === 1 && !gestureRef.current.multi && gestureRef.current.moved <= 8;
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    event.currentTarget.style.cursor = 'grab';
    if (wasClick) {
      const cell = pick(event);
      if (cell !== null) {
        setCursor(cell);
        chooseCell(cell);
      }
    }
    if (pointersRef.current.size === 0) gestureRef.current = { moved: 0, multi: false, pinch: 0 };
  };

  const keyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key.startsWith('Arrow')) {
      event.preventDefault();
      setCursor(nextKeyboardCell(cursor, event.key, ownSeat));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      chooseCell(cursor);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      setSelected(null);
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      worldRef.current?.resetCamera();
    } else if (event.key === '+' || event.key === '=') {
      event.preventDefault();
      worldRef.current?.zoom(-0.8);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      worldRef.current?.zoom(0.8);
    }
  };

  const point = douShouQiPoint(cursor);
  return (
    <div className="dsq-render-host" data-phase={game.phase}>
      <div
        ref={hostRef}
        className="dsq-canvas-host"
        data-testid="dsq-3d-host"
        data-own-seat={ownSeat}
        data-piece-count={game.board.filter((piece) => piece !== null).length}
        data-turn-seat={game.turnSeat ?? ''}
        data-phase={game.phase}
        data-move-count={game.moveCount}
        data-pending={pending}
        data-cursor-index={cursor}
        data-selected-index={selected ?? ''}
        data-camera-interacted="false"
        role="group"
        tabIndex={0}
        aria-label={`斗兽棋 3D 棋盘，拖动旋转，滚轮缩放，方向键移动光标，回车选择，R 重置视角。当前第 ${point.y + 1} 行第 ${point.x + 1} 列`}
        onPointerDown={pointerDown}
        onPointerMove={pointerMove}
        onPointerUp={pointerUp}
        onPointerCancel={(event) => {
          pointersRef.current.delete(event.pointerId);
          gestureRef.current = { moved: 0, multi: false, pinch: 0 };
        }}
        onPointerLeave={() => { if (pointersRef.current.size === 0) setHover(null); }}
        onWheel={(event) => {
          event.preventDefault();
          worldRef.current?.zoom(event.deltaY * 0.008);
          if (hostRef.current) hostRef.current.dataset.cameraInteracted = 'true';
        }}
        onKeyDown={keyDown}
      />
      <div className="dsq-camera-controls" aria-label="棋盘视角控制">
        <button type="button" aria-label="放大棋盘" onClick={() => {
          worldRef.current?.zoom(-0.8);
          if (hostRef.current) hostRef.current.dataset.cameraInteracted = 'true';
        }}><ZoomIn size={16} /></button>
        <button type="button" aria-label="缩小棋盘" onClick={() => {
          worldRef.current?.zoom(0.8);
          if (hostRef.current) hostRef.current.dataset.cameraInteracted = 'true';
        }}><ZoomOut size={16} /></button>
        <button
          type="button" aria-label="重置视角"
          onClick={() => {
            worldRef.current?.resetCamera();
            if (hostRef.current) hostRef.current.dataset.cameraInteracted = 'false';
          }}
        ><RotateCcw size={16} /></button>
      </div>
    </div>
  );
}
