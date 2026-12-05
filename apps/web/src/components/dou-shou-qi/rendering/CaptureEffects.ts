import * as THREE from 'three';
import type { DouShouQiEffectKind } from '../moveAnimation';

const PALETTES: Record<DouShouQiEffectKind, readonly string[]> = {
  dust: ['#cbb48a', '#e3d1a8', '#b69b75', '#f2e4c5'],
  roar: ['#ffd76e', '#fff0a5', '#e8a34d', '#fff7d6'],
  claw: ['#f18b45', '#ffd06e', '#d96a3d', '#fff0b8'],
  dash: ['#8fd8cf', '#c9f2e5', '#6ea9c4', '#f2f4cf'],
  howl: ['#aac6e8', '#d4e4f4', '#8ba3d3', '#edf4ff'],
  hearts: ['#ef8f91', '#ffc1b8', '#ffd76e', '#fff4cf'],
  paws: ['#d8a2d1', '#f2c6e3', '#ffd76e', '#fff4cf'],
  bubbles: ['#c9b4eb', '#f0c5e4', '#a5e1dd', '#fff0f7'],
};

export class CaptureEffects {
  readonly group = new THREE.Group();
  private readonly particles: THREE.Mesh[] = [];
  private readonly particleMaterials: THREE.MeshBasicMaterial[] = [];
  private readonly geometries = new Set<THREE.BufferGeometry>();
  private readonly materials = new Set<THREE.Material>();
  private readonly waveRing: THREE.Mesh;
  private readonly clawArcs: THREE.Mesh[] = [];
  private lastKind: DouShouQiEffectKind = 'hearts';
  private disposed = false;

  constructor(count = 32) {
    this.group.name = 'capture-effects';
    const star = new THREE.OctahedronGeometry(0.09, 0);
    const heartShape = new THREE.Shape();
    heartShape.moveTo(0, -0.06);
    heartShape.bezierCurveTo(-0.12, 0.01, -0.1, 0.12, -0.04, 0.12);
    heartShape.bezierCurveTo(0, 0.12, 0, 0.07, 0, 0.05);
    heartShape.bezierCurveTo(0, 0.07, 0, 0.12, 0.04, 0.12);
    heartShape.bezierCurveTo(0.1, 0.12, 0.12, 0.01, 0, -0.06);
    const heart = new THREE.ExtrudeGeometry(heartShape, { depth: 0.035, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.008, bevelSegments: 1 });
    this.geometries.add(star);
    this.geometries.add(heart);
    const materials = PALETTES.hearts.map((color) => {
      const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false });
      this.materials.add(material);
      this.particleMaterials.push(material);
      return material;
    });
    for (let index = 0; index < count; index += 1) {
      const particle = new THREE.Mesh(index % 3 === 0 ? heart : star, materials[index % materials.length]!);
      particle.name = `capture-particle-${index}`;
      particle.visible = false;
      particle.userData.phase = index * 2.399;
      this.group.add(particle);
      this.particles.push(particle);
    }

    this.waveRing = new THREE.Mesh(
      this.track(new THREE.TorusGeometry(0.5, 0.022, 8, 48)),
      this.track(new THREE.MeshBasicMaterial({ color: '#fff0b0', transparent: true, opacity: 0.8, depthWrite: false })),
    );
    this.waveRing.name = 'capture-wave-ring';
    this.waveRing.visible = false;
    this.group.add(this.waveRing);
    const arcGeometry = this.track(new THREE.TorusGeometry(0.38, 0.018, 8, 28, Math.PI * 0.7));
    for (let index = 0; index < 3; index += 1) {
      const arc = new THREE.Mesh(arcGeometry, this.track(new THREE.MeshBasicMaterial({ color: '#f18b45', transparent: true, opacity: 0.85, depthWrite: false })));
      arc.name = `capture-claw-arc-${index}`;
      arc.visible = false;
      this.group.add(arc);
      this.clawArcs.push(arc);
    }
  }

  private track<T extends THREE.BufferGeometry | THREE.Material>(resource: T) {
    if (resource instanceof THREE.BufferGeometry) this.geometries.add(resource);
    else this.materials.add(resource);
    return resource;
  }

  private applyKind(kind: DouShouQiEffectKind) {
    if (kind === this.lastKind) return;
    this.lastKind = kind;
    const palette = PALETTES[kind];
    for (let index = 0; index < this.particleMaterials.length; index += 1) {
      this.particleMaterials[index]!.color.set(palette[index]!);
    }
  }

  update(origin: THREE.Vector3, progress: number, amount: number, timeSeconds: number, celebrating = false, kind: DouShouQiEffectKind = 'hearts') {
    this.applyKind(kind);
    const visible = amount > 0.001;
    for (let index = 0; index < this.particles.length; index += 1) {
      const particle = this.particles[index]!;
      particle.visible = visible;
      if (!visible) continue;
      const phase = particle.userData.phase as number;
      const speed = kind === 'dash' ? 5.5 : kind === 'roar' || kind === 'howl' ? 3.8 : 2.4;
      const angle = phase + progress * (celebrating ? 1.2 : speed);
      const spread = celebrating ? 2.2 : kind === 'dust' ? 1.15 : kind === 'dash' ? 1 : 0.75;
      const radius = 0.15 + progress * spread * (0.65 + (index % 5) * 0.08);
      const rise = kind === 'dust' ? 0.12 : kind === 'bubbles' ? 0.9 : 0.6;
      particle.position.set(
        origin.x + Math.cos(angle) * radius,
        origin.y + 0.25 + Math.sin(progress * Math.PI) * (rise + (index % 4) * 0.12) + progress * (kind === 'bubbles' ? 0.45 : 0) + (celebrating ? Math.sin(timeSeconds * 2 + phase) * 0.15 : 0),
        origin.z + Math.sin(angle) * radius,
      );
      const size = Math.max(0.01, amount * (0.65 + (index % 3) * 0.18));
      particle.scale.set(size * (kind === 'dash' ? 1.8 : 1), size * (kind === 'dust' ? 0.55 : 1), size);
      particle.rotation.set(timeSeconds * 1.4 + phase, angle, progress * Math.PI * 3 + phase);
      (particle.material as THREE.MeshBasicMaterial).opacity = Math.min(0.92, amount * 1.3);
    }

    const waveVisible = visible && (kind === 'dust' || kind === 'roar' || kind === 'howl');
    this.waveRing.visible = waveVisible;
    if (waveVisible) {
      this.waveRing.position.copy(origin);
      this.waveRing.position.y += kind === 'dust' ? 0.08 : 0.35;
      this.waveRing.rotation.set(kind === 'dust' ? Math.PI / 2 : 0, timeSeconds * 0.7, 0);
      this.waveRing.scale.setScalar(0.45 + progress * (kind === 'dust' ? 2.2 : 1.35));
      (this.waveRing.material as THREE.MeshBasicMaterial).opacity = amount * (1 - progress * 0.65);
      (this.waveRing.material as THREE.MeshBasicMaterial).color.set(PALETTES[kind][0]!);
    }
    for (let index = 0; index < this.clawArcs.length; index += 1) {
      const arc = this.clawArcs[index]!;
      arc.visible = visible && kind === 'claw';
      if (!arc.visible) continue;
      arc.position.copy(origin);
      arc.position.y += 0.35 + index * 0.13;
      arc.rotation.set(0.2, index * 0.22 - 0.22, -0.45 + index * 0.42);
      arc.scale.setScalar(0.65 + amount * 0.55);
      (arc.material as THREE.MeshBasicMaterial).opacity = amount * (1 - progress * 0.45);
    }
  }

  reset() {
    for (const particle of this.particles) particle.visible = false;
    this.waveRing.visible = false;
    for (const arc of this.clawArcs) arc.visible = false;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.group.clear();
    this.particles.length = 0;
    this.particleMaterials.length = 0;
    this.clawArcs.length = 0;
  }
}
