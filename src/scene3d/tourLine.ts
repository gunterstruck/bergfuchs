/**
 * The tour in the 3D landscape: a pink band of constant width on screen with a white edge, faint and
 * dashed where the terrain hides it (as in the camera view), and round markers for start, finish
 * and the point of the flight. Same earth curvature as the ground shader.
 */
import { BufferAttribute, BufferGeometry, DoubleSide, EqualStencilFunc, GreaterDepth, LessEqualDepth, Mesh, NotEqualStencilFunc, Points, ShaderMaterial, Vector2 } from 'three';
import type { DrapedLine } from '../flight/drape';
import { ribbon } from '../flight/drape';
import { CURVATURE } from '../flight/localFrame';
import type { LineRange } from '../flight/privateZone';
import { TOUR_COLOUR } from '../render/tourLayer';

const hex = (colour: string) => {
  const n = Number.parseInt(colour.slice(1), 16);
  return `vec3(${(((n >> 16) & 255) / 255).toFixed(4)}, ${(((n >> 8) & 255) / 255).toFixed(4)}, ${((n & 255) / 255).toFixed(4)})`;
};

/**
 * Projection with the earth's curvature, pulled a little towards the camera so the band lies on the
 * ground without flickering into it (more pull from farther away, where depth is coarser).
 */
const PROJECT = /* glsl */ `
uniform float curvature;
vec4 project(vec3 p) {
  vec3 toCamera = cameraPosition - p;
  float d = length(toCamera);
  p += toCamera / max(d, 1.0) * clamp(d * 0.006, 1.5, 60.0);
  vec2 flat2 = p.xz - cameraPosition.xz;
  p.y -= dot(flat2, flat2) * curvature;
  return projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const LINE_VERTEX = /* glsl */ `
${PROJECT}
uniform vec2 resolution;
uniform float width;
attribute vec3 previous;
attribute vec3 next;
attribute float side;
attribute float along;
varying float vSide;
varying float vAlong;
void main() {
  vec4 c = project(position);
  vec4 a = project(previous);
  vec4 b = project(next);
  vSide = side;
  vAlong = along;
  if (c.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec2 sa = a.xy / max(a.w, 1e-3) * resolution;
  vec2 sb = b.xy / max(b.w, 1e-3) * resolution;
  vec2 dir = sb - sa;
  float len = length(dir);
  dir = len > 1e-6 ? dir / len : vec2(1.0, 0.0);
  vec2 normal = vec2(-dir.y, dir.x);
  c.xy += normal * side * width / resolution * c.w;
  gl_Position = c;
}
`;

const LINE_FRAGMENT = /* glsl */ `
uniform float hidden;
uniform float dash;
uniform vec2 range;
varying float vSide;
varying float vAlong;
void main() {
  if (vAlong < range.x || vAlong > range.y) discard;
  float edge = smoothstep(0.55, 0.75, abs(vSide));
  vec3 colour = mix(${hex(TOUR_COLOUR)}, vec3(1.0), edge * 0.9);
  if (hidden > 0.5) {
    if (fract(vAlong / dash) > 0.55) discard;
    gl_FragColor = vec4(${hex(TOUR_COLOUR)}, 0.5);
  } else {
    gl_FragColor = vec4(colour, 1.0);
  }
}
`;

export interface TourLine {
  meshes: Mesh[];
  /** Call when the drawing buffer changes size (px) or the camera distance changes (dash length). */
  update(width: number, height: number, pixelRatio: number, cameraDistance: number): void;
  /** Draws only this piece of the line (metres along it); null for all of it. */
  setRange(range: LineRange | null): void;
  /** Draws the continuous route where the photographic surface wrote to the stencil. */
  setOverlay(on: boolean): void;
  dispose(): void;
}

export function tourLine(line: DrapedLine): TourLine {
  const band = ribbon(line);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(band.position, 3));
  geometry.setAttribute('previous', new BufferAttribute(band.previous, 3));
  geometry.setAttribute('next', new BufferAttribute(band.next, 3));
  geometry.setAttribute('side', new BufferAttribute(band.side, 1));
  geometry.setAttribute('along', new BufferAttribute(band.along, 1));
  geometry.setIndex(new BufferAttribute(band.index, 1));
  geometry.computeBoundingSphere();
  if (geometry.boundingSphere) geometry.boundingSphere.radius += 400;
  const uniforms = () => ({
    curvature: { value: CURVATURE },
    resolution: { value: new Vector2(1, 1) },
    width: { value: 7 },
    hidden: { value: 0 },
    dash: { value: 40 },
    range: { value: new Vector2(-1, Number.MAX_VALUE) },
  });
  const visible = new ShaderMaterial({ vertexShader: LINE_VERTEX, fragmentShader: LINE_FRAGMENT, uniforms: uniforms(), transparent: true, depthWrite: false, depthFunc: LessEqualDepth, side: DoubleSide });
  const hidden = new ShaderMaterial({ vertexShader: LINE_VERTEX, fragmentShader: LINE_FRAGMENT, uniforms: uniforms(), transparent: true, depthWrite: false, depthFunc: GreaterDepth, side: DoubleSide });
  hidden.uniforms.hidden.value = 1;
  hidden.uniforms.width.value = 4;
  const hiddenMesh = new Mesh(geometry, hidden);
  hiddenMesh.renderOrder = 1;
  const visibleMesh = new Mesh(geometry, visible);
  visibleMesh.renderOrder = 2;
  const overlay = new ShaderMaterial({
    vertexShader: LINE_VERTEX, fragmentShader: LINE_FRAGMENT, uniforms: visible.uniforms,
    transparent: true, depthTest: false, depthWrite: false, side: DoubleSide,
    stencilWrite: true, stencilWriteMask: 0, stencilRef: 1, stencilFunc: EqualStencilFunc,
  });
  const overlayMesh = new Mesh(geometry, overlay);
  overlayMesh.renderOrder = 2;
  overlayMesh.visible = false;
  for (const material of [visible, hidden]) {
    material.stencilFunc = NotEqualStencilFunc;
    material.stencilRef = 1;
    material.stencilWriteMask = 0;
  }
  return {
    meshes: [hiddenMesh, visibleMesh, overlayMesh],
    update(width, height, pixelRatio, cameraDistance) {
      for (const material of [visible, hidden]) {
        // Half the buffer size: clip space spans −1…1.
        material.uniforms.resolution.value.set(width / 2, height / 2);
      }
      visible.uniforms.width.value = 3.5 * pixelRatio;
      hidden.uniforms.width.value = 2 * pixelRatio;
      hidden.uniforms.dash.value = Math.max(15, cameraDistance * 0.02);
    },
    setRange(range) {
      for (const material of [visible, hidden]) material.uniforms.range.value.set(range ? range.from : -1, range ? range.to : Number.MAX_VALUE);
    },
    setOverlay(on) {
      visible.stencilWrite = on;
      hidden.stencilWrite = on;
      overlayMesh.visible = on;
    },
    dispose() {
      geometry.dispose();
      visible.dispose();
      hidden.dispose();
      overlay.dispose();
    },
  };
}

const MARKER_VERTEX = /* glsl */ `
${PROJECT}
uniform float size;
attribute vec3 colour;
varying vec3 vColour;
void main() {
  vColour = colour;
  gl_Position = project(position + vec3(0.0, 2.0, 0.0));
  gl_PointSize = size;
}
`;

const MARKER_FRAGMENT = /* glsl */ `
varying vec3 vColour;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  vec3 colour = r > 0.62 ? vec3(1.0) : vColour;
  float alpha = 1.0 - smoothstep(0.88, 1.0, r);
  gl_FragColor = vec4(colour, alpha);
}
`;

export interface Markers {
  points: Points<BufferGeometry, ShaderMaterial>;
  /** Moves marker `index` to a scene point. */
  set(index: number, x: number, y: number, z: number): void;
  resize(pixelRatio: number): void;
  dispose(): void;
}

/**
 * Round markers with a white ring. `alwaysOnTop` draws them over the terrain (the point of the flight:
 * where you are is always shown); otherwise hills hide them as they hide the line.
 */
export function markers(colours: string[], sizeCss: number, alwaysOnTop: boolean): Markers {
  const geometry = new BufferGeometry();
  const position = new BufferAttribute(new Float32Array(colours.length * 3), 3);
  const colour = new BufferAttribute(new Float32Array(colours.length * 3), 3);
  colours.forEach((value, i) => {
    const n = Number.parseInt(value.slice(1), 16);
    colour.setXYZ(i, ((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  });
  geometry.setAttribute('position', position);
  geometry.setAttribute('colour', colour);
  const material = new ShaderMaterial({
    vertexShader: MARKER_VERTEX,
    fragmentShader: MARKER_FRAGMENT,
    uniforms: { curvature: { value: CURVATURE }, size: { value: sizeCss } },
    transparent: true,
    depthWrite: false,
    depthTest: !alwaysOnTop,
  });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  points.renderOrder = alwaysOnTop ? 4 : 3;
  return {
    points,
    set(index, x, y, z) {
      position.setXYZ(index, x, y, z);
      position.needsUpdate = true;
    },
    resize(pixelRatio) {
      material.uniforms.size.value = sizeCss * pixelRatio;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
