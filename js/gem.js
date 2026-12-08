/* Diamond CUB · js/gem.js · Diamante 3D de fondo (WebGL propio, sin librerías).
   - Mismo diseño que el logo (corona clara arriba, pabellón azul abajo), tallado en 3D y girando sobre su eje.
   - Es una sola capa fija (no se mueve con el scroll ni al cambiar de sección), detrás de todo el contenido.
   - Pensado para móviles modestos: lienzo pequeño, 30 fps máx., y un regulador que baja la calidad
     (y al final lo deja quieto) si el teléfono no da la talla.
   - Si no hay WebGL se queda el diamante del logo en CSS. Con "reducir movimiento" se dibuja una sola vez. */
(function () {
"use strict";
const root = document.getElementById("bg-gem"), cv = document.getElementById("gem-canvas");
if (!root || !cv) return;
const reducido = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fallo = () => { root.classList.remove("ready"); root.classList.add("nogl"); };

let gl = null;
try { gl = cv.getContext("webgl", { alpha: true, antialias: true, depth: false, stencil: false, premultipliedAlpha: true, powerPreference: "low-power" }); } catch (_) {}
if (!gl) { fallo(); return; }
const deriv = gl.getExtension("OES_standard_derivatives");

/* ---------- Shaders ---------- */
const VS_GEM = [
"attribute vec3 aP; attribute vec3 aN; attribute vec3 aB; attribute vec3 aE; attribute float aF;",
"uniform mat3 uR; uniform float uS; uniform float uOff;",
"varying vec3 vN; varying vec3 vB; varying vec3 vE; varying vec3 vP; varying float vF; varying float vH;",
"void main(){",
"  vec3 p=uR*aP; vN=uR*aN; vP=p; vB=aB; vE=aE; vF=aF; vH=aN.y;",
"  float w=1.0-p.z*0.16;",
"  gl_Position=vec4(p.x*uS, p.y*uS+uOff, 0.0, w);",
"}"].join("\n");

const FS_GEM = [
"#extension GL_OES_standard_derivatives : enable",
"precision mediump float;",
"uniform float uT; uniform float uPass; uniform float uGain;",
"varying vec3 vN; varying vec3 vB; varying vec3 vE; varying vec3 vP; varying float vF; varying float vH;",
"float h1(float x){return fract(sin(x*127.1+31.7)*43758.5453);}",
"void main(){",
"  vec3 N=normalize(vN); if(uPass>0.5) N=-N;",
"  vec3 V=normalize(vec3(0.0,0.0,6.25)-vP);",
"  float ndv=clamp(dot(N,V),0.0,1.0);",
"  float k=h1(vF);",
// colores del logo: corona clara, pabellón azul profundo
"  vec3 deep=vec3(0.10,0.32,0.80); vec3 mid=vec3(0.27,0.69,0.97); vec3 hi=vec3(0.72,0.95,1.0);",
"  float crown=smoothstep(-0.15,0.55,vH);",
"  vec3 base=mix(deep,mid,clamp(crown*0.85+0.30*k,0.0,1.0));",
"  vec3 R=reflect(-V,N);",
"  float key=pow(max(dot(R,normalize(vec3(0.55,0.75,0.55))),0.0),16.0);",
"  float rim=pow(max(dot(R,normalize(vec3(-0.85,0.15,0.5))),0.0),20.0);",
"  float sheen=0.5+0.5*sin(R.y*8.0+R.x*5.0+uT*0.35+k*6.0);",
"  float glint=pow(max(sin(uT*1.15+vF*2.399+R.x*4.0),0.0),28.0);",
"  float fres=pow(1.0-ndv,2.2);",
"  vec3 col=base*(0.22+0.38*sheen)+hi*(key*0.95+rim*0.6+glint*0.95)+vec3(0.25,0.75,1.0)*fres*0.45;",
// aristas de las facetas (líneas brillantes tipo gamer)
"  vec3 bb=vB+(1.0-vE)*10.0;",
"  float d=min(bb.x,min(bb.y,bb.z));",
"#ifdef GL_OES_standard_derivatives",
"  float fw=max(fwidth(d),0.0005);",
"  float edge=1.0-smoothstep(fw*0.6,fw*1.9,d);",
"#else",
"  float edge=1.0-smoothstep(0.012,0.04,d);",
"#endif",
"  col+=vec3(0.55,0.95,1.0)*edge*0.85;",
"  if(uPass>0.5) col*=0.55;",
"  col=min(col*uGain,vec3(1.0));",
"  gl_FragColor=vec4(col,max(col.r,max(col.g,col.b)));",
"}"].join("\n");

const VS_PTS = [
"attribute vec4 aS; attribute vec3 aP;",
"uniform mat3 uR; uniform mat3 uRo; uniform float uT; uniform mediump float uK; uniform float uPx; uniform float uS; uniform float uOff;",
"varying float vA; varying float vTail;",
"vec2 proj(vec3 p){ float w=1.0-p.z*0.16; return vec2(p.x*uS, p.y*uS+uOff)/w; }",
"void main(){",
"  vec2 pos; float sz; float al; vTail=0.0;",
"  if(uK<0.5){",                                   // polvo de luz que sube
"    float y=fract(aS.y+uT*(0.010+0.018*aS.z))*2.2-1.1;",
"    float x=(aS.x*2.0-1.0)*1.02+sin(uT*0.4+aS.w*6.283)*0.04;",
"    pos=vec2(x,y); sz=(1.2+2.6*aS.w)*uPx;",
"    al=(0.20+0.45*aS.z)*(0.55+0.45*sin(uT*(1.2+aS.z)+aS.x*40.0));",
"  } else if(uK<1.5){",                            // cometas que orbitan el diamante
"    float ang=uT*0.7-aS.x*2.4+aS.y*3.14159;",
"    vec3 q=uRo*vec3(cos(ang)*1.30,0.0,sin(ang)*1.30);",
"    pos=proj(q); vTail=aS.x; sz=(2.0+3.6*(1.0-aS.x))*uPx*(0.75+0.35*q.z);",
"    al=pow(1.0-aS.x,1.6)*(0.45+0.55*clamp(q.z*0.5+0.5,0.0,1.0));",
"  } else {",                                      // destellos en 4 puntas sobre los vértices
"    vec3 p=uR*aP; pos=proj(p);",
"    float ph=pow(max(sin(uT*1.6+aS.x*6.283),0.0),6.0);",
"    sz=(8.0+30.0*ph)*uPx; al=ph*smoothstep(-0.25,0.45,p.z);",
"  }",
"  vA=al; gl_Position=vec4(pos,0.0,1.0); gl_PointSize=sz;",
"}"].join("\n");

const FS_PTS = [
"precision mediump float;",
"varying float vA; varying float vTail; uniform float uK; uniform float uGain;",
"void main(){",
"  vec2 c=gl_PointCoord*2.0-1.0; float d=length(c); vec3 col; float s;",
"  if(uK>1.5){",
"    float a1=exp(-abs(c.x)*16.0-abs(c.y)*2.4); float a2=exp(-abs(c.y)*16.0-abs(c.x)*2.4);",
"    s=a1+a2+exp(-d*7.0)*0.9; col=vec3(0.75,0.95,1.0)*s;",
"  } else {",
"    s=smoothstep(1.0,0.0,d); s*=s;",
"    col=mix(vec3(0.7,0.95,1.0),vec3(0.55,0.4,1.0),(uK>0.5)?vTail:0.35)*s;",
"  }",
"  col=min(col*vA*uGain,vec3(1.0));",
"  gl_FragColor=vec4(col,max(col.r,max(col.g,col.b)));",
"}"].join("\n");

const VS_BG = ["attribute vec2 aP; varying vec2 vU; void main(){ vU=aP; gl_Position=vec4(aP,0.0,1.0); }"].join("\n");
const FS_BG = [
"precision mediump float;",
"uniform float uT; uniform float uGain; uniform float uOff; varying vec2 vU;",
"void main(){",
"  vec2 p=vU-vec2(0.0,uOff); float r=length(p); float an=atan(p.y,p.x);",
"  float rays=pow(0.5+0.5*sin(an*7.0+uT*0.18+sin(an*2.0-uT*0.11)*1.3),5.0)*smoothstep(1.0,0.12,r);",
"  float glow=exp(-r*r*3.2);",
"  vec3 col=vec3(0.16,0.50,0.92)*glow*0.34+vec3(0.55,0.28,1.0)*pow(glow,2.0)*0.16+vec3(0.40,0.30,1.0)*rays*0.15*(0.5+glow);",
"  col*=uGain*smoothstep(1.0,0.80,length(vU));",
"  gl_FragColor=vec4(col,max(col.r,max(col.g,col.b)));",
"}"].join("\n");

function compilar(tipo, src) {
  const s = gl.createShader(tipo); gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn("[gem]", gl.getShaderInfoLog(s)); return null; }
  return s;
}
function programa(vs, fs, attrs) {
  const a = compilar(gl.VERTEX_SHADER, vs), b = compilar(gl.FRAGMENT_SHADER, fs); if (!a || !b) return null;
  const p = gl.createProgram(); gl.attachShader(p, a); gl.attachShader(p, b);
  attrs.forEach((n, i) => gl.bindAttribLocation(p, i, n));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.warn("[gem]", gl.getProgramInfoLog(p)); return null; }
  return p;
}
const pGem = programa(VS_GEM, FS_GEM, ["aP", "aN", "aB", "aE", "aF"]);
const pPts = programa(VS_PTS, FS_PTS, ["aS", "aP"]);
const pBg = programa(VS_BG, FS_BG, ["aP"]);
if (!pGem || !pPts || !pBg) { fallo(); return; }
const U = (p, n) => gl.getUniformLocation(p, n);

/* ---------- Geometría: brillante de 8 lados con las proporciones del logo ---------- */
const PI = Math.PI, CR = .43, TR = .57, PD = 1.14, GT = .05, MR = .60, MY = -.62;
const pol = (a, r, y) => [r * Math.cos(a), y, r * Math.sin(a)];
const T = [], M = [], Gt = [], Gb = [];
for (let i = 0; i < 8; i++) { T.push(pol(i * PI / 4, TR, CR)); M.push(pol(i * PI / 4, MR, MY)); }
for (let k = 0; k < 16; k++) { Gt.push(pol(k * PI / 8, 1, 0)); Gb.push(pol(k * PI / 8, 1, -GT)); }
const TC = [0, CR, 0], CU = [0, -PD, 0];
const datos = []; // por vértice: pos(3) normal(3) baricéntricas(3) aristas visibles(3) id de faceta(1)
const resta = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function tri(a, b, c, e, f) {
  let n = cruz(resta(b, a), resta(c, a));
  const m = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3 + .25, (a[2] + b[2] + c[2]) / 3]; // respecto a un punto interior
  if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) { const t = b; b = c; c = t; n = [-n[0], -n[1], -n[2]]; e = [e[0], e[2], e[1]]; }
  const l = Math.hypot(n[0], n[1], n[2]) || 1; n = [n[0] / l, n[1] / l, n[2] / l];
  [[a, 1, 0, 0], [b, 0, 1, 0], [c, 0, 0, 1]].forEach(v => datos.push(v[0][0], v[0][1], v[0][2], n[0], n[1], n[2], v[1], v[2], v[3], e[0], e[1], e[2], f));
}
for (let i = 0; i < 8; i++) {
  const i1 = (i + 1) % 8, j = i1;
  tri(TC, T[i], T[i1], [1, 0, 0], 0);                                  // mesa (8 triángulos, sin líneas internas)
  tri(T[i], T[i1], Gt[(2 * i + 1) % 16], [1, 1, 1], 1 + i);            // facetas grandes de la corona
  tri(T[j], Gt[(2 * j + 15) % 16], Gt[(2 * j) % 16], [1, 1, 1], 10 + 2 * i);
  tri(T[j], Gt[(2 * j) % 16], Gt[(2 * j + 1) % 16], [1, 1, 1], 11 + 2 * i);
  tri(M[i], Gb[(2 * i) % 16], Gb[(2 * i + 1) % 16], [1, 1, 1], 60 + 3 * i);      // pabellón
  tri(M[i], Gb[(2 * i + 15) % 16], Gb[(2 * i) % 16], [1, 1, 1], 61 + 3 * i);
  tri(M[i], M[i1], Gb[(2 * i + 1) % 16], [1, 1, 1], 62 + 3 * i);
  tri(CU, M[i], M[i1], [1, 1, 1], 90 + i);                              // punta
}
for (let k = 0; k < 16; k++) {                                          // cintura (borde fino)
  const k1 = (k + 1) % 16;
  tri(Gt[k], Gt[k1], Gb[k1], [0, 0, 1], 40 + k);
  tri(Gt[k], Gb[k1], Gb[k], [1, 0, 0], 40 + k);
}
const NV = datos.length / 13;
const bGem = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bGem); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(datos), gl.STATIC_DRAW);

// Partículas: polvo (28), cometas orbitales (2 × 26) y destellos sobre vértices del diamante (10)
const rnd = (() => { let s = 7; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const polvo = [], orbita = [], flares = [];
for (let i = 0; i < 28; i++) polvo.push(rnd(), rnd(), rnd(), rnd(), 0, 0, 0);
for (let c = 0; c < 2; c++) for (let i = 0; i < 26; i++) orbita.push(i / 26, c, 0, 0, 0, 0, 0);
const sp = [T[0], T[2], T[4], T[6], Gt[0], Gt[4], Gt[8], Gt[12], T[1], T[5]];
sp.forEach((v, i) => flares.push(i / sp.length + rnd() * .08, 0, 0, 0, v[0], v[1], v[2]));
const buf = a => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); return b; };
const bPolvo = buf(polvo), bOrb = buf(orbita), bFl = buf(flares);
const bQuad = buf([-1, -1, 3, -1, -1, 3]);

/* ---------- Matrices ---------- */
function rot(yaw, pitch, roll) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cx = Math.cos(pitch), sx = Math.sin(pitch), cz = Math.cos(roll), sz = Math.sin(roll);
  const Ry = [[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]], Rz = [[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]], Rx = [[1, 0, 0], [0, cx, -sx], [0, sx, cx]];
  const mul = (A, B) => A.map(r => [0, 1, 2].map(j => r[0] * B[0][j] + r[1] * B[1][j] + r[2] * B[2][j]));
  const R = mul(Rx, mul(Rz, Ry));
  return new Float32Array([R[0][0], R[1][0], R[2][0], R[0][1], R[1][1], R[2][1], R[0][2], R[1][2], R[2][2]]);
}
const Ro = rot(0, .55, .36);

/* ---------- Dibujo ---------- */
const GAIN_GEM = 0.15; // brillo del diamante: lo justo para que el texto de encima se lea siempre
const ESC = .58, OFF = .19; // tamaño del diamante en el lienzo y su centrado vertical
let q = 1, px = 1, t0 = performance.now();
const uGem = { R: U(pGem, "uR"), S: U(pGem, "uS"), Off: U(pGem, "uOff"), T: U(pGem, "uT"), Pass: U(pGem, "uPass"), Gain: U(pGem, "uGain") };
const uPts = { R: U(pPts, "uR"), Ro: U(pPts, "uRo"), T: U(pPts, "uT"), K: U(pPts, "uK"), Px: U(pPts, "uPx"), S: U(pPts, "uS"), Off: U(pPts, "uOff"), Gain: U(pPts, "uGain") };
const uBg = { T: U(pBg, "uT"), Gain: U(pBg, "uGain"), Off: U(pBg, "uOff") };

function atributos(lista) { for (let i = 0; i < 5; i++) gl.disableVertexAttribArray(i); lista.forEach(i => gl.enableVertexAttribArray(i)); }
function puntos(b, n, k) {
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
  gl.uniform1f(uPts.K, k); gl.drawArrays(gl.POINTS, 0, n);
}
function dibujar(t, yaw) {
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  const R = rot(yaw, .30 + .05 * Math.sin(t * .6), .05 * Math.sin(t * .4));
  // 1) halo y rayos de luz
  gl.useProgram(pBg); atributos([0]); gl.bindBuffer(gl.ARRAY_BUFFER, bQuad); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.uniform1f(uBg.T, t); gl.uniform1f(uBg.Gain, 0.8); gl.uniform1f(uBg.Off, OFF * 0.9); gl.drawArrays(gl.TRIANGLES, 0, 3);
  // 2) diamante: caras traseras (se ven "a través") y delanteras
  gl.useProgram(pGem); atributos([0, 1, 2, 3, 4]); gl.bindBuffer(gl.ARRAY_BUFFER, bGem);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 52, 0); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 52, 12);
  gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 52, 24); gl.vertexAttribPointer(3, 3, gl.FLOAT, false, 52, 36); gl.vertexAttribPointer(4, 1, gl.FLOAT, false, 52, 48);
  gl.uniformMatrix3fv(uGem.R, false, R); gl.uniform1f(uGem.S, ESC); gl.uniform1f(uGem.Off, OFF); gl.uniform1f(uGem.T, t); gl.uniform1f(uGem.Gain, GAIN_GEM);
  gl.cullFace(gl.FRONT); gl.uniform1f(uGem.Pass, 1); gl.drawArrays(gl.TRIANGLES, 0, NV);
  gl.cullFace(gl.BACK); gl.uniform1f(uGem.Pass, 0); gl.drawArrays(gl.TRIANGLES, 0, NV);
  // 3) cometas, polvo y destellos
  gl.useProgram(pPts); atributos([0, 1]);
  gl.uniformMatrix3fv(uPts.R, false, R); gl.uniformMatrix3fv(uPts.Ro, false, Ro);
  gl.uniform1f(uPts.T, t); gl.uniform1f(uPts.Px, px); gl.uniform1f(uPts.S, ESC); gl.uniform1f(uPts.Off, OFF); gl.uniform1f(uPts.Gain, 0.6);
  puntos(bOrb, 52, 1); puntos(bPolvo, 28, 0); puntos(bFl, sp.length, 2);
}

gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.DEPTH_TEST);
gl.enable(gl.CULL_FACE); gl.frontFace(gl.CCW);

function tamano() {
  const css = cv.clientWidth || 320, dpr = Math.min(window.devicePixelRatio || 1, 1.25);
  const n = Math.max(160, Math.min(640, Math.round(css * dpr * q)));
  if (cv.width !== n) { cv.width = n; cv.height = n; gl.viewport(0, 0, n, n); }
  px = n / 380;
}

/* ---------- Bucle con regulador de calidad ---------- */
let raf = 0, ultimo = 0, acum = 0, cuenta = 0, vivo = true;
const flojo = (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);
q = flojo ? .6 : .8;
function quieto() { vivo = false; cancelAnimationFrame(raf); tamano(); dibujar(3.2, .7); }
function paso(ts) {
  raf = requestAnimationFrame(paso);
  if (document.hidden) { ultimo = 0; return; }
  if (ts - ultimo < 31) return;                       // ~30 fotogramas por segundo como máximo
  const dt = ultimo ? ts - ultimo : 33; ultimo = ts;
  const t = (performance.now() - t0) / 1000;
  dibujar(t, t * .45);                                // una vuelta cada ~14 s
  acum += dt; cuenta++;
  if (cuenta === 30) {                                 // si el teléfono va justo, baja la calidad; si aun así no llega, queda quieto
    const med = acum / cuenta; acum = 0; cuenta = 0;
    if (med > 46) { if (q > .45) { q = Math.max(.45, q * .75); tamano(); } else quieto(); }
  }
}

cv.addEventListener("webglcontextlost", e => { e.preventDefault(); vivo = false; cancelAnimationFrame(raf); fallo(); });
addEventListener("resize", () => { tamano(); if (!vivo || reducido) dibujar(3.2, .7); }, { passive: true });

tamano();
dibujar(3.2, .7);
root.classList.add("ready");
if (reducido) { vivo = false; return; }
raf = requestAnimationFrame(paso);
})();
