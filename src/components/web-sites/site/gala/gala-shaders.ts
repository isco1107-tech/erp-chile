/**
 * Programas GLSL de la portada «Gala» (WebGL 1). Todo es luz calculada: el
 * telón de fondo (pórticos de neón dorado, pasarela con sus líneas de luz,
 * focos y destellos del piso) sale de un solo triángulo que cubre la pantalla;
 * la corona usa un estudio de luces calculado, sin texturas ni imágenes.
 *
 * `smoothstep` va siempre con el extremo menor primero: al revés, el estándar
 * no define el resultado y depende de la tarjeta de video.
 */

export const BACKDROP_VERTEX = `
attribute vec2 aPos;
void main(){ gl_Position = vec4(aPos, 0., 1.); }
`;

/** Focos: el mismo cálculo ilumina el humo del fondo y el polvo de oro. */
const BEAM = `
float beam(vec2 p, vec2 a, vec2 b, float w){
  vec2 d = b - a;
  float len = length(d);
  vec2 u = d / len;
  vec2 v = p - a;
  float s = dot(v, u) / len;
  float x = abs(v.x * u.y - v.y * u.x) / (w * (.10 + .90 * max(s, 0.)));
  return (1. - smoothstep(.35, 1.25, x)) * (.45 + .55 * exp(-x * x * 4.)) * smoothstep(0., .10, s) * exp(-max(s, 0.) * .9) * (1. - smoothstep(.8, 1.6, s));
}
`;

export const BACKDROP_FRAGMENT = `
precision highp float;
uniform vec2 uRes;
uniform float uDpr, uTime, uIntro, uScroll;
uniform vec2 uPointer;
uniform vec3 uBg, uAccent, uVelvet;
uniform vec4 uFocus;
uniform vec4 uStage;
uniform float uCurtain;
${BEAM}
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + vec2(1., 1.)), f.x), f.y);
}
float rect(vec2 p, vec2 c, vec2 h){ vec2 d = abs(p - c) - h; return length(max(d, 0.)) + min(max(d.x, d.y), 0.); }
void main(){
  vec2 p = gl_FragCoord.xy;
  vec2 q = p - vec2(uFocus.x - uPointer.x * uStage.y * .035, uStage.x);
  vec3 light = vec3(0.);
  vec3 ivory = vec3(1., .93, .80);
  float textTop = uFocus.y - uFocus.w * .52;

  // Porticos de neon: rectangulos que se alejan hacia el punto de fuga y se reflejan en el piso.
  for (int i = 0; i < 7; i++) {
    float fi = float(i);
    float z = 1. + fi * .80 - uScroll * 1.9;
    float seen = smoothstep(.24, .75, z);
    if (seen <= 0.) continue;
    float t0 = uIntro * 1.9 - (6. - fi) * .17;
    float on = smoothstep(0., .10, t0) * (1. - .55 * step(t0, .34) * step(.5, fract(t0 * 13.)));
    float inv = 1. / z;
    float unit = uStage.y * inv;
    vec2 h = vec2(uStage.y, .5 * (uStage.z + uStage.w)) * inv;
    vec2 c = vec2(0., .5 * (uStage.z - uStage.w)) * inv;
    float width = uDpr * (.55 + 1.15 * inv);
    float d = abs(rect(q, c, h));
    float core = (1. - smoothstep(width, width + uDpr, d));
    float halo = unit * .026 / (d + unit * .030);
    float power = seen * on * exp(-fi * .20);
    // La linea del piso se desvanece detras del texto: ahi pareceria un tachado.
    float fy = -uStage.w * inv;
    power *= 1. - (1. - smoothstep(unit * .01, unit * .16, abs(q.y - fy))) * (1. - smoothstep(textTop - uRes.y * .08, textTop, p.y));
    light += uAccent * power * (core * .95 + halo * halo * .55);
    light += ivory * power * core * .28;
    if (q.y < fy) {
      float dr = abs(rect(vec2(q.x, 2. * fy - q.y), c, h));
      float haloR = unit * .05 / (dr + unit * .075);
      light += uAccent * power * haloR * haloR * .42 * exp((q.y - fy) / (uStage.w * .75 * inv + 1.));
    }
  }

  // Piso: pasarela con bordes de luz y piedra que brilla.
  float below = -q.y;
  if (below > 0.) {
    float zf = uStage.w / below;
    float xf = q.x * zf / uStage.y;
    float far = (1. - smoothstep(1.2, 7., zf));
    float edge = abs(abs(xf) - .40) * uStage.y / zf;
    float line = uDpr * (.4 + 1.3 / zf);
    float reach = smoothstep(.25, .9, uIntro * 1.9 - .25 - zf * .05);
    light += uAccent * reach * ((1. - smoothstep(line, line + uDpr, edge)) * .75 * far + .10 * uStage.y / zf / (edge * 6. + uStage.y * .10 / zf));
    vec2 cell = vec2(xf * 46., zf * 34. - uScroll * 40.);
    float spark = hash(floor(cell));
    vec2 inCell = fract(cell) - .5;
    float dot2 = (1. - smoothstep(.0, .42, length(inCell)));
    light += ivory * dot2 * step(.982, spark) * far * reach * max(0., .35 + .65 * sin(uTime * (1. + spark * 3.) + spark * 90.)) * .75;
    light += uAccent * .10 * exp(-abs(xf) * 2.6) * far * uIntro;
  }

  // Focos con humo; siguen un poco al puntero.
  float lamps = smoothstep(.30, .75, uIntro);
  vec2 aim = uFocus.xy + uPointer * vec2(uFocus.z * .20, uFocus.w * .12);
  float smoke = .55 + .45 * noise(p / (uRes.y * .22) + vec2(uTime * .035, -uTime * .05)) + .22 * noise(p / (uRes.y * .07) - vec2(uTime * .06, 0.));
  float sway = sin(uTime * .22) * .05;
  float w = max(uFocus.z * .30, uRes.y * .09);
  float spread = min(uRes.y * .62, uRes.x * .52);
  float lit = beam(p, vec2(uFocus.x - spread * (1. + sway), uRes.y * 1.05), aim, w);
  lit += beam(p, vec2(uFocus.x + spread * (1. - sway), uRes.y * 1.05), aim, w);
  light += mix(uAccent, ivory, .62) * lit * smoke * lamps * .46;
  float cross2 = beam(p, vec2(uFocus.x - spread * (.42 - sway), uRes.y * 1.12), aim + vec2(uFocus.z * .22, 0.), w * .62);
  cross2 += beam(p, vec2(uFocus.x + spread * (.42 + sway), uRes.y * 1.12), aim - vec2(uFocus.z * .22, 0.), w * .62);
  light += mix(uAccent, ivory, .35) * cross2 * smoke * lamps * .30;

  // Resplandor detras de la corona y charco de luz en el piso.
  vec2 g = (p - uFocus.xy) / vec2(uFocus.z * .62, uFocus.w * .72);
  light += uAccent * exp(-dot(g, g) * 1.5) * .20 * lamps;
  vec2 k = (p - vec2(uFocus.x, uFocus.y - uFocus.w * .56)) / vec2(uFocus.z * .60, uFocus.w * .13);
  light += ivory * exp(-dot(k, k) * 1.7) * .17 * lamps;

  // Detras del texto la escena se oscurece: el titulo siempre se lee.
  light *= mix(.07, 1., smoothstep(textTop - uRes.y * .13, textTop + uRes.y * .05, p.y));

  // Telon de terciopelo: parte cerrado, se abre hacia los costados y ahi se queda, plegado.
  float open = smoothstep(.10, .74, uIntro);
  float halfW = max(uFocus.x, uRes.x - uFocus.x);
  float rest = halfW - uCurtain * (1. - uScroll * .9);
  float from = abs(p.x - uFocus.x);
  float hem = sin(p.y / uRes.y * 5. + uTime * .5) * .006 * uRes.x * (1. - p.y / uRes.y);
  float gap = rest * open + hem * open;
  float cloth = smoothstep(-uDpr, uDpr, from - gap);
  if (cloth > 0.) {
    float u = (from - gap) / (halfW * 1.02 - gap);
    float bend = u * 6.4 + noise(vec2(u * 5., p.y / uRes.y * 1.3)) * .62 + .05 * sin(uTime * .6 + u * 16.);
    float fold = .5 + .5 * sin(bend * 6.2832);
    float sheen = pow(fold, 1.9) * .62 + pow(fold, 7.) * .38;
    float drop = smoothstep(-.12, .95, p.y / uRes.y);
    vec3 fabric = uVelvet * (.07 + sheen * (.24 + .76 * drop)) * (.72 + .28 * lamps);
    fabric += uAccent * .13 * pow(fold, 6.) * exp(-from / halfW * 1.2) * lamps * drop;
    fabric *= mix(1., .55, smoothstep(.0, .35, 1. - u) * open) * mix(.30, 1., smoothstep(0., .5, p.y / uRes.y));
    light = mix(light, fabric, cloth);
  } else {
    // Sombra que el telon deja sobre el escenario.
    light *= .45 + .55 * smoothstep(0., uRes.x * .06, gap - from);
  }
  light *= smoothstep(0., uRes.y * .16, p.y);

  vec3 color = uBg + (1. - exp(-light * 1.25));
  color += (hash(p + fract(uTime)) - .5) / 200.;
  gl_FragColor = vec4(color, 1.);
}
`;

const CROWN_PLACE = `
uniform mat3 uRot;
uniform vec4 uPlace;
uniform vec3 uLens;
uniform float uMirror;
const float PIVOT = .92;
const float FLOOR = -1.92;
vec3 stand(vec3 p){
  vec3 w = uRot * (p - vec3(0., PIVOT, 0.));
  if (uMirror > .5) w.y = 2. * FLOOR - w.y;
  return w;
}
vec4 project(vec3 w){
  float depth = uLens.x - w.z;
  vec4 clip = vec4(w.x * uLens.y, (w.y + .10) * uLens.y, (depth - uLens.x) / uLens.z * depth, depth);
  clip.xy = clip.xy * uPlace.zw + uPlace.xy * depth;
  return clip;
}
`;

export const CROWN_VERTEX = `
attribute vec3 aPos, aCenter, aNormal;
attribute vec2 aMeta;
uniform float uBuild;
varying vec3 vNormal, vWorld;
varying float vKind, vHot;
${CROWN_PLACE}
void main(){
  float b = uBuild - aMeta.x;
  float grow = smoothstep(0., .045, b);
  if (aMeta.y > .5) { float k = clamp(b / .10, 0., 1.) - 1.; grow = 1. + 2.6 * k * k * k + 1.6 * k * k; }
  vec3 w = stand(mix(aCenter, aPos, grow));
  vec3 n = uRot * aNormal;
  if (uMirror > .5) n.y = -n.y;
  vNormal = n;
  vWorld = w;
  vKind = aMeta.y;
  vHot = step(0., b) * (1. - smoothstep(0., .09, b)) * step(b, .2);
  gl_Position = project(w);
}
`;

export const CROWN_FRAGMENT = `
precision highp float;
varying vec3 vNormal, vWorld;
varying float vKind, vHot;
uniform vec3 uLens;
uniform vec2 uPointer;
uniform float uMirror, uTime, uPower;
const float FLOOR = -1.92;
float lamp(vec3 d, vec3 to, float size, float soft){ return smoothstep(size - soft, size + soft, dot(d, normalize(to))); }
vec3 studio(vec3 d, float soft){
  vec3 c = mix(vec3(.018, .012, .008), vec3(.11, .075, .045), smoothstep(-.3, 1., d.y));
  c += vec3(1., .94, .82) * 2.7 * lamp(d, vec3(-.15, .95, .42), .80, .05 + soft);
  c += vec3(1., .90, .74) * 3.1 * lamp(d, vec3(-.95, .28, .45), .90, .03 + soft) ;
  c += vec3(1., .84, .72) * 2.1 * lamp(d, vec3(.98, .10, .38), .92, .03 + soft);
  c += vec3(1., .96, .90) * 1.8 * lamp(d, vec3(uPointer.x * 1.3, .30 + uPointer.y * .8, 1.), .945, .02 + soft);
  c += vec3(1., .66, .34) * .55 * (1. - smoothstep(-.95, -.15, d.y));
  c += vec3(1., .80, .62) * 1.7 * lamp(d, vec3(.35, .45, -1.), .86, .06 + soft);
  c += vec3(.95, .42, .50) * .55 * lamp(d, vec3(-.7, -.1, -.9), .80, .12);
  return c;
}
void main(){
  vec3 V = normalize(vec3(0., 0., uLens.x) - vWorld);
  vec3 N = normalize(vNormal);
  if (dot(N, V) < 0.) N = -N;
  float nv = clamp(dot(N, V), 0., 1.);
  vec3 R = reflect(-V, N);
  vec3 color;
  if (vKind > .5) {
    // Brillante: brillo de la faceta mas tres rebotes interiores con un poco de arcoiris.
    vec3 T = refract(-V, N, .58);
    vec3 inside = reflect(T, normalize(N + vec3(.45, .3, .2)));
    vec3 fire = vec3(studio(inside + vec3(.05, 0., 0.), .02).r, studio(inside, .02).g, studio(inside - vec3(.05, 0., 0.), .02).b);
    vec3 deep = studio(reflect(inside, normalize(N * vec3(-1., 1., 1.) + vec3(.1, .6, 0.))), .02);
    color = studio(R, .01) * (.20 + .80 * pow(1. - nv, 4.)) + fire * .75 + deep * .45 + vec3(.05, .05, .06);
  } else {
    vec3 gold = vec3(1., .70, .27);
    vec3 F = gold + (1. - gold) * pow(1. - nv, 5.);
    color = studio(R, .05) * F;
    color += gold * gold * studio(normalize(R + vec3(.4, -.5, .1)), .2) * .22;
    color += gold * .035;
    if (vKind < -.5) color *= .42;
  }
  color *= mix(.36, 1.08, smoothstep(-2.7, 1.6, vWorld.z)) * uPower;
  color += vec3(5.2, 2.7, .85) * vHot * vHot;
  if (uMirror > .5) color *= .16 * exp((vWorld.y - FLOOR) * 2.4);
  color = color * (2.51 * color + .03) / (color * (2.43 * color + .59) + .14);
  gl_FragColor = vec4(pow(clamp(color, 0., 1.), vec3(.4545)), 1.);
}
`;

export const GLINT_VERTEX = `
attribute vec3 aCenter, aNormal;
attribute vec2 aMeta;
uniform float uBuild, uTime, uTurn, uSize;
varying float vPower;
${CROWN_PLACE}
void main(){
  vec3 n = uRot * aNormal;
  vec3 w = stand(aCenter + aNormal * .06);
  float born = smoothstep(.02, .10, uBuild - aMeta.x);
  float pop = smoothstep(.02, .08, uBuild - aMeta.x) * (1. - smoothstep(.10, .22, uBuild - aMeta.x));
  float twinkle = pow(.5 + .5 * sin(uTime * (.7 + aMeta.y * 1.5) + aMeta.y * 71. + uTurn * 9.), 26.);
  vPower = max(twinkle, pop * .8) * born * smoothstep(-.05, .45, n.z);
  gl_Position = project(w);
  gl_PointSize = uSize * (.55 + .9 * aMeta.y) * (.4 + .6 * vPower);
}
`;

export const GLINT_FRAGMENT = `
precision mediump float;
varying float vPower;
void main(){
  vec2 p = abs(gl_PointCoord * 2. - 1.);
  float star = exp(-p.x * 26.) * exp(-p.y * 3.4) + exp(-p.y * 26.) * exp(-p.x * 3.4);
  float core = exp(-dot(p, p) * 60.);
  float fade = (1. - smoothstep(.55, 1., max(p.x, p.y)));
  float a = (star * .9 + core * 1.4 + exp(-dot(p, p) * 9.) * .16) * vPower * fade;
  gl_FragColor = vec4(vec3(1., .95, .84) * a, 1.);
}
`;

export const DUST_VERTEX = `
attribute vec4 aSeed;
uniform vec2 uRes;
uniform float uDpr, uTime, uIntro, uScroll, uBuild;
uniform vec2 uPointer;
uniform vec4 uFocus;
varying float vAlpha;
${BEAM}
void main(){
  float depth = .35 + .65 * aSeed.z;
  vec2 p;
  p.x = fract(aSeed.x + uTime * (.004 + .010 * aSeed.w) + .012 * sin(uTime * .5 + aSeed.y * 40.));
  p.y = fract(aSeed.y + uTime * (.006 + .012 * aSeed.z) + uScroll * .35 * depth);
  p *= uRes;
  p += uPointer * depth * uRes.y * .018;
  // Mientras la corona se teje, una parte del polvo gira a su alrededor.
  float angle = aSeed.x * 6.283 + uTime * (1.1 + aSeed.w);
  float orbit = mix(1.35, .55, smoothstep(0., 1., uBuild)) * (.7 + .5 * aSeed.y);
  vec2 ring = uFocus.xy + vec2(cos(angle) * uFocus.z * .55, sin(angle) * uFocus.w * .20 + (aSeed.z - .5) * uFocus.w * .7) * orbit;
  float weave = step(aSeed.w, .55) * (1. - smoothstep(.75, 1.05, uBuild)) * smoothstep(0., .1, uBuild);
  p = mix(p, ring, weave);
  vec2 aim = uFocus.xy;
  float w = max(uFocus.z * .42, uRes.y * .12);
  float lit = beam(p, vec2(uFocus.x - uRes.y * .62, uRes.y * 1.08), aim, w) + beam(p, vec2(uFocus.x + uRes.y * .62, uRes.y * 1.08), aim, w);
  float textTop = uFocus.y - uFocus.w * .5;
  float calm = mix(.30, 1., smoothstep(textTop - uRes.y * .1, textTop + uRes.y * .06, p.y));
  float edge = smoothstep(0., .12, p.y / uRes.y);
  float blink = .55 + .45 * sin(uTime * (.9 + aSeed.w * 2.) + aSeed.x * 60.);
  vAlpha = (.16 + lit * 1.7 + weave * .5) * blink * calm * edge * smoothstep(.1, .6, uIntro) * (.35 + .65 * depth);
  gl_Position = vec4(p / uRes * 2. - 1., 0., 1.);
  gl_PointSize = uDpr * mix(1.4, 4.6, aSeed.z * aSeed.z);
}
`;

export const DUST_FRAGMENT = `
precision mediump float;
varying float vAlpha;
uniform vec3 uAccent;
void main(){
  vec2 p = gl_PointCoord * 2. - 1.;
  float a = (1. - smoothstep(.1, 1., length(p))) * vAlpha;
  gl_FragColor = vec4(mix(uAccent, vec3(1., .92, .76), .55) * a, 1.);
}
`;
