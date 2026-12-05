/**
 * The look of the 3D landscape: colours by height (lowland green, alpine meadow, scree, rock,
 * snow on flat high ground), soft side light, the haze of the panorama with distance, and a sky
 * dome with the panorama's colours. No satellite images: drawn from the height model only.
 */
import { BackSide, Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { CURVATURE } from '../flight/localFrame';

/** Light from the west-south-west, 35° high: side light for views of the Alps from the north. */
export const LIGHT_AZIMUTH = 250;
export const LIGHT_ALTITUDE = 35;

export function lightDirection(azimuth = LIGHT_AZIMUTH, altitude = LIGHT_ALTITUDE): Vector3 {
  const a = (azimuth * Math.PI) / 180;
  const h = (altitude * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h));
}

const rgb = (r: number, g: number, b: number) => `vec3(${(r / 255).toFixed(4)}, ${(g / 255).toFixed(4)}, ${(b / 255).toFixed(4)})`;

const TERRAIN_VERTEX = /* glsl */ `
uniform float curvature;
varying vec3 vNormal;
varying float vHeight;
varying float vDistance;
void main() {
  vec3 p = position;
  vec2 d = p.xz - cameraPosition.xz;
  float d2 = dot(d, d);
  // Earth curvature with refraction, relative to the camera: far ranges sink as they do outside.
  p.y -= d2 * curvature;
  vHeight = position.y;
  vNormal = normal;
  vDistance = sqrt(d2 + (p.y - cameraPosition.y) * (p.y - cameraPosition.y));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const TERRAIN_FRAGMENT = /* glsl */ `
uniform vec3 lightDir;
varying vec3 vNormal;
varying float vHeight;
varying float vDistance;

/** Meadows in the valleys, forest on the slopes below the tree line, scree and rock above, rock on cliffs. */
vec3 groundColour(float h, float slope) {
  vec3 meadow = mix(${rgb(104, 136, 80)}, ${rgb(134, 144, 100)}, smoothstep(1400.0, 1900.0, h));
  float forest = smoothstep(0.03, 0.12, slope) * (1.0 - smoothstep(1500.0, 1800.0, h));
  vec3 c = mix(meadow, ${rgb(52, 82, 56)}, forest * 0.85);
  float rock = max(smoothstep(0.26, 0.45, slope), smoothstep(1850.0, 2250.0, h) * smoothstep(0.06, 0.18, slope));
  c = mix(c, ${rgb(160, 154, 142)}, rock);
  float snow = smoothstep(2200.0, 2550.0, h) * (1.0 - smoothstep(0.08, 0.2, slope));
  return mix(c, ${rgb(238, 241, 244)}, snow * 0.9);
}

/** The panorama's layers: near dark green, then blue-grey, far pale blue (distanceShade). */
vec3 hazeColour(float t) {
  vec3 a = ${rgb(52, 82, 60)};
  vec3 b = ${rgb(96, 122, 124)};
  vec3 c = ${rgb(142, 164, 182)};
  vec3 d = ${rgb(190, 207, 224)};
  if (t < 0.42) return mix(a, b, t / 0.42);
  if (t < 0.75) return mix(b, c, (t - 0.42) / 0.33);
  return mix(c, d, (t - 0.75) / 0.25);
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 colour = groundColour(vHeight, 1.0 - n.y);
  float sun = max(dot(n, lightDir), 0.0);
  float sky = 0.55 + 0.45 * n.y;
  colour *= 0.32 * sky + 0.9 * sun;
  float t = clamp(log(max(vDistance, 1000.0) / 1000.0) / log(150.0), 0.0, 1.0);
  colour = mix(colour, hazeColour(t), pow(t, 1.5) * 0.9);
  gl_FragColor = vec4(colour, 1.0);
}
`;

export function terrainMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: TERRAIN_VERTEX,
    fragmentShader: TERRAIN_FRAGMENT,
    uniforms: { curvature: { value: CURVATURE }, lightDir: { value: lightDirection() } },
  });
}

const SKY_VERTEX = /* glsl */ `
varying vec3 vDirection;
void main() {
  vDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** The panorama's sky: pale at the horizon, blue above. */
const SKY_FRAGMENT = /* glsl */ `
varying vec3 vDirection;
void main() {
  float e = max(normalize(vDirection).y, 0.0);
  vec3 horizon = ${rgb(227, 238, 246)};
  vec3 middle = ${rgb(169, 203, 233)};
  vec3 top = ${rgb(95, 151, 208)};
  vec3 colour = mix(horizon, middle, smoothstep(0.0, 0.18, e));
  colour = mix(colour, top, smoothstep(0.18, 0.75, e));
  gl_FragColor = vec4(colour, 1.0);
}
`;

/** A sky dome that follows the camera (set its position every frame). */
export function skyDome(radius: number): Mesh {
  const dome = new Mesh(
    new SphereGeometry(radius, 32, 16),
    new ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, side: BackSide, depthWrite: false }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
}
