/** Half-resolution screen-space ambient occlusion with a depth-aware blur. Effects live on layer 1 so they never occlude. */
import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';

export const FX_LAYER = 1;
const VERT = 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export class AmbientOcclusionPass extends Pass {
  private gbuf = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  private rtA = new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false, format: THREE.RGBAFormat }); private rtB = this.rtA.clone();
  private geo = new THREE.ShaderMaterial({ side: THREE.DoubleSide,
    vertexShader: '#include <common>\n#include <skinning_pars_vertex>\nvarying vec3 n; varying float z; void main(){\n#include <beginnormal_vertex>\n#include <skinbase_vertex>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\nmat4 im = mat4(1.);\n#ifdef USE_INSTANCING\nim = instanceMatrix;\n#endif\nvec4 mv = modelViewMatrix * im * vec4(transformed, 1.); n = normalMatrix * mat3(im) * objectNormal; z = -mv.z; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying vec3 n; varying float z; void main(){ gl_FragColor = vec4(normalize(gl_FrontFacing ? n : -n), z); }' });
  private ssao = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { g: { value: null }, px: { value: new THREE.Vector2() }, inv: { value: new THREE.Vector2() }, radius: { value: 0.6 } }, vertexShader: VERT,
    fragmentShader: `varying vec2 u; uniform sampler2D g; uniform vec2 px, inv; uniform float radius;
vec3 at(vec2 q){ float z = texture2D(g, q).a; return vec3((q * 2. - 1.) * inv * z, -z); }
void main(){ vec4 c = texture2D(g, u); if (c.a < .05 || c.a > 22.) { gl_FragColor = vec4(1.); return; } vec3 p = at(u), n = normalize(c.xyz); float ign = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))), occ = 0.; float rad = radius / c.a / inv.y * .5;
for (int i = 0; i < 12; i++) { float k = (float(i) + ign) / 12., a = float(i) * 2.3999632 + ign * 6.2831; vec2 q = u + vec2(cos(a) * inv.y / inv.x, sin(a)) * rad * sqrt(k); vec3 d = at(q) - p; float l2 = dot(d, d); occ += max(0., dot(d, n) - .012 - c.a * .0015) / (l2 + .045) * smoothstep(radius * radius, 0., l2); }
gl_FragColor = vec4(vec3(mix(.32, 1., clamp(1. - occ * .34 * radius, 0., 1.))), 1.); }` });
  private blur = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { a: { value: null }, g: { value: null }, dir: { value: new THREE.Vector2() } }, vertexShader: VERT, fragmentShader: 'varying vec2 u; uniform sampler2D a, g; uniform vec2 dir; void main(){ float z = texture2D(g, u).a, s = 0., w = 0.; for (int i = -3; i <= 3; i++) { vec2 q = u + dir * float(i); float k = exp(-float(i * i) * .16) * exp(-abs(texture2D(g, q).a - z) * 9. / (1. + z * .3)); s += texture2D(a, q).r * k; w += k; } gl_FragColor = vec4(vec3(s / max(w, 1e-4)), 1.); }' });
  private mix = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, uniforms: { tDiffuse: { value: null }, a: { value: null } }, vertexShader: VERT, fragmentShader: 'varying vec2 u; uniform sampler2D tDiffuse, a; void main(){ vec4 c = texture2D(tDiffuse, u); float o = texture2D(a, u).r; float l = dot(c.rgb, vec3(.3, .6, .1)); gl_FragColor = vec4(c.rgb * mix(o, 1., smoothstep(.6, 2.5, l)), c.a); }' });
  private quad = new FullScreenQuad();
  constructor(private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) { super(); }
  override setSize(w: number, h: number) { const x = Math.max(2, w >> 1), y = Math.max(2, h >> 1); this.gbuf.setSize(x, y); this.rtA.setSize(x, y); this.rtB.setSize(x, y); this.ssao.uniforms.px.value.set(1 / x, 1 / y); }
  override render(r: THREE.WebGLRenderer, write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget) {
    const layers = this.camera.layers.mask, auto = r.shadowMap.autoUpdate; this.camera.layers.set(0); r.shadowMap.autoUpdate = false; this.scene.overrideMaterial = this.geo; r.setRenderTarget(this.gbuf); r.setClearColor(0, 0); r.clear(); r.render(this.scene, this.camera); this.scene.overrideMaterial = null; this.camera.layers.mask = layers; r.shadowMap.autoUpdate = auto;
    const t = Math.tan((this.camera.fov * Math.PI) / 360); this.ssao.uniforms.inv.value.set(t * this.camera.aspect, t); this.ssao.uniforms.g.value = this.blur.uniforms.g.value = this.gbuf.texture; this.pass(r, this.ssao, this.rtA);
    this.blur.uniforms.a.value = this.rtA.texture; this.blur.uniforms.dir.value.set(1 / this.rtA.width, 0); this.pass(r, this.blur, this.rtB); this.blur.uniforms.a.value = this.rtB.texture; this.blur.uniforms.dir.value.set(0, 1 / this.rtA.height); this.pass(r, this.blur, this.rtA);
    this.mix.uniforms.tDiffuse.value = read.texture; this.mix.uniforms.a.value = this.rtA.texture; this.pass(r, this.mix, this.renderToScreen ? null : write);
  }
  private pass(r: THREE.WebGLRenderer, m: THREE.Material, to: THREE.WebGLRenderTarget | null) { r.setRenderTarget(to); this.quad.material = m; this.quad.render(r); }
}
