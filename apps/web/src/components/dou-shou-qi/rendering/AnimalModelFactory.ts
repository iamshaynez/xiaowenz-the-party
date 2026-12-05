import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DOU_SHOU_QI_ANIMAL_RANK } from '@party/games';
import type { DouShouQiAnimal, DouShouQiPiece } from '@party/games';

export interface AnimalRig {
  root: THREE.Group;
  motion: THREE.Group;
  heading: THREE.Group;
  idle: THREE.Group;
  body: THREE.Group;
  head: THREE.Group;
  ears: THREE.Object3D[];
  eyes: THREE.Object3D[];
  legs: THREE.Object3D[];
  tail: THREE.Object3D | null;
  base: THREE.Mesh;
  rank: THREE.Sprite;
}

const TEAM = ['#e77967', '#4b9fab'] as const;
const TEAM_DARK = ['#9f493f', '#286673'] as const;
const CLAY = '#fff0d5';
const INK = '#403a36';
const UP = new THREE.Vector3(0, 1, 0);

export class AnimalModelFactory {
  private readonly geometries = new Map<string, THREE.BufferGeometry>();
  private readonly materials = new Map<string, THREE.Material>();
  private readonly textures = new Map<string, THREE.Texture>();
  private isDisposed = false;

  constructor() {
    // 双方底座在构造时预热，切换阵营不会意外扩张资源池。
    this.material(`team-${0}`, TEAM[0]);
    this.material(`team-${1}`, TEAM[1]);
    this.material(`team-dark-${0}`, TEAM_DARK[0]);
    this.material(`team-dark-${1}`, TEAM_DARK[1]);
  }

  get geometryCount() { return this.geometries.size; }
  get materialCount() { return this.materials.size; }
  get textureCount() { return this.textures.size; }

  private geometry(key: string, create: () => THREE.BufferGeometry) {
    const cached = this.geometries.get(key);
    if (cached) return cached;
    const geometry = create();
    geometry.userData.shared = true;
    this.geometries.set(key, geometry);
    return geometry;
  }

  private material(key: string, color: string, roughness = 0.8) {
    const cacheKey = `${key}:${roughness}`;
    const cached = this.materials.get(cacheKey);
    if (cached) return cached as THREE.MeshLambertMaterial;
    const material = new THREE.MeshLambertMaterial({ color });
    material.name = key;
    material.userData.shared = true;
    this.materials.set(cacheKey, material);
    return material;
  }

  private mesh(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, position = [0, 0, 0], scale = [1, 1, 1]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(position[0]!, position[1]!, position[2]!);
    mesh.scale.set(scale[0]!, scale[1]!, scale[2]!);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  private sphere(name: string, material: THREE.Material, position: number[], scale: number[]) {
    return this.mesh(name, this.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14)), material, position, scale);
  }

  private detailedSphere(name: string, material: THREE.Material, position: number[], scale: number[]) {
    return this.mesh(name, this.geometry('sphere-detailed', () => new THREE.SphereGeometry(1, 32, 22)), material, position, scale);
  }

  private box(name: string, material: THREE.Material, position: number[], scale: number[]) {
    return this.mesh(name, this.geometry('box', () => new THREE.BoxGeometry(1, 1, 1)), material, position, scale);
  }

  private cone(name: string, material: THREE.Material, position: number[], scale: number[]) {
    return this.mesh(name, this.geometry('cone', () => new THREE.ConeGeometry(1, 1, 18)), material, position, scale);
  }

  private rod(name: string, start: THREE.Vector3, end: THREE.Vector3, radius: number, material: THREE.Material) {
    const direction = end.clone().sub(start);
    const length = direction.length();
    const mesh = this.mesh(
      name,
      this.geometry('rod', () => new THREE.CylinderGeometry(1, 1, 1, 10)),
      material,
      start.clone().add(end).multiplyScalar(0.5).toArray(),
      [radius, length, radius],
    );
    mesh.quaternion.setFromUnitVectors(UP, direction.normalize());
    return mesh;
  }

  private tube(name: string, key: string, points: THREE.Vector3[], radius: number, material: THREE.Material) {
    const geometry = this.geometry(`tube:${key}`, () => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 16, radius, 8, false));
    return this.mesh(name, geometry, material);
  }

  private merged(
    key: string,
    name: string,
    material: THREE.Material,
    parts: ReadonlyArray<{ geometry: THREE.BufferGeometry; position?: number[]; scale?: number[]; rotation?: THREE.Euler }>,
  ) {
    const sources = parts.map((part) => {
      const geometry = part.geometry.clone();
      const matrix = new THREE.Matrix4().compose(
        new THREE.Vector3(...(part.position ?? [0, 0, 0]) as [number, number, number]),
        new THREE.Quaternion().setFromEuler(part.rotation ?? new THREE.Euler()),
        new THREE.Vector3(...(part.scale ?? [1, 1, 1]) as [number, number, number]),
      );
      geometry.applyMatrix4(matrix);
      return geometry;
    });
    const merged = mergeGeometries(sources, false);
    for (const source of sources) source.dispose();
    if (!merged) throw new Error(`无法合并几何：${key}`);
    const mesh = this.mesh(name, this.geometry(`merged:${key}`, () => merged), material);
    mesh.castShadow = false;
    return mesh;
  }

  private rankTexture(rank: number) {
    const key = String(rank);
    const cached = this.textures.get(key);
    if (cached) return cached;
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 96;
    const context = canvas.getContext('2d');
    if (context) {
      context.clearRect(0, 0, 128, 96);
      context.font = '900 64px sans-serif';
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.strokeStyle = 'rgba(60,43,35,0.72)';
      context.lineWidth = 8;
      context.strokeText(key, 64, 50);
      context.fillStyle = '#fff8e9';
      context.fillText(key, 64, 50);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    this.textures.set(key, texture);
    return texture;
  }

  private rankMaterial(rank: number) {
    const key = `rank:${rank}`;
    const cached = this.materials.get(key);
    if (cached) return cached as THREE.SpriteMaterial;
    const material = new THREE.SpriteMaterial({ map: this.rankTexture(rank), transparent: true, depthWrite: false, depthTest: true });
    material.userData.shared = true;
    this.materials.set(key, material);
    return material;
  }

  private addEyes(head: THREE.Group, color = INK) {
    const eyes: THREE.Object3D[] = [];
    const white = this.material('eye-white', '#fffdf7', 0.42);
    const pupil = this.material('pupil', color, 0.25);
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      eye.name = side < 0 ? 'eye-left' : 'eye-right';
      eye.position.set(side * 0.105, 0.025, 0.232);
      eye.add(this.sphere('eye-white', white, [0, 0, 0], [0.062, 0.07, 0.035]));
      eye.add(this.sphere('pupil', pupil, [0, -0.003, 0.034], [0.03, 0.038, 0.018]));
      eye.add(this.sphere('eye-glint', white, [side * 0.008, 0.014, 0.051], [0.009, 0.012, 0.006]));
      head.add(eye);
      eyes.push(eye);
    }
    return eyes;
  }

  private addMuzzle(head: THREE.Group, noseColor = INK) {
    const cream = this.material('muzzle', CLAY);
    head.add(this.sphere('muzzle-left', cream, [-0.055, -0.095, 0.225], [0.09, 0.065, 0.055]));
    head.add(this.sphere('muzzle-right', cream, [0.055, -0.095, 0.225], [0.09, 0.065, 0.055]));
    head.add(this.sphere('nose', this.material('nose', noseColor, 0.5), [0, -0.055, 0.284], [0.047, 0.032, 0.026]));
    head.add(this.tube('smile', 'smile', [
      new THREE.Vector3(-0.07, -0.12, 0.27), new THREE.Vector3(0, -0.15, 0.285), new THREE.Vector3(0.07, -0.12, 0.27),
    ], 0.008, this.material('mouth', INK, 0.65)));
  }

  private addFacialDetails(head: THREE.Group) {
    const brow = this.material('brow', '#5b463b', 0.65);
    for (const side of [-1, 1]) {
      head.add(this.rod(side < 0 ? 'eyebrow-left' : 'eyebrow-right',
        new THREE.Vector3(side * 0.055, 0.105, 0.245),
        new THREE.Vector3(side * 0.155, 0.12, 0.215), 0.011, brow));
      const cheek = this.sphere(side < 0 ? 'cheek-left' : 'cheek-right', this.material('blush', '#efa7a0'), [side * 0.175, -0.09, 0.21], [0.045, 0.027, 0.012]);
      cheek.castShadow = false;
      head.add(cheek);
    }
  }

  private addPointedEars(head: THREE.Group, material: THREE.Material, innerColor = '#eeb6aa') {
    const ears: THREE.Object3D[] = [];
    const inner = this.material(`inner-${innerColor}`, innerColor);
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.name = side < 0 ? 'ear-left' : 'ear-right';
      ear.position.set(side * 0.16, 0.22, -0.015);
      ear.rotation.z = side * -0.12;
      ear.add(this.cone('ear-outer', material, [0, 0, 0], [0.105, 0.23, 0.09]));
      ear.add(this.cone('ear-inner', inner, [0, 0.01, 0.065], [0.055, 0.13, 0.025]));
      head.add(ear);
      ears.push(ear);
    }
    return ears;
  }

  private addRoundEars(head: THREE.Group, material: THREE.Material, innerColor = '#eeb6aa', large = false) {
    const ears: THREE.Object3D[] = [];
    const inner = this.material(`inner-${innerColor}`, innerColor);
    for (const side of [-1, 1]) {
      const ear = new THREE.Group();
      ear.name = side < 0 ? 'ear-left' : 'ear-right';
      ear.position.set(side * (large ? 0.27 : 0.18), large ? 0.02 : 0.19, -0.01);
      const size = large ? [0.2, 0.28, 0.065] : [0.1, 0.11, 0.055];
      ear.add(this.sphere('ear-outer', material, [0, 0, 0], size));
      ear.add(this.sphere('ear-inner', inner, [0, 0, 0.055], size.map((value, index) => index === 2 ? value : value * 0.63)));
      head.add(ear);
      ears.push(ear);
    }
    return ears;
  }

  private addTail(idle: THREE.Group, animal: DouShouQiAnimal, material: THREE.Material, bushy = false) {
    const points = [
      new THREE.Vector3(0, 0.48, -0.22),
      new THREE.Vector3(0.22, 0.5, -0.38),
      new THREE.Vector3(0.3, 0.7, -0.34),
      new THREE.Vector3(0.2, 0.78, -0.2),
    ];
    const tail = this.tube('tail', `tail-${animal}-${bushy}`, points, bushy ? 0.075 : 0.04, material);
    idle.add(tail);
    return tail;
  }

  create(piece: DouShouQiPiece): AnimalRig {
    if (this.isDisposed) throw new Error('动物模型工厂已经释放');
    const root = new THREE.Group();
    root.name = `animal-${piece.id}`;
    root.userData.pieceId = piece.id;
    root.userData.animal = piece.animal;
    root.userData.seat = piece.seat;
    const motion = new THREE.Group();
    motion.name = 'motion';
    const heading = new THREE.Group();
    heading.name = 'heading';
    const idle = new THREE.Group();
    idle.name = 'idle';
    root.add(motion);
    motion.add(heading);
    heading.add(idle);

    const base = this.mesh(
      'base',
      this.geometry('base', () => new THREE.CylinderGeometry(1, 1, 1, 32)),
      this.material(`team-${piece.seat}`, TEAM[piece.seat]),
      [0, 0.1, 0], [0.43, 0.18, 0.43],
    );
    motion.add(base);
    const rim = this.mesh(
      'base-rim',
      this.geometry('base-rim', () => new THREE.TorusGeometry(0.36, 0.035, 8, 32)),
      this.material(`team-dark-${piece.seat}`, TEAM_DARK[piece.seat]),
      [0, 0.2, 0],
    );
    rim.rotation.x = Math.PI / 2;
    motion.add(rim);
    const bottomRim = this.mesh(
      'base-bottom-rim',
      this.geometry('base-rim', () => new THREE.TorusGeometry(0.36, 0.035, 8, 32)),
      this.material(`team-dark-${piece.seat}`, TEAM_DARK[piece.seat]),
      [0, 0.035, 0],
    );
    bottomRim.rotation.x = Math.PI / 2;
    motion.add(bottomRim);
    const rank = new THREE.Sprite(this.rankMaterial(DOU_SHOU_QI_ANIMAL_RANK[piece.animal]));
    rank.name = 'rank';
    rank.position.set(0, 0.16, 0.58);
    rank.scale.set(0.34, 0.25, 1);
    rank.renderOrder = 5;
    root.add(rank);

    const palette: Record<DouShouQiAnimal, string> = {
      elephant: '#91b8cf', lion: '#d99a50', tiger: '#e99a50', leopard: '#e5b75d',
      wolf: '#87979a', dog: '#d6a876', cat: '#e8ad6d', rat: '#aaa0bc',
    };
    const clay = this.material(`animal-${piece.animal}`, palette[piece.animal]);
    const proportions: Record<DouShouQiAnimal, { body: number[]; headY: number; headScale: number; legY: number; legScale: number }> = {
      elephant: { body: [1.18, 1.12, 1.15], headY: 1.02, headScale: 1.08, legY: 0.31, legScale: 1.15 },
      lion: { body: [1.08, 1.02, 1.06], headY: 0.99, headScale: 1.02, legY: 0.3, legScale: 1 },
      tiger: { body: [1.1, 1, 1.04], headY: 0.99, headScale: 1, legY: 0.3, legScale: 1 },
      leopard: { body: [1.12, 0.9, 1.08], headY: 0.92, headScale: 0.94, legY: 0.27, legScale: 0.9 },
      wolf: { body: [0.9, 1.04, 0.94], headY: 0.99, headScale: 0.96, legY: 0.31, legScale: 1.05 },
      dog: { body: [1, 1, 1], headY: 0.98, headScale: 1, legY: 0.3, legScale: 1 },
      cat: { body: [0.9, 0.9, 0.9], headY: 0.9, headScale: 0.9, legY: 0.27, legScale: 0.85 },
      rat: { body: [0.72, 0.75, 0.74], headY: 0.78, headScale: 0.78, legY: 0.23, legScale: 0.65 },
    };
    const proportion = proportions[piece.animal];
    const body = new THREE.Group();
    body.name = 'body';
    body.position.set(0, 0.53, 0);
    body.scale.set(proportion.body[0]!, proportion.body[1]!, proportion.body[2]!);
    body.add(this.detailedSphere('torso', clay, [0, 0, -0.025], [0.29, 0.34, 0.25]));
    body.add(this.sphere('belly', this.material('belly', CLAY), [0, -0.02, 0.19], [0.18, 0.23, 0.06]));
    idle.add(body);

    const legs: THREE.Object3D[] = [];
    for (const [index, [x, z]] of [[-0.18, 0.12], [0.18, 0.12], [-0.18, -0.13], [0.18, -0.13]].entries()) {
      const leg = new THREE.Group();
      leg.name = `leg-${index}`;
      leg.position.set(x!, proportion.legY, z!);
      leg.scale.y = proportion.legScale;
      const sphere = this.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14));
      leg.add(this.merged('paw', 'paw-toes', clay, [
        { geometry: sphere, position: [0, 0, 0], scale: [0.09, 0.17, 0.09] },
        { geometry: sphere, position: [0, -0.12, 0.045], scale: [0.115, 0.065, 0.14] },
        ...[-0.05, 0, 0.05].map((toe) => ({ geometry: sphere, position: [toe, -0.15, 0.15], scale: [0.024, 0.025, 0.035] })),
      ]));
      if (piece.animal === 'rat' && index < 2) {
        leg.add(this.sphere(index === 0 ? 'foot-left' : 'foot-right', this.material('rat-feet', '#e6a8b5'), [0, -0.13, 0.12], [0.075, 0.035, 0.07]));
      }
      idle.add(leg);
      legs.push(leg);
    }

    const head = new THREE.Group();
    head.name = 'head';
    head.position.set(0, proportion.headY, 0.035);
    head.scale.setScalar(proportion.headScale);
    idle.add(head);
    let ears: THREE.Object3D[] = [];
    let eyes: THREE.Object3D[] = [];
    let tail: THREE.Object3D | null = null;

    if (piece.animal === 'lion') {
      const maneMaterial = this.material('lion-mane', '#a96139');
      const sphere = this.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14));
      head.add(this.merged('lion-mane', 'mane', maneMaterial, Array.from({ length: 18 }, (_, index) => {
        const angle = index / 18 * Math.PI * 2;
        return { geometry: sphere, position: [Math.cos(angle) * 0.29, Math.sin(angle) * 0.29, -0.035], scale: [0.125, 0.125, 0.1] };
      })));
      head.add(this.merged('lion-mane-inner', 'mane-inner-0', this.material('lion-mane-light', '#c47b45'), Array.from({ length: 12 }, (_, index) => {
        const angle = index / 12 * Math.PI * 2 + 0.13;
        return { geometry: sphere, position: [Math.cos(angle) * 0.235, Math.sin(angle) * 0.235, 0.015], scale: [0.09, 0.09, 0.065] };
      })));
      body.add(this.cone('chest-tuft', maneMaterial, [0, 0.08, 0.23], [0.09, 0.2, 0.07]));
    }
    head.add(this.detailedSphere('face', clay, [0, 0, 0], [0.26, 0.25, 0.24]));
    this.addFacialDetails(head);

    switch (piece.animal) {
      case 'elephant': {
        ears = this.addRoundEars(head, clay, '#b9d1da', true);
        eyes = this.addEyes(head);
        const trunk = this.tube('trunk', 'elephant-trunk', [
          new THREE.Vector3(0, -0.04, 0.21), new THREE.Vector3(0, -0.22, 0.31),
          new THREE.Vector3(0.03, -0.4, 0.29), new THREE.Vector3(0.13, -0.39, 0.36),
        ], 0.062, clay);
        head.add(trunk);
        const ridge = this.material('elephant-ridge', '#759cad');
        for (let index = 0; index < 3; index += 1) {
          head.add(this.rod(`trunk-ridge-${index}`, new THREE.Vector3(-0.045, -0.12 - index * 0.075, 0.29), new THREE.Vector3(0.045, -0.12 - index * 0.075, 0.29), 0.009, ridge));
        }
        const ivory = this.material('ivory', '#fff4d9');
        for (const side of [-1, 1]) {
          const tusk = this.cone(side < 0 ? 'tusk-left' : 'tusk-right', ivory, [side * 0.11, -0.17, 0.28], [0.035, 0.17, 0.035]);
          tusk.rotation.x = -0.35;
          head.add(tusk);
        }
        tail = this.addTail(idle, piece.animal, clay);
        break;
      }
      case 'rat': {
        ears = this.addRoundEars(head, clay, '#efb6c8', true);
        ears[0]!.position.set(-0.2, 0.2, -0.02);
        ears[1]!.position.set(0.2, 0.2, -0.02);
        ears.forEach((ear) => ear.scale.setScalar(0.7));
        eyes = this.addEyes(head);
        const snout = this.cone('snout', clay, [0, -0.07, 0.32], [0.1, 0.18, 0.1]);
        snout.rotation.x = Math.PI / 2;
        head.add(snout);
        head.add(this.sphere('nose', this.material('rat-nose', '#d88fa0'), [0, -0.07, 0.46], [0.04, 0.032, 0.028]));
        head.add(this.box('tooth', this.material('tooth', '#fff'), [0, -0.17, 0.35], [0.06, 0.075, 0.025]));
        const ratWhiskers = new THREE.Group();
        ratWhiskers.name = 'whiskers';
        const ratWhiskerMaterial = this.material('rat-whisker', INK);
        for (const side of [-1, 1]) for (const y of [-0.06, -0.1]) {
          ratWhiskers.add(this.rod('rat-whisker', new THREE.Vector3(side * 0.05, y, 0.4), new THREE.Vector3(side * 0.25, y + 0.025, 0.34), 0.006, ratWhiskerMaterial));
        }
        head.add(ratWhiskers);
        tail = this.addTail(idle, piece.animal, this.material('rat-tail', '#d99aab'));
        break;
      }
      case 'dog': {
        ears = this.addRoundEars(head, this.material('dog-ear', '#95634b'), '#b98269', true);
        ears.forEach((ear, index) => { ear.scale.set(0.65, 0.9, 0.8); ear.rotation.z = index === 0 ? -0.25 : 0.25; });
        eyes = this.addEyes(head);
        this.addMuzzle(head);
        head.add(this.sphere('eye-patch', this.material('dog-ear', '#95634b'), [-0.105, 0.025, 0.215], [0.09, 0.095, 0.025]));
        head.add(this.sphere('tongue', this.material('tongue', '#ed9696'), [0, -0.17, 0.285], [0.05, 0.075, 0.025]));
        tail = this.addTail(idle, piece.animal, clay);
        break;
      }
      case 'wolf': {
        ears = this.addPointedEars(head, clay, '#b9a4aa');
        eyes = this.addEyes(head, '#4b3426');
        head.add(this.sphere('snout', this.material('wolf-snout', '#c7cfca'), [0, -0.08, 0.28], [0.13, 0.09, 0.17]));
        head.add(this.sphere('nose', this.material('nose', INK), [0, -0.06, 0.42], [0.055, 0.04, 0.035]));
        for (const side of [-1, 1]) {
          const fur = this.cone(side < 0 ? 'cheek-fur-left' : 'cheek-fur-right', clay, [side * 0.235, -0.1, 0.12], [0.065, 0.16, 0.055]);
          fur.rotation.z = side * -0.5;
          head.add(fur);
        }
        tail = this.addTail(idle, piece.animal, clay, true);
        break;
      }
      case 'leopard': {
        ears = this.addRoundEars(head, clay);
        eyes = this.addEyes(head);
        this.addMuzzle(head);
        const spots = this.material('leopard-spots', '#95653a');
        const sphere = this.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14));
        const positions = [[-0.13, 0.14, 0.2], [0.03, 0.18, 0.21], [0.15, 0.09, 0.2], [-0.18, -0.02, 0.19], [0.18, -0.06, 0.18], [-0.1, 0.05, -0.22]];
        head.add(this.merged('leopard-spots', 'spot-0', spots, positions.map((position) => ({ geometry: sphere, position, scale: [0.025, 0.025, 0.012] }))));
        head.add(this.merged('leopard-rosettes', 'rosette-0', spots, positions.slice(0, 4).map((position) => ({
          geometry: this.geometry('rosette', () => new THREE.TorusGeometry(0.032, 0.007, 6, 18)),
          position: [position[0]!, position[1]!, position[2]! + 0.012], scale: [1, 1, 1],
        }))));
        body.add(this.merged('leopard-body-spots', 'body-spot-0', spots, Array.from({ length: 10 }, (_, index) => ({
          geometry: sphere,
          position: [index % 2 ? 0.19 : -0.19, 0.2 - index * 0.045, index % 3 === 0 ? 0.13 : 0.06],
          scale: [0.024, 0.024, 0.014],
        }))));
        tail = this.addTail(idle, piece.animal, clay);
        break;
      }
      case 'tiger': {
        ears = this.addRoundEars(head, clay);
        eyes = this.addEyes(head);
        this.addMuzzle(head);
        const stripe = this.material('tiger-stripe', '#694531');
        const stripes = new THREE.Group();
        stripes.name = 'stripe-forehead';
        for (const x of [-0.08, 0, 0.08]) stripes.add(this.rod('stripe', new THREE.Vector3(x, 0.2, 0.18), new THREE.Vector3(x * 0.75, 0.11, 0.23), 0.018, stripe));
        head.add(stripes);
        for (const side of [-1, 1]) head.add(this.rod('cheek-stripe', new THREE.Vector3(side * 0.23, 0, 0.12), new THREE.Vector3(side * 0.16, -0.02, 0.2), 0.018, stripe));
        const stripeSphere = this.geometry('sphere', () => new THREE.SphereGeometry(1, 20, 14));
        body.add(this.merged('tiger-body-stripes', 'body-stripe-0', stripe, Array.from({ length: 7 }, (_, index) => ({
          geometry: stripeSphere,
          position: [index % 2 ? 0.25 : -0.25, 0.22 - index * 0.07, -0.02],
          scale: [0.035, 0.018, 0.16],
        }))));
        tail = this.addTail(idle, piece.animal, clay);
        tail.add(this.merged('tiger-tail-rings', 'tail-ring-0', stripe, [0, 1, 2].map((index) => ({
          geometry: this.geometry('tail-ring', () => new THREE.TorusGeometry(0.045, 0.012, 6, 16)),
          position: [0.12 + index * 0.07, 0.49 + index * 0.07, -0.3 - index * 0.025],
          rotation: new THREE.Euler(Math.PI / 2, 0, 0), scale: [1, 1, 1],
        }))));
        break;
      }
      case 'cat': {
        ears = this.addPointedEars(head, clay);
        eyes = this.addEyes(head);
        this.addMuzzle(head, '#b97876');
        const forehead = new THREE.Group();
        forehead.name = 'forehead-mark';
        const foreheadMaterial = this.material('cat-forehead', '#ad7348');
        for (const x of [-0.055, 0, 0.055]) forehead.add(this.rod('cat-mark', new THREE.Vector3(x, 0.19, 0.19), new THREE.Vector3(x * 0.7, 0.12, 0.23), 0.012, foreheadMaterial));
        head.add(forehead);
        const whiskers = new THREE.Group();
        whiskers.name = 'whiskers';
        const whiskerMaterial = this.material('whisker', INK);
        for (const side of [-1, 1]) for (const y of [-0.08, -0.12]) {
          whiskers.add(this.rod('whisker', new THREE.Vector3(side * 0.07, y, 0.28), new THREE.Vector3(side * 0.31, y + (y === -0.08 ? 0.025 : -0.015), 0.25), 0.008, whiskerMaterial));
        }
        head.add(whiskers);
        tail = this.addTail(idle, piece.animal, clay);
        break;
      }
      case 'lion': {
        ears = this.addRoundEars(head, clay, '#c78361');
        eyes = this.addEyes(head);
        this.addMuzzle(head, '#6c4637');
        tail = this.addTail(idle, piece.animal, this.material('lion-mane', '#a96139'));
        break;
      }
    }
    return { root, motion, heading, idle, body, head, ears, eyes, legs, tail, base, rank };
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    for (const geometry of this.geometries.values()) geometry.dispose();
    for (const material of this.materials.values()) material.dispose();
    for (const texture of this.textures.values()) texture.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.textures.clear();
  }
}
