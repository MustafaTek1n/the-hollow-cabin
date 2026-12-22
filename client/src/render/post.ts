/** HDR pipeline: scene, optional ambient occlusion, restrained bloom, then one grading pass that also carries fear and injury. */
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { AmbientOcclusionPass } from './ao';
import type { Quality } from '../core/settings';

const Grade = {
  uniforms: { tDiffuse: { value: null }, t: { value: 0 }, exposure: { value: 1.5 }, dread: { value: 0 }, hurt: { value: 0 }, fade: { value: 0 }, hide: { value: 0 }, den: { value: 0 }, res: { value: new THREE.Vector2(1, 1) }, ca: { value: 1 }, warm: { value: 0 } },
  vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: /* glsl */ `
varying vec2 u; uniform sampler2D tDiffuse; uniform float t, exposure, dread, hurt, fade, hide, den, ca, warm; uniform vec2 res;
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec3 aces(vec3 x){ return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main(){
  vec2 c = u - .5; float r = dot(c, c);
  float pulse = .5 + .5 * sin(t * (2.2 + dread * 3.)); vec2 uv = u + c * r * (-.035 * dread * pulse - .05 * hurt);
  vec2 off = c * r * (.006 + .014 * dread + .03 * hurt) * ca;
  vec3 col = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
  col = aces(col * exposure);
  float l = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(l), col, 1. - .3 * dread * smoothstep(.0, .6, 1. - l) - .35 * hurt);        // dread drains colour from the shadows first
  col = mix(col, col * vec3(.90, 1.0, 1.09), (1. - smoothstep(.0, .35, l)) * .55 * (1. - warm)); // cold shadows, warm highlights
  col = mix(col, col * vec3(1.06, 1.0, .92), smoothstep(.25, .9, l) * .5);
  col = pow(max(col, 0.), vec3(1. / 2.2)); col = mix(col, col * col * (3. - 2. * col), .2);
  col *= 1. - smoothstep(.16, .62 - .14 * dread, r) * (.72 + .2 * dread);
  col = mix(col, vec3(.32, .02, .01) * (.4 + l), hurt * smoothstep(.04, .42, r));
  if (hide > .01) { // what can be seen from inside: the gap between two wardrobe doors and a few louvres beside it, or the strip under a bed
    float asp = res.x / res.y, x = c.x * asp, wob = .004 * sin(u.y * 23.) + .003 * sin(u.y * 71.);
    float gap = smoothstep(.115, .1, abs(x + wob)), louvre = (1. - smoothstep(.1, .17, abs(fract(u.y * 11.) - .5))) * smoothstep(.17, .19, abs(x)) * smoothstep(.43, .40, abs(x)) * smoothstep(.36, .33, abs(c.y)) * .5;
    float ward = max(gap, louvre), under = smoothstep(.02, .035, u.y - .2 + wob) * smoothstep(.60, .585, u.y + .02 * cos(c.x * 9.) + wob);
    float a = mix(ward, under, den); vec3 wood = vec3(.030, .019, .012) * (.55 + .45 * sin(u.x * (den > .5 ? 9. : 60.) + 2.5 * sin(u.y * 7.))) * (.5 + l * .6); col = mix(col, mix(wood, col, a), hide); }
  col += (h(u * res + fract(t) * 91.) - .5) * (.034 + .03 * dread);
  gl_FragColor = vec4(col * (1. - fade), 1.);
}`,
};
export class Post {
  readonly composer: EffectComposer; readonly grade: ShaderPass; private bloom: UnrealBloomPass; private ao: AmbientOcclusionPass | null = null; private render: RenderPass;
  constructor(renderer: THREE.WebGLRenderer, private scene: THREE.Scene, private camera: THREE.PerspectiveCamera) {
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 })); this.render = new RenderPass(scene, camera); this.bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.32, 0.55, 0.92); this.grade = new ShaderPass(Grade); this.composer.addPass(this.render); this.composer.addPass(this.bloom); this.composer.addPass(this.grade);
  }
  setQuality(q: Quality) {
    this.bloom.enabled = q !== 'low'; const samples = q === 'low' ? 0 : q === 'medium' ? 2 : 4; for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) { t.samples = samples; t.dispose(); }
    if (q === 'high' && !this.ao) { this.ao = new AmbientOcclusionPass(this.scene, this.camera); this.ao.setSize(this.size.x, this.size.y); this.composer.insertPass(this.ao, 1); } if (this.ao) this.ao.enabled = q === 'high';
  }
  private size = new THREE.Vector2(1280, 720);
  resize(w: number, h: number, ratio: number) { this.size.set(w * ratio, h * ratio); this.composer.setPixelRatio(ratio); this.composer.setSize(w, h); this.grade.uniforms.res.value.set(w * ratio, h * ratio); }
  draw(dt: number) { this.composer.render(dt); }
}
