import * as THREE from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { createLinkBuffer, findLinks, seeded } from './constellation';

/** A soft core with a four-point flare: reads as a star at any size. */
export function createStarTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const glow = ctx.createRadialGradient(half, half, 0, half, half, half);
  glow.addColorStop(0, 'rgba(255,255,255,1)');
  glow.addColorStop(0.12, 'rgba(255,255,255,0.85)');
  glow.addColorStop(0.3, 'rgba(255,255,255,0.22)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  ctx.globalCompositeOperation = 'lighter';
  for (const horizontal of [true, false]) {
    const ray = horizontal
      ? ctx.createLinearGradient(0, half, size, half)
      : ctx.createLinearGradient(half, 0, half, size);
    ray.addColorStop(0, 'rgba(255,255,255,0)');
    ray.addColorStop(0.5, 'rgba(255,255,255,0.9)');
    ray.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = ray;
    if (horizontal) ctx.fillRect(0, half - 1.5, size, 3);
    else ctx.fillRect(half - 1.5, 0, 3, size);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const starMaterial = (map: THREE.Texture, size: number) =>
  new THREE.PointsMaterial({
    map,
    size,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

/**
 * Stars joined by glowing lines, rewritten every frame: two draw calls no
 * matter how many names or links are on screen. Colours are additive, so a
 * black star or link is simply invisible.
 */
export class StarGraph {
  readonly object = new THREE.Group();

  private readonly points: THREE.Points;
  private readonly lines: LineSegments2;
  private readonly starPositions: Float32Array;
  private readonly starColors: Float32Array;
  private readonly linkPositions: Float32Array;
  private readonly linkColors: Float32Array;
  private stars = 0;
  private links = 0;

  constructor(
    maxStars: number,
    private readonly maxLinks: number,
    map: THREE.Texture,
  ) {
    this.starPositions = new Float32Array(maxStars * 3);
    this.starColors = new Float32Array(maxStars * 3);
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(this.starPositions, 3));
    starGeometry.setAttribute('color', new THREE.BufferAttribute(this.starColors, 3));
    this.points = new THREE.Points(starGeometry, starMaterial(map, 0.3));
    this.points.frustumCulled = false;
    this.points.renderOrder = 1;

    this.linkPositions = new Float32Array(maxLinks * 6);
    this.linkColors = new Float32Array(maxLinks * 6);
    const linkGeometry = new LineSegmentsGeometry();
    linkGeometry.setPositions(this.linkPositions);
    linkGeometry.setColors(this.linkColors);
    this.lines = new LineSegments2(
      linkGeometry,
      new LineMaterial({
        linewidth: 2,
        vertexColors: true,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.lines.frustumCulled = false;
    // Before the name tags, so a name always covers the lines behind it.
    this.lines.renderOrder = -1;

    this.object.add(this.lines, this.points);
  }

  /** Shrinks stars and thins links for a crowded graph; 1 is full size. */
  setScale(scale: number): void {
    (this.points.material as THREE.PointsMaterial).size = 0.3 * Math.max(0.45, scale);
    this.lines.material.linewidth = 2 * Math.max(0.4, scale);
  }

  begin(): void {
    this.stars = 0;
    this.links = 0;
  }

  addStar(x: number, y: number, z: number, r: number, g: number, b: number): void {
    const i = this.stars++ * 3;
    this.starPositions[i] = x;
    this.starPositions[i + 1] = y;
    this.starPositions[i + 2] = z;
    this.starColors[i] = r;
    this.starColors[i + 1] = g;
    this.starColors[i + 2] = b;
  }

  addLink(
    from: ArrayLike<number>,
    a: number,
    b: number,
    red: number,
    green: number,
    blue: number,
  ): void {
    if (this.links === this.maxLinks) return;
    const i = this.links++ * 6;
    for (let k = 0; k < 3; k++) {
      this.linkPositions[i + k] = from[a * 3 + k];
      this.linkPositions[i + 3 + k] = from[b * 3 + k];
    }
    for (let k = 0; k < 6; k += 3) {
      this.linkColors[i + k] = red;
      this.linkColors[i + k + 1] = green;
      this.linkColors[i + k + 2] = blue;
    }
  }

  commit(): void {
    const stars = this.points.geometry;
    stars.setDrawRange(0, this.stars);
    stars.attributes.position.needsUpdate = true;
    stars.attributes.color.needsUpdate = true;

    const links = this.lines.geometry;
    links.instanceCount = this.links;
    (links.attributes.instanceStart as THREE.InterleavedBufferAttribute).data.needsUpdate = true;
    (links.attributes.instanceColorStart as THREE.InterleavedBufferAttribute).data.needsUpdate =
      true;
  }
}

const SKY_STARS = 96;
const SKY_LINK_DISTANCE = 1.75;

/**
 * The star map drifting through the room behind the globe: a fixed graph of
 * twinkling stars. Its topology never changes, so only star colours update.
 */
export class SkyConstellation {
  readonly object = new THREE.Group();

  private readonly colors: Float32Array;
  private readonly phases: Float32Array;
  private readonly points: THREE.Points;

  constructor(map: THREE.Texture) {
    const random = seeded(24);
    const positions = new Float32Array(SKY_STARS * 3);
    this.colors = new Float32Array(SKY_STARS * 3);
    this.phases = new Float32Array(SKY_STARS);
    for (let i = 0; i < SKY_STARS; i++) {
      positions[i * 3] = (random() - 0.5) * 17;
      positions[i * 3 + 1] = 2.5 + random() * 3.2;
      positions[i * 3 + 2] = -4.0 + random() * 4.2;
      this.phases[i] = random() * Math.PI * 2;
    }

    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    starGeometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.points = new THREE.Points(starGeometry, starMaterial(map, 0.34));

    const buffer = createLinkBuffer(SKY_STARS);
    const count = findLinks(positions, SKY_STARS, SKY_LINK_DISTANCE, buffer);
    const linkPositions = new Float32Array(count * 6);
    const linkColors = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const glow = 0.18 + 0.5 * buffer.strength[i];
      for (let end = 0; end < 2; end++) {
        const star = buffer.pairs[i * 2 + end] * 3;
        linkPositions.set(positions.subarray(star, star + 3), i * 6 + end * 3);
        linkColors.set([glow * 0.75, glow * 0.9, glow * 1.25], i * 6 + end * 3);
      }
    }
    const linkGeometry = new THREE.BufferGeometry();
    linkGeometry.setAttribute('position', new THREE.BufferAttribute(linkPositions, 3));
    linkGeometry.setAttribute('color', new THREE.BufferAttribute(linkColors, 3));
    const lines = new THREE.LineSegments(
      linkGeometry,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );

    this.object.add(lines, this.points);
  }

  /** `energy` (0..1) makes the whole sky flare while the globe is drawing. */
  update(seconds: number, energy: number): void {
    for (let i = 0; i < SKY_STARS; i++) {
      const twinkle = 0.55 + 0.45 * Math.sin(seconds * (0.7 + (i % 5) * 0.23) + this.phases[i]);
      const glow = (0.35 + 0.9 * twinkle) * (1 + energy);
      this.colors[i * 3] = glow * (i % 3 === 0 ? 1.0 : 0.8);
      this.colors[i * 3 + 1] = glow * 0.9;
      this.colors[i * 3 + 2] = glow * (i % 3 === 0 ? 0.7 : 1.15);
    }
    this.points.geometry.attributes.color.needsUpdate = true;
    this.object.position.y = Math.sin(seconds * 0.21) * 0.06;
    this.object.rotation.y = Math.sin(seconds * 0.05) * 0.03;
  }
}
