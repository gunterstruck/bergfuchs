/**
 * The look of the 3D landscape: colours by height (lowland green, alpine meadow, scree, rock,
 * snow on flat high ground), soft side light, the haze of the panorama with distance and the air on
 * the line of sight (airShare), and a sky
 * dome with the panorama's colours. No satellite images. Where the landscape layers are switched
 * on (src/scene3d/landscapeLayer.ts), two textures replace the colours by height: land cover far
 * and wide, water, ways and land cover in detail near the tour. Buildings and bridges get the same
 * light, haze and earth curvature (solidMaterial).
 */
import { BackSide, DataTexture, DoubleSide, MathUtils, Mesh, RGBAFormat, ShaderMaterial, SphereGeometry, Vector3, Vector4, type Texture } from 'three';
import type { AtmosphereSample } from '../flight/atmosphere';
import { CURVATURE } from '../flight/localFrame';

/** Light from the west-south-west, 35° high: side light for views of the Alps from the north. */
export const LIGHT_AZIMUTH = 250;
export const LIGHT_ALTITUDE = 35;
export const FLIGHT_LIGHT_LABELS = { golden: 'Goldene Stunde', moon: 'Mondlicht' } as const;
export type FlightLightMode = 'tour' | keyof typeof FLIGHT_LIGHT_LABELS;

export function lightDirection(azimuth = LIGHT_AZIMUTH, altitude = LIGHT_ALTITUDE): Vector3 {
  const a = (azimuth * Math.PI) / 180;
  const h = (altitude * Math.PI) / 180;
  return new Vector3(Math.sin(a) * Math.cos(h), Math.sin(h), -Math.cos(a) * Math.cos(h));
}

/** Shared uniforms keep the ground, ordinary buildings and sky in the same light. */
export function landscapeLight() {
  return {
    lightDir: { value: lightDirection() },
    sunStrength: { value: 0.9 },
    skyStrength: { value: 0.32 },
    warmLight: { value: 0 },
    daylight: { value: 1 },
    clouds: { value: 0 },
    sunDisc: { value: 0 },
    moonDisc: { value: 0 },
    photoTint: { value: new Vector3(1, 1, 1) },
    /** 1: haze with distance as outside; 0: none (the view from straight above for the mug). */
    hazeScale: { value: 1 },
  };
}

export type LandscapeLight = ReturnType<typeof landscapeLight>;

export function updateLandscapeLight(light: LandscapeLight, sample?: AtmosphereSample | null, mode: FlightLightMode = 'tour'): void {
  light.moonDisc.value = Number(mode === 'moon');
  if (mode === 'moon') {
    light.lightDir.value.copy(lightDirection(248, 12));
    light.sunStrength.value = 0.28;
    light.skyStrength.value = 0.23;
    light.warmLight.value = 0;
    light.daylight.value = 0.12;
    light.clouds.value = 0;
    light.sunDisc.value = 0;
    light.photoTint.value.set(0.39, 0.49, 0.68);
    return;
  }
  if (mode === 'golden') {
    light.lightDir.value.copy(lightDirection(237, 7));
    light.sunStrength.value = 1.65;
    light.skyStrength.value = 0.3;
    light.warmLight.value = 1;
    light.daylight.value = 1;
    light.clouds.value = 0;
    light.sunDisc.value = 1;
    light.photoTint.value.set(1.18, 0.94, 0.77);
    return;
  }
  const actualSun = sample?.sun;
  const sunny = sample?.sunny === true;
  const sun = sunny ? {
    azimuth: actualSun?.azimuth ?? LIGHT_AZIMUTH,
    elevation: actualSun ? MathUtils.lerp(LIGHT_ALTITUDE, Math.max(12, actualSun.elevation), MathUtils.smoothstep(actualSun.elevation, -7, 4)) : LIGHT_ALTITUDE,
  } : actualSun;
  const weather = sample?.weather;
  const cloudCover = weather?.cloudCover ?? (weather && weather.code >= 3 ? 90 : 0);
  const clouds = sunny ? 0 : cloudCover / 100;
  const daylight = sun ? MathUtils.smoothstep(sun.elevation, -9, 6) : 1;
  const warm = sun ? daylight * (1 - MathUtils.smoothstep(sun.elevation, 6, 34)) * (1 - 0.86 * clouds) : 0;
  const direct = sun ? MathUtils.smoothstep(sun.elevation, -1, 5) : 1;
  light.lightDir.value.copy(lightDirection(sun?.azimuth, sun?.elevation));
  light.daylight.value = daylight;
  light.clouds.value = clouds;
  light.sunStrength.value = (sun ? (sunny ? 1.24 : 1.02) + 0.66 * warm : 0.9) * direct * (1 - 0.86 * clouds);
  light.skyStrength.value = MathUtils.lerp(0.13, 0.32 + 0.22 * clouds - 0.08 * warm, daylight);
  light.warmLight.value = warm;
  light.sunDisc.value = sun ? MathUtils.smoothstep(sun.elevation, -0.5, 1) * (1 - clouds) ** 2 : 0;
  // Photographs keep their captured shadows, with a colour grade for time of day and overcast.
  const exposure = MathUtils.lerp(0.46, sunny ? 1.09 : 1, daylight) * (1 - 0.12 * clouds);
  light.photoTint.value.set(1 + 0.23 * warm, 1 - 0.095 * warm, 1 - 0.23 * warm + 0.06 * (1 - daylight)).multiplyScalar(exposure);
}

/**
 * Haze needs air, and air thins out upwards (scale height in metres). The haze of a line of sight
 * counts the air on it, compared with a level line at its lower end: a level view over the land keeps
 * the haze of the panorama, while looking down from high above, as in the overview of a long tour,
 * the ground stays clear instead of milky. The shaders use the same formula (AIR).
 */
export const HAZE_AIR_HEIGHT = 2_000;

/**
 * Share of air on a line of sight between the heights `from` and `to` (m), against a level line:
 * (1 − e^−r) / r with r the rise in scale heights; for tiny rises its series, which the shader's
 * float precision needs.
 */
export function airShare(from: number, to: number): number {
  const rise = Math.abs(from - to) / HAZE_AIR_HEIGHT;
  return rise < 0.01 ? 1 - rise * (0.5 - rise / 6) : -Math.expm1(-rise) / rise;
}

/** How much haze covers ground `distance` metres away (0 to 0.9), as the shaders mix it. */
export function hazeAmount(distance: number, cameraHeight: number, groundHeight: number): number {
  const air = Math.max(distance * airShare(cameraHeight, groundHeight), 1_000);
  const t = Math.min(1, Math.max(0, Math.log(air / 1_000) / Math.log(150)));
  return t ** 1.5 * 0.9;
}

const AIR = /* glsl */ `
float airShare(float a, float b) {
  float rise = abs(a - b) / ${HAZE_AIR_HEIGHT.toFixed(1)};
  return rise < 0.01 ? 1.0 - rise * (0.5 - rise / 6.0) : (1.0 - exp(-rise)) / rise;
}
`;

const rgb = (r: number, g: number, b: number) => `vec3(${(r / 255).toFixed(4)}, ${(g / 255).toFixed(4)}, ${(b / 255).toFixed(4)})`;

const TERRAIN_VERTEX = /* glsl */ `
uniform float curvature;
/** Half size of the landscape grid (m), 0 if unknown. */
uniform float worldEdge;
varying vec3 vNormal;
varying float vHeight;
varying float vHaze;
varying vec2 vPlace;
${AIR}
void main() {
  vec3 p = position;
  vPlace = position.xz;
  vec2 d = p.xz - cameraPosition.xz;
  float d2 = dot(d, d);
  // Earth curvature with refraction, relative to the camera: far ranges sink as they do outside.
  p.y -= d2 * curvature;
  vHeight = position.y;
  vNormal = normal;
  float range = sqrt(d2 + (p.y - cameraPosition.y) * (p.y - cameraPosition.y));
  // Towards the edge of the grid the full haze by distance: seen from high up, the end of the
  // landscape melts into the sky instead of standing out as a hard line.
  float edge = worldEdge > 0.0 ? smoothstep(0.7 * worldEdge, worldEdge, max(abs(position.x), abs(position.z))) : 0.0;
  vHaze = range * mix(airShare(cameraPosition.y, p.y), 1.0, edge);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

/** The panorama's layers: near dark green, then blue-grey, far pale blue (distanceShade). */
const HAZE = /* glsl */ `
uniform float sunStrength;
uniform float skyStrength;
uniform float warmLight;
uniform float daylight;
uniform float hazeScale;
vec3 hazeColour(float t) {
  vec3 a = ${rgb(52, 82, 60)};
  vec3 b = ${rgb(96, 122, 124)};
  vec3 c = ${rgb(142, 164, 182)};
  vec3 d = ${rgb(190, 207, 224)};
  if (t < 0.42) return mix(a, b, t / 0.42);
  if (t < 0.75) return mix(b, c, (t - 0.42) / 0.33);
  return mix(c, d, (t - 0.75) / 0.25);
}
/** distance: metres of level air the line of sight is worth (vHaze). */
vec3 litAndHazy(vec3 colour, vec3 n, float distance) {
  float facing = dot(n, lightDir);
  float sun = mix(max(facing, 0.0), max((facing + 0.19) / 1.19, 0.0), warmLight);
  float sky = 0.55 + 0.45 * n.y;
  vec3 tint = mix(vec3(1.0), vec3(1.42, 1.00, 0.62), warmLight);
  colour *= skyStrength * sky + sunStrength * sun * tint;
  float t = clamp(log(max(distance, 1000.0) / 1000.0) / log(150.0), 0.0, 1.0);
  vec3 haze = hazeColour(t) * mix(0.32, 1.0, daylight) * mix(vec3(1.0), vec3(1.13, 0.96, 0.80), warmLight);
  return mix(colour, haze, pow(t, 1.5) * 0.9 * hazeScale);
}
`;

const TERRAIN_FRAGMENT = /* glsl */ `
uniform vec3 lightDir;
uniform sampler2D landFar;
uniform sampler2D landNear;
uniform sampler2D landWays;
uniform sampler2D aerialGround;
uniform vec3 photoTint;
/** Where the textures lie: x and z of the north-west corner, 1 / width, 1 / depth (metres). */
uniform vec4 farRect;
uniform vec4 nearRect;
uniform vec4 waysRect;
uniform vec4 aerialRect;
uniform bool waysVisible;
uniform bool aerialGroundVisible;
/** 0: colours by height only; 1: land cover where there is some. */
uniform float landMix;
varying vec3 vNormal;
varying float vHeight;
varying float vHaze;
varying vec2 vPlace;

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

${HAZE}

/** 1 inside a texture, fading to 0 over the last part w towards its edges. */
float inside(vec2 uv, float w) {
  vec2 e = smoothstep(vec2(0.0), vec2(w), uv) * smoothstep(vec2(0.0), vec2(w), 1.0 - uv);
  return e.x * e.y;
}

/** The land cover at this place: colour and how much of it to use (0 where there is none). */
vec4 landColour() {
  vec2 uf = (vPlace - farRect.xy) * farRect.zw;
  vec2 un = (vPlace - nearRect.xy) * nearRect.zw;
  vec4 far = texture2D(landFar, uf);
  vec4 near = texture2D(landNear, un);
  far.a *= inside(uf, 0.08);
  near.a *= inside(un, 0.03);
  return vec4(mix(far.rgb, near.rgb, near.a), near.a + far.a * (1.0 - near.a));
}

void main() {
  vec3 n = normalize(vNormal);
  vec3 colour = groundColour(vHeight, 1.0 - n.y);
  if (landMix > 0.0) {
    vec4 land = landColour();
    colour = mix(colour, land.rgb, land.a * landMix);
    if (waysVisible) {
      vec2 uv = (vPlace - waysRect.xy) * waysRect.zw;
      vec4 ways = texture2D(landWays, uv);
      colour = mix(colour, ways.rgb, ways.a * inside(uv, 0.012));
    }
  }
  colour = litAndHazy(colour, n, vHaze);
  if (aerialGroundVisible) {
    vec2 uv = (vPlace - aerialRect.xy) * aerialRect.zw;
    vec4 photo = texture2D(aerialGround, uv);
    // The photograph already contains shadows. Keep it clear near the flight, with light haze far out.
    float aerialHaze = 0.25 * smoothstep(4500.0, 25000.0, vHaze);
    colour = mix(colour, mix(photo.rgb * photoTint, colour, aerialHaze), photo.a * inside(uv, 0.045));
  }
  gl_FragColor = vec4(colour, 1.0);
}
`;

/** A texture of one transparent pixel: no land cover. */
function emptyTexture(): Texture {
  const texture = new DataTexture(new Uint8Array(4), 1, 1, RGBAFormat);
  texture.needsUpdate = true;
  return texture;
}

/** `worldEdge`: half size of the landscape grid (m), where the haze takes over again. */
export function terrainMaterial(light = landscapeLight(), worldEdge = 0): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: TERRAIN_VERTEX,
    fragmentShader: TERRAIN_FRAGMENT,
    uniforms: {
      curvature: { value: CURVATURE },
      worldEdge: { value: worldEdge },
      ...light,
      landFar: { value: emptyTexture() },
      landNear: { value: emptyTexture() },
      landWays: { value: null },
      waysVisible: { value: false },
      waysRect: { value: new Vector4(0, 0, 1, 1) },
      aerialGround: { value: null },
      aerialGroundVisible: { value: false },
      aerialRect: { value: new Vector4(0, 0, 1, 1) },
      farRect: { value: new Vector4(0, 0, 1, 1) },
      nearRect: { value: new Vector4(0, 0, 1, 1) },
      landMix: { value: 0 },
    },
  });
}

const SOLID_VERTEX = /* glsl */ `
uniform float curvature;
attribute vec3 tint;
varying vec3 vNormal;
varying vec3 vTint;
varying float vHaze;
${AIR}
void main() {
  vec3 p = position;
  vNormal = normal;
  vTint = tint;
  vec2 d = p.xz - cameraPosition.xz;
  float d2 = dot(d, d);
  p.y -= d2 * curvature;
  vHaze = sqrt(d2 + (p.y - cameraPosition.y) * (p.y - cameraPosition.y)) * airShare(cameraPosition.y, p.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}
`;

const SOLID_FRAGMENT = /* glsl */ `
uniform vec3 lightDir;
uniform float fillLight;
varying vec3 vNormal;
varying vec3 vTint;
varying float vHaze;
${HAZE}
void main() {
  vec3 colour = litAndHazy(vTint, normalize(vNormal), vHaze);
  gl_FragColor = vec4(mix(colour, vTint, fillLight), 1.0);
}
`;

/** Buildings and bridges: their own colours (attribute `tint`), lit and hazed like the ground. */
export function solidMaterial(fillLight = 0, light = landscapeLight()): ShaderMaterial {
  return new ShaderMaterial({
    vertexShader: SOLID_VERTEX,
    fragmentShader: SOLID_FRAGMENT,
    uniforms: { curvature: { value: CURVATURE }, ...light, fillLight: { value: fillLight } },
    side: DoubleSide,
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
uniform vec3 lightDir;
uniform float daylight;
uniform float warmLight;
uniform float clouds;
uniform float sunDisc;
uniform float moonDisc;
void main() {
  vec3 direction = normalize(vDirection);
  float e = max(direction.y, 0.0);
  vec3 horizon = ${rgb(227, 238, 246)};
  vec3 middle = ${rgb(169, 203, 233)};
  vec3 top = ${rgb(95, 151, 208)};
  vec3 colour = mix(horizon, middle, smoothstep(0.0, 0.18, e));
  colour = mix(colour, top, smoothstep(0.18, 0.75, e));
  colour = mix(colour, vec3(0.72, 0.76, 0.78), clouds * 0.7);
  colour = mix(vec3(0.06, 0.095, 0.17), colour, daylight);
  float towardSun = dot(direction, lightDir);
  colour = mix(colour, vec3(1.0, 0.62, 0.36), warmLight * (1.0 - smoothstep(0.0, 0.55, e)) * (0.18 + 0.72 * smoothstep(-0.2, 1.0, towardSun)));
  float glow = 0.36 * smoothstep(0.974, 1.0, towardSun);
  float disc = 0.93 * smoothstep(0.99982, 0.99994, towardSun);
  colour = mix(colour, vec3(1.0, 0.95, 0.79), sunDisc * min(1.0, glow + disc));
  float moon = smoothstep(0.99988, 0.99997, towardSun);
  colour = mix(colour, vec3(0.76, 0.85, 1.0), moonDisc * min(1.0, glow * 0.64 + moon));
  gl_FragColor = vec4(colour, 1.0);
}
`;

/** A sky dome that follows the camera (set its position every frame). */
export function skyDome(radius: number, light = landscapeLight()): Mesh {
  const dome = new Mesh(
    new SphereGeometry(radius, 32, 16),
    new ShaderMaterial({ vertexShader: SKY_VERTEX, fragmentShader: SKY_FRAGMENT, uniforms: light, side: BackSide, depthWrite: false }),
  );
  dome.frustumCulled = false;
  dome.renderOrder = -1;
  return dome;
}
