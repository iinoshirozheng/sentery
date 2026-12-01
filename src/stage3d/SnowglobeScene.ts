import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { VignetteShader } from 'three/addons/shaders/VignetteShader.js';
import { createLinkBuffer, findLinks, linkDistance } from './constellation';
import {
  FULL_SIZE_COUNT,
  MAX_DISPLAYED,
  TAG_DROP,
  WINNER_STAR_RISE,
  orbitPosition,
  revealLayout,
  sampleDraw,
  selectRoster,
  smoothstep,
  tagScale,
  tickIntervalMs,
  type RevealLayout,
} from './drawTimeline';
import { HearthFire } from './fire';
import { PlaqueLabel } from './plaqueLabel';
import { NameTags } from './nameTags';
import { SkyConstellation, StarGraph, createStarTexture } from './stars';

/** Built by `npm run build:assets` from blender/build_snowglobe.py. */
const MODEL_URL = `${import.meta.env.BASE_URL}models/snowglobe.glb`;

const BACKDROP = 0x070504;
const FLOOR_Y = -2.6;
const KEY_INTENSITY = 1.25;
const PEDESTAL_HEIGHT = 0.8;
const BUTTON_TRAVEL = 0.022;
const PLAQUE_HIT_SIZE = new THREE.Vector3(0.66, 0.26, 0.12);

/** What a click landed on; the plaque on the pedestal is the draw button. */
export type StageHit = 'plaque' | 'globe' | null;

const SNOW_COUNT = 420;
const SHOCKWAVE_MS = 800;
/** Camera rigs: the whole Christmas table at rest; the globe for a draw or when immersive. */
const WIDE = { distance: 10, height: 3.1, targetY: 1.65 };
const CLOSE = { distance: 6.0, height: 1.95, targetY: 1.32 };
/** Below this aspect ratio the camera backs away so the set still fits. */
const DESIGN_ASPECT = 1.5;
/**
 * Full-page rendering budget; denser displays are rendered below native. The
 * frame is fill-rate bound, and 4x MSAA keeps a 1080p image clean when upscaled.
 */
const MAX_PIXELS = 1920 * 1080;
/** A machine that cannot hold this frame time sheds resolution, a step at a time. */
const SLOW_FRAME_MS = 20;
const RESOLUTION_STEP = 0.8;
const MIN_RESOLUTION = 0.5;
const ADAPT_INTERVAL_MS = 2000;
/** Star tints (linear, above 1 so they bloom): warm white, gold, ice blue. */
const STAR_TINTS = [
  [1.5, 1.4, 1.2],
  [1.6, 1.25, 0.7],
  [1.0, 1.3, 1.7],
];
const LINK_REACH = 0.4;

export interface StagePerson {
  id: string;
  name: string;
  /** Employee number, shown under a winner's name once they are revealed. */
  ticketNo: string;
}

export interface StageEvents {
  onReady(): void;
  onError(error: unknown): void;
  /** Fired repeatedly while the vortex spins; `energy` is 0..1. */
  onTick(energy: number): void;
  /** The draw has finished and the winners are locked in. */
  onComplete(): void;
}

type Phase = 'idle' | 'draw' | 'reveal';

const damp = (current: number, target: number, rate: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-rate * dt));

/**
 * Ambient occlusion for the solid set only. The pass renders its own depth and
 * normals, so the see-through overlay (tags, stars, glass, flames) is hidden
 * while it runs; otherwise every name tag would cast a dark halo.
 */
class SolidAOPass extends GTAOPass {
  constructor(
    scene: THREE.Scene,
    camera: THREE.Camera,
    private readonly overlay: THREE.Object3D,
  ) {
    super(scene, camera);
    this.blendIntensity = 0.9;
    this.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.4, thickness: 1.2, samples: 12 });
  }

  /** Half resolution: occlusion is soft by nature, and this is a quarter of the fill cost. */
  override setSize(width: number, height: number): void {
    super.setSize(Math.ceil(width / 2), Math.ceil(height / 2));
  }

  override render(...args: Parameters<GTAOPass['render']>): void {
    this.overlay.visible = false;
    super.render(...args);
    this.overlay.visible = true;
  }
}

/**
 * Imperative three.js stage: a Blender-authored Christmas table whose snow
 * globe holds every name as a star. A draw whips the stars into a vortex and
 * flings the winners out toward the camera as one constellation.
 *
 * Framework-agnostic on purpose — React only mounts it and forwards events.
 */
export class SnowglobeScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(30, DESIGN_ASPECT, 0.1, 60);
  private readonly tags: NameTags;
  private readonly snow: THREE.Points;
  private readonly snowSeeds: Float32Array;
  private readonly shockwave: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  private readonly flash = new THREE.PointLight(0xffe08a, 0, 6);
  private readonly fireLight = new THREE.PointLight(0xff8a3c, 0, 18);
  private readonly keyLight = new THREE.DirectionalLight(0xffe9cf, KEY_INTENSITY);
  private readonly graph: StarGraph;
  private readonly sky: SkyConstellation;
  /** Stars still in the vortex, packed xyz, and the links found among them. */
  private readonly vortexStars = new Float32Array(MAX_DISPLAYED * 3);
  private readonly vortexLinks = createLinkBuffer(MAX_DISPLAYED);
  /** Winner stars by reveal index, packed xyz, and how far each has travelled. */
  private readonly winnerStars = new Float32Array(MAX_DISPLAYED * 3);
  private readonly winnerTravel = new Float32Array(MAX_DISPLAYED);

  private readonly fire: HearthFire;
  /** Everything see-through: drawn in the beauty pass, hidden from the AO pass. */
  private readonly overlay = new THREE.Group();

  private mixer: THREE.AnimationMixer | null = null;
  private readonly globeCenter = new THREE.Vector3(0, 1.4, 0);
  private readonly vortexAnchor = new THREE.Vector3(0, 1.48, 0);
  private readonly revealAnchor = new THREE.Vector3(0, 1.5, 1.25);

  private roster: StagePerson[] = [];
  private rosterKey = '';
  private tagsShowIds = false;
  private pendingRoster: StagePerson[] | null = null;
  /** Roster slot -> index in the reveal grid. */
  private winnerSlots = new Map<number, number>();
  private layout: RevealLayout = revealLayout(0);

  private phase: Phase = 'idle';
  private drawStart = 0;
  private drawDuration = 1;
  private lastTick = 0;
  private shockStart = -Infinity;
  private energy = 0;
  private converge = 0;
  private angle = 0;
  private lastFrame = 0;
  private frameMs = 0;
  private resolution = 1;
  /** No adapting before this time; Infinity until the model is in and compiled. */
  private adaptAfter = Infinity;
  private viewport = { width: 0, height: 0, insetRight: 0 };
  /** 0 = wide shot of the table, 1 = close on the globe. */
  private focus = 0;
  private fit = 1;
  private immersive = false;
  private readonly raycaster = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2();
  private readonly globeHit = new THREE.Sphere();
  private readonly pedestalHit = new THREE.Box3();
  private readonly plaqueHit = new THREE.Box3();
  private readonly plaque = new PlaqueLabel();
  private absentIds: ReadonlySet<string> = new Set();
  private button: THREE.Object3D | null = null;
  private buttonRestZ = 0;
  private labelRestZ = 0;
  private buttonHeld = false;
  /** 0 = at rest, 1 = pushed fully in. */
  private buttonPress = 0;
  private disposed = false;

  constructor(
    canvas: HTMLCanvasElement,
    private readonly events: StageEvents,
    private readonly reducedMotion: boolean,
  ) {
    // MSAA comes from the composer's render target, not the default framebuffer.
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.shadowMap.enabled = true;

    const target = new THREE.WebGLRenderTarget(1, 1, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, target);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.35, 0.45, 1.5);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.composer.addPass(new SolidAOPass(this.scene, this.camera, this.overlay));
    this.composer.addPass(this.bloom);
    const vignette = new ShaderPass(VignetteShader);
    vignette.uniforms.offset.value = 0.9;
    vignette.uniforms.darkness.value = 1.15;
    this.composer.addPass(vignette);
    this.composer.addPass(new OutputPass());

    this.scene.background = new THREE.Color(BACKDROP);
    this.scene.fog = new THREE.Fog(BACKDROP, 16, 36);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    pmrem.dispose();

    this.addLights();
    this.addFloor();
    this.snow = this.createSnow();
    this.snowSeeds = this.snow.userData.seeds as Float32Array;
    this.shockwave = this.createShockwave();
    this.tags = new NameTags(MAX_DISPLAYED, this.renderer.capabilities.getMaxAnisotropy());
    const starTexture = createStarTexture();
    const maxLinks = (MAX_DISPLAYED * (MAX_DISPLAYED - 1)) / 2 + MAX_DISPLAYED;
    this.graph = new StarGraph(MAX_DISPLAYED, maxLinks, starTexture);
    this.sky = new SkyConstellation(starTexture);
    this.fire = new HearthFire(starTexture);
    this.fire.object.visible = false;
    this.overlay.add(
      this.snow,
      this.shockwave,
      this.tags.group,
      this.graph.object,
      this.sky.object,
      this.fire.object,
      this.plaque.mesh,
    );
    this.scene.add(this.overlay, this.flash);

    new GLTFLoader().load(
      MODEL_URL,
      (gltf) => this.onModelLoaded(gltf),
      undefined,
      (error) => this.events.onError(error),
    );

    this.renderer.setAnimationLoop(this.frame);
  }

  // ------------------------------------------------------------ public API

  /** Updates who floats in the globe. Deferred while a draw or reveal is on screen. */
  setParticipants(eligible: StagePerson[]): void {
    if (this.phase === 'idle' && this.converge < 0.02) {
      this.applyRoster(selectRoster(eligible, []), []);
    } else {
      this.pendingRoster = eligible;
    }
  }

  /** Runs the draw animation; `winners` are already decided by the lottery engine. */
  startDraw(eligible: StagePerson[], winners: StagePerson[], durationMs: number): void {
    // Every draw clicks the button, whether it came from the pointer or the keyboard.
    this.buttonPress = 1;
    this.pendingRoster = null;
    this.applyRoster(selectRoster(eligible, winners), winners);
    this.phase = 'draw';
    this.drawStart = performance.now();
    this.drawDuration = durationMs;
    this.lastTick = 0;
    this.converge = 0;
  }

  /** Sends the winners back into the globe once the host has acknowledged them. */
  endReveal(): void {
    if (this.phase === 'reveal') this.phase = 'idle';
  }

  /** Holds the camera close on the globe even while nothing is being drawn. */
  setImmersive(immersive: boolean): void {
    this.immersive = immersive;
  }

  /** The pointer is holding the draw plaque down (or has let go). */
  setButtonHeld(held: boolean): void {
    this.buttonHeld = held;
  }

  /** What pressing the draw button will do right now. */
  setButtonLabel(text: string): void {
    this.plaque.setText(text);
  }

  /** Revealed winners the host has marked as not present; they are shown struck out. */
  setAbsent(ids: ReadonlySet<string>): void {
    this.absentIds = ids;
  }

  /** The revealed winner under a viewport point (CSS pixels), by person id. */
  hitWinner(clientX: number, clientY: number): string | null {
    if (this.phase !== 'reveal') return null;
    this.aim(clientX, clientY);
    for (const slot of this.winnerSlots.keys()) {
      if (this.raycaster.intersectObject(this.tags.tags[slot], false).length > 0) {
        return this.roster[slot].id;
      }
    }
    return null;
  }

  private aim(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.set(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      1 - ((clientY - rect.top) / rect.height) * 2,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  /** What a viewport point (CSS pixels) lands on: the draw plaque, the rest of the globe, or neither. */
  hitTest(clientX: number, clientY: number): StageHit {
    this.aim(clientX, clientY);
    const { ray } = this.raycaster;
    if (ray.intersectsBox(this.plaqueHit)) return 'plaque';
    const onGlobe =
      ray.intersectsSphere(this.globeHit.set(this.globeCenter, 1.05)) ||
      ray.intersectsBox(this.pedestalHit);
    return onGlobe ? 'globe' : null;
  }

  /**
   * `insetRight` is how many pixels of the right edge are covered by HUD; the
   * view is shifted so the globe stays centred in what is left.
   */
  resize(width: number, height: number, insetRight: number = 0): void {
    if (width === 0 || height === 0) return;
    this.viewport = { width, height, insetRight };
    const ratio =
      Math.min(window.devicePixelRatio, 2, Math.sqrt(MAX_PIXELS / (width * height))) *
      this.resolution;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(width, height);
    this.camera.aspect = width / height;
    this.camera.setViewOffset(width, height, insetRight / 2, 0, width, height);
    this.fit = Math.max(1, DESIGN_ASPECT / ((width - insetRight) / height));
    this.camera.updateProjectionMatrix();
  }

  dispose(): void {
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.mixer?.stopAllAction();
    this.scene.traverse((object) => {
      const mesh = object as THREE.Mesh;
      mesh.geometry?.dispose();
      const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const material of materials) {
        if (!material) continue;
        (material as THREE.MeshBasicMaterial).map?.dispose();
        material.dispose();
      }
    });
    this.tags.dispose();
    this.scene.environment?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }

  // ---------------------------------------------------------- scene set-up

  private addLights(): void {
    // Warm ceiling light: the only shadow caster, framed on the whole table.
    const key = this.keyLight;
    key.position.set(-3.5, 8, 5.5);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 1.5;
    key.shadow.bias = -0.0003;
    key.shadow.normalBias = 0.015;
    const cam = key.shadow.camera;
    cam.left = -7.5;
    cam.right = 7.5;
    cam.bottom = -5;
    cam.top = 5.5;
    cam.near = 1;
    cam.far = 24;

    const moon = new THREE.DirectionalLight(0x7fa8ff, 0.4);
    moon.position.set(7, 5, -1.5);

    const village = new THREE.PointLight(0xffb45a, 0.45, 2.4);
    village.position.set(-0.1, 1.2, 0.35);
    const treeGlow = new THREE.PointLight(0xffd28a, 7, 9);
    treeGlow.position.set(3.4, 2.4, -1.9);
    const candles = new THREE.PointLight(0xffb060, 1.6, 4);
    candles.position.set(-2.35, 0.75, 1.6);

    this.scene.add(key, moon, village, treeGlow, candles, this.fireLight);
  }

  private addFloor(): void {
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(60, 40),
      new THREE.MeshStandardMaterial({ color: 0x1c110b, roughness: 0.85 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  private createSnow(): THREE.Points {
    // Per flake: [angle, radial fraction, height (globe radii), speed].
    const seeds = new Float32Array(SNOW_COUNT * 4);
    for (let i = 0; i < SNOW_COUNT; i++) {
      seeds[i * 4] = Math.random() * Math.PI * 2;
      seeds[i * 4 + 1] = Math.sqrt(Math.random());
      seeds[i * 4 + 2] = -0.48 + Math.random() * 1.4;
      seeds[i * 4 + 3] = 0.5 + Math.random();
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(SNOW_COUNT * 3), 3),
    );

    const dot = document.createElement('canvas');
    dot.width = dot.height = 32;
    const ctx = dot.getContext('2d')!;
    const gradient = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, 'rgba(255,255,255,1)');
    gradient.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 32, 32);

    const snow = new THREE.Points(
      geometry,
      new THREE.PointsMaterial({
        map: new THREE.CanvasTexture(dot),
        size: 0.03,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    snow.frustumCulled = false;
    snow.userData.seeds = seeds;
    return snow;
  }

  private createShockwave(): THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.965, 1, 96),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.7, 1.35, 0.7),
        transparent: true,
        opacity: 0,
        depthWrite: false,
        depthTest: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    ring.visible = false;
    ring.renderOrder = 15;
    return ring;
  }

  private onModelLoaded(gltf: GLTF): void {
    if (this.disposed) return;
    const root = gltf.scene;
    root.updateMatrixWorld(true);

    const glass = root.getObjectByName('Glass') as THREE.Mesh | undefined;
    const firelight = root.getObjectByName('AnchorFire');
    const hearth = root.getObjectByName('AnchorHearth');
    const vortex = root.getObjectByName('AnchorVortex');
    const reveal = root.getObjectByName('AnchorReveal');
    const plaque = root.getObjectByName('AnchorPlaque');
    const button = root.getObjectByName('DrawButton');
    if (!glass || !firelight || !hearth || !vortex || !reveal || !plaque || !button) {
      this.events.onError(new Error('snowglobe.glb is missing a contract node'));
      return;
    }

    root.traverse((object) => {
      if ((object as THREE.Mesh).isMesh) {
        object.castShadow = true;
        object.receiveShadow = true;
      }
    });

    // Reflection-only shell: black diffuse + additive blending leaves just the
    // Fresnel environment reflections, and unlike transmission it never hides
    // the transparent tags and snow inside.
    (glass.material as THREE.Material).dispose();
    glass.material = new THREE.MeshPhysicalMaterial({
      color: 0x000000,
      roughness: 0.04,
      envMapIntensity: 2.4,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    glass.castShadow = false;
    glass.receiveShadow = false;
    glass.renderOrder = 5;
    glass.getWorldPosition(this.globeCenter);
    vortex.getWorldPosition(this.vortexAnchor);
    reveal.getWorldPosition(this.revealAnchor);
    plaque.getWorldPosition(this.plaque.mesh.position);
    this.button = button;
    this.buttonRestZ = button.position.z;
    this.labelRestZ = this.plaque.mesh.position.z;
    // A little generous: the plaque is a small target from the back of the room.
    this.plaqueHit.setFromCenterAndSize(this.plaque.mesh.position, PLAQUE_HIT_SIZE);
    this.pedestalHit.setFromCenterAndSize(
      new THREE.Vector3(this.globeCenter.x, this.plaque.mesh.position.y, this.globeCenter.z),
      new THREE.Vector3(2.2, PEDESTAL_HEIGHT, 2.2),
    );
    this.shockwave.position.copy(this.globeCenter);
    this.flash.position.copy(this.vortexAnchor);

    firelight.getWorldPosition(this.fireLight.position);
    hearth.getWorldPosition(this.fire.object.position);
    this.fire.object.visible = true;

    // Compile every shader now, the shockwave's included, so the first reveal
    // does not stall on it at the very moment the winners fly out.
    this.shockwave.visible = true;
    this.renderer.compile(this.scene, this.camera);
    this.shockwave.visible = false;
    this.adaptAfter = performance.now() + ADAPT_INTERVAL_MS;

    this.mixer = new THREE.AnimationMixer(root);
    for (const clip of gltf.animations) this.mixer.clipAction(clip).play();

    this.scene.add(root);
    this.overlay.attach(glass);
    this.events.onReady();
  }

  // -------------------------------------------------------------- roster

  private applyRoster(roster: StagePerson[], winners: StagePerson[]): void {
    const winnerIds = new Set(winners.map((w) => w.id));
    this.winnerSlots = new Map();
    roster.forEach((person, slot) => {
      if (winnerIds.has(person.id)) this.winnerSlots.set(slot, this.winnerSlots.size);
    });
    this.layout = revealLayout(this.winnerSlots.size);

    this.roster = roster;
    const key = roster.map((p) => `${p.id}:${p.name}`).join('|');
    if (key !== this.rosterKey || this.tagsShowIds) {
      this.rosterKey = key;
      this.tagsShowIds = false;
      this.tags.setLabels(roster.map((p) => ({ name: p.name })));
    }
  }

  /** Winners gain their employee number as they leave the crowd — not before, which would give them away. */
  private showWinnerIds(): void {
    this.tagsShowIds = true;
    this.tags.setLabels(
      this.roster.map((p, slot) => ({
        name: p.name,
        caption: this.winnerSlots.has(slot) ? p.ticketNo : undefined,
      })),
    );
  }

  // ---------------------------------------------------------- frame loop

  private readonly frame = (now: number): void => {
    this.adaptResolution(now, now - this.lastFrame);
    const dt = Math.min(0.05, (now - this.lastFrame) / 1000);
    this.lastFrame = now;

    this.advanceDraw(now, dt);
    this.angle += (0.1 + this.energy * this.energy * 7.5) * dt;
    const flash = Math.max(0, 1 - (now - this.shockStart) / SHOCKWAVE_MS);

    this.focus = damp(this.focus, this.immersive || this.phase !== 'idle' ? 1 : 0, 2.4, dt);
    this.updateCamera(now);
    this.updateRoster(now);
    this.updateButton(dt);
    this.updateFire(now);
    this.sky.update(now / 1000, this.energy);
    this.updateSnow(dt);
    this.updateShockwave(flash);

    if (this.mixer) {
      this.mixer.timeScale = 1 + this.energy * 6;
      this.mixer.update(dt);
    }
    this.flash.intensity = flash * 2.5 + (this.phase === 'reveal' ? 0.25 : 0);
    // House lights down for the reveal: the names must never wash out.
    this.bloom.strength = 0.4 + this.energy * 0.3 - this.converge * 0.2;
    this.keyLight.intensity = KEY_INTENSITY * (1 - 0.6 * this.converge);
    this.composer.render(dt);
  };

  /** Trades sharpness for smoothness on hardware that cannot keep up. */
  private adaptResolution(now: number, gapMs: number): void {
    // A long gap is a hidden tab or a one-off stall, not the steady frame rate.
    if (gapMs > 100) return;
    this.frameMs = damp(this.frameMs || gapMs, gapMs, 2, gapMs / 1000);
    if (now < this.adaptAfter || this.frameMs < SLOW_FRAME_MS) return;
    if (this.resolution <= MIN_RESOLUTION) return;
    this.resolution = Math.max(MIN_RESOLUTION, this.resolution * RESOLUTION_STEP);
    this.adaptAfter = now + ADAPT_INTERVAL_MS;
    this.resize(this.viewport.width, this.viewport.height, this.viewport.insetRight);
  }

  private advanceDraw(now: number, dt: number): void {
    if (this.phase === 'draw') {
      const t = (now - this.drawStart) / this.drawDuration;
      const sample = sampleDraw(t);
      this.energy = sample.energy;
      this.converge = sample.converge;
      if (!this.tagsShowIds && sample.converge > 0) this.showWinnerIds();
      if (t < 0.93 && now - this.lastTick > tickIntervalMs(sample.energy)) {
        this.lastTick = now;
        this.events.onTick(sample.energy);
      }
      if (t >= 1) {
        this.phase = 'reveal';
        this.shockStart = now;
        this.events.onComplete();
      }
      return;
    }

    const revealing = this.phase === 'reveal';
    this.energy = damp(this.energy, revealing ? 0.4 : 0, 3, dt);
    this.converge = damp(this.converge, revealing ? 1 : 0, 5, dt);
    if (!revealing && this.pendingRoster && this.converge < 0.02) {
      this.applyRoster(selectRoster(this.pendingRoster, []), []);
      this.pendingRoster = null;
    }
  }

  private updateCamera(now: number): void {
    const { focus } = this;
    const calm = this.reducedMotion ? 0 : 1 - this.converge;
    const sway = Math.sin(now * 0.0002) * THREE.MathUtils.lerp(0.13, 0.05, focus) * calm;
    const shake = Math.max(0, this.energy - 0.6) * 0.03 * calm;
    const distance =
      THREE.MathUtils.lerp(WIDE.distance, CLOSE.distance, focus) *
      this.fit *
      (1 - 0.05 * this.energy);
    this.camera.position.set(
      Math.sin(sway) * distance + (Math.random() - 0.5) * shake,
      THREE.MathUtils.lerp(WIDE.height, CLOSE.height, focus) + (Math.random() - 0.5) * shake,
      Math.cos(sway) * distance,
    );
    this.camera.lookAt(0, THREE.MathUtils.lerp(WIDE.targetY, CLOSE.targetY, focus), 0);
  }

  /**
   * Every name is a star. Stars in the vortex are joined to their neighbours
   * like a knowledge graph; winners fly out and form one gold constellation.
   */
  private updateRoster(now: number): void {
    const count = this.roster.length;
    const winnerCount = this.winnerSlots.size;
    const { converge, graph, layout, vortexStars, winnerStars, winnerTravel } = this;
    const dim = 1 - 0.96 * converge;
    // A crowd gets smaller, finer names, stars and links so everyone still fits.
    const size = tagScale(count);
    graph.setScale(THREE.MathUtils.lerp(size, Math.min(1, layout.scale), converge));
    // Everyone who did not win fades back while the winners take the stage.
    this.tags.idleMaterial.opacity = 1 - 0.92 * converge;
    graph.begin();
    let inVortex = 0;

    for (let slot = 0; slot < count; slot++) {
      const tag = this.tags.tags[slot];
      const [ox, oy, oz] = orbitPosition(slot, count, this.angle, converge);
      const x = this.vortexAnchor.x + ox;
      const y = this.vortexAnchor.y + oy;
      const z = this.vortexAnchor.z + oz;

      const revealIndex = this.winnerSlots.get(slot);
      // Winners peel away one after another rather than all at once.
      const travel =
        revealIndex === undefined
          ? 0
          : smoothstep(0, 1, converge * 1.4 - 0.4 * (revealIndex / Math.max(1, winnerCount - 1)));
      if (revealIndex !== undefined) winnerTravel[revealIndex] = travel;

      if (travel > 0) {
        const [gx, gy] = layout.offsets[revealIndex!];
        tag.position.set(
          THREE.MathUtils.lerp(x, this.revealAnchor.x + gx, travel),
          THREE.MathUtils.lerp(y - TAG_DROP * size, this.revealAnchor.y + gy, travel),
          THREE.MathUtils.lerp(z, this.revealAnchor.z, travel),
        );
        tag.scale.setScalar(THREE.MathUtils.lerp(size, layout.scale, travel));
        tag.material = this.absentIds.has(this.roster[slot].id)
          ? this.tags.absentMaterial
          : this.tags.winnerMaterial;
        tag.renderOrder = 20;
        const rise = THREE.MathUtils.lerp(TAG_DROP * size, WINNER_STAR_RISE * layout.scale, travel);
        winnerStars.set([tag.position.x, tag.position.y + rise, tag.position.z], revealIndex! * 3);
        const glow = 1 + travel;
        graph.addStar(
          tag.position.x,
          tag.position.y + rise,
          tag.position.z,
          1.7 * glow,
          1.3 * glow,
          0.6 * glow,
        );
      } else {
        tag.position.set(x, y - TAG_DROP * size, z);
        tag.scale.setScalar(size);
        tag.material = this.tags.idleMaterial;
        tag.renderOrder = 0;
        vortexStars.set([x, y, z], inVortex++ * 3);
        const tint = STAR_TINTS[slot % STAR_TINTS.length];
        const twinkle = (0.75 + 0.25 * Math.sin(now * 0.003 + slot * 1.9)) * dim;
        graph.addStar(x, y, z, tint[0] * twinkle, tint[1] * twinkle, tint[2] * twinkle);
      }
      tag.quaternion.copy(this.camera.quaternion);
    }

    const reach = linkDistance(count, LINK_REACH, FULL_SIZE_COUNT);
    const links = findLinks(vortexStars, inVortex, reach, this.vortexLinks);
    for (let i = 0; i < links; i++) {
      const glow = this.vortexLinks.strength[i] * dim;
      graph.addLink(
        vortexStars,
        this.vortexLinks.pairs[i * 2],
        this.vortexLinks.pairs[i * 2 + 1],
        0.9 * glow,
        1.3 * glow,
        1.9 * glow,
      );
    }
    for (const [a, b] of layout.links) {
      const glow = Math.min(winnerTravel[a], winnerTravel[b]);
      if (glow > 0) graph.addLink(winnerStars, a, b, 1.5 * glow, 1.1 * glow, 0.45 * glow);
    }
    graph.commit();
  }

  private updateButton(dt: number): void {
    if (!this.button) return;
    // Goes in fast, springs back a touch slower: reads as a click even on a quick tap.
    this.buttonPress = this.buttonHeld
      ? damp(this.buttonPress, 1, 40, dt)
      : damp(this.buttonPress, 0, 9, dt);
    const travel = this.buttonPress * BUTTON_TRAVEL;
    this.button.position.z = this.buttonRestZ - travel;
    this.plaque.mesh.position.z = this.labelRestZ - travel;
    // The lettering falls into shadow as the plaque sinks.
    this.plaque.mesh.material.color.setScalar(1 - 0.3 * this.buttonPress);
  }

  private updateFire(now: number): void {
    const t = now / 1000;
    const flicker =
      0.5 + 0.2 * Math.sin(t * 11.3) + 0.2 * Math.sin(t * 7.1 + 1.3) + 0.1 * Math.sin(t * 23.7);
    this.fireLight.intensity = (this.reducedMotion ? 7 : 5 + 4 * flicker) * (1 + this.energy * 0.6);
    this.fire.update(this.reducedMotion ? 0 : t, this.energy);
  }

  private updateSnow(dt: number): void {
    const seeds = this.snowSeeds;
    const positions = this.snow.geometry.attributes.position as THREE.BufferAttribute;
    const swirl = 0.15 + this.energy * 5;
    // Calm: flakes drift down. Shaken: the blizzard is sucked upward.
    const rise = -0.07 + this.energy * 0.7;
    for (let i = 0; i < SNOW_COUNT; i++) {
      const s = i * 4;
      seeds[s] += swirl * seeds[s + 3] * dt;
      let h = seeds[s + 2] + rise * seeds[s + 3] * dt;
      if (h < -0.48) h += 1.4;
      else if (h > 0.92) h -= 1.4;
      seeds[s + 2] = h;
      const radius = seeds[s + 1] * 0.93 * Math.sqrt(1 - h * h);
      positions.setXYZ(
        i,
        this.globeCenter.x + Math.cos(seeds[s]) * radius,
        this.globeCenter.y + h,
        this.globeCenter.z + Math.sin(seeds[s]) * radius,
      );
    }
    positions.needsUpdate = true;
  }

  private updateShockwave(flash: number): void {
    this.shockwave.visible = flash > 0;
    if (flash <= 0) return;
    this.shockwave.scale.setScalar(0.4 + (1 - flash) * 2.4);
    this.shockwave.material.opacity = flash;
    this.shockwave.quaternion.copy(this.camera.quaternion);
  }
}
