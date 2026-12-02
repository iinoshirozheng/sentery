import * as THREE from 'three';
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { TAG_HEIGHT } from './drawTimeline';
import { FONT_FAMILY } from './nameTags';
import type { StagePerson } from './SnowglobeScene';

/** A winner's name against its tag height, as the 3D tags lay it out (34 px in a 72 px cell). */
const NAME_EM = 34 / 72;
/** Widest name, in ems, before it is shrunk to keep clear of its neighbours in the grid. */
const MAX_NAME_EMS = 6.2;

interface Label {
  object: CSS2DObject;
  element: HTMLButtonElement;
  /** Tag scale the winner would have as a 3D tag; sets the type size. */
  scale: number;
  fontPx: number;
  absent: boolean;
}

let ruler: CanvasRenderingContext2D | null = null;

/** How much a name must shrink, as an em factor, to fit its place in the grid. */
function nameFit(name: string): number {
  ruler ??= document.createElement('canvas').getContext('2d');
  if (!ruler) return 1;
  ruler.font = `700 100px ${FONT_FAMILY}`;
  return Math.min(1, (MAX_NAME_EMS * 100) / ruler.measureText(name).width);
}

/**
 * Winners who have left the crowd, drawn as HTML over the canvas. The browser
 * sets their type at the screen's own resolution, so names stay sharp however
 * far the 3D frame is scaled down on a slow or low-resolution machine.
 *
 * Positions come from the 3D stage through three's CSS2DRenderer; the type
 * size follows each label's depth, as the 3D tag's would.
 */
export class WinnerLabels {
  private readonly renderer: CSS2DRenderer;
  private readonly root = new THREE.Scene();
  private readonly view = new THREE.Vector3();
  private labels: Label[] = [];
  private height = 0;

  constructor(
    container: HTMLElement,
    private readonly onToggle: (id: string) => void,
  ) {
    this.renderer = new CSS2DRenderer({ element: container });
  }

  setSize(width: number, height: number): void {
    this.height = height;
    this.renderer.setSize(width, height);
  }

  /** One label per winner, in reveal order. */
  setWinners(winners: StagePerson[]): void {
    this.root.clear();
    this.labels = winners.map((person) => this.createLabel(person));
  }

  /** Shows winner `index` at a world position, at the size its 3D tag would have at `scale`. */
  place(index: number, position: THREE.Vector3, scale: number, absent: boolean): void {
    const label = this.labels[index];
    label.object.visible = true;
    label.object.position.copy(position);
    label.scale = scale;
    if (label.absent !== absent) {
      label.absent = absent;
      label.element.setAttribute('aria-pressed', String(absent));
    }
  }

  hide(index: number): void {
    this.labels[index].object.visible = false;
  }

  /** `interactive`: the winners can be clicked to mark them absent. */
  render(camera: THREE.PerspectiveCamera, interactive: boolean): void {
    // Screen pixels per metre at a depth of one metre.
    const focal = (camera.projectionMatrix.elements[5] * this.height) / 2;
    for (const label of this.labels) {
      if (!label.object.visible) continue;
      const depth = -this.view
        .copy(label.object.position)
        .applyMatrix4(camera.matrixWorldInverse).z;
      if (depth <= 0) continue;
      // Half-pixel steps: a settled label is not laid out again every frame.
      const px = Math.round(((TAG_HEIGHT * NAME_EM * label.scale * focal) / depth) * 2) / 2;
      if (px !== label.fontPx) {
        label.fontPx = px;
        label.element.style.fontSize = `${px}px`;
      }
    }
    this.renderer.domElement.classList.toggle('is-live', interactive);
    this.renderer.render(this.root, camera);
  }

  dispose(): void {
    this.root.clear();
  }

  private createLabel(person: StagePerson): Label {
    const element = document.createElement('button');
    element.type = 'button';
    element.className = 'stage-winner';
    element.setAttribute('aria-pressed', 'false');
    element.setAttribute('aria-label', `${person.name}（${person.ticketNo}）未到場`);
    element.addEventListener('click', () => this.onToggle(person.id));

    const name = document.createElement('span');
    name.textContent = person.name;
    name.style.fontSize = `${nameFit(person.name)}em`;
    const ticketNo = document.createElement('span');
    ticketNo.className = 'stage-winner-no';
    ticketNo.textContent = person.ticketNo;
    element.append(name, ticketNo);

    const object = new CSS2DObject(element);
    object.visible = false;
    this.root.add(object);
    return { object, element, scale: 1, fontPx: 0, absent: false };
  }
}
