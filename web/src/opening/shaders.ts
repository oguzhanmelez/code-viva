/** Colours leave these shaders as they are written: no lights, no colour management. */

const NOISE = /* glsl */ `
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x),
             mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// The rough board: fixed in place, so every stroke misses the same pits.
float pits(vec2 p) {
  return 0.3 * noise(p * 11.0) + 0.36 * noise(p * 29.0) + 0.34 * noise(p * 63.0);
}
float noise3(vec3 p) {
  float level = floor(p.z), t = smoothstep(0.0, 1.0, fract(p.z));
  return mix(noise(p.xy + level * 17.3), noise(p.xy + (level + 1.0) * 17.3), t);
}`;

const PLACED = /* glsl */ `
varying vec2 vUv;
varying vec2 vAt;
void main() {
  vUv = uv;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vAt = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`;

/** Old chalk that was wiped away, and a pool of light, on a solid board. */
export const boardShader = {
  vertexShader: PLACED,
  fragmentShader: /* glsl */ `
varying vec2 vAt;
uniform vec2 uLight;
uniform float uReach;
uniform vec3 uBoard;
${NOISE}
void main() {
  vec2 p = vAt * 0.16;
  vec2 bend = vec2(noise(p * 0.7), noise(p * 0.7 + 9.0)) * 2.0;
  float wiped = noise(vec2(p.x * 0.8 + p.y * 0.5, p.y * 3.4 - p.x) + bend);
  wiped = 0.65 * wiped + 0.35 * noise(vec2(p.x * 2.0, p.y * 11.0) + bend * 3.0);
  float smear = smoothstep(0.38, 0.95, wiped) * (0.6 + 0.4 * pits(vAt * 0.7));
  float away = length(vAt - uLight) / uReach;
  float glow = 0.1 * exp(-away * away * 1.6);
  float shade = 0.34 * smoothstep(0.55, 2.1, away);
  // A little noise hides the steps between neighbouring greens.
  float light = smear * 0.12 + glow + (hash(gl_FragCoord.xy) - 0.5) * 0.012;
  // Opaque on purpose: a see-through canvas turns black in browsers that ignore its opacity.
  gl_FragColor = vec4(uBoard * (1.0 - light - shade) + vec3(0.93, 0.98, 0.95) * light, 1.0);
}`,
};

/** A chalk line that exists up to the moment uNow. */
export const strokeShader = {
  vertexShader: /* glsl */ `
attribute vec4 aLine; // moment, side, distance from the start, distance to the end
varying vec4 vLine;
varying vec2 vAt;
void main() {
  vLine = aLine;
  vec4 world = modelMatrix * vec4(position, 1.0);
  vAt = world.xy;
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
  fragmentShader: /* glsl */ `
varying vec4 vLine;
varying vec2 vAt;
uniform float uNow;
uniform float uOpacity;
uniform vec3 uColor;
${NOISE}
void main() {
  if (vLine.x > uNow) discard;
  float beyond = max(0.0, 1.0 - min(vLine.z, vLine.w));
  float edge = length(vec2(vLine.y, beyond));
  edge += (noise(vAt * 26.0) - 0.5) * 0.16;
  float streak = noise(vec2(vLine.z * 0.3, vLine.y * 9.0));
  float need = 0.17 + 0.26 * streak * streak + 0.36 * smoothstep(0.7, 1.05, edge);
  float chalk = smoothstep(need - 0.07, need + 0.1, pits(vAt));
  chalk *= 1.0 - smoothstep(0.96, 1.08, edge);
  gl_FragColor = vec4(uColor * chalk, chalk) * 0.97 * uOpacity;
}`,
};

/** Text from a texture. It appears line by line, from left to right. */
export const textShader = {
  vertexShader: PLACED,
  fragmentShader: /* glsl */ `
varying vec2 vUv;
varying vec2 vAt;
uniform sampler2D uText;
uniform float uShown;
uniform float uFade;
uniform float uOpacity;
uniform vec3 uFocus; // middle, half height, how dark the rest gets
${NOISE}
void main() {
  if (vUv.x > uShown) discard;
  vec4 ink = texture2D(uText, vUv);
  float need = 0.3 + 0.25 * (1.0 - ink.a);
  float chalk = ink.a * smoothstep(need - 0.12, need + 0.1, pits(vAt * 1.7));
  chalk *= 1.0 - smoothstep(uFade, uFade + 0.2, vUv.x);
  chalk *= 1.0 - uFocus.z * smoothstep(-0.2, 0.7, abs(vAt.y - uFocus.x) - uFocus.y);
  gl_FragColor = vec4(ink.rgb / max(ink.a, 0.01) * chalk, chalk) * 0.95 * uOpacity;
}`,
};

/** The stick itself: dry, matt, dusted, with the board's green on its shaded side. */
export const chalkShader = {
  vertexShader: /* glsl */ `
varying vec3 vNormalAt;
varying vec3 vLocal;
varying vec3 vView;
void main() {
  vLocal = position;
  vNormalAt = normalize(mat3(modelMatrix) * normal);
  vec4 world = modelMatrix * vec4(position, 1.0);
  vView = normalize(cameraPosition - world.xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
  fragmentShader: /* glsl */ `
varying vec3 vNormalAt;
varying vec3 vLocal;
varying vec3 vView;
${NOISE}
void main() {
  float rough = 0.5 * noise3(vLocal * 16.0) + 0.5 * noise3(vLocal * 41.0);
  vec3 n = normalize(vNormalAt + (rough - 0.5) * 0.35);
  float sun = max(0.0, dot(n, normalize(vec3(-0.45, 0.75, 0.6))));
  float bounce = max(0.0, dot(n, vec3(0.0, -0.4, -0.9)));
  float rim = pow(1.0 - max(0.0, dot(n, vView)), 3.0);
  vec3 color = vec3(0.56, 0.62, 0.61) + vec3(0.46, 0.42, 0.37) * sun;
  color += vec3(0.02, 0.14, 0.09) * bounce + rim * 0.1;
  color *= 0.88 + 0.2 * rough;
  color *= 1.0 - 0.12 * smoothstep(0.55, 0.8, noise3(vLocal * 5.0));
  gl_FragColor = vec4(min(color, 1.0), 1.0);
}`,
};

/** The stick's shadow: sharp at the tip, softer where the stick is further away. */
export const shadowShader = {
  vertexShader: PLACED,
  fragmentShader: /* glsl */ `
varying vec2 vAt;
uniform vec2 uFrom;
uniform vec2 uTo;
uniform float uLift;
void main() {
  vec2 line = uTo - uFrom;
  float t = clamp(dot(vAt - uFrom, line) / dot(line, line), 0.0, 1.0);
  float soft = 0.12 + 0.55 * t + 0.25 * uLift;
  float d = length(vAt - uFrom - line * t) - 0.22;
  float dark = (1.0 - smoothstep(-soft, soft, d)) * mix(0.55, 0.16, t) / (1.0 + uLift);
  gl_FragColor = vec4(0.0, 0.0, 0.0, dark);
}`,
};

export const dustShader = {
  vertexShader: /* glsl */ `
attribute vec2 aSpeck; // size, opacity
varying float vOpacity;
uniform float uScale;
void main() {
  vOpacity = aSpeck.y;
  vec4 seen = viewMatrix * vec4(position, 1.0);
  gl_PointSize = min(uScale * aSpeck.x / -seen.z, 40.0);
  gl_Position = projectionMatrix * seen;
}`,
  fragmentShader: /* glsl */ `
varying float vOpacity;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = vOpacity * (1.0 - smoothstep(0.35, 1.0, d));
  gl_FragColor = vec4(vec3(0.95, 0.98, 0.96) * a, a);
}`,
};
