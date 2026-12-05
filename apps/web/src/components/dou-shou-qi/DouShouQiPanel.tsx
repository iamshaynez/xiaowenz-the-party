import { useCallback, useEffect, useState } from 'react';
import { Crown, PawPrint, RotateCcw } from 'lucide-react';
import type { GameAction } from '@party/protocol';
import { DOU_SHOU_QI_ANIMAL_LABELS, DOU_SHOU_QI_ANIMAL_RANK } from '@party/games';
import type { DouShouQiAnimal, DouShouQiView, DouShouQiWinReason } from '@party/games';
import { playerAvatarOf, playerNameOf } from '../playerDisplay';
import type { GamePanelProps } from '../gamePanelTypes';
import { DouShouQiBoard } from './DouShouQiBoard';
import { DouShouQiCanvas } from './DouShouQiCanvas';
import { douShouQiPoint } from './boardGeometry';

const RANK_ORDER: readonly DouShouQiAnimal[] = ['elephant', 'lion', 'tiger', 'leopard', 'wolf', 'dog', 'cat', 'rat'];
const RESULT_COPY: Record<DouShouQiWinReason, string> = {
  den: '穿过森林，走进了对方兽穴',
  elimination: '吃光了对方的全部动物',
  'no-move': '让对方无棋可走',
};

// 斗兽棋：3D 软陶森林为主舞台，SVG 保留完整 WebGL 降级；规则始终由权威视图驱动。
export function DouShouQiPanel({ room, playerId, onAction, onEndGame, pending, serverClockOffsetMs = 0 }: GamePanelProps) {
  const game = room.game as DouShouQiView;
  const isOwner = room.ownerId === playerId;
  const mySeat = game.seats.indexOf(playerId);
  const isMyTurn = game.phase === 'playing' && game.turnSeat === mySeat;
  const turnPlayerId = game.turnSeat !== null ? game.seats[game.turnSeat] : undefined;
  const [now, setNow] = useState(Date.now() + serverClockOffsetMs);
  const [webglFailed, setWebglFailed] = useState(false);
  const handleRenderFailure = useCallback(() => setWebglFailed(true), []);

  useEffect(() => {
    if (game.phase === 'finished') return;
    const timer = window.setInterval(() => setNow(Date.now() + serverClockOffsetMs), 250);
    return () => window.clearInterval(timer);
  }, [game.phase, serverClockOffsetMs]);

  const move = (from: number, to: number) => {
    if (!isMyTurn || pending) return;
    onAction({ type: 'move-animal', from, to } satisfies GameAction);
  };
  const secondsLeft = game.deadlineAt !== null ? Math.max(0, Math.ceil((game.deadlineAt - now) / 1_000)) : null;
  const remaining = (seat: number) => game.board.filter((piece) => piece?.seat === seat).length;
  const winnerSeat = game.winnerId ? game.seats.indexOf(game.winnerId) : -1;

  return (
    <main className="bt-shell bt-dou-shou-qi" data-testid="dsq-panel">
      <header className="bt-topbar dsq-topbar">
        <span className="bt-game-title"><PawPrint size={19} />斗兽棋 · 软陶森林</span>
        <div className="dsq-standings" aria-label="双方剩余棋子">
          {game.seats.map((seatPlayerId, seat) => (
            <span
              key={seatPlayerId}
              className={`${game.turnSeat === seat ? 'is-turn' : ''} ${seatPlayerId === playerId ? 'is-own' : ''}`}
              data-testid={`dsq-seat-${seat}`}
            >
              <i className={`dsq-team-dot ${seat === 0 ? 'is-red' : 'is-blue'}`} />
              <span aria-hidden="true">{playerAvatarOf(room.players, seatPlayerId)}</span>
              {playerNameOf(room.players, seatPlayerId)}{seatPlayerId === playerId ? '（我）' : ''} · 剩 {remaining(seat)}
            </span>
          ))}
        </div>
      </header>

      <section className="bt-stage dsq-stage" aria-label="斗兽棋对局">
        {!webglFailed ? (
          <DouShouQiCanvas game={game} playerId={playerId} pending={pending} onMove={move} onFailure={handleRenderFailure} />
        ) : (
          <div className="dsq-board-host">
            <DouShouQiBoard game={game} playerId={playerId} pending={pending} onMove={move} />
          </div>
        )}

        {game.phase === 'playing' && (
          <div className={`bt-status dsq-status ${isMyTurn ? 'is-my-turn' : ''}`} role="status">
            {mySeat < 0
              ? <>观战中 · {game.turnSeat === 0 ? '红方' : '蓝方'}回合 · {secondsLeft ?? '—'} 秒</>
              : isMyTurn
                ? <>轮到你了 · 点选动物，再点亮起的落点 · {secondsLeft ?? '—'} 秒</>
                : <>等待 {playerNameOf(room.players, turnPlayerId ?? '')} 行动 · {secondsLeft ?? '—'} 秒</>}
          </div>
        )}

        <details className="dsq-rules">
          <summary><PawPrint size={15} />动物等级与规则</summary>
          <div className="dsq-rules-body">
            <div className="dsq-rank-list" aria-label="动物等级">
              {RANK_ORDER.map((animal) => (
                <span key={animal}><b>{DOU_SHOU_QI_ANIMAL_LABELS[animal]}</b>{DOU_SHOU_QI_ANIMAL_RANK[animal]}</span>
              ))}
            </div>
            <p>同级或高等级可吃低等级；岸上鼠能吃象，象不能吃鼠。</p>
            <p>只有鼠能游泳；水陆之间不能吃子。狮、虎可跳河，但河里有任意一方的鼠就不能跳。</p>
            <p>进入敌方陷阱的动物等级变为 0。不能进自己的兽穴；进入对方兽穴或吃光对方即获胜。</p>
          </div>
        </details>

        {game.phase === 'finished' && (
          <section className="dsq-result" aria-label="对局结束">
            <div className="dsq-result-card">
              <div className="dsq-result-wreath" aria-hidden="true"><PawPrint size={28} /></div>
              <h2><Crown size={24} />{game.winnerId ? `${playerNameOf(room.players, game.winnerId)} 获胜` : '森林对决结束'}</h2>
              <p>{game.winReason && winnerSeat >= 0 ? `${winnerSeat === 0 ? '红方' : '蓝方'}${RESULT_COPY[game.winReason]}` : '谢谢两位森林守护者'}</p>
              <div className="bt-overlay-actions">
                {isOwner && <button className="bt-primary-button" type="button" disabled={pending} onClick={() => onAction({ type: 'play-again' })}><RotateCcw size={16} />再来一局</button>}
                {isOwner && <button className="bt-ghost-button" type="button" disabled={pending} onClick={onEndGame}>换个游戏</button>}
                {!isOwner && <p className="bt-waiting">等房主决定下一局</p>}
              </div>
            </div>
          </section>
        )}
      </section>

      <div className="sr-only" role="status">
        {game.phase === 'playing'
          ? `当前轮到 ${playerNameOf(room.players, turnPlayerId ?? '')}。${game.lastMove ? `上一步从第 ${douShouQiPoint(game.lastMove.from).y + 1} 行第 ${douShouQiPoint(game.lastMove.from).x + 1} 列移动到第 ${douShouQiPoint(game.lastMove.to).y + 1} 行第 ${douShouQiPoint(game.lastMove.to).x + 1} 列${game.lastMove.captured ? `，吃掉${DOU_SHOU_QI_ANIMAL_LABELS[game.lastMove.captured]}` : ''}` : ''}`
          : '斗兽棋对局已结束'}
      </div>
    </main>
  );
}
