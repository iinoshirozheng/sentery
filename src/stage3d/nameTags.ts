import * as THREE from 'three';
import { FULL_SIZE_COUNT, TAG_HEIGHT, TAG_WIDTH } from './drawTimeline';

const CELL_W = 256;
const CELL_H = 72;
const COLS = 8;
const CAPTION_FONT = '600 22px ui-monospace, "SF Mono", Menlo, monospace';
const FONT_FAMILY = '"Zen Maru Gothic", "PingFang TC", "Microsoft JhengHei", sans-serif';

/** What one tag shows: a name, and under it an optional caption (the employee number). */
export interface TagLabel {
  name: string;
  caption?: string;
}

/**
 * Billboarded name tags drawn from one shared texture atlas.
 *
 * Slot i always samples atlas cell i, so changing who is shown only repaints
 * the canvas — no geometry or material churn. All tags share two materials
 * (idle and winner), which keeps per-frame state changes trivial.
 */
export class NameTags {
  readonly group = new THREE.Group();
  readonly tags: THREE.Mesh[] = [];
  readonly idleMaterial: THREE.MeshBasicMaterial;
  readonly winnerMaterial: THREE.MeshBasicMaterial;
  readonly absentMaterial: THREE.MeshBasicMaterial;

  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private labels: TagLabel[] = [];

  constructor(capacity: number, anisotropy: number) {
    const rows = Math.ceil(capacity / COLS);
    this.canvas.width = COLS * CELL_W;
    this.canvas.height = rows * CELL_H;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = anisotropy;

    const base = { map: this.texture, transparent: true, depthWrite: false };
    this.idleMaterial = new THREE.MeshBasicMaterial(base);
    // A warm lift that stays under the bloom threshold: winners must read
    // clearly from the back of the room, so the text is never blown out.
    this.winnerMaterial = new THREE.MeshBasicMaterial({
      ...base,
      color: new THREE.Color(1.3, 1.15, 0.8),
      depthTest: false,
    });

    // A winner marked as not present: faded to a cold red, clearly out of the line-up.
    this.absentMaterial = new THREE.MeshBasicMaterial({
      ...base,
      color: new THREE.Color(1.0, 0.3, 0.28),
      opacity: 0.55,
      depthTest: false,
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
      const tag = new THREE.Mesh(geometry, this.idleMaterial);
      tag.visible = false;
      this.tags.push(tag);
      this.group.add(tag);
    }

    // The web font may arrive after the first paint; repaint once it has.
    document.fonts?.ready.then(() => this.paint()).catch(() => undefined);
  }

  setLabels(labels: TagLabel[]): void {
    this.labels = labels.slice(0, this.tags.length);
    this.tags.forEach((tag, i) => {
      tag.visible = i < this.labels.length;
    });
    this.paint();
  }

  dispose(): void {
    this.tags.forEach((tag) => tag.geometry.dispose());
    this.idleMaterial.dispose();
    this.winnerMaterial.dispose();
    this.absentMaterial.dispose();
    this.texture.dispose();
  }

  private paint(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // A crowd is drawn in a lighter weight: small names stay crisp, not blobby.
    const crowded = this.labels.length > FULL_SIZE_COUNT;
    const weight = crowded ? 500 : 700;
    this.labels.forEach(({ name, caption }, i) => {
      const x = (i % COLS) * CELL_W + CELL_W / 2;
      const top = Math.floor(i / COLS) * CELL_H;
      // A captioned name moves up and shrinks to leave a line for the caption.
      const y = top + (caption ? 25 : CELL_H / 2 + 2);
      let size = caption ? 34 : 40;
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
      if (caption) {
        ctx.font = CAPTION_FONT;
        ctx.lineWidth = 5;
        ctx.strokeText(caption, x, top + 57, maxWidth);
        ctx.fillStyle = '#F2CB6B';
        ctx.fillText(caption, x, top + 57, maxWidth);
      }
    });

    this.texture.needsUpdate = true;
  }
}
