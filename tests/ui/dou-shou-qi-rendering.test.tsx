import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DOU_SHOU_QI_CELL_COUNT } from '@party/protocol';
import { DOU_SHOU_QI_ANIMAL_RANK, douShouQiGame } from '@party/games';
import type { DouShouQiAnimal, DouShouQiSeat, DouShouQiView } from '@party/games';
import { DouShouQiWorld } from '../../apps/web/src/components/dou-shou-qi/DouShouQiWorld';
import { AnimalModelFactory } from '../../apps/web/src/components/dou-shou-qi/rendering/AnimalModelFactory';
import { BoardModel } from '../../apps/web/src/components/dou-shou-qi/rendering/BoardModel';

const ANIMALS: DouShouQiAnimal[] = ['rat', 'cat', 'dog', 'wolf', 'leopard', 'tiger', 'lion', 'elephant'];
const FEATURES: Record<DouShouQiAnimal, string[]> = {
  elephant: ['trunk', 'trunk-ridge-0', 'tusk-left', 'ear-left'],
  lion: ['mane', 'mane-inner-0', 'chest-tuft', 'tail'],
  tiger: ['stripe-forehead', 'body-stripe-0', 'tail-ring-0', 'tail'],
  leopard: ['spot-0', 'rosette-0', 'tail'],
  wolf: ['cheek-fur-left', 'snout', 'tail'],
  dog: ['eye-patch', 'ear-left', 'tongue'],
  cat: ['forehead-mark', 'whiskers', 'tail'],
  rat: ['ear-left', 'whiskers', 'foot-left', 'tail', 'tooth'],
};

function stubCanvas() {
  const context = {
    fillStyle: '', strokeStyle: '', font: '', textAlign: '', textBaseline: '', lineWidth: 1,
    fillRect: vi.fn(), clearRect: vi.fn(), fillText: vi.fn(), strokeText: vi.fn(),
    beginPath: vi.fn(), arc: vi.fn(), fill: vi.fn(), stroke: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(),
    save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => context as unknown as CanvasRenderingContext2D);
  return context;
}

function expectFinite(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  root.traverse((object) => {
    const values = [
      ...object.position.toArray(), ...object.scale.toArray(), object.rotation.x, object.rotation.y, object.rotation.z,
      ...object.matrix.elements, ...object.matrixWorld.elements,
    ];
    expect(values.every(Number.isFinite), `${object.name || object.type} 必须保持有限变换`).toBe(true);
  });
}

describe('斗兽棋软陶八兽 · 无 WebGL 模型合同', () => {
  it.each(ANIMALS)('%s 双方都有全身几何、种族特征、四肢、眼睛和等级底座', (animal) => {
    const context = stubCanvas();
    const factory = new AnimalModelFactory();
    try {
      for (const seat of [0, 1] as const) {
        const piece = { id: `${seat}:${animal}`, seat: seat as DouShouQiSeat, animal };
        const rig = factory.create(piece);
        expect(rig.root.name).toBe(`animal-${piece.id}`);
        expect(rig.root.userData.pieceId).toBe(piece.id);
        expect(rig.motion).toBeInstanceOf(THREE.Group);
        expect(rig.heading).toBeInstanceOf(THREE.Group);
        expect(rig.heading.parent).toBe(rig.motion);
        expect(rig.rank.parent).toBe(rig.root);
        expect(rig.idle).toBeInstanceOf(THREE.Group);
        expect(rig.body.children.length).toBeGreaterThan(0);
        expect(rig.head.children.length).toBeGreaterThan(0);
        expect(rig.legs.length).toBeGreaterThanOrEqual(4);
        for (const leg of rig.legs) expect(leg.getObjectByName('paw-toes')).toBeTruthy();
        expect(rig.root.getObjectByName('eyebrow-left')).toBeTruthy();
        expect(rig.root.getObjectByName('eyebrow-right')).toBeTruthy();
        expect(rig.root.getObjectByName('cheek-left')).toBeTruthy();
        expect(rig.root.getObjectByName('cheek-right')).toBeTruthy();
        expect(rig.root.getObjectByName('base-bottom-rim')).toBeTruthy();
        const face = rig.root.getObjectByName('face') as THREE.Mesh;
        expect(face.geometry.getAttribute('position').count).toBeGreaterThanOrEqual(700);
        expect(rig.eyes).toHaveLength(2);
        expect(rig.ears.length).toBeGreaterThanOrEqual(2);
        expect(rig.base.name).toBe('base');
        expect(rig.rank.name).toBe('rank');
        expect((rig.rank.material as THREE.SpriteMaterial).depthTest).toBe(true);
        let renderables = 0;
        rig.root.traverse((object) => { if (object instanceof THREE.Mesh || object instanceof THREE.Sprite) renderables += 1; });
        expect(renderables).toBeLessThan(75);
        for (const feature of FEATURES[animal]) expect(rig.root.getObjectByName(feature), feature).toBeTruthy();
        expect(context.fillText).toHaveBeenCalledWith(String(DOU_SHOU_QI_ANIMAL_RANK[animal]), expect.any(Number), expect.any(Number));
        expectFinite(rig.root);
      }
    } finally {
      factory.dispose();
    }
  });

  it('几何、材质和纹理按场景缓存，重复创建不扩张，dispose 幂等且每项只释放一次', () => {
    stubCanvas();
    const factory = new AnimalModelFactory();
    const first = factory.create({ id: '0:rat', seat: 0, animal: 'rat' });
    const second = factory.create({ id: '0:cat', seat: 0, animal: 'cat' });
    const counts = [factory.geometryCount, factory.materialCount, factory.textureCount];
    factory.create({ id: '1:rat', seat: 1, animal: 'rat' });
    factory.create({ id: '1:cat', seat: 1, animal: 'cat' });
    expect([factory.geometryCount, factory.materialCount, factory.textureCount]).toEqual(counts);

    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    for (const rig of [first, second]) rig.root.traverse((object) => {
      const mesh = object as THREE.Mesh;
      if (object instanceof THREE.Mesh) geometries.add(object.geometry);
      const entries = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
      for (const material of entries) materials.add(material);
    });
    const geometrySpies = [...geometries].map((geometry) => vi.spyOn(geometry, 'dispose'));
    const materialSpies = [...materials].map((material) => vi.spyOn(material, 'dispose'));
    factory.dispose();
    factory.dispose();
    for (const spy of [...geometrySpies, ...materialSpies]) expect(spy).toHaveBeenCalledTimes(1);
  });
});

describe('斗兽棋立体棋盘 · 无 WebGL 地形合同', () => {
  it('63 格都有厚度与稳定索引，包含 12 河格、6 陷阱、2 兽穴和单一拾取平面', () => {
    const board = new BoardModel(false);
    try {
      const cells: THREE.Object3D[] = [];
      board.group.traverse((object) => {
        if (typeof object.userData.cellIndex === 'number') cells.push(object);
      });
      expect(cells).toHaveLength(DOU_SHOU_QI_CELL_COUNT);
      expect(new Set(cells.map((cell) => cell.userData.cellIndex)).size).toBe(DOU_SHOU_QI_CELL_COUNT);
      expect(cells.filter((cell) => cell.userData.terrainKind === 'river')).toHaveLength(12);
      expect(cells.filter((cell) => cell.userData.terrainKind === 'trap')).toHaveLength(6);
      expect(cells.filter((cell) => cell.userData.terrainKind === 'den')).toHaveLength(2);
      expect(board.pickPlane).toBeInstanceOf(THREE.Mesh);
      expect(board.pickPlane.name).toBe('dou-shou-qi-pick-plane');
      expectFinite(board.group);
    } finally {
      board.dispose();
    }
  });

  it('棋盘资源释放幂等，不依赖 WebGLRenderer', () => {
    const board = new BoardModel(false);
    const dispose = vi.spyOn(board, 'dispose');
    board.dispose();
    board.dispose();
    expect(dispose).toHaveBeenCalledTimes(2);
    expect(board.disposed).toBe(true);
  });
});

function gameState() {
  return douShouQiGame.create({ playerIds: ['red', 'blue'], rounds: 1, now: 1_000, rng: () => 0 });
}

function gameView(state: ReturnType<typeof gameState>) {
  return douShouQiGame.view(state, 'red') as DouShouQiView;
}

function play(state: ReturnType<typeof gameState>, playerId: string, from: number, to: number) {
  douShouQiGame.act(state, {
    playerId, isOwner: playerId === 'red', now: 1_000, rng: () => 0, action: { type: 'move-animal', from, to },
  });
}

describe('斗兽棋 3D 世界 · 双方朝向与独立等级牌', () => {
  it('红蓝头部在两种座位视角下都真实面对面，等级牌不继承身体转向', () => {
    stubCanvas();
    const view = gameView(gameState());
    for (const playerId of ['red', 'blue']) {
      const world = new DouShouQiWorld(view, playerId, false);
      try {
        const red = world.scene.getObjectByName('animal-0:rat') as THREE.Group;
        const blue = world.scene.getObjectByName('animal-1:rat') as THREE.Group;
        const redHeading = red.getObjectByName('heading')!;
        const blueHeading = blue.getObjectByName('heading')!;
        const expectedRed = world.ownSeat === 0 ? Math.PI : 0;
        const expectedBlue = world.ownSeat === 0 ? 0 : Math.PI;
        expect(redHeading.rotation.y).toBeCloseTo(expectedRed);
        expect(blueHeading.rotation.y).toBeCloseTo(expectedBlue);
        expect(redHeading.rotation.y).not.toBeCloseTo(blueHeading.rotation.y);
        expect(red.rotation.y).toBe(0);
        expect(blue.rotation.y).toBe(0);
        const rank = red.getObjectByName('rank') as THREE.Sprite;
        expect(rank.parent).toBe(red);
        expect(rank.parent).not.toBe(redHeading);
        expect((rank.material as THREE.SpriteMaterial).depthTest).toBe(true);
        world.update(10, 1 / 30, false);
        expectFinite(world.scene);
      } finally {
        world.dispose();
      }
    }
  });
});

describe('斗兽棋 3D 世界 · 演员对账与相机拾取', () => {
  it('挂载不重播，连续移动后动画结束精确吸附权威格子', () => {
    stubCanvas();
    const state = gameState();
    const world = new DouShouQiWorld(gameView(state), 'red', false);
    try {
      world.resize(1200, 900);
      expect(world.actorCount).toBe(16);
      expect(world.activeAnimation).toBeNull();
      play(state, 'red', 48, 47);
      world.setState(gameView(state));
      expect(world.activeAnimation?.movingPiece.id).toBe('0:rat');
      const active = world.activeAnimation!;
      world.update(active.startedAtMs / 1_000 + 0.3, 1 / 30, false);
      expect(world.activeAnimation).not.toBeNull();
      world.update(active.startedAtMs / 1_000 + 1, 1 / 30, false);
      expect(world.activeAnimation).toBeNull();
      expect(world.actorCount).toBe(16);
      expect(world.pieceCount).toBe(16);
      expectFinite(world.scene);
    } finally {
      world.dispose();
    }
  });

  it('被吃演员只在捕获表演期间暂存，结束后移除；重开恢复 16 枚', () => {
    stubCanvas();
    const state = gameState();
    state.board = new Array(63).fill(null);
    state.board[21] = { id: '0:lion', seat: 0, animal: 'lion' };
    state.board[24] = { id: '1:tiger', seat: 1, animal: 'tiger' };
    state.board[6] = { id: '1:elephant', seat: 1, animal: 'elephant' };
    const world = new DouShouQiWorld(gameView(state), 'red', false);
    try {
      play(state, 'red', 21, 24);
      world.setState(gameView(state));
      expect(world.actorCount).toBe(3);
      expect(world.activeAnimation?.capturedPiece?.id).toBe('1:tiger');
      const started = world.activeAnimation!.startedAtMs;
      world.update(started / 1_000 + 2, 1 / 30, false);
      expect(world.actorCount).toBe(2);
      expect(world.pieceCount).toBe(2);
      expect(world.activeAnimation).toBeNull();
    } finally {
      world.dispose();
    }

    const replayState = gameState();
    replayState.board = new Array(63).fill(null);
    replayState.board[10] = { id: '0:rat', seat: 0, animal: 'rat' };
    replayState.board[0] = { id: '1:lion', seat: 1, animal: 'lion' };
    const replayWorld = new DouShouQiWorld(gameView(replayState), 'red', false);
    try {
      play(replayState, 'red', 10, 3);
      replayWorld.setState(gameView(replayState));
      douShouQiGame.act(replayState, { playerId: 'red', isOwner: true, now: 2_000, rng: () => 0, action: { type: 'play-again' } });
      replayWorld.setState(gameView(replayState));
      expect(replayWorld.actorCount).toBe(16);
      expect(replayWorld.activeAnimation).toBeNull();
    } finally {
      replayWorld.dispose();
    }
  });

  it('跨步快照不补放历史，重开时复用 ID 也会重新对齐初始布阵', () => {
    stubCanvas();
    const state = gameState();
    const world = new DouShouQiWorld(gameView(state), 'red', false);
    try {
      play(state, 'red', 48, 47);
      play(state, 'blue', 20, 19);
      world.setState(gameView(state));
      expect(world.activeAnimation).toBeNull();
      expect(world.pieceCount).toBe(16);
      expect(world.actorCount).toBe(16);
    } finally {
      world.dispose();
    }
  });

  it('双方全部 63 格投影→拾取往返，旋转缩放后仍命中规范索引', () => {
    stubCanvas();
    const view = gameView(gameState());
    for (const playerId of ['red', 'blue']) {
      const world = new DouShouQiWorld(view, playerId, false);
      try {
        world.resize(1200, 900);
        world.scene.updateMatrixWorld(true);
        const rect = { left: 10, top: 20, width: 1200, height: 900, right: 1210, bottom: 920, x: 10, y: 20, toJSON: () => ({}) } as DOMRect;
        for (let index = 0; index < 63; index += 1) {
          const point = world.projectCell(index, rect);
          expect(world.pickCell(point.x, point.y, rect), `${playerId} 格子 ${index}`).toBe(index);
        }
        const homeYaw = world.cameraPose.yaw;
        world.orbit(0.55, 0.08);
        world.zoom(-0.8);
        world.update(10, 1, false);
        world.scene.updateMatrixWorld(true);
        for (const index of [0, 3, 21, 31, 48, 59, 62]) {
          const point = world.projectCell(index, rect);
          expect(world.pickCell(point.x, point.y, rect)).toBe(index);
        }
        expect(world.cameraPose.yaw).not.toBeCloseTo(homeYaw);
        world.resetCamera(true);
        expect(world.cameraPose.pitch).toBe(0.92);
      } finally {
        world.dispose();
      }
    }
  });
});

describe('斗兽棋 3D 世界 · 八兽专属攻击联动', () => {
  it.each(ANIMALS)('%s 的攻击通道驱动真实模型，结束后所有部件归位', (animal) => {
    stubCanvas();
    const state = gameState();
    state.board = new Array(63).fill(null);
    state.board[17] = { id: `0:${animal}`, seat: 0, animal };
    state.board[18] = { id: `1:${animal === 'rat' ? 'elephant' : 'cat'}`, seat: 1, animal: animal === 'rat' ? 'elephant' : 'cat' };
    state.board[0] = { id: '1:lion', seat: 1, animal: 'lion' };
    const world = new DouShouQiWorld(gameView(state), 'red', false);
    try {
      play(state, 'red', 17, 18);
      world.setState(gameView(state));
      const active = world.activeAnimation!;
      expect(active.movingPiece.animal).toBe(animal);
      world.update(active.startedAtMs / 1_000 + 0.33, 1 / 30, false);
      expect(world.activeAnimation).not.toBeNull();
      expectFinite(world.scene);
      world.update(active.startedAtMs / 1_000 + 2, 1 / 30, true);
      expect(world.activeAnimation).toBeNull();
      expect(world.actorCount).toBe(2);
      const actor = world.scene.getObjectByName(`animal-0:${animal}`) as THREE.Group;
      const heading = actor.getObjectByName('heading')!;
      expect(heading.rotation.y).toBeCloseTo(Math.PI);
      expect(actor.getObjectByName('motion')!.rotation.x).toBe(0);
      expect(actor.getObjectByName('motion')!.rotation.y).toBe(0);
      expect(actor.getObjectByName('motion')!.rotation.z).toBe(0);
      expect(actor.getObjectByName('head')!.rotation.x).toBe(0);
      expect(actor.getObjectByName('tail')!.rotation.y).toBe(0);
      for (let index = 0; index < 4; index += 1) expect(actor.getObjectByName(`leg-${index}`)!.rotation.x).toBe(0);
      expectFinite(world.scene);
    } finally {
      world.dispose();
    }
  });
});
