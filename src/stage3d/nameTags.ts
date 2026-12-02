import * as THREE from 'three';
import { FULL_SIZE_COUNT, TAG_HEIGHT, TAG_WIDTH } from './drawTimeline';

const CELL_W = 256;
const CELL_H = 72;
const COLS = 8;
export const FONT_FAMILY = '"Zen Maru Gothic", "PingFang TC", "Microsoft JhengHei", sans-serif';

/**
 * Billboarded name tags for the crowd in the globe, drawn from one shared
 * texture atlas. Revealed winners leave this atlas for HTML labels
 * (see winnerLabels.ts).
 *
 * Slot i always samples atlas cell i, so changing who is shown only repaints
 * the canvas — no geometry or material churn.
 */
export class NameTags {
  readonly group = new THREE.Group();
  readonly tags: THREE.Mesh[] = [];
  readonly material: THREE.MeshBasicMaterial;

  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private names: string[] = [];

  constructor(capacity: number, anisotropy: number) {
    const rows = Math.ceil(capacity / COLS);
    this.canvas.width = COLS * CELL_W;
    this.canvas.height = rows * CELL_H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = anisotropy;
    this.material = new THREE.MeshBasicMaterial({
      map: this.texture,
      transparent: true,
      depthWrite: false,
    });

    for (let i = 0; i < capacity; i++) {
      const geometry = new THREE.PlaneGeometry(TAG_WIDTH, TAG_HEIGHT);
      const u0 = (i % COLS) / COLS;
      const v1 = 1 - Math.floor(i / COLS) / rows;
      const u1 = u0 + 1 / COLS;
      const v0 = v1 - 1 / rows;
      geometry.setAttribute(
        'uv',
        new THREE.Float32BufferAttribute([u0, v1, u1, v1, u0, v0, u1, v0], 2),
      );
      const tag = new THREE.Mesh(geometry, this.material);
      tag.visible = false;
      this.tags.push(tag);
      this.group.add(tag);
    }

    // The web font may arrive after the first paint; repaint once it has.
    document.fonts?.ready.then(() => this.paint()).catch(() => undefined);
  }

  setNames(names: string[]): void {
    this.names = names.slice(0, this.tags.length);
    this.tags.forEach((tag, i) => {
      tag.visible = i < this.names.length;
    });
    this.paint();
  }

  dispose(): void {
    this.tags.forEach((tag) => tag.geometry.dispose());
    this.material.dispose();
    this.texture.dispose();
  }

  private paint(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // A crowd is drawn in a lighter weight: small names stay crisp, not blobby.
    const crowded = this.names.length > FULL_SIZE_COUNT;
    const weight = crowded ? 500 : 700;
    this.names.forEach((name, i) => {
      const x = (i % COLS) * CELL_W + CELL_W / 2;
      const y = Math.floor(i / COLS) * CELL_H + CELL_H / 2 + 2;
      let size = 40;
      const maxWidth = CELL_W - 44;
      do {
        ctx.font = `${weight} ${size}px ${FONT_FAMILY}`;
        size -= 2;
      } while (ctx.measureText(name).width > maxWidth && size > 16);
      // No plate behind the name: an outline keeps it legible while the
      // constellation lines stay visible between the labels.
      ctx.lineJoin = 'round';
      ctx.lineWidth = crowded ? 6 : 9;
      ctx.strokeStyle = 'rgba(6, 12, 32, 0.92)';
      ctx.strokeText(name, x, y, maxWidth);
      ctx.fillStyle = '#F6EFDC';
      ctx.fillText(name, x, y, maxWidth);
    });

    this.texture.needsUpdate = true;
  }
}
