/**
 * The photos in the 3D world: a small marker on the line at each photo, and the card for "Ins Bild
 * fliegen" (photoPose). Part of the flight world, so the tour flight on the screen and the pictures
 * of a video show the same.
 */
import { CanvasTexture, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type Scene } from 'three';
import { linePoint, type DrapedLine } from '../flight/drape';
import type { PhotoCard } from '../flight/photoPose';
import type { LineRange } from '../flight/privateZone';
import type { FlightPhoto } from './photos';
import { markers, type Markers } from './tourLine';

const MARKER_COLOUR = '#f59e0b';
const MARKER_SIZE = 12;

export class PhotoLayer {
  private items: readonly FlightPhoto[] = [];
  private textures: CanvasTexture[] = [];
  private range: LineRange | null = null;
  private dots: Markers | null = null;
  private ratio = 1;
  private readonly plane = new PlaneGeometry(1, 1);
  private readonly photoMaterial = new MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false, side: DoubleSide });
  private readonly edgeMaterial = new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthTest: false, depthWrite: false, side: DoubleSide });
  private readonly card = new Mesh(this.plane, this.photoMaterial);
  private readonly edge = new Mesh(this.plane, this.edgeMaterial);
  private readonly turn = new Matrix4();

  constructor(private readonly scene: Scene, private readonly line: DrapedLine) {
    // Over everything else: the card stands in the line of sight, hills must not cut it.
    this.edge.renderOrder = 6;
    this.card.renderOrder = 7;
    this.card.visible = this.edge.visible = false;
    this.card.frustumCulled = this.edge.frustumCulled = false;
    scene.add(this.edge, this.card);
  }

  get photos(): readonly FlightPhoto[] {
    return this.items;
  }

  /** The photos of the flight (a new list replaces the old one). */
  setPhotos(items: readonly FlightPhoto[]): void {
    const kept = new Map(this.items.map((item, i) => [item.canvas, this.textures[i]]));
    const textures = items.map((item) => {
      const known = kept.get(item.canvas);
      if (known) {
        kept.delete(item.canvas);
        return known;
      }
      const texture = new CanvasTexture(item.canvas);
      texture.colorSpace = SRGBColorSpace;
      return texture;
    });
    for (const unused of kept.values()) unused?.dispose();
    this.items = [...items];
    this.textures = textures;
    this.hideCard();
    this.refresh();
  }

  /** Markers only for photos within `range` (privacy zone of a video); null for all. */
  setRange(range: LineRange | null): void {
    this.range = range;
    this.refresh();
  }

  resize(pixelRatio: number): void {
    this.ratio = pixelRatio;
    this.dots?.resize(pixelRatio);
  }

  private refresh(): void {
    if (this.dots) {
      this.scene.remove(this.dots.points);
      this.dots.dispose();
      this.dots = null;
    }
    const shown = this.items.filter((item) => !item.afterTour
      && (!this.range || (!item.privateCapture && item.along >= this.range.from && item.along <= this.range.to)));
    if (!shown.length) return;
    this.dots = markers(shown.map(() => MARKER_COLOUR), MARKER_SIZE, false);
    shown.forEach((item, i) => {
      const point = linePoint(this.line, item.along);
      this.dots!.set(i, point.x, point.y, point.z);
    });
    this.dots.resize(this.ratio);
    this.scene.add(this.dots.points);
  }

  /** Places the card of photo `index` (from photoPose) for the next picture. */
  showCard(index: number, pose: PhotoCard): void {
    const texture = this.textures[index];
    if (!texture) return this.hideCard();
    this.photoMaterial.map = texture;
    this.photoMaterial.needsUpdate = true;
    const { center, facing } = pose;
    // Square to the line of sight, upright on the screen.
    this.turn.lookAt(new Vector3(facing.x, facing.y, facing.z), new Vector3(center.x, center.y, center.z), new Vector3(0, 1, 0));
    const w = pose.width * pose.scale;
    const h = pose.height * pose.scale;
    const border = Math.min(w, h) * 0.035;
    for (const mesh of [this.card, this.edge]) {
      mesh.position.set(center.x, center.y, center.z);
      mesh.quaternion.setFromRotationMatrix(this.turn);
    }
    this.card.scale.set(w, h, 1);
    this.edge.scale.set(w + 2 * border, h + 2 * border, 1);
    this.photoMaterial.opacity = this.edgeMaterial.opacity = pose.opacity;
    this.card.visible = this.edge.visible = pose.opacity > 0;
  }

  hideCard(): void {
    this.card.visible = this.edge.visible = false;
  }

  dispose(): void {
    this.scene.remove(this.card, this.edge);
    if (this.dots) {
      this.scene.remove(this.dots.points);
      this.dots.dispose();
    }
    for (const texture of this.textures) texture.dispose();
    this.plane.dispose();
    this.photoMaterial.dispose();
    this.edgeMaterial.dispose();
  }
}
