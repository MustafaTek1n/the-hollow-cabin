import * as THREE from 'three';
import { materials } from './materials';
/** Teardrop candle flame: one shared geometry and shader, each flame out of phase by its position. */
const geo = new THREE.PlaneGeometry(0.05, 0.1); geo.translate(0, 0.045, 0);
const mat = new THREE.ShaderMaterial({
  uniforms: { t: materials.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  vertexShader: `varying vec2 u; varying float ph; uniform float t; void main(){ u = uv; vec4 o = modelMatrix * vec4(0.,0.,0.,1.); ph = fract(sin(dot(o.xz, vec2(12.9, 78.2))) * 43758.5) * 6.28; vec3 s = vec3(length(modelMatrix[0].xyz)); vec4 mv = viewMatrix * o; float sway = sin(t * 5. + ph) * .5 + sin(t * 8.3 + ph * 2.) * .5; mv.xy += vec2(position.x + sway * .006 * uv.y * uv.y * 2., position.y * (1. + .12 * sin(t * 11. + ph))) * s.x; gl_Position = projectionMatrix * mv; }`,
  fragmentShader: `varying vec2 u; varying float ph; uniform float t; void main(){ vec2 p = vec2((u.x - .5) * 2., u.y); float w = .62 * sqrt(max(p.y, 0.)) * (1. - p.y) * 1.7; float d = abs(p.x) / max(w, .001); float a = smoothstep(1., .25, d) * smoothstep(0., .08, p.y); vec3 c = mix(vec3(1., .42, .08), vec3(1., .86, .5), smoothstep(.9, .1, d) * (1. - p.y * .7)); c = mix(c, vec3(.2, .3, .9), smoothstep(.16, .0, p.y) * .7); gl_FragColor = vec4(c * 2.2, a); }`,
});
export function flame(scale = 1): THREE.Mesh { const m = new THREE.Mesh(geo, mat); m.scale.setScalar(scale); m.renderOrder = 5; m.layers.set(1); return m; }

/** Fireplace fire: layered noise licking upwards. */
export function hearth(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.62), new THREE.ShaderMaterial({ uniforms: { t: materials.time }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec2 u; uniform float t; float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); } float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
    void main(){ vec2 p = u * vec2(5., 3.); float k = n(p + vec2(0., -t * 2.4)) * .6 + n(p * 2.1 + vec2(3., -t * 4.)) * .4; float e = 1. - pow(abs(u.x - .5) * 2., 2.2); float f = k * e * 1.5 - u.y * 1.25 + .12; float a = smoothstep(.0, .3, f); vec3 c = mix(vec3(.9, .16, .02), vec3(1., .72, .28), smoothstep(.15, .6, f)); gl_FragColor = vec4(c * 1.7, a * .9); }` }));
  m.renderOrder = 5; m.layers.set(1); return m;
}
