/**
 * The active tour in the camera image: a line on the terrain, solid where it is in sight, dashed
 * where a ridge or slope in front hides it. The part behind you is pale, the way ahead pink, and
 * nearer stretches are drawn wider so the line reads as lying on the ground.
 */
import { cameraBasis, projectWithBasis, type Intrinsics, type Pose } from './projection';
import { TOUR_COLOUR } from './tourLayer';

export interface CameraTour {
  along: ArrayLike<number>;
  /** 1 where a new piece starts. */
  start: ArrayLike<number>;
  bearing: ArrayLike<number>;
  elevation: ArrayLike<number>;
  distance: ArrayLike<number>;
  visible: ArrayLike<number>;
  /** Behind you up to here (m), null when you are not on the tour. */
  done: number | null;
}

export interface TourPiece {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  visible: boolean;
  behind: boolean;
  /** Line width class by distance: 0 nearest … 3 farthest. */
  size: number;
}

const SIZE_LIMITS = [300, 1_500, 6_000];
export const TOUR_LINE_WIDTH = [6, 4.5, 3.2, 2.2];

function sizeAt(distance: number): number {
  let size = 0;
  while (size < SIZE_LIMITS.length && distance >= SIZE_LIMITS[size]) size += 1;
  return size;
}

/** Screen pieces between neighbouring tour points; a piece whose ends differ in sight is split in the middle. */
export function tourCameraPieces(tour: CameraTour, pose: Pose, intrinsics: Intrinsics, width: number, height: number): TourPiece[] {
  const basis = cameraBasis(pose);
  const pieces: TourPiece[] = [];
  const margin = Math.max(width, height);
  const n = tour.along.length;
  let previous: { x: number; y: number; inFront: boolean } | null = null;
  for (let i = 0; i < n; i += 1) {
    const elevation = tour.elevation[i];
    const point = Number.isNaN(elevation) ? null : projectWithBasis(basis, intrinsics, tour.bearing[i], elevation);
    const prev = previous;
    previous = point;
    if (!point || !prev || tour.start[i] || !point.inFront || !prev.inFront) continue;
    // Points close to the side of the camera land far outside; such a piece is not worth drawing.
    if (Math.abs(point.x) > 20 * margin || Math.abs(point.y) > 20 * margin || Math.abs(prev.x) > 20 * margin || Math.abs(prev.y) > 20 * margin) continue;
    if (Math.max(prev.x, point.x) < -40 || Math.min(prev.x, point.x) > width + 40) continue;
    if (Math.max(prev.y, point.y) < -40 || Math.min(prev.y, point.y) > height + 40) continue;
    const along = (tour.along[i - 1] + tour.along[i]) / 2;
    const behind = tour.done !== null && along <= tour.done;
    const size = sizeAt((tour.distance[i - 1] + tour.distance[i]) / 2);
    const a = tour.visible[i - 1] === 1;
    const b = tour.visible[i] === 1;
    if (a === b) {
      pieces.push({ x0: prev.x, y0: prev.y, x1: point.x, y1: point.y, visible: a, behind, size });
    } else {
      const mx = (prev.x + point.x) / 2;
      const my = (prev.y + point.y) / 2;
      pieces.push({ x0: prev.x, y0: prev.y, x1: mx, y1: my, visible: a, behind, size });
      pieces.push({ x0: mx, y0: my, x1: point.x, y1: point.y, visible: b, behind, size });
    }
  }
  return pieces;
}

function strokePieces(ctx: CanvasRenderingContext2D, pieces: TourPiece[]): void {
  ctx.beginPath();
  let lastX = Number.NaN;
  let lastY = Number.NaN;
  for (const piece of pieces) {
    // Joined pieces stay one line, so dashes and round joins run on.
    if (piece.x0 !== lastX || piece.y0 !== lastY) ctx.moveTo(piece.x0, piece.y0);
    ctx.lineTo(piece.x1, piece.y1);
    lastX = piece.x1;
    lastY = piece.y1;
  }
  ctx.stroke();
}

/** Draws the tour into the camera overlay; returns how many pieces are on the screen. */
export function drawTourInCamera(ctx: CanvasRenderingContext2D, tour: CameraTour, pose: Pose, intrinsics: Intrinsics, width: number, height: number): number {
  const pieces = tourCameraPieces(tour, pose, intrinsics, width, height);
  if (!pieces.length) return 0;
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  // Hidden stretches first and thin, then what is in sight on top, each with a dark halo.
  for (const visible of [false, true]) {
    for (const behind of [true, false]) {
      for (let size = TOUR_LINE_WIDTH.length - 1; size >= 0; size -= 1) {
        const group = pieces.filter((piece) => piece.visible === visible && piece.behind === behind && piece.size === size);
        if (!group.length) continue;
        const lineWidth = TOUR_LINE_WIDTH[size] * (visible ? 1 : 0.6);
        ctx.setLineDash(visible ? [] : [lineWidth * 2.2, lineWidth * 2]);
        ctx.strokeStyle = '#071714';
        ctx.globalAlpha = visible ? 0.4 : 0.25;
        ctx.lineWidth = lineWidth + 3;
        strokePieces(ctx, group);
        ctx.strokeStyle = behind ? '#e2e8f0' : TOUR_COLOUR;
        ctx.globalAlpha = (behind ? 0.55 : 0.95) * (visible ? 1 : 0.75);
        ctx.lineWidth = lineWidth;
        strokePieces(ctx, group);
      }
    }
  }
  ctx.restore();
  return pieces.length;
}
