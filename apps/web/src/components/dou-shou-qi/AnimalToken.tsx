import { DOU_SHOU_QI_ANIMAL_LABELS, DOU_SHOU_QI_ANIMAL_RANK } from '@party/games';
import type { DouShouQiAnimal, DouShouQiPiece } from '@party/games';

const INK = '#403a36';

function Eyes({ y = -0.06 }: { y?: number }) {
  return <g fill={INK}>
    <circle cx={-0.105} cy={y} r={0.027} /><circle cx={0.105} cy={y} r={0.027} />
    <circle cx={-0.096} cy={y - 0.009} r={0.008} fill="#fff" /><circle cx={0.114} cy={y - 0.009} r={0.008} fill="#fff" />
  </g>;
}

function Whiskers() {
  return <g stroke={INK} strokeWidth={0.014} strokeLinecap="round" opacity={0.72}>
    <path d="M-0.1 0.07 L-0.29 0.03 M-0.1 0.105 L-0.28 0.16 M0.1 0.07 L0.29 0.03 M0.1 0.105 L0.28 0.16" />
  </g>;
}

function Face({ animal }: { animal: DouShouQiAnimal }) {
  if (animal === 'rat') return <g>
    <circle cx={-0.2} cy={-0.2} r={0.12} fill="#aa9b96" stroke={INK} strokeWidth={0.022} />
    <circle cx={0.2} cy={-0.2} r={0.12} fill="#aa9b96" stroke={INK} strokeWidth={0.022} />
    <circle cx={-0.2} cy={-0.2} r={0.066} fill="#efb6b1" /><circle cx={0.2} cy={-0.2} r={0.066} fill="#efb6b1" />
    <ellipse cy={0.005} rx={0.245} ry={0.235} fill="#c9beb5" stroke={INK} strokeWidth={0.022} />
    <Eyes /><ellipse cy={0.09} rx={0.105} ry={0.075} fill="#eee0d3" />
    <path d="M-0.035 0.055 Q0 0.025 0.035 0.055 Q0 0.09 -0.035 0.055" fill="#dc8d91" /><Whiskers />
    <path d="M-0.035 0.11 V0.18 H0.035 V0.11" fill="#fff" stroke={INK} strokeWidth={0.012} />
  </g>;
  if (animal === 'cat') return <g>
    <path d="M-0.25 -0.09 L-0.22 -0.31 L-0.055 -0.19 M0.25 -0.09 L0.22 -0.31 L0.055 -0.19" fill="#dda15f" stroke={INK} strokeWidth={0.028} strokeLinejoin="round" />
    <path d="M-0.21 -0.18 L-0.2 -0.26 L-0.12 -0.19 M0.21 -0.18 L0.2 -0.26 L0.12 -0.19" fill="#efbdad" />
    <circle cy={0.005} r={0.25} fill="#e8ad6d" stroke={INK} strokeWidth={0.022} />
    <path d="M-0.09 -0.21 L-0.055 -0.13 M0 -0.22 V-0.13 M0.09 -0.21 L0.055 -0.13" stroke="#a66b43" strokeWidth={0.026} strokeLinecap="round" />
    <Eyes /><ellipse cy={0.085} rx={0.13} ry={0.09} fill="#fff0d8" />
    <path d="M-0.035 0.045 Q0 0.025 0.035 0.045 Q0 0.075 -0.035 0.045" fill="#b97876" />
    <path d="M0 0.075 Q-0.025 0.11 -0.065 0.1 M0 0.075 Q0.025 0.11 0.065 0.1" fill="none" stroke={INK} strokeWidth={0.015} strokeLinecap="round" /><Whiskers />
  </g>;
  if (animal === 'dog') return <g>
    <ellipse cx={-0.225} cy={-0.005} rx={0.105} ry={0.205} transform="rotate(18 -0.225 -0.005)" fill="#9b694d" stroke={INK} strokeWidth={0.022} />
    <ellipse cx={0.225} cy={-0.005} rx={0.105} ry={0.205} transform="rotate(-18 0.225 -0.005)" fill="#9b694d" stroke={INK} strokeWidth={0.022} />
    <circle cy={-0.005} r={0.245} fill="#d6a876" stroke={INK} strokeWidth={0.022} />
    <path d="M-0.21 -0.11 Q-0.11 -0.24 -0.025 -0.17 Q-0.07 -0.04 -0.18 0.015" fill="#f4dfbd" />
    <Eyes /><ellipse cy={0.09} rx={0.13} ry={0.1} fill="#fff0d8" /><ellipse cy={0.045} rx={0.052} ry={0.035} fill={INK} />
    <path d="M0 0.075 V0.11" stroke={INK} strokeWidth={0.016} />
    <path d="M-0.055 0.105 Q0 0.2 0.055 0.105 Q0.04 0.19 0 0.19 Q-0.04 0.19 -0.055 0.105" fill="#e99291" stroke={INK} strokeWidth={0.012} />
  </g>;
  if (animal === 'wolf') return <g>
    <path d="M-0.26 -0.08 L-0.2 -0.32 L-0.055 -0.18 M0.26 -0.08 L0.2 -0.32 L0.055 -0.18" fill="#87979a" stroke={INK} strokeWidth={0.026} strokeLinejoin="round" />
    <path d="M-0.2 -0.17 L-0.19 -0.26 L-0.11 -0.17 M0.2 -0.17 L0.19 -0.26 L0.11 -0.17" fill="#c4a9a1" />
    <path d="M0 -0.25 Q0.25 -0.19 0.25 0.04 Q0.21 0.23 0 0.25 Q-0.21 0.23 -0.25 0.04 Q-0.25 -0.19 0 -0.25" fill="#a9b4b3" stroke={INK} strokeWidth={0.022} />
    <path d="M-0.22 0.025 Q-0.12 0.015 -0.09 0.16 L0 0.23 L0.09 0.16 Q0.12 0.015 0.22 0.025 Q0.16 0.22 0 0.25 Q-0.16 0.22 -0.22 0.025" fill="#e9e5d9" />
    <path d="M-0.07 -0.22 L0 -0.14 L0.07 -0.22" fill="#75888b" /><Eyes />
    <path d="M-0.05 0.07 Q0 0.035 0.05 0.07 Q0.035 0.105 0 0.105 Q-0.035 0.105 -0.05 0.07" fill={INK} />
    <path d="M0 0.105 Q-0.02 0.14 -0.06 0.14 M0 0.105 Q0.02 0.14 0.06 0.14" fill="none" stroke={INK} strokeWidth={0.015} />
  </g>;
  if (animal === 'leopard') return <g>
    <circle cx={-0.19} cy={-0.18} r={0.09} fill="#d6a24f" stroke={INK} strokeWidth={0.022} /><circle cx={0.19} cy={-0.18} r={0.09} fill="#d6a24f" stroke={INK} strokeWidth={0.022} />
    <circle cy={0.005} r={0.25} fill="#e8b95f" stroke={INK} strokeWidth={0.022} />
    <g fill="#9a6d3f"><circle cx={-0.12} cy={-0.18} r={0.025} /><circle cx={0.02} cy={-0.2} r={0.022} /><circle cx={0.15} cy={-0.14} r={0.028} /><circle cx={-0.2} cy={-0.02} r={0.024} /><circle cx={0.2} cy={0.01} r={0.023} /><circle cx={-0.16} cy={0.13} r={0.021} /><circle cx={0.15} cy={0.15} r={0.022} /></g>
    <Eyes /><ellipse cy={0.09} rx={0.13} ry={0.09} fill="#fff0d2" />
    <path d="M-0.04 0.05 Q0 0.025 0.04 0.05 Q0 0.08 -0.04 0.05" fill={INK} />
    <path d="M0 0.08 Q-0.02 0.12 -0.065 0.11 M0 0.08 Q0.02 0.12 0.065 0.11" fill="none" stroke={INK} strokeWidth={0.015} />
  </g>;
  if (animal === 'tiger') return <g>
    <circle cx={-0.19} cy={-0.19} r={0.095} fill="#dc8b4d" stroke={INK} strokeWidth={0.024} /><circle cx={0.19} cy={-0.19} r={0.095} fill="#dc8b4d" stroke={INK} strokeWidth={0.024} />
    <circle cy={0.005} r={0.25} fill="#e99a50" stroke={INK} strokeWidth={0.022} />
    <g stroke="#6e4a35" strokeWidth={0.03} strokeLinecap="round"><path d="M-0.11 -0.22 L-0.07 -0.13 M0 -0.23 V-0.13 M0.11 -0.22 L0.07 -0.13" /><path d="M-0.23 -0.04 L-0.15 0 M0.23 -0.04 L0.15 0 M-0.21 0.09 L-0.14 0.08 M0.21 0.09 L0.14 0.08" /></g>
    <Eyes /><ellipse cy={0.095} rx={0.14} ry={0.105} fill="#fff0d7" />
    <path d="M-0.045 0.05 Q0 0.025 0.045 0.05 Q0 0.085 -0.045 0.05" fill="#7c4b43" />
    <path d="M0 0.08 Q-0.025 0.12 -0.07 0.11 M0 0.08 Q0.025 0.12 0.07 0.11" fill="none" stroke={INK} strokeWidth={0.016} />
  </g>;
  if (animal === 'lion') return <g>
    <g fill="#b87343" stroke={INK} strokeWidth={0.012}>{Array.from({ length: 12 }, (_, index) => {
      const angle = index * Math.PI / 6;
      return <circle key={index} cx={Math.cos(angle) * 0.235} cy={Math.sin(angle) * 0.235} r={0.105} />;
    })}</g>
    <circle cy={0.005} r={0.235} fill="#dcaa66" stroke={INK} strokeWidth={0.022} />
    <path d="M-0.12 -0.19 Q0 -0.25 0.12 -0.19" fill="none" stroke="#bb814d" strokeWidth={0.035} strokeLinecap="round" />
    <Eyes /><ellipse cy={0.09} rx={0.135} ry={0.1} fill="#f8e2bd" />
    <path d="M-0.05 0.045 Q0 0.02 0.05 0.045 Q0.035 0.085 0 0.085 Q-0.035 0.085 -0.05 0.045" fill="#6c4637" />
    <path d="M0 0.085 Q-0.025 0.125 -0.07 0.115 M0 0.085 Q0.025 0.125 0.07 0.115" fill="none" stroke={INK} strokeWidth={0.016} />
  </g>;
  return <g>
    <ellipse cx={-0.22} cy={-0.005} rx={0.17} ry={0.245} fill="#9eb4bd" stroke={INK} strokeWidth={0.022} /><ellipse cx={0.22} cy={-0.005} rx={0.17} ry={0.245} fill="#9eb4bd" stroke={INK} strokeWidth={0.022} />
    <ellipse cx={-0.22} cy={0} rx={0.105} ry={0.17} fill="#c5d3d4" /><ellipse cx={0.22} cy={0} rx={0.105} ry={0.17} fill="#c5d3d4" />
    <circle cy={-0.035} r={0.215} fill="#b8c9cd" stroke={INK} strokeWidth={0.022} /><Eyes y={-0.08} />
    <path d="M-0.09 0.05 Q-0.14 0.13 -0.09 0.15 M0.09 0.05 Q0.14 0.13 0.09 0.15" fill="#fff4d9" stroke={INK} strokeWidth={0.012} />
    <path d="M0 0.015 Q-0.035 0.11 0 0.21 Q0.08 0.28 0.12 0.2" fill="none" stroke={INK} strokeWidth={0.12} strokeLinecap="round" />
    <path d="M0 0.015 Q-0.035 0.11 0 0.21 Q0.08 0.28 0.12 0.2" fill="none" stroke="#b8c9cd" strokeWidth={0.085} strokeLinecap="round" />
    <path d="M-0.02 0.1 L0.03 0.1 M-0.015 0.15 L0.04 0.15" stroke="#8da6af" strokeWidth={0.012} />
  </g>;
}

export interface AnimalTokenProps {
  piece: DouShouQiPiece;
  x: number;
  y: number;
  selected: boolean;
  recent: boolean;
  inWater: boolean;
  trapped: boolean;
}

export function AnimalToken({ piece, x, y, selected, recent, inWater, trapped }: AnimalTokenProps) {
  const teamColor = piece.seat === 0 ? '#e77967' : '#4b9fab';
  const teamDark = piece.seat === 0 ? '#9f493f' : '#286673';
  const rank = trapped ? 0 : DOU_SHOU_QI_ANIMAL_RANK[piece.animal];
  return <g
    transform={`translate(${x},${y})`}
    className={`dsq-piece ${selected ? 'is-selected' : ''} ${recent ? 'is-recent' : ''} ${inWater ? 'is-in-water' : ''}`}
    data-testid="dsq-piece" data-piece-id={piece.id} data-seat={piece.seat} data-animal={piece.animal}
    aria-hidden="true" pointerEvents="none"
  >
    {selected && <circle className="dsq-selected-halo" r={0.49} fill="none" stroke="#ffd467" strokeWidth={0.055} />}
    {inWater && <path d="M-0.42 0.29 Q-0.28 0.23 -0.14 0.29 T0.14 0.29 T0.42 0.29" fill="none" stroke="#e8ffff" strokeWidth={0.045} strokeLinecap="round" />}
    <g className="dsq-token-body">
      <circle cy={0.025} r={0.445} fill="#274a43" opacity={0.2} />
      <circle r={0.435} fill={teamColor} stroke={INK} strokeWidth={0.032} />
      <circle cy={-0.025} r={0.35} fill="#fff5df" stroke="#fff9eb" strokeWidth={0.018} />
      <g transform="translate(0,-0.055) scale(0.88)"><Face animal={piece.animal} /></g>
      <text x={-0.18} y={0.315} textAnchor="middle" fontSize={0.15} fontWeight={800} fill={INK}>{DOU_SHOU_QI_ANIMAL_LABELS[piece.animal]}</text>
      <circle cx={0.255} cy={0.265} r={0.125} fill={teamDark} stroke="#fff5df" strokeWidth={0.02} />
      <text x={0.255} y={0.316} textAnchor="middle" fontSize={0.145} fontWeight={900} fill="#fff">{rank}</text>
    </g>
  </g>;
}
