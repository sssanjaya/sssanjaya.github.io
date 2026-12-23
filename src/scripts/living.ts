// The photograph on the monitor, alive: clouds drift, mist moves through the
// valley, the sun's rays turn, the pines stir, and the trees slide against
// the peaks as the camera moves, as if the monitor were a window. It is one
// flat photo (public/wallpaper.webp) and a small map of how near each part of
// it is (public/wallpaper-depth.webp, drawn by tools/wallpaper/depth.cjs).
// The lock screen or desktop is drawn over it from a second texture.
import * as THREE from "three";

/** 64 x 64 random greys; the graphics card blends between them for free. */
function noiseTile() {
  const data = Uint8Array.from({ length: 64 * 64 }, () => Math.random() * 256);
  const t = new THREE.DataTexture(data, 64, 64, THREE.RedFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export function livingPhoto(photo: THREE.Texture, depth: THREE.Texture, ui: THREE.Texture) {
  return new THREE.ShaderMaterial({
    toneMapped: false,
    uniforms: {
      tPhoto: { value: photo },
      tDepth: { value: depth },
      tUi: { value: ui },
      tNoise: { value: noiseTile() },
      uTime: { value: 0 },
      /** Where the viewer is, sideways and up, in screen-widths from square on. */
      uView: { value: new THREE.Vector2() },
      /** How alive the photo is: 0 is the plain photograph. */
      uLife: { value: 0 },
      /** How much of the lock screen or desktop shows. */
      uUi: { value: 1 },
      /** Pushes into the picture: the near trees grow faster than the peaks. */
      uDive: { value: 0 },
      uLevel: { value: 1 },
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `
      uniform sampler2D tPhoto; uniform sampler2D tDepth; uniform sampler2D tUi;
      uniform float uTime; uniform float uLife; uniform float uUi; uniform float uDive; uniform float uLevel; uniform vec2 uView;
      varying vec2 vUv;
      uniform sampler2D tNoise;
      // Smooth noise, one cell per unit, read from a small ready-made tile.
      float noise(vec2 p){
        vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return texture2D(tNoise, (i + f + 0.5) / 64.0).r;
      }
      float fbm(vec2 p){ return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 1.7) * 0.15; }
      void main(){
        // Look a little inside the photo's edges, so shifting it never shows them.
        vec2 base = (vUv - 0.5) * (1.0 - 0.05 * uLife) + 0.5;
        // Find what this ray hits, given how near that is: each step looks up
        // the depth where the last one landed.
        vec2 p = base;
        for (int i = 0; i < 4; i++){
          float d = texture2D(tDepth, p).r;
          p = base + uView * (d - 0.3) * 0.075 * uLife - (base - vec2(0.5, 0.42)) * d * uDive;
        }
        vec4 m = texture2D(tDepth, p);
        // Pines stir, most at their tips.
        p.x += (sin(uTime * 0.9 + p.x * 26.0) + 0.5 * sin(uTime * 1.7 + p.x * 61.0)) * 0.0011 * m.g * smoothstep(0.0, 0.24, p.y) * uLife;
        // Clouds: the sky is carried sideways in two overlapping turns, each
        // fading out before it has been pulled far enough to look stretched.
        float t = uTime * 0.045;
        float a = fract(t); float b = fract(t + 0.5);
        vec2 wind = vec2(-0.034, 0.003) * m.b * uLife;
        vec3 col = mix(texture2D(tPhoto, p - wind * (a - 0.5), -0.5).rgb, texture2D(tPhoto, p - wind * (b - 0.5), -0.5).rgb, abs(a * 2.0 - 1.0));
        // Mist: slow banks through the valley, lit gold toward the sun, behind the pines.
        float valley = smoothstep(0.02, 0.2, p.y) * (1.0 - smoothstep(0.3, 0.5, p.y)) * (1.0 - m.b) * (1.0 - m.g);
        float mist = fbm(vec2(p.x * 3.2 - uTime * 0.035, p.y * 7.0 + uTime * 0.012) + fbm(p * 4.0 + uTime * 0.02));
        col += mix(vec3(0.16, 0.19, 0.3), vec3(0.5, 0.42, 0.24), smoothstep(0.1, 0.95, p.x)) * smoothstep(0.42, 0.85, mist) * valley * 0.6 * uLife;
        // Rays from the sun at the right edge, turning slowly.
        vec2 s = (p - vec2(0.985, 0.47)) * vec2(1.78, 1.0);
        float ang = atan(s.y, -s.x);
        // Broad and soft, and only down in the haze: clear air shows no rays.
        float rays = noise(vec2(ang * 5.0 + uTime * 0.04, uTime * 0.05)) * 0.7 + noise(vec2(ang * 11.0 - uTime * 0.05, 3.0)) * 0.3;
        col += vec3(1.0, 0.8, 0.46) * smoothstep(0.4, 0.95, rays) * exp(-length(s) * 1.3) * (1.0 - m.b) * (0.25 + 0.75 * (1.0 - m.g)) * 0.42 * uLife;
        col += vec3(1.0, 0.86, 0.6) * exp(-dot(s, s) * 26.0) * (0.12 + 0.08 * sin(uTime * 0.5)) * uLife;
        // (The -0.x here and above picks a sharper copy than usual: small type stays readable.)
        vec4 u = texture2D(tUi, vUv, -0.8);
        col = mix(col, u.rgb, u.a * uUi);
        gl_FragColor = vec4(col * uLevel, 1.0);
      }`,
  });
}
