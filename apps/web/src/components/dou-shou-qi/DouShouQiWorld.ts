import * as THREE from 'three';
import type { DouShouQiPiece, DouShouQiSeat, DouShouQiView } from '@party/games';
import { CameraRig, damp } from '../tabletop/TabletopStage';
import type { TabletopScene } from '../tabletop/TabletopStage';
import {
  DOU_SHOU_QI_CAMERA_FOV,
  cellToWorld,
  douShouQiCameraFraming,
  isDouShouQiJump,
  worldToCell,
} from './boardGeometry';
import { AnimalModelFactory } from './rendering/AnimalModelFactory';
import type { AnimalRig } from './rendering/AnimalModelFactory';
import { BoardModel } from './rendering/BoardModel';
import { CaptureEffects } from './rendering/CaptureEffects';
import { DouShouQiAnimationTimeline, sampleDouShouQiAnimalInteraction, sampleDouShouQiMove } from './moveAnimation';

interface AnimalActor {
  rig: AnimalRig;
  piece: DouShouQiPiece;
  cell: number;
  phase: number;
}

export interface DouShouQiInteraction {
  selected: number | null;
  targets: number[];
  hover: number | null;
  cursor: number;
}

function hashId(id: string) {
  let hash = 0;
  for (let index = 0; index < id.length; index += 1) hash = (hash * 31 + id.charCodeAt(index)) % 997;
  return hash / 997;
}

export class DouShouQiWorld implements TabletopScene {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly ownSeat: DouShouQiSeat;
  private readonly rig: CameraRig;
  private readonly board: BoardModel;
  private readonly models = new AnimalModelFactory();
  private readonly effects = new CaptureEffects();
  private readonly timeline: DouShouQiAnimationTimeline;
  private readonly actors = new Map<string, AnimalActor>();
  private readonly raycaster = new THREE.Raycaster();
  private readonly ownedGeometries = new Set<THREE.BufferGeometry>();
  private readonly ownedMaterials = new Set<THREE.Material>();
  private readonly keyLight: THREE.DirectionalLight;
  private readonly selectionRing: THREE.Mesh;
  private readonly hoverRing: THREE.Mesh;
  private readonly cursorRing: THREE.Mesh;
  private readonly lastFromRing: THREE.Mesh;
  private readonly lastToRing: THREE.Mesh;
  private readonly legalMarkers: THREE.Group[] = [];
  private readonly jumpLines: THREE.Line[] = [];
  private readonly animationFrom = new THREE.Vector3();
  private readonly animationTo = new THREE.Vector3();
  private readonly effectOrigin = new THREE.Vector3();
  private current: DouShouQiView;
  private capturedActor: AnimalActor | null = null;
  private selected: number | null = null;
  private targets: number[] = [];
  private hover: number | null = null;
  private cursor: number;
  private homeYaw: number;
  private goalYaw: number;
  private goalPitch = 0.92;
  private homeDistance = 18;
  private goalDistance = 18;
  private userCamera = false;
  private disposed = false;
  private width = 1;
  private height = 1;

  constructor(initial: DouShouQiView, playerId: string, shadows = true) {
    this.current = initial;
    this.ownSeat = initial.seats.indexOf(playerId) === 1 ? 1 : 0;
    this.cursor = this.ownSeat === 0 ? 62 : 0;
    this.timeline = new DouShouQiAnimationTimeline(initial);
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#a8bd93');
    this.scene.fog = new THREE.Fog('#a8bd93', 25, 58);
    this.rig = new CameraRig(DOU_SHOU_QI_CAMERA_FOV, 0.1, 100);
    this.camera = this.rig.camera;
    this.scene.add(this.camera);
    this.homeYaw = douShouQiCameraFraming(this.ownSeat, 1).yaw;
    this.goalYaw = this.homeYaw;

    const hemisphere = new THREE.HemisphereLight('#fff6df', '#5f795b', 2.15);
    this.scene.add(hemisphere);
    this.keyLight = new THREE.DirectionalLight('#fff0d2', 3.1);
    this.keyLight.position.set(-6, 12, 8);
    this.keyLight.castShadow = shadows;
    if (shadows) {
      this.keyLight.shadow.mapSize.set(1_024, 1_024);
      this.keyLight.shadow.camera.left = -9;
      this.keyLight.shadow.camera.right = 9;
      this.keyLight.shadow.camera.top = 10;
      this.keyLight.shadow.camera.bottom = -10;
      this.keyLight.shadow.bias = -0.0004;
    }
    this.scene.add(this.keyLight);
    const fill = new THREE.DirectionalLight('#c5ddff', 1.15);
    fill.position.set(7, 7, -6);
    this.scene.add(fill);

    const ground = new THREE.Mesh(
      this.trackGeometry(new THREE.CircleGeometry(28, 64)),
      this.trackMaterial(new THREE.MeshStandardMaterial({ color: '#96aa82', roughness: 1 })),
    );
    ground.name = 'soft-ground';
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.51;
    ground.receiveShadow = shadows;
    this.scene.add(ground);

    this.board = new BoardModel(shadows, this.ownSeat);
    this.scene.add(this.board.group);
    this.scene.add(this.effects.group);
    this.selectionRing = this.makeRing('selection-ring', '#ffd76e', 0.48, 0.035);
    this.hoverRing = this.makeRing('hover-ring', '#fff7d5', 0.43, 0.025);
    this.cursorRing = this.makeRing('cursor-ring', '#315f52', 0.51, 0.018);
    this.lastFromRing = this.makeRing('last-from-ring', '#fff0a8', 0.4, 0.022);
    this.lastToRing = this.makeRing('last-to-ring', '#e4a343', 0.45, 0.028);
    this.buildInteractionMarkers();
    this.reconcile(initial);
    this.updateLastMoveMarkers();
    this.resetCamera(true);
  }

  get pieceCount() {
    return this.current.board.filter((piece) => piece !== null).length;
  }

  get actorCount() { return this.actors.size; }
  get activeAnimation() { return this.timeline.active; }
  get cameraPose() { return { yaw: this.goalYaw, pitch: this.goalPitch, distance: this.goalDistance }; }

  private trackGeometry<T extends THREE.BufferGeometry>(geometry: T) {
    this.ownedGeometries.add(geometry);
    return geometry;
  }

  private trackMaterial<T extends THREE.Material>(material: T) {
    this.ownedMaterials.add(material);
    return material;
  }

  private makeRing(name: string, color: string, radius: number, tube: number) {
    const ring = new THREE.Mesh(
      this.trackGeometry(new THREE.TorusGeometry(radius, tube, 8, 40)),
      this.trackMaterial(new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false })),
    );
    ring.name = name;
    ring.rotation.x = Math.PI / 2;
    ring.visible = false;
    this.scene.add(ring);
    return ring;
  }

  private buildInteractionMarkers() {
    const dotGeometry = this.trackGeometry(new THREE.CylinderGeometry(0.1, 0.1, 0.025, 20));
    const dotMaterial = this.trackMaterial(new THREE.MeshBasicMaterial({ color: '#4f8762', transparent: true, opacity: 0.9 }));
    const captureGeometry = this.trackGeometry(new THREE.TorusGeometry(0.48, 0.035, 8, 40));
    const captureMaterial = this.trackMaterial(new THREE.MeshBasicMaterial({ color: '#d8564f', transparent: true, opacity: 0.95 }));
    for (let index = 0; index < 8; index += 1) {
      const marker = new THREE.Group();
      marker.name = `legal-marker-${index}`;
      const dot = new THREE.Mesh(dotGeometry, dotMaterial);
      dot.name = 'legal-dot';
      const capture = new THREE.Mesh(captureGeometry, captureMaterial);
      capture.name = 'capture-ring';
      capture.rotation.x = Math.PI / 2;
      marker.add(dot, capture);
      marker.visible = false;
      this.scene.add(marker);
      this.legalMarkers.push(marker);
    }
    for (let index = 0; index < 2; index += 1) {
      const geometry = this.trackGeometry(new THREE.BufferGeometry());
      geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(24 * 3), 3));
      const line = new THREE.Line(geometry, this.trackMaterial(new THREE.LineBasicMaterial({ color: '#d98b45', transparent: true, opacity: 0.85 })));
      line.name = `jump-guide-${index}`;
      line.visible = false;
      this.scene.add(line);
      this.jumpLines.push(line);
    }
  }

  private elevation(index: number) {
    return this.board.cellMeshes.get(index)?.userData.terrainKind === 'river' ? 0.04 : 0.14;
  }

  private homeRotation(piece: DouShouQiPiece) {
    // 局部 +Z 是脸部：己方朝棋盘另一侧，双方真正面对面，而非统一面向观众。
    return piece.seat === this.ownSeat ? Math.PI : 0;
  }

  private ensureActor(piece: DouShouQiPiece, cell: number) {
    const existing = this.actors.get(piece.id);
    if (existing) {
      existing.piece = { ...piece };
      existing.cell = cell;
      return existing;
    }
    const rig = this.models.create(piece);
    const actor: AnimalActor = { rig, piece: { ...piece }, cell, phase: hashId(piece.id) * Math.PI * 2 };
    this.actors.set(piece.id, actor);
    this.scene.add(rig.root);
    this.snapActor(actor, cell);
    return actor;
  }

  private snapActor(actor: AnimalActor, cell: number) {
    const position = cellToWorld(cell, this.ownSeat);
    actor.cell = cell;
    actor.rig.root.position.set(position.x, this.elevation(cell), position.z);
    actor.rig.root.rotation.set(0, 0, 0);
    actor.rig.root.scale.setScalar(1);
    actor.rig.root.visible = true;
    actor.rig.heading.rotation.set(0, this.homeRotation(actor.piece), 0);
    actor.rig.motion.position.set(0, 0, 0);
    actor.rig.motion.rotation.set(0, 0, 0);
    actor.rig.motion.scale.setScalar(1);
    actor.rig.idle.position.set(0, 0, 0);
    actor.rig.idle.rotation.set(0, 0, 0);
    actor.rig.idle.scale.setScalar(1);
    actor.rig.head.rotation.set(0, 0, 0);
    for (const eye of actor.rig.eyes) eye.scale.set(1, 1, 1);
    for (const leg of actor.rig.legs) leg.rotation.set(0, 0, 0);
    for (const ear of actor.rig.ears) ear.rotation.set(0, 0, 0);
    actor.rig.tail?.rotation.set(0, 0, 0);
    actor.rig.root.getObjectByName('trunk')?.rotation.set(0, 0, 0);
    actor.rig.root.getObjectByName('mane')?.scale.setScalar(1);
    this.updateRank(actor);
  }

  private updateRank(actor: AnimalActor, scale = 1) {
    const { rank, root } = actor.rig;
    const dx = this.camera.position.x - root.position.x;
    const dz = this.camera.position.z - root.position.z;
    const length = Math.hypot(dx, dz) || 1;
    rank.position.set(dx / length * 0.58, 0.16, dz / length * 0.58);
    rank.scale.set(0.34 * scale, 0.25 * scale, 1);
    rank.visible = scale > 0.02;
  }

  private reconcile(view: DouShouQiView, preserve = new Set<string>()) {
    const activeId = this.timeline.active?.movingPiece.id;
    const seen = new Set<string>();
    view.board.forEach((piece, index) => {
      if (!piece) return;
      seen.add(piece.id);
      const actor = this.ensureActor(piece, index);
      if (piece.id !== activeId) this.snapActor(actor, index);
    });
    for (const [id, actor] of this.actors) {
      if (!seen.has(id) && !preserve.has(id)) {
        actor.rig.root.removeFromParent();
        this.actors.delete(id);
      }
    }
  }

  private finishActive() {
    const active = this.timeline.active;
    if (active) {
      const moving = this.actors.get(active.movingPiece.id);
      if (moving) this.snapActor(moving, active.move.to);
    }
    if (this.capturedActor) {
      this.capturedActor.rig.root.removeFromParent();
      this.actors.delete(this.capturedActor.piece.id);
      this.capturedActor = null;
    }
    this.timeline.finish();
    this.effects.reset();
  }

  setState(view: DouShouQiView) {
    if (this.disposed) return;
    if (view.moveCount !== this.timeline.moveCount || (this.current.phase === 'finished' && view.phase === 'playing')) this.finishActive();
    const result = this.timeline.sync(view, Date.now());
    const active = this.timeline.active;
    if (result === 'move' && active) {
      const from = cellToWorld(active.move.from, this.ownSeat);
      const to = cellToWorld(active.move.to, this.ownSeat);
      this.animationFrom.set(from.x, this.elevation(active.move.from), from.z);
      this.animationTo.set(to.x, this.elevation(active.move.to), to.z);
      this.capturedActor = active.capturedPiece ? this.actors.get(active.capturedPiece.id) ?? null : null;
      const preserve = new Set<string>([active.movingPiece.id]);
      if (active.capturedPiece) preserve.add(active.capturedPiece.id);
      this.ensureActor(active.movingPiece, active.move.from);
      if (this.capturedActor) this.snapActor(this.capturedActor, active.move.to);
      this.reconcile(view, preserve);
    } else if (result !== 'duplicate' || !active) {
      if (result !== 'move') this.finishActive();
      this.reconcile(view);
    }
    this.current = view;
    this.updateLastMoveMarkers();
  }

  setInteraction(interaction: DouShouQiInteraction) {
    this.selected = interaction.selected;
    this.targets = [...interaction.targets];
    this.hover = interaction.hover;
    this.cursor = interaction.cursor;
    this.updateInteractionMarkers();
  }

  private placeRing(ring: THREE.Mesh, index: number | null, visible: boolean) {
    ring.visible = visible && index !== null;
    if (!ring.visible || index === null) return;
    const position = cellToWorld(index, this.ownSeat);
    ring.position.set(position.x, this.elevation(index) + 0.035, position.z);
  }

  private updateInteractionMarkers() {
    this.placeRing(this.selectionRing, this.selected, this.selected !== null);
    this.placeRing(this.hoverRing, this.hover, this.hover !== null && this.hover !== this.selected);
    this.placeRing(this.cursorRing, this.cursor, true);
    let jumpIndex = 0;
    for (let index = 0; index < this.legalMarkers.length; index += 1) {
      const marker = this.legalMarkers[index]!;
      const target = this.targets[index];
      marker.visible = target !== undefined;
      if (target === undefined) continue;
      const position = cellToWorld(target, this.ownSeat);
      marker.position.set(position.x, this.elevation(target) + 0.045, position.z);
      const capturing = (this.current.board[target]?.seat ?? this.ownSeat) !== this.ownSeat && this.current.board[target] !== null;
      const dot = marker.getObjectByName('legal-dot')!;
      const capture = marker.getObjectByName('capture-ring')!;
      dot.visible = !capturing;
      capture.visible = capturing;
      if (this.selected !== null && isDouShouQiJump(this.selected, target) && jumpIndex < this.jumpLines.length) {
        this.writeJumpLine(this.jumpLines[jumpIndex]!, this.selected, target);
        jumpIndex += 1;
      }
    }
    for (let index = jumpIndex; index < this.jumpLines.length; index += 1) this.jumpLines[index]!.visible = false;
  }

  private writeJumpLine(line: THREE.Line, from: number, to: number) {
    const a = cellToWorld(from, this.ownSeat);
    const b = cellToWorld(to, this.ownSeat);
    const attribute = line.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (let index = 0; index < 24; index += 1) {
      const t = index / 23;
      attribute.setXYZ(index,
        THREE.MathUtils.lerp(a.x, b.x, t),
        this.elevation(from) + 0.18 + Math.sin(t * Math.PI) * 0.8,
        THREE.MathUtils.lerp(a.z, b.z, t));
    }
    attribute.needsUpdate = true;
    line.geometry.computeBoundingSphere();
    line.visible = true;
  }

  private updateLastMoveMarkers() {
    const last = this.current.lastMove;
    this.placeRing(this.lastFromRing, last?.from ?? null, last !== null);
    this.placeRing(this.lastToRing, last?.to ?? null, last !== null);
    (this.lastFromRing.material as THREE.MeshBasicMaterial).opacity = 0.35;
    (this.lastToRing.material as THREE.MeshBasicMaterial).opacity = 0.55;
  }

  pickCell(clientX: number, clientY: number, rect: DOMRect) {
    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObject(this.board.pickPlane, false)[0];
    return hit ? worldToCell({ x: hit.point.x, z: hit.point.z }, this.ownSeat) : null;
  }

  projectCell(index: number, rect: DOMRect) {
    const point = cellToWorld(index, this.ownSeat);
    const projected = new THREE.Vector3(point.x, this.elevation(index) + 0.1, point.z).project(this.camera);
    return {
      x: rect.left + (projected.x + 1) * 0.5 * rect.width,
      y: rect.top + (1 - projected.y) * 0.5 * rect.height,
    };
  }

  orbit(deltaYaw: number, deltaPitch: number) {
    this.userCamera = true;
    this.goalYaw += deltaYaw;
    this.goalPitch = THREE.MathUtils.clamp(this.goalPitch + deltaPitch, 0.52, 1.28);
    this.rig.setGoal({ yaw: this.goalYaw, pitch: this.goalPitch });
  }

  zoom(delta: number) {
    this.userCamera = true;
    this.goalDistance = THREE.MathUtils.clamp(this.goalDistance + delta, this.homeDistance * 0.68, this.homeDistance * 1.65);
    this.rig.setGoal({ distance: this.goalDistance });
  }

  resetCamera(immediate = false) {
    this.userCamera = false;
    this.goalYaw = this.homeYaw;
    this.goalPitch = 0.92;
    this.goalDistance = this.homeDistance;
    const pose = { focus: new THREE.Vector3(0, 0.1, 0), yaw: this.homeYaw, pitch: this.goalPitch, distance: this.homeDistance };
    if (immediate) this.rig.snap(pose);
    else this.rig.setGoal(pose);
  }

  resize(width: number, height: number) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    const aspect = this.width / this.height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    const framing = douShouQiCameraFraming(this.ownSeat, aspect);
    this.homeDistance = framing.distance;
    this.goalDistance = this.homeDistance;
    if (!this.userCamera) this.resetCamera(true);
    else this.rig.setGoal({ distance: this.goalDistance });
  }

  update(timeSeconds: number, deltaSeconds: number, reducedMotion: boolean) {
    if (this.disposed) return;
    this.rig.update(deltaSeconds, reducedMotion, timeSeconds);
    for (const wave of this.board.waterWaves) {
      const phase = wave.userData.phase as number;
      wave.position.y = 0.105 + (reducedMotion ? 0 : Math.sin(timeSeconds * 1.7 + phase) * 0.008);
    }
    const active = this.timeline.active;
    if (active) this.updateActiveAnimation(timeSeconds, reducedMotion);
    this.updateIdle(timeSeconds, reducedMotion);
    const pulse = reducedMotion ? 1 : 1 + Math.sin(timeSeconds * 4.5) * 0.06;
    this.selectionRing.scale.setScalar(pulse);
    for (const marker of this.legalMarkers) {
      if (marker.visible && !reducedMotion) marker.scale.setScalar(1 + Math.sin(timeSeconds * 4 + marker.position.x) * 0.07);
      else marker.scale.setScalar(1);
    }
    if (this.current.phase === 'finished' && !this.timeline.active && this.current.winnerId) {
      const winnerSeat = this.current.seats.indexOf(this.current.winnerId);
      const den = winnerSeat === 1 ? 3 : 59;
      const point = cellToWorld(den, this.ownSeat);
      this.effectOrigin.set(point.x, 0.3, point.z);
      const progress = (timeSeconds * 0.55) % 1;
      this.effects.update(this.effectOrigin, progress, reducedMotion ? 0 : 0.48, timeSeconds, true);
    }
  }

  private updateActiveAnimation(timeSeconds: number, reducedMotion: boolean) {
    const active = this.timeline.active;
    if (!active) return;
    const moving = this.actors.get(active.movingPiece.id);
    if (!moving) {
      this.finishActive();
      this.reconcile(this.current);
      return;
    }
    const jump = isDouShouQiJump(active.move.from, active.move.to);
    const sample = sampleDouShouQiMove({
      elapsedMs: timeSeconds * 1_000 - active.startedAtMs,
      jump,
      capture: active.capturedPiece !== null,
      reducedMotion,
    });
    const interaction = sampleDouShouQiAnimalInteraction(active.movingPiece.animal, sample.progress, reducedMotion);
    const deltaX = this.animationTo.x - this.animationFrom.x;
    const deltaZ = this.animationTo.z - this.animationFrom.z;
    const distance = Math.hypot(deltaX, deltaZ) || 1;
    const directionX = deltaX / distance;
    const directionZ = deltaZ / distance;
    moving.rig.root.position.lerpVectors(this.animationFrom, this.animationTo, sample.travel);
    moving.rig.root.position.y += sample.lift;
    moving.rig.root.position.x += -directionZ * interaction.lateral;
    moving.rig.root.position.z += directionX * interaction.lateral;
    moving.rig.heading.rotation.y = Math.atan2(deltaX, deltaZ);
    moving.rig.motion.scale.set(1 + sample.squash * 0.45, Math.max(0.6, 1 - sample.squash), 1 + sample.squash * 0.45);
    moving.rig.motion.rotation.x = interaction.bodyPitch + interaction.somersault;
    moving.rig.motion.rotation.y = interaction.bodyYaw;
    moving.rig.motion.rotation.z = sample.attackerSpin + interaction.bodyRoll;
    moving.rig.head.rotation.x = interaction.crouch * 0.1 - interaction.roar * 0.28;
    moving.rig.head.rotation.y = interaction.bodyYaw * 0.4;
    const trunk = moving.rig.root.getObjectByName('trunk');
    if (trunk) trunk.rotation.x = -interaction.trunkLift * 1.1;
    const mane = moving.rig.root.getObjectByName('mane');
    if (mane) mane.scale.setScalar(1 + interaction.maneBristle * 0.3);
    if (moving.rig.tail) moving.rig.tail.rotation.y = interaction.tailWag * 0.5;
    for (let index = 0; index < moving.rig.ears.length; index += 1) {
      moving.rig.ears[index]!.rotation.z = (index === 0 ? -1 : 1) * interaction.earPin * 0.55;
    }
    for (let index = 0; index < moving.rig.legs.length; index += 1) {
      const walk = reducedMotion ? 0 : Math.sin(sample.travel * Math.PI * 6 + index * Math.PI) * 0.32;
      const strike = index % 2 === 0 ? interaction.pawLeft : interaction.pawRight;
      moving.rig.legs[index]!.rotation.x = walk - strike * 1.15;
    }
    this.updateRank(moving);
    if (this.capturedActor) {
      const captured = this.capturedActor.rig;
      captured.root.position.copy(this.animationTo);
      captured.root.position.x += directionX * interaction.victimKnockback;
      captured.root.position.z += directionZ * interaction.victimKnockback;
      captured.motion.scale.setScalar(Math.max(0.0001, sample.capturedScale));
      captured.motion.rotation.y = sample.capturedSpin;
      captured.motion.rotation.z = interaction.victimRoll;
      captured.motion.position.y = (1 - sample.capturedScale) * 0.25;
      this.updateRank(this.capturedActor, sample.capturedScale);
    }
    if (active.capturedPiece) {
      this.effectOrigin.copy(this.animationTo);
      this.effects.update(this.effectOrigin, sample.particleProgress, sample.particleAmount, timeSeconds, false, interaction.effect);
    }
    if (sample.finished) {
      this.finishActive();
      this.reconcile(this.current);
    }
  }

  private updateIdle(timeSeconds: number, reducedMotion: boolean) {
    const activeId = this.timeline.active?.movingPiece.id;
    const capturedId = this.capturedActor?.piece.id;
    const winnerSeat = this.current.winnerId ? this.current.seats.indexOf(this.current.winnerId) : -1;
    for (const actor of this.actors.values()) {
      if (actor.piece.id === activeId || actor.piece.id === capturedId) continue;
      const { rig } = actor;
      const phase = actor.phase;
      const selected = this.current.board[actor.cell]?.id === actor.piece.id && actor.cell === this.selected;
      const threatened = actor.cell === this.hover && this.targets.includes(actor.cell);
      const winner = this.current.phase === 'finished' && actor.piece.seat === winnerSeat;
      const loser = this.current.phase === 'finished' && actor.piece.seat !== winnerSeat;
      const breath = reducedMotion ? 0 : Math.sin(timeSeconds * 2.1 + phase);
      rig.idle.scale.set(1, 1 + breath * 0.018, 1);
      rig.idle.position.y = selected && !reducedMotion ? 0.045 + Math.sin(timeSeconds * 6) * 0.025 : 0;
      rig.head.rotation.z = reducedMotion ? 0 : Math.sin(timeSeconds * 1.3 + phase) * 0.025;
      rig.head.rotation.x = threatened && !reducedMotion ? -0.08 + Math.sin(timeSeconds * 12) * 0.035 : loser ? 0.16 : 0;
      rig.idle.rotation.x = loser ? 0.08 : 0;
      if (rig.tail) rig.tail.rotation.y = reducedMotion ? 0 : Math.sin(timeSeconds * 2.8 + phase) * 0.055;
      for (let index = 0; index < rig.ears.length; index += 1) {
        rig.ears[index]!.rotation.z = reducedMotion ? 0 : Math.sin(timeSeconds * 2.4 + phase + index) * 0.025;
      }
      const blink = !reducedMotion && (timeSeconds * 0.75 + phase) % 4.2 > 4.02;
      for (const eye of rig.eyes) eye.scale.y = damp(eye.scale.y, blink ? 0.12 : 1, 24, 1 / 30);
      if (winner && !reducedMotion) {
        const position = cellToWorld(actor.cell, this.ownSeat);
        rig.root.position.set(position.x, this.elevation(actor.cell) + Math.abs(Math.sin(timeSeconds * 3.4 + phase)) * 0.22, position.z);
        rig.heading.rotation.y = this.homeRotation(actor.piece) + Math.sin(timeSeconds * 2 + phase) * 0.18;
      }
      this.updateRank(actor);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.finishActive();
    this.actors.clear();
    this.board.dispose();
    this.effects.dispose();
    this.models.dispose();
    for (const geometry of this.ownedGeometries) geometry.dispose();
    for (const material of this.ownedMaterials) material.dispose();
    this.ownedGeometries.clear();
    this.ownedMaterials.clear();
    this.keyLight.shadow.dispose();
    this.scene.clear();
  }
}
