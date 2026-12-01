import * as THREE from 'three';

const WIDTH = 512;
const HEIGHT = 104;
const FONT_FAMILY = '"Zen Maru Gothic", "PingFang TC", "Microsoft JhengHei", sans-serif';

/** Engraved-gold lettering on the pedestal's draw button; says what a press will do. */
export class PlaqueLabel {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;

  private readonly canvas = document.createElement('canvas');
  private readonly texture: THREE.CanvasTexture;
  private text = '';

  constructor() {
    this.canvas.width = WIDTH;
    this.canvas.height = HEIGHT;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.45, 0.092),
      new THREE.MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false }),
    );
    // The web font may arrive after the first paint; repaint once it has.
    document.fonts?.ready.then(() => this.paint()).catch(() => undefined);
  }

  setText(text: string): void {
    if (text === this.text) return;
    this.text = text;
    this.paint();
  }

  private paint(): void {
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, WIDTH, HEIGHT);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    // Spaced out like an engraving, and shrunk until the longest label fits.
    const spaced = [...this.text].join(' ');
    let size = 64;
    do {
      ctx.font = `700 ${size}px ${FONT_FAMILY}`;
      size -= 2;
    } while (ctx.measureText(spaced).width > WIDTH - 32 && size > 24);
    ctx.fillStyle = '#F2CB6B';
    ctx.fillText(spaced, WIDTH / 2, HEIGHT / 2 + 4);
    this.texture.needsUpdate = true;
  }
}
