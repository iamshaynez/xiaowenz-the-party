import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DOU_SHOU_QI_CELL_COUNT } from '@party/protocol';
import { douShouQiTerrain } from '@party/games';
import type { DouShouQiSeat } from '@party/games';
import {
  DOU_SHOU_QI_WORLD_CELL_SIZE,
  DOU_SHOU_QI_WORLD_DEPTH,
  DOU_SHOU_QI_WORLD_WIDTH,
  cellToWorld,
} from '../boardGeometry';

export class BoardModel {
  readonly group = new THREE.Group();
  readonly pickPlane: THREE.Mesh;
  readonly cellMeshes = new Map<number, THREE.Mesh>();
  readonly waterWaves: THREE.Object3D[] = [];
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private isDisposed = false;

  constructor(shadows: boolean, ownSeat: DouShouQiSeat = 0) {
    this.group.name = 'dou-shou-qi-board';
    const base = this.mesh(
      'board-foundation',
      this.geometry(new RoundedBoxGeometry(DOU_SHOU_QI_WORLD_WIDTH + 0.5, 0.46, DOU_SHOU_QI_WORLD_DEPTH + 0.5, 4, 0.16)),
      this.material('#79573b', 0.76),
      [0, -0.27, 0],
    );
    base.castShadow = shadows;
    base.receiveShadow = true;
    this.group.add(base);
    const top = this.mesh(
      'board-top',
      this.geometry(new RoundedBoxGeometry(DOU_SHOU_QI_WORLD_WIDTH + 0.18, 0.16, DOU_SHOU_QI_WORLD_DEPTH + 0.18, 3, 0.1)),
      this.material('#b8cc91', 0.88),
      [0, -0.03, 0],
    );
    top.receiveShadow = true;
    this.group.add(top);

    const cellGeometry = this.geometry(new RoundedBoxGeometry(DOU_SHOU_QI_WORLD_CELL_SIZE * 0.95, 0.1, DOU_SHOU_QI_WORLD_CELL_SIZE * 0.95, 2, 0.07));
    const riverGeometry = this.geometry(new RoundedBoxGeometry(DOU_SHOU_QI_WORLD_CELL_SIZE * 0.985, 0.055, DOU_SHOU_QI_WORLD_CELL_SIZE * 0.985, 2, 0.035));
    const landA = this.material('#f1e3b9', 0.86);
    const landB = this.material('#e9d6a8', 0.86);
    const river = this.material('#75c7c5', 0.28, { transparent: true, opacity: 0.9 });
    const trap = this.material('#edc3a5', 0.82);
    const den = this.material('#dfbb70', 0.82);
    const waveMaterial = this.basicMaterial('#e9ffff', { transparent: true, opacity: 0.72 });
    const waveGeometry = this.geometry(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.3, 0, 0), new THREE.Vector3(-0.16, 0, 0.04),
      new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.16, 0, -0.04), new THREE.Vector3(0.3, 0, 0),
    ]), 16, 0.012, 6, false));

    for (let index = 0; index < DOU_SHOU_QI_CELL_COUNT; index += 1) {
      const terrain = douShouQiTerrain(index);
      const position = cellToWorld(index, ownSeat);
      const point = { x: index % 7, y: Math.floor(index / 7) };
      const material = terrain.kind === 'river' ? river
        : terrain.kind === 'trap' ? trap
          : terrain.kind === 'den' ? den
            : (point.x + point.y) % 2 === 0 ? landA : landB;
      const cell = this.mesh(`cell-${index}`, terrain.kind === 'river' ? riverGeometry : cellGeometry, material, [position.x, terrain.kind === 'river' ? 0.055 : 0.08, position.z]);
      cell.userData.cellIndex = index;
      cell.userData.terrainKind = terrain.kind;
      cell.receiveShadow = true;
      cell.castShadow = shadows && terrain.kind !== 'river';
      this.group.add(cell);
      this.cellMeshes.set(index, cell);

      if (terrain.kind === 'river') {
        for (const [waveIndex, z] of [-0.23, 0.22].entries()) {
          const wave = this.mesh(`wave-${index}-${waveIndex}`, waveGeometry, waveMaterial, [position.x, 0.105, position.z + z]);
          wave.userData.phase = index * 0.47 + waveIndex;
          this.group.add(wave);
          this.waterWaves.push(wave);
        }
      } else if (terrain.kind === 'trap' && terrain.seat !== null) {
        this.addPaw(position.x, position.z, terrain.seat);
      } else if (terrain.kind === 'den' && terrain.seat !== null) {
        this.addDen(position.x, position.z, terrain.seat, shadows);
      }
    }

    this.addDecorations(shadows);
    this.pickPlane = this.mesh(
      'dou-shou-qi-pick-plane',
      this.geometry(new THREE.PlaneGeometry(DOU_SHOU_QI_WORLD_WIDTH, DOU_SHOU_QI_WORLD_DEPTH)),
      this.basicMaterial('#ffffff', { visible: false }),
      [0, 0.2, 0],
    );
    this.pickPlane.rotation.x = -Math.PI / 2;
    this.group.add(this.pickPlane);
  }

  get disposed() { return this.isDisposed; }

  private geometry<T extends THREE.BufferGeometry>(geometry: T) {
    geometry.userData.shared = true;
    this.geometries.add(geometry);
    return geometry;
  }

  private material(color: string, roughness: number, extras: Partial<THREE.MeshStandardMaterialParameters> = {}) {
    const material = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extras });
    material.userData.shared = true;
    this.materials.add(material);
    return material;
  }

  private basicMaterial(color: string, extras: Partial<THREE.MeshBasicMaterialParameters> = {}) {
    const material = new THREE.MeshBasicMaterial({ color, ...extras });
    material.userData.shared = true;
    this.materials.add(material);
    return material;
  }

  private mesh(name: string, geometry: THREE.BufferGeometry, material: THREE.Material, position: number[]) {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = name;
    mesh.position.set(position[0]!, position[1]!, position[2]!);
    return mesh;
  }

  private addPaw(x: number, z: number, seat: DouShouQiSeat) {
    const material = this.material(seat === 0 ? '#b9584d' : '#337b87', 0.8);
    const sphere = this.geometry(new THREE.SphereGeometry(1, 12, 8));
    const pads = [[0, 0.06, 0.12, 0.07], [-0.13, -0.1, 0.055, 0.06], [0, -0.16, 0.055, 0.06], [0.13, -0.1, 0.055, 0.06]];
    for (const [dx, dz, sx, sz] of pads) {
      const pad = this.mesh('paw-pad', sphere, material, [x + dx!, 0.15, z + dz!]);
      pad.scale.set(sx!, 0.012, sz!);
      this.group.add(pad);
    }
  }

  private addDen(x: number, z: number, seat: DouShouQiSeat, shadows: boolean) {
    const group = new THREE.Group();
    group.name = `den-${seat}`;
    group.position.set(x, 0.14, z);
    const arch = this.mesh(
      'den-arch',
      this.geometry(new THREE.TorusGeometry(0.25, 0.065, 10, 28, Math.PI)),
      this.material('#8b6542', 0.86),
      [0, 0.18, 0],
    );
    arch.castShadow = shadows;
    group.add(arch);
    const entrance = this.mesh('den-entrance', this.geometry(new THREE.SphereGeometry(1, 16, 10)), this.material('#4b4033', 0.95), [0, 0.12, -0.035]);
    entrance.scale.set(0.2, 0.2, 0.045);
    group.add(entrance);
    const roof = this.mesh('den-roof', this.geometry(new THREE.SphereGeometry(1, 16, 10)), this.material(seat === 0 ? '#c86b58' : '#4e99a1', 0.84), [0, 0.36, -0.025]);
    roof.scale.set(0.31, 0.09, 0.18);
    group.add(roof);
    this.group.add(group);
  }

  private addDecorations(shadows: boolean) {
    const trunkGeometry = this.geometry(new THREE.CylinderGeometry(0.055, 0.075, 0.34, 10));
    const leafGeometry = this.geometry(new THREE.SphereGeometry(1, 12, 8));
    const trunk = this.material('#876343', 0.9);
    const leaves = [this.material('#6f9b63', 0.9), this.material('#8db477', 0.9)];
    const x = DOU_SHOU_QI_WORLD_WIDTH / 2 + 0.14;
    const z = DOU_SHOU_QI_WORLD_DEPTH / 2 + 0.08;
    [[-x, -z], [x, -z], [-x, z], [x, z]].forEach(([px, pz], index) => {
      const tree = new THREE.Group();
      tree.name = 'corner-tree';
      tree.position.set(px!, 0, pz!);
      const trunkMesh = this.mesh('tree-trunk', trunkGeometry, trunk, [0, 0.1, 0]);
      trunkMesh.castShadow = shadows;
      tree.add(trunkMesh);
      for (const [leafIndex, [lx, ly, lz]] of [[0, 0.4, 0], [-0.12, 0.32, 0], [0.12, 0.32, 0.02]].entries()) {
        const leaf = this.mesh('tree-leaf', leafGeometry, leaves[(index + leafIndex) % 2]!, [lx!, ly!, lz!]);
        leaf.scale.set(0.2, 0.22, 0.2);
        leaf.castShadow = shadows;
        tree.add(leaf);
      }
      this.group.add(tree);
    });
  }

  dispose() {
    if (this.isDisposed) return;
    this.isDisposed = true;
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.cellMeshes.clear();
    this.waterWaves.length = 0;
    this.group.clear();
  }
}
