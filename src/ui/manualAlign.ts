import type { Pose } from '../render/projection';

/** Corrections on top of the sensor pose. fov is the absolute long-side field of view. */
export interface Alignment {
  heading: number;
  pitch: number;
  roll: number;
  fov: number;
}

export const DEFAULT_FOV = 64;
export const FOV_RANGE: [number, number] = [35, 95];

export function defaultAlignment(): Alignment {
  return { heading: 0, pitch: 0, roll: 0, fov: DEFAULT_FOV };
}

export function applyOffset(pose: Pose, offset: Pick<Alignment, 'heading' | 'pitch' | 'roll'>): Pose {
  return {
    heading: (((pose.heading + offset.heading) % 360) + 360) % 360,
    pitch: pose.pitch + offset.pitch,
    roll: pose.roll + offset.roll,
  };
}

export type ScreenKey = 'portrait' | 'landscape';

export function screenKey(width: number, height: number): ScreenKey {
  return width > height ? 'landscape' : 'portrait';
}

const STORAGE_KEY = 'bergfuchs.alignment.v1';

/** Alignment per screen orientation, kept in localStorage on this device only. */
export class AlignmentStore {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null = typeof localStorage === 'undefined' ? null : localStorage) {}

  load(key: ScreenKey): Alignment {
    try {
      const all = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? '{}') as Partial<Record<ScreenKey, Alignment>>;
      return { ...defaultAlignment(), ...all[key] };
    } catch {
      return defaultAlignment();
    }
  }

  save(key: ScreenKey, alignment: Alignment): void {
    try {
      const all = JSON.parse(this.storage?.getItem(STORAGE_KEY) ?? '{}') as Partial<Record<ScreenKey, Alignment>>;
      all[key] = alignment;
      this.storage?.setItem(STORAGE_KEY, JSON.stringify(all));
    } catch {
      // Storage can be unavailable (private mode); alignment then lasts for the session.
    }
  }
}

export interface GestureDelta {
  heading: number;
  pitch: number;
  roll: number;
  /** Multiply tan(fov/2) by this factor. */
  fovScale: number;
}

const RAD = Math.PI / 180;

/** Converts pointer movement into alignment changes. Pure, so it can be tested. */
export function dragDelta(dx: number, dy: number, focal: number): GestureDelta {
  return {
    // Dragging the line to the right means the camera looks further left than the sensor thinks.
    heading: -Math.atan2(dx, focal) / RAD,
    // Dragging the line down: the camera points higher.
    pitch: Math.atan2(dy, focal) / RAD,
    roll: 0,
    fovScale: 1,
  };
}

export function pinchDelta(scale: number, rotation: number): GestureDelta {
  // Spreading the fingers enlarges the line: smaller field of view.
  return { heading: 0, pitch: 0, roll: -rotation, fovScale: 1 / scale };
}

export function applyGesture(alignment: Alignment, delta: GestureDelta): Alignment {
  const half = Math.atan(Math.tan((alignment.fov / 2) * RAD) * delta.fovScale) / RAD;
  return {
    heading: alignment.heading + delta.heading,
    pitch: Math.max(-20, Math.min(20, alignment.pitch + delta.pitch)),
    roll: Math.max(-20, Math.min(20, alignment.roll + delta.roll)),
    fov: Math.max(FOV_RANGE[0], Math.min(FOV_RANGE[1], half * 2)),
  };
}

export interface GestureHandlers {
  focal(): number;
  onChange(delta: GestureDelta): void;
  onTap(x: number, y: number, target: EventTarget | null): void;
  onEnd?(): void;
}

/** One finger: heading/pitch. Two fingers: pinch = FOV, twist = roll, move = heading/pitch. Short tap: onTap. */
export function attachGestures(element: HTMLElement, handlers: GestureHandlers): () => void {
  const pointers = new Map<number, { x: number; y: number }>();
  let tapStart: { x: number; y: number; time: number; target: EventTarget | null } | null = null;
  let moved = false;

  const centroid = () => {
    const values = [...pointers.values()];
    return { x: values.reduce((s, p) => s + p.x, 0) / values.length, y: values.reduce((s, p) => s + p.y, 0) / values.length };
  };
  const pair = () => {
    const [a, b] = [...pointers.values()];
    return { distance: Math.hypot(b.x - a.x, b.y - a.y), angle: Math.atan2(b.y - a.y, b.x - a.x) / RAD };
  };

  const down = (event: PointerEvent) => {
    if ((event.target as HTMLElement | null)?.closest?.('button, input, a, label, details, .debug-panel, .sheet, .target-bar, .sky-bar')) return;
    element.setPointerCapture?.(event.pointerId);
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1) {
      tapStart = { x: event.clientX, y: event.clientY, time: performance.now(), target: event.target };
      moved = false;
    } else tapStart = null;
  };

  const move = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    const beforeCenter = centroid();
    const beforePair = pointers.size === 2 ? pair() : null;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const afterCenter = centroid();
    const dx = afterCenter.x - beforeCenter.x;
    const dy = afterCenter.y - beforeCenter.y;
    if (tapStart && Math.hypot(event.clientX - tapStart.x, event.clientY - tapStart.y) > 8) moved = true;
    if (!moved && pointers.size === 1) return;
    const delta = dragDelta(dx, dy, handlers.focal());
    if (beforePair && pointers.size === 2) {
      const afterPair = pair();
      const twist = ((afterPair.angle - beforePair.angle + 540) % 360) - 180;
      const pinch = pinchDelta(afterPair.distance / Math.max(1, beforePair.distance), twist);
      delta.fovScale = pinch.fovScale;
      delta.roll = pinch.roll;
    }
    handlers.onChange(delta);
  };

  const up = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    if (tapStart && !moved && pointers.size === 0 && performance.now() - tapStart.time < 450) {
      handlers.onTap(event.clientX, event.clientY, tapStart.target);
    }
    if (pointers.size === 0) {
      tapStart = null;
      handlers.onEnd?.();
    }
  };

  element.addEventListener('pointerdown', down);
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerup', up);
  element.addEventListener('pointercancel', up);
  return () => {
    element.removeEventListener('pointerdown', down);
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerup', up);
    element.removeEventListener('pointercancel', up);
  };
}
