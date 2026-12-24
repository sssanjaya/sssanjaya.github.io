// The 3D home page: a real desk in the evening, modelled on photographs of
// it. A white IKEA sit/stand desk, a 32-inch BenQ monitor on its silver
// column with a laptop docked on the base, a second laptop with a pair of
// glasses on it, a NuPhy keyboard and wrist rest, a mouse, a phone, a
// pleated table lamp, a small succulent and an IKEA gooseneck lamp. Nothing
// else: no props that are not on the real desk.
//
// Things work the way they do there: the monitor unlocks to a desktop of
// files (DeskOS.astro), both lamps switch, the desk rises, the keys dip as
// you type. The monitor, plant, keyboard, laptop and phone each open a part
// of the site.
//
// Everything is built here, from photographs and the makers' dimensions.
// The monitor's wallpaper is a photograph (public/wallpaper.webp), a
// same-origin file, so the CSP stays 'self'-only. Loaded lazily by
// Rack.astro, only on devices that can run it.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { site } from "../data/site.ts";
import { deskFiles, dockFiles, DESK_W, DESK_H } from "../data/desktop.ts";
import { paintWallpaper } from "./wallpaper.ts";
import { livingPhoto } from "./living.ts";
import { LM } from "../data/lightmap.ts";
import { PAD, chartsOf, chartSpans, pack, placeCharts, type Chart, type Rect } from "./lightmap.ts";

const OK = "#39e58c";
const DISPLAY = '"Space Grotesk", system-ui, sans-serif';
const TEXT = '"IBM Plex Sans", system-ui, sans-serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';

type Hot = {
  id: string;
  label: string;
  pos: THREE.Vector3;
  normal: THREE.Vector3;
  dist: number;
  /** Width the close-up must keep in view, in metres. */
  w?: number;
};

/** Where the monitor's screen sits on the stage, in CSS pixels. */
export type ScreenRect = { x: number; y: number; w: number; h: number };

export interface RackController {
  select(id: string | null): void;
  dispose(): void;
}

export async function initRack(
  stage: HTMLElement,
  canvas: HTMLCanvasElement,
  on: {
    select(id: string | null): void;
    hover(label: string | null, x: number, y: number): void;
    /** Called every frame while the unlocked screen is in use; null when it is not. */
    screen(rect: ScreenRect | null): void;
  },
): Promise<RackController> {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

  // Canvas textures use the page fonts; make sure they are loaded first.
  try {
    // Bounded: a stalled font request must not hold the scene back.
    await Promise.race([
      Promise.all([
        document.fonts.load(`700 40px ${DISPLAY}`),
        document.fonts.load(`500 40px ${DISPLAY}`),
        document.fonts.load(`600 13px ${TEXT}`),
        document.fonts.load(`500 24px ${MONO}`),
        document.fonts.load(`700 24px ${MONO}`),
      ]),
      new Promise((done) => setTimeout(done, 1500)),
    ]);
  } catch {
    /* fall back to system fonts */
  }

  const renderer = new THREE.WebGLRenderer({
    canvas,
    // The scene is drawn, and its edges smoothed, in a buffer of its own (see
    // "lens"); the canvas only receives the finished picture.
    antialias: false,
    depth: false,
    powerPreference: "high-performance",
  });
  // Phones get a lighter pipeline: lower pixel ratio, smaller shadow maps,
  // no ambient occlusion or depth of field.
  const small = matchMedia("(max-width: 760px)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, small ? 1.5 : 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Neutral leaves colours as they are until they are nearly white, so the
  // photograph on the screen is not washed out.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.0;
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  const bgDark = new THREE.Color("#0b0a09");
  const bgLight = new THREE.Color("#8f8a82");
  scene.background = bgDark.clone();
  scene.fog = new THREE.Fog(scene.background as THREE.Color, 6, 14);
  // The desk top and everything on it hang off `rig`, so the desk can rise.
  // `root` is where the helpers below add things: the room, then the rig.
  const rig = new THREE.Group();
  scene.add(rig);
  let root: THREE.Object3D = scene;

  const camera = new THREE.PerspectiveCamera(42, 1, 0.04, 40);

  // Metres. The desk is 120 × 80 cm; x runs along it, +z is toward the chair.
  const WALL_Z = -0.46;
  const TOP = 0.72; // desk surface, sitting
  const DW = 1.2;
  const DD = 0.8;
  const RISE = 0.38; // sitting to standing

  // Set when something has changed and a frame is owed (reduced motion only draws then).
  let dirty = true;

  // ── helpers ────────────────────────────────────────────────────────────
  const disposables: { dispose(): void }[] = [];
  const track = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d")!;
    draw(g, w, h);
    const t = track(new THREE.CanvasTexture(c));
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  }
  const std = (color: string, rough = 0.7, metal = 0) =>
    track(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
  function box(w: number, h: number, d: number, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, parent: THREE.Object3D = root) {
    const m = new THREE.Mesh(track(new THREE.BoxGeometry(w, h, d)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function rbox(w: number, h: number, d: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = root) {
    const m = new THREE.Mesh(track(new RoundedBoxGeometry(w, h, d, 4, r)), mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  function cyl(rt: number, rb: number, h: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = root, seg = 48, open = false) {
    const m = new THREE.Mesh(track(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open)), mat);
    m.position.set(x, y, z);
    m.rotation.y = Math.PI; // the seam in its light goes to the back
    parent.add(m);
    return m;
  }
  /** A rounded rectangle path, for extruded shapes. */
  function roundRect(p: THREE.Path, hw: number, hd: number, r: number) {
    p.moveTo(-hw + r, -hd);
    p.lineTo(hw - r, -hd);
    p.absarc(hw - r, -hd + r, r, -Math.PI / 2, 0, false);
    p.lineTo(hw, hd - r);
    p.absarc(hw - r, hd - r, r, 0, Math.PI / 2, false);
    p.lineTo(-hw + r, hd);
    p.absarc(-hw + r, hd - r, r, Math.PI / 2, Math.PI, false);
    p.lineTo(-hw, -hd + r);
    p.absarc(-hw + r, -hd + r, r, Math.PI, Math.PI * 1.5, false);
    return p;
  }
  /**
   * A slab lying flat: w × d seen from above with corner radius r, h tall,
   * its top and bottom edges softened. Desk top, mat, laptops, phone.
   */
  function slab(w: number, d: number, h: number, r: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = root, bevel = 0.0012) {
    const b = Math.min(bevel, h / 2.2);
    const hw = w / 2 - b;
    const hd = d / 2 - b;
    const shape = roundRect(new THREE.Shape(), hw, hd, Math.max(0.0005, Math.min(r - b, hw, hd)));
    const geo = track(
      new THREE.ExtrudeGeometry(shape, { depth: h - 2 * b, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 3, curveSegments: 14 }),
    );
    geo.userData.lm = "slab";
    geo.rotateX(-Math.PI / 2); // lie flat: the extrusion becomes +y
    geo.translate(0, b - h / 2, 0); // centre it on its height
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  /** An outline (which may have holes) laid flat and given a height, its edges softened. */
  function plate(shape: THREE.Shape, h: number, bevel: number, mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = root, flat = true) {
    const geo = track(new THREE.ExtrudeGeometry(shape, { depth: h - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 3, curveSegments: 14 }));
    geo.userData.lm = "slab";
    if (flat) {
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, bevel - h / 2, 0);
    } else geo.translate(0, 0, bevel - h);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  }
  /**
   * A flat sheet in the xy plane with vertices at the given xs and ys. `uv`
   * places its texture; `pu` and `pv` (one per x, one per y) say where each
   * column and row falls in its lightmap, so the middle of a big wall can
   * have most of the detail.
   */
  function sheet(xs: number[], ys: number[], pu: number[], pv: number[], uv: (x: number, y: number) => [number, number]) {
    const pos: number[] = [];
    const uvs: number[] = [];
    const par: number[] = [];
    const idx: number[] = [];
    ys.forEach((y, j) =>
      xs.forEach((x, i) => {
        pos.push(x, y, 0);
        uvs.push(...uv(x, y));
        par.push(pu[i], pv[j]);
        if (i && j) {
          const a = (j - 1) * xs.length + i - 1;
          const b = j * xs.length + i - 1;
          idx.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }),
    );
    const geo = track(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    geo.userData.lmParam = new Float32Array(par);
    return geo;
  }
  /** A turned shape: [radius, height] pairs from the bottom up. */
  function lathe(profile: [number, number][], mat: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = root, seg = 56) {
    const m = new THREE.Mesh(track(new THREE.LatheGeometry(profile.map(([r, h]) => new THREE.Vector2(r, h)), seg)), mat);
    m.position.set(x, y, z);
    m.rotation.y = Math.PI;
    parent.add(m);
    return m;
  }
  /** A cable or rod through the given points. */
  function tube(points: [number, number, number][], r: number, mat: THREE.Material, parent: THREE.Object3D = root, seg = 48) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])));
    const m = new THREE.Mesh(track(new THREE.TubeGeometry(curve, seg, r, 10)), mat);
    parent.add(m);
    return m;
  }

  const hots: Hot[] = [];
  const hitTargets: THREE.Object3D[] = [];
  const markHot = (o: THREE.Object3D, id: string) => {
    o.userData.hot = id;
    hitTargets.push(o);
  };
  /** An invisible, generous click target around small objects. */
  const hitMat = track(new THREE.MeshBasicMaterial({ visible: false }));
  const hitBox = (w: number, h: number, d: number, x: number, y: number, z: number, id: string, parent: THREE.Object3D = root) =>
    markHot(box(w, h, d, hitMat, x, y, z, parent), id);
  /** The same, for the things that switch rather than open. */
  const switchBox = (w: number, h: number, d: number, x: number, y: number, z: number, what: string, parent: THREE.Object3D = root) => {
    const m = box(w, h, d, hitMat, x, y, z, parent);
    m.userData.toggle = what;
    hitTargets.push(m);
  };
  const worldOf = (o: THREE.Object3D, x = 0, y = 0, z = 0) => o.localToWorld(new THREE.Vector3(x, y, z));

  // Soft reflections on metal, glass and glazed surfaces, from a generated
  // room (no image download).
  {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    scene.environment = track(pmrem.fromScene(room, 0.04).texture);
    scene.environmentIntensity = 0.1;
    room.dispose();
    pmrem.dispose();
  }

  // ── room ───────────────────────────────────────────────────────────────
  // Pale floor tiles with dark grout.
  const floorTex = tex(256, 256, (g, w, h) => {
    g.fillStyle = "#cbc8c1";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 500; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},${Math.random() * 0.03})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 10, 2 + Math.random() * 10);
    }
    g.strokeStyle = "#5b5650";
    g.lineWidth = 4;
    g.strokeRect(0, 0, w, h);
  });
  floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
  // Most of the lightmap goes to the part of the floor and wall near the desk.
  const NEAR = 2.6;
  const floor = new THREE.Mesh(
    sheet([-7, -NEAR, NEAR, 7], [-7, -3.6, -WALL_Z], [0, 0.03, 0.97, 1], [1, 0.06, 0], (x, y) => [x / 0.32, y / 0.32]),
    track(new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.42 })),
  );
  floor.material.userData.bake = "#c4c1ba";
  floor.rotation.x = -Math.PI / 2;
  floor.userData.lmSize = [820, 660];
  scene.add(floor);

  // A plain painted wall.
  const wallTex = tex(512, 512, (g, w, h) => {
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, w, h);
    // faint roller marks in the paint
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "255,255,255"},${Math.random() * 0.012})`;
      g.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 26, 1 + Math.random() * 3);
    }
  });
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  /** Fine relief for a surface, from layered noise: `cell` pixels across at the coarsest. */
  const relief = (cell: number, reps: [number, number], layers = 3) => {
    const t = tex(512, 512, (g, w, h) => {
      const px = g.createImageData(w, h);
      const sum = new Float32Array(w * h);
      for (let l = 0, amp = 1; l < layers; l++, amp *= 0.55) {
        const n = Math.round((w / cell) * 2 ** l);
        const grid = Float32Array.from({ length: n * n }, () => Math.random());
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) {
            const fx = (x / w) * n;
            const fy = (y / h) * n;
            const ix = Math.floor(fx);
            const iy = Math.floor(fy);
            const sx = (fx - ix) ** 2 * (3 - 2 * (fx - ix));
            const sy = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
            const v = (a: number, b: number) => grid[(b % n) * n + (a % n)];
            sum[y * w + x] += amp * ((v(ix, iy) * (1 - sx) + v(ix + 1, iy) * sx) * (1 - sy) + (v(ix, iy + 1) * (1 - sx) + v(ix + 1, iy + 1) * sx) * sy);
          }
      }
      let top = 0;
      for (const v of sum) top = Math.max(top, v);
      sum.forEach((v, i) => {
        px.data[4 * i] = px.data[4 * i + 1] = px.data[4 * i + 2] = (v / top) * 255;
        px.data[4 * i + 3] = 255;
      });
      g.putImageData(px, 0, 0);
    });
    t.colorSpace = THREE.NoColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...reps);
    return t;
  };
  // The lamps and the monitor ride on the desk, so when it rises their light
  // on the wall goes up with it: everything above `UNDER` slides in the
  // lightmap, and the stretch is taken up below the desk, where it is dark.
  const WALL_H = 4.2;
  const UNDER = 0.55;
  const wall = new THREE.Mesh(
    sheet([-7, -NEAR, NEAR, 7], [0, UNDER, WALL_H], [0, 0.03, 0.97, 1], [1, 1 - UNDER / WALL_H, 0], (x, y) => [(x / 14) * 10, (y / WALL_H) * 3]),
    track(new THREE.MeshStandardMaterial({ color: "#cdc8c1", roughness: 0.78, map: wallTex, bumpMap: relief(10, [4, 4.6]), bumpScale: 0.3 })),
  );
  wall.position.set(0, 0, WALL_Z);
  wall.userData.lmSize = [1560, 1250];
  wall.userData.lmRise = WALL_H;
  wall.userData.lmSkirt = 0.112; // just above the skirting board, behind which no light falls
  scene.add(wall);
  rbox(14, 0.1, 0.016, 0.004, std("#eeece7", 0.6), 0, 0.05, WALL_Z + 0.008).userData.lmDensity = 60;

  // Street light through the gap beside the curtain: two soft upright bars on
  // the wall over the desk lamp, a narrow warm one and a broader cool one.
  const bars = new THREE.Mesh(
    track(new THREE.PlaneGeometry(0.3, 1.5)),
    track(
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        map: tex(96, 128, (g, w, h) => {
          const px = g.createImageData(w, h);
          for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
              const u = (x / w) * 0.3;
              const up = 1 - y / h;
              const tall = THREE.MathUtils.smoothstep(up, 0.02, 0.32) * (1 - 0.55 * THREE.MathUtils.smoothstep(up, 0.5, 1));
              const edge = Math.min(1, Math.min(x, w - 1 - x) / 8);
              const warm = Math.exp(-(((u - 0.075) / 0.017) ** 2)) * tall * edge;
              const cool = Math.exp(-(((u - 0.165) / 0.045) ** 2)) * tall * edge;
              px.data.set([warm * 62 + cool * 58, warm * 40 + cool * 58, warm * 26 + cool * 66, 255], 4 * (y * w + x));
            }
          g.putImageData(px, 0, 0);
        }),
      }),
    ),
  );
  bars.position.set(0.48, 1.86, WALL_Z + 0.002);
  scene.add(bars);

  // Outlet under the desk, with the plug in it. The power lead hangs to it
  // and pays out as the desk rises.
  rbox(0.07, 0.115, 0.008, 0.003, std("#f3f1ec", 0.5), 0.07, 0.4, WALL_Z + 0.005);
  rbox(0.036, 0.04, 0.03, 0.006, std("#f6f4ef", 0.45), 0.07, 0.385, WALL_Z + 0.024);
  const lead = new THREE.Mesh(new THREE.BufferGeometry(), std("#eeece6", 0.55));
  scene.add(lead);
  track({ dispose: () => lead.geometry.dispose() });
  function hangLead(y: number) {
    lead.geometry.dispose();
    lead.geometry = new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.03, TOP - 0.035 + y, -0.3),
        new THREE.Vector3(-0.07, 0.42 + y * 0.45, -0.34),
        new THREE.Vector3(-0.04, 0.18 + y * 0.1, -0.38),
        new THREE.Vector3(0.05, 0.25, WALL_Z + 0.05),
        new THREE.Vector3(0.07, 0.385, WALL_Z + 0.04),
      ]),
      48,
      0.0035,
      8,
    );
    // Same shape of tube every time, so the same place in the lightmap.
    if (lead.userData.lmUv) lead.geometry.setAttribute("uv1", lead.userData.lmUv);
  }
  hangLead(0);

  // The curtain on the right: heavy blue-grey fabric from ceiling to floor,
  // coming in behind the end of the desk. It sways a little.
  const CURTAIN_X = 1.39;
  const CURTAIN_H = 3.2;
  // Gathered cloth: no two pleats the same width or depth.
  // Heavy linen: a few broad, soft folds, no two alike, that lean and open
  // out toward the floor.
  const fold = (x: number, y: number) => {
    const low = 1 - y / CURTAIN_H;
    const u = x + 0.05 * low * Math.sin(x * 4 + 1);
    return (
      Math.sin(u * 23 + 1.6 * Math.sin(u * 5.1 + 0.4) + low * 0.7) * (0.024 + 0.01 * Math.sin(u * 7.3 + 2)) * (0.75 + 0.35 * low) +
      Math.sin(u * 9 + 1 - low) * 0.013 +
      Math.sin(u * 57 + 2 * Math.sin(u * 13) + y * 2.2) * 0.0035
    );
  };
  const air = { uSway: { value: 0 }, uGust: { value: 0 } };
  {
    const cols = Array.from({ length: 281 }, (_, i) => -0.85 + (i / 280) * 1.7);
    const rows = [0, UNDER, 0.85, 1.15, 1.45, 1.8, 2.2, 2.7, CURTAIN_H];
    const geo = sheet(
      cols,
      rows,
      cols.map((_, i) => i / 280),
      rows.map((y) => 1 - y / CURTAIN_H),
      (x, y) => [(x / 1.7 + 0.5) * 9.5, (y / CURTAIN_H) * 18],
    );
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.max(-0.053, fold(p.getX(i), p.getY(i))));
    geo.computeVertexNormals();
    // The weave: thick and thin threads both ways, with slubs in them.
    const weave = tex(512, 512, (g, w, h) => {
      g.fillStyle = "#8d8d8d";
      g.fillRect(0, 0, w, h);
      for (const across of [true, false]) {
        for (let y = 0; y < h; y += 3) {
          let x = -Math.random() * 60;
          while (x < w) {
            const len = 14 + Math.random() * 70;
            const l = Math.random();
            g.fillStyle = l > 0.5 ? `rgba(255,255,255,${(l - 0.5) * 0.3})` : `rgba(0,0,0,${(0.5 - l) * 0.34})`;
            const t = Math.random() < 0.07 ? 3.4 : 1.9;
            if (across) g.fillRect(x, y, len, t);
            else g.fillRect(y, x, t, len);
            x += len;
          }
        }
      }
    });
    weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
    const cloth = track(new THREE.MeshStandardMaterial({ color: "#cdd2dc", map: weave, roughness: 0.93, side: THREE.DoubleSide, bumpMap: weave, bumpScale: 0.1 }));
    cloth.userData.bake = "#5f6672";
    cloth.userData.sway = air;
    const m = new THREE.Mesh(geo, cloth);
    m.position.set(CURTAIN_X, 0, WALL_Z + 0.058);
    m.userData.lmSize = [560, 700];
    m.userData.lmRise = CURTAIN_H;
    m.userData.bakeRole = "curtain";
    scene.add(m);
  }

  // ── desk ───────────────────────────────────────────────────────────────
  // IKEA sit/stand desk: a white top with rounded corners on two round
  // columns. The feet and outer columns stay on the floor; the top, the
  // inner columns and everything on the desk ride on the rig.
  const white = std("#f2f0eb", 0.5);
  const LEG_X = 0.485;
  const TOP_T = 0.016;
  // Each leg is three tubes, the widest on top. The bottom one stands on the
  // foot, the top one hangs from the desk, and the middle one travels at half
  // speed between them.
  const legMid = new THREE.Group();
  scene.add(legMid);
  // At sitting height the two lower tubes are mostly inside the top one, so
  // they cannot be given their own baked light. They borrow it from a stand-in
  // the full height of the leg, which is never drawn.
  const PROBE_H = 1.1;
  for (const sx of [-1, 1]) {
    slab(0.09, 0.64, 0.02, 0.045, white, sx * LEG_X, 0.01, 0);
    const probe = cyl(0.0362, 0.0362, PROBE_H, white, sx * LEG_X, PROBE_H / 2, 0, scene, 24, true);
    probe.visible = false;
    probe.userData.lmDensity = 420;
    cyl(0.0275, 0.0275, 0.58, white, sx * LEG_X, 0.31, 0).userData.lmFrom = probe;
    cyl(0.031, 0.031, 0.56, white, sx * LEG_X, 0.424, 0, legMid).userData.lmFrom = probe;
  }
  root = rig;
  // Under the desktop, where no view reaches. They are there for the light to
  // bounce off when it is baked, but not drawn: a sliver of one could show
  // through as a hairline.
  const unseen: THREE.Mesh[] = [];
  slab(DW, DD, TOP_T, 0.06, white, 0, TOP - TOP_T / 2, 0, rig, 0.004).userData.lmDensity = 1000;
  for (const sx of [-1, 1]) {
    cyl(0.035, 0.035, 0.56, white, sx * LEG_X, TOP - TOP_T - 0.28, 0).userData.lmDensity = 420;
    const bracket = rbox(0.1, 0.028, 0.6, 0.008, white, sx * LEG_X, TOP - TOP_T - 0.014, 0);
    bracket.userData.lmDensity = 300;
    unseen.push(bracket);
  }
  rbox(2 * LEG_X, 0.028, 0.06, 0.008, white, 0, TOP - TOP_T - 0.014, -0.03).userData.lmDensity = 300;
  // A black lead looped under the top.
  tube(
    [
      [-0.06, TOP - 0.04, -0.2],
      [-0.05, 0.5, -0.24],
      [0.0, 0.43, -0.27],
      [0.05, 0.5, -0.27],
      [0.07, TOP - 0.04, -0.24],
    ],
    0.0028,
    std("#141516", 0.6),
  );

  // The height controller under the front-right edge: a small white pad with
  // an up and a down button. A click on it raises or lowers the desk.
  {
    const ctrl = new THREE.Group();
    ctrl.position.set(0.47, TOP - TOP_T - 0.0075, DD / 2 - 0.03);
    rig.add(ctrl);
    rbox(0.08, 0.015, 0.04, 0.004, std("#eceae5", 0.45), 0, 0, 0, ctrl);
    const arrow = track(new THREE.ConeGeometry(0.0055, 0.008, 3));
    const btn = std("#9aa0a6", 0.5);
    for (const [bx, flip] of [[-0.014, 0], [0.014, Math.PI]] as const) {
      const m = new THREE.Mesh(arrow, btn);
      m.scale.z = 0.25;
      m.rotation.z = flip;
      m.position.set(bx, 0, 0.0203);
      ctrl.add(m);
    }
    switchBox(0.16, 0.06, 0.1, 0, 0, 0.01, "desk", ctrl);
  }

  // Desk mat: dark green leather, 80 × 40 cm.
  const MAT_T = 0.003;
  const MAT_Z = 0.158;
  {
    const grain = relief(6, [40, 40], 2);
    // Dyed leather, a little uneven, with a line of stitches round the edge.
    const hide = tex(2048, 1024, (g, w, h) => {
      g.fillStyle = "#1b1f1e";
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 260; i++) {
        const x = Math.random() * w;
        const y = Math.random() * h;
        const r = 40 + Math.random() * 190;
        const blot = g.createRadialGradient(x, y, 0, x, y, r);
        const c = Math.random() < 0.5 ? "0,0,0" : "120,130,120";
        blot.addColorStop(0, `rgba(${c},${Math.random() * 0.05})`);
        blot.addColorStop(1, `rgba(${c},0)`);
        g.fillStyle = blot;
        g.fillRect(x - r, y - r, 2 * r, 2 * r);
      }
      const px = w / 0.8;
      g.lineCap = "round";
      g.strokeStyle = "rgba(0,0,0,0.5)";
      g.lineWidth = 0.0013 * px;
      const line = () => {
        g.beginPath();
        g.roundRect(0.0048 * px, 0.0048 * px, w - 0.0096 * px, h - 0.0096 * px, 0.021 * px);
        g.stroke();
      };
      line();
      g.strokeStyle = "#5d6a5f";
      g.lineWidth = 0.0007 * px;
      g.setLineDash([0.0024 * px, 0.0019 * px]);
      line();
    });
    hide.repeat.set(1 / 0.8, 1 / 0.4);
    hide.offset.set(0.5, 0.5);
    const leather = track(new THREE.MeshStandardMaterial({ map: hide, roughness: 0.56, bumpMap: grain, bumpScale: 0.42 }));
    leather.userData.bake = "#1a211d";
    slab(0.8, 0.4, MAT_T, 0.025, leather, 0, TOP + MAT_T / 2, MAT_Z, rig, 0.0008).userData.lmDensity = 1000;
  }
  const ON_MAT = TOP + MAT_T;

  // ── monitor → the computer ─────────────────────────────────────────────
  // BenQ MA320U: a 31.5-inch 16:9 panel with thin black bezels on a round
  // silver column and a flat silver base.
  const SW = 0.6973;
  const SH = (SW * DESK_H) / DESK_W;
  const mon = new THREE.Group();
  mon.position.set(0, TOP, -0.25);
  rig.add(mon);
  const silver = std("#d4d6d9", 0.4, 0.5);
  const charcoal = std("#343537", 0.42, 0.25);
  const PANEL_Y = 0.155; // bottom edge of the panel above the desk
  const BEZEL = 0.0086;
  const CHIN = 0.0235;
  const PW = SW + 2 * BEZEL; // 714.5 mm
  const PH = SH + BEZEL + CHIN; // 424 mm
  const PANEL_Z = 0.012; // the panel's front face, from the middle of the base
  const SCY = PANEL_Y + CHIN + SH / 2;
  const COL_Z = -0.06;
  // The base: a flat silver plate, 290 × 220 mm, with a grey pad at the front.
  slab(0.29, 0.22, 0.007, 0.01, silver, 0, 0.0035, 0, mon, 0.0015);
  slab(0.275, 0.06, 0.0006, 0.006, std("#8c8e91", 0.7), 0, 0.0072, 0.074, mon, 0.0002);
  // The column, with its cable ring, and the short neck to the back of the panel.
  const COL_H = PANEL_Y + PH * 0.5;
  cyl(0.024, 0.024, COL_H, silver, 0, COL_H / 2 + 0.007, COL_Z, mon);
  // Its cable ring has slid to the foot of the column, as on the desk.
  lathe([[0.0243, 0], [0.0268, 0.0006], [0.0272, 0.002], [0.0272, 0.0125], [0.0266, 0.014], [0.0243, 0.0146]], std("#232426", 0.5, 0.2), 0, 0.0232, COL_Z, mon);
  rbox(0.07, 0.07, 0.05, 0.012, silver, 0, PANEL_Y + PH * 0.42, COL_Z + 0.03, mon);
  // The back shell is silver and bulges at the middle; the edge band is charcoal.
  {
    const back = new THREE.Mesh(track(new THREE.SphereGeometry(1, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2)), silver);
    back.scale.set(PW * 0.47, 0.034, PH * 0.47);
    back.rotation.x = -Math.PI / 2;
    back.position.set(0, PANEL_Y + PH / 2, PANEL_Z - 0.019);
    back.userData.lmDensity = 300;
    mon.add(back);
  }
  const monBody = rbox(PW - 0.001, PH - 0.001, 0.0175, 0.004, charcoal, 0, PANEL_Y + PH / 2, PANEL_Z - 0.0105, mon);
  monBody.userData.lmDensity = 500;
  // The front is a frame standing a hair proud of the panel, so the screen
  // sits in it. The black strip round the picture is part of the panel.
  {
    const frame = roundRect(new THREE.Shape(), PW / 2 - 0.0006, PH / 2 - 0.0006, 0.0042);
    const hole = roundRect(new THREE.Path(), PW / 2 - 0.0016, (PH - CHIN - 0.001) / 2, 0.0024);
    const up = (CHIN - 0.0034) / 2; // the chin is deeper than the other three sides
    hole.curves.forEach((c) => {
      const l = c as THREE.LineCurve & THREE.EllipseCurve;
      if (l.v1) {
        l.v1.y += up;
        l.v2.y += up;
      } else l.aY += up;
    });
    frame.holes.push(hole);
    plate(frame, 0.0034, 0.0006, charcoal, 0, PANEL_Y + PH / 2, PANEL_Z + 0.0012, mon, false).userData.lmDensity = 700;
    box(PW - 0.003, SH + BEZEL + 0.005, 0.0006, std("#060607", 0.22), 0, SCY + (BEZEL - 0.004) / 2, PANEL_Z - 0.0006, mon).userData.lmDensity = 250;
    // Along the bottom runs a separate lip, tilted back; it catches the lamps.
    const lip = rbox(PW - 0.0004, 0.0075, 0.0095, 0.0016, std("#5d5d61", 0.36, 0.35), 0, PANEL_Y + 0.0032, PANEL_Z - 0.0022, mon);
    lip.rotation.x = 0.3;
    lip.userData.lmDensity = 700;
    // The maker's name, black on charcoal: seen only when the light is right.
    const name = new THREE.Mesh(
      track(new THREE.PlaneGeometry(0.03, 0.0075)),
      track(
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          map: tex(256, 64, (g, w, h) => {
            g.fillStyle = "rgba(120,122,126,0.5)";
            g.font = `700 50px ${DISPLAY}`;
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText("BenQ", w / 2, h / 2 + 3);
          }),
        }),
      ),
    );
    name.position.set(0, PANEL_Y + 0.0145, PANEL_Z + 0.0014);
    mon.add(name);
  }
  // Under the chin: the joystick, the power button (lit) and a dongle.
  rbox(0.009, 0.005, 0.009, 0.002, std("#141517", 0.5), 0, PANEL_Y - 0.0025, PANEL_Z - 0.008, mon);
  cyl(0.004, 0.004, 0.003, track(new THREE.MeshBasicMaterial({ color: "#eef4ff", toneMapped: false })), 0.035, PANEL_Y - 0.0015, PANEL_Z - 0.008, mon, 16);
  rbox(0.014, 0.012, 0.006, 0.002, std("#101113", 0.5), 0.08, PANEL_Y - 0.006, PANEL_Z - 0.008, mon);

  // The screen is a canvas, drawn at twice the desktop's logical size so it
  // stays sharp when the camera is close.
  const SCR = 2;
  const scr = document.createElement("canvas");
  scr.width = DESK_W * SCR;
  scr.height = DESK_H * SCR;
  const sg = scr.getContext("2d")!;
  const scrTex = track(new THREE.CanvasTexture(scr));
  scrTex.colorSpace = THREE.SRGBColorSpace;
  scrTex.anisotropy = maxAniso;
  // The wallpaper is a photograph, and it moves (living.ts). The canvas above
  // is a clear layer over it that holds the lock screen or the desktop.
  const paper = document.createElement("canvas");
  const paperTex = track(new THREE.CanvasTexture(paper));
  paperTex.colorSpace = THREE.SRGBColorSpace;
  paperTex.anisotropy = maxAniso;
  paperTex.minFilter = THREE.LinearMipmapLinearFilter; // the blurred copies are what rough surfaces reflect
  const depthTex = track(new THREE.Texture());
  const photoIn = Promise.all([
    new Promise<void>((done) => {
      paintWallpaper(paper, SCR, () => {
        paperTex.needsUpdate = true;
        phoneKey = "";
        dirty = true;
        done();
      });
    }),
    new Promise<void>((done) => {
      const img = new Image();
      img.onload = () => {
        depthTex.image = img;
        depthTex.needsUpdate = true;
        done();
      };
      // Without the map the photo simply keeps still.
      img.onerror = () => done();
      img.src = "/wallpaper-depth.webp";
    }),
  ]);
  const screenMat = track(livingPhoto(paperTex, depthTex, scrTex));
  const screen = new THREE.Mesh(track(new THREE.PlaneGeometry(SW, SH)), screenMat);
  screen.position.set(0, SCY, PANEL_Z - 0.0002);
  mon.add(screen);
  screen.userData.emit = "M";
  markHot(monBody, "console");
  markHot(screen, "console");
  {
    // The screen is glass: a faint sheen across one corner.
    const sheen = new THREE.Mesh(
      track(new THREE.PlaneGeometry(SW, SH)),
      track(
        new THREE.MeshBasicMaterial({
          map: tex(256, 256, (g, w, h) => {
            const gr = g.createLinearGradient(0, 0, w * 0.8, h);
            gr.addColorStop(0, "rgba(255,255,255,0.07)");
            gr.addColorStop(0.3, "rgba(255,255,255,0.015)");
            gr.addColorStop(0.45, "rgba(255,255,255,0)");
            g.fillStyle = gr;
            g.fillRect(0, 0, w, h);
          }),
          transparent: true,
          depthWrite: false,
          toneMapped: false,
        }),
      ),
    );
    sheen.position.set(0, SCY, PANEL_Z + 0.0001);
    mon.add(sheen);
  }

  const initials = site.name
    .split(" ")
    .map((s) => s[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const fmtDate = new Intl.DateTimeFormat("en-CA", { weekday: "short", month: "short", day: "numeric" });
  const clockText = (now: Date) => `${now.getHours() % 12 || 12}:${String(now.getMinutes()).padStart(2, "0")}`;
  /** Start a screen drawing: logical desktop pixels, nothing over the photo. */
  function beginScreen() {
    sg.setTransform(SCR, 0, 0, SCR, 0, 0);
    sg.clearRect(0, 0, DESK_W, DESK_H);
    sg.textBaseline = "alphabetic";
  }
  function drawLock(now: Date, dots: number) {
    const W = DESK_W;
    const H = DESK_H;
    beginScreen();
    sg.textAlign = "center";
    sg.shadowColor = "rgba(0,20,40,0.25)";
    sg.shadowBlur = 12;
    sg.fillStyle = "rgba(255,255,255,0.95)";
    sg.font = `600 22px ${DISPLAY}`;
    sg.fillText(fmtDate.format(now).replace(",", ""), W / 2, 70);
    sg.fillStyle = "rgba(206,240,250,0.94)";
    sg.font = `700 96px ${DISPLAY}`;
    sg.fillText(clockText(now), W / 2, 156);
    sg.shadowBlur = 0;
    // status items, top right
    sg.textAlign = "right";
    sg.fillStyle = "rgba(255,255,255,0.9)";
    sg.font = `500 10.5px ${DISPLAY}`;
    sg.fillText("100%  ▮   ◉", W - 14, 16);
    sg.textAlign = "center";
    // avatar, name, password field
    sg.fillStyle = "rgba(96,108,128,0.9)";
    sg.beginPath();
    sg.arc(W / 2, H - 104, 18, 0, Math.PI * 2);
    sg.fill();
    sg.fillStyle = "#fff";
    sg.font = `700 14px ${DISPLAY}`;
    sg.fillText(initials, W / 2, H - 99);
    sg.font = `500 11.5px ${DISPLAY}`;
    sg.fillText(site.name, W / 2, H - 72);
    sg.fillStyle = "rgba(255,255,255,0.26)";
    sg.beginPath();
    sg.roundRect(W / 2 - 76, H - 62, 152, 22, 11);
    sg.fill();
    if (dots > 0) {
      sg.fillStyle = "rgba(255,255,255,0.95)";
      for (let i = 0; i < dots; i++) {
        sg.beginPath();
        sg.arc(W / 2 - 56 + i * 16, H - 51, 3.6, 0, Math.PI * 2);
        sg.fill();
      }
    } else {
      sg.textAlign = "left";
      sg.fillStyle = "rgba(255,255,255,0.72)";
      sg.font = `500 10.5px ${DISPLAY}`;
      sg.fillText("Enter Password", W / 2 - 64, H - 47.5);
    }
    sg.textAlign = "left";
  }

  // The unlocked desktop as the camera sees it from across the room. Up
  // close, DeskOS.astro lays the real, clickable one over the screen at the
  // same coordinates, and the canvas keeps only the wallpaper.
  const fmtBar = new Intl.DateTimeFormat("en-CA", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function glyph(kind: string, x: number, y: number, w: number, h: number) {
    const g = sg;
    g.save();
    g.translate(x, y);
    g.scale(w / 44, h / 52);
    g.shadowColor = "rgba(0,0,0,0.4)";
    g.shadowBlur = 5;
    g.shadowOffsetY = 2;
    if (kind === "dir" || kind === "album") {
      g.fillStyle = "#5aa9f0";
      g.beginPath();
      g.roundRect(3, 11, 38, 33, 3);
      g.fill();
      g.shadowColor = "transparent";
      g.fillStyle = "#7fc1ff";
      g.beginPath();
      g.roundRect(3, 21, 38, 23, 3);
      g.fill();
      if (kind === "album") {
        g.fillStyle = "rgba(255,255,255,0.92)";
        g.beginPath();
        g.moveTo(10, 39);
        g.lineTo(18, 29);
        g.lineTo(23, 35);
        g.lineTo(27, 31);
        g.lineTo(34, 39);
        g.closePath();
        g.fill();
        g.beginPath();
        g.arc(30, 27, 2.6, 0, Math.PI * 2);
        g.fill();
      }
    } else if (kind === "term") {
      g.fillStyle = "#15181c";
      g.beginPath();
      g.roundRect(3, 8, 38, 36, 7);
      g.fill();
      g.shadowColor = "transparent";
      g.strokeStyle = OK;
      g.lineWidth = 2.6;
      g.lineCap = "round";
      g.lineJoin = "round";
      g.beginPath();
      g.moveTo(11, 20);
      g.lineTo(17, 26);
      g.lineTo(11, 32);
      g.moveTo(21, 33);
      g.lineTo(32, 33);
      g.stroke();
    } else if (kind === "link") {
      g.fillStyle = "#f4f4f1";
      g.beginPath();
      g.arc(22, 26, 18, 0, Math.PI * 2);
      g.fill();
      g.shadowColor = "transparent";
      g.strokeStyle = "#3f6fd0";
      g.lineWidth = 2;
      g.beginPath();
      g.arc(22, 26, 17, 0, Math.PI * 2);
      g.moveTo(5, 26);
      g.lineTo(39, 26);
      g.moveTo(29, 26);
      g.ellipse(22, 26, 7, 17, 0, 0, Math.PI * 2);
      g.stroke();
    } else if (kind === "card") {
      g.fillStyle = "#f4f4f1";
      g.beginPath();
      g.roundRect(4, 11, 36, 30, 4);
      g.fill();
      g.shadowColor = "transparent";
      g.fillStyle = "#8c97a3";
      g.beginPath();
      g.arc(15, 23, 5, 0, Math.PI * 2);
      g.fill();
      g.fillRect(8, 31, 14, 6);
      g.fillRect(26, 20, 10, 2);
      g.fillRect(26, 26, 10, 2);
    } else {
      g.fillStyle = "#f4f4f1";
      g.beginPath();
      g.moveTo(7, 3);
      g.lineTo(27, 3);
      g.lineTo(37, 13);
      g.lineTo(37, 49);
      g.lineTo(7, 49);
      g.closePath();
      g.fill();
      g.shadowColor = "transparent";
      g.fillStyle = "#cfd3d8";
      g.beginPath();
      g.moveTo(27, 3);
      g.lineTo(27, 13);
      g.lineTo(37, 13);
      g.closePath();
      g.fill();
      g.fillStyle = kind === "code" ? "#3f6fd0" : kind === "chart" ? "#2fae6d" : "#9aa3ad";
      if (kind === "chart") for (const [bx, bh] of [[13, 10], [19, 16], [25, 7], [31, 19]]) g.fillRect(bx, 40 - bh, 3.2, bh);
      else for (const ly of [22, 28, 34, 40]) g.fillRect(13, ly - 1, ly === 40 ? 11 : 18, 2);
    }
    g.restore();
  }
  function drawDesktop(now: Date) {
    const W = DESK_W;
    const H = DESK_H;
    beginScreen();
    // menu bar
    sg.fillStyle = "rgba(18,18,22,0.42)";
    sg.fillRect(0, 0, W, 26);
    sg.textBaseline = "middle";
    sg.textAlign = "left";
    sg.fillStyle = OK;
    sg.font = `700 11px ${DISPLAY}`;
    sg.fillText("◆", 14, 14);
    sg.fillStyle = "rgba(255,255,255,0.95)";
    sg.font = `700 12.5px ${DISPLAY}`;
    sg.fillText("Finder", 40, 14);
    sg.font = `500 12.5px ${DISPLAY}`;
    let mx = 96;
    for (const item of ["File", "Edit", "View", "Go", "Window"]) {
      sg.fillText(item, mx, 14);
      mx += sg.measureText(item).width + 16;
    }
    sg.textAlign = "right";
    sg.fillText(fmtBar.format(now).replace(/,/g, ""), W - 14, 14);
    // files: a column down the right edge, wrapping leftward (as in DeskOS)
    sg.textAlign = "center";
    sg.font = `600 13px ${TEXT}`;
    const perColumn = Math.max(1, Math.floor((H - 38 - 70 + 6) / 82));
    [...deskFiles.map((f) => ({ name: f.name as string, kind: f.kind as string })), { name: "blog ↗", kind: "link" }].forEach((f, i) => {
      const cx = W - 58 - Math.floor(i / perColumn) * 96;
      const y = 44 + (i % perColumn) * 82;
      glyph(f.kind, cx - 19, y, 38, 45);
      // White on a pale sky needs a dark edge all the way round.
      sg.save();
      sg.shadowColor = "rgba(0,12,24,0.85)";
      sg.shadowBlur = 7;
      sg.fillStyle = "#fff";
      for (let k = 0; k < 3; k++) sg.fillText(f.name, cx, y + 57);
      sg.restore();
    });
    // dock
    const dw = dockFiles.length * 42 + 14;
    sg.fillStyle = "rgba(40,40,46,0.5)";
    sg.strokeStyle = "rgba(255,255,255,0.16)";
    sg.lineWidth = 1;
    sg.beginPath();
    sg.roundRect(W / 2 - dw / 2, H - 62, dw, 54, 16);
    sg.fill();
    sg.stroke();
    dockFiles.forEach((id, i) => {
      const f = deskFiles.find((x) => x.id === id)!;
      glyph(f.kind, W / 2 - dw / 2 + 10 + i * 42, H - 56, 36, 42);
    });
    sg.textAlign = "left";
    sg.textBaseline = "alphabetic";
  }

  // The monitor starts locked. The first visit to it types a password and
  // unlocks it; after that it stays a desktop.
  let phoneKey = "";
  let unlocked = false;
  let unlockAt = -1;
  let typed = 0;
  /** True while the HTML desktop is laid over the screen. */
  let osOn = false;
  let screenKey = "";
  // How much of what is drawn on the screen shows, and where that is heading.
  let uiShow = 1;
  let uiWant = 1;
  function drawScreen() {
    const now = new Date();
    const stamp = `${now.getHours()}:${now.getMinutes()}`;
    const key = !unlocked ? `l${stamp}:${typed}` : osOn ? "w" : `d${stamp}`;
    if (key === screenKey) return;
    // Going from locked to unlocked, the lock screen fades off the photo
    // before anything else is drawn on it.
    const kind = key[0];
    if (!reduced && screenKey && kind !== screenKey[0] && kind !== "w" && uiShow > 0.02) {
      uiWant = 0;
      return;
    }
    uiWant = 1;
    screenKey = key;
    if (!unlocked) drawLock(now, typed);
    else if (osOn) beginScreen();
    else drawDesktop(now);
    scrTex.needsUpdate = true;
  }
  drawScreen();

  // The laptop docked on the monitor's base, lid shut, and the two display
  // leads running from it to the other laptop.
  /** The mark on the lid, set in polished metal. */
  function lidMark(size: number, mat: THREE.Material, parent: THREE.Object3D, y: number) {
    const body: [number, number, number, number, number, number][] = [
      [11.204, 6.896, 9.737, 5.818, 8.192, 5.856],
      [6.152, 5.883, 4.282, 7.039, 3.231, 8.87],
      [1.114, 12.545, 2.685, 17.973, 4.75, 20.96],
      [5.763, 22.414, 6.958, 24.05, 8.542, 23.999],
      [10.062, 23.934, 10.632, 23.012, 12.477, 23.012],
      [14.308, 23.012, 14.827, 23.999, 16.437, 23.96],
      [18.074, 23.934, 19.113, 22.48, 20.113, 21.012],
      [21.269, 19.324, 21.749, 17.687, 21.775, 17.597],
      [21.736, 17.584, 18.593, 16.376, 18.555, 12.74],
      [18.529, 9.7, 21.035, 8.246, 21.152, 8.181],
      [19.723, 6.091, 17.529, 5.857, 16.762, 5.805],
      [14.762, 5.649, 13.087, 6.896, 12.152, 6.896],
    ];
    const leaf: typeof body = [
      [16.373, 2.818, 16.93, 1.403, 16.775, 0],
      [15.568, 0.052, 14.113, 0.805, 13.243, 1.818],
      [12.463, 2.714, 11.789, 4.156, 11.97, 5.532],
      [13.308, 5.636, 14.685, 4.844, 15.53, 3.83],
    ];
    const k = size / 24;
    const X = (v: number) => (v - 12) * k;
    const Y = (v: number) => (v - 12) * k; // its top toward the lid's front edge, as on the real one
    for (const [start, path] of [[[12.152, 6.896], body], [[15.53, 3.83], leaf]] as [number[], typeof body][]) {
      const sh = new THREE.Shape();
      sh.moveTo(X(start[0]), Y(start[1]));
      for (const c of path) sh.bezierCurveTo(X(c[0]), Y(c[1]), X(c[2]), Y(c[3]), X(c[4]), Y(c[5]));
      const geo = track(new THREE.ShapeGeometry(sh, 10));
      const at = geo.attributes.position;
      geo.userData.lmParam = Float32Array.from({ length: at.count * 2 }, (_, i) => (i % 2 ? at.getY(i >> 1) : at.getX(i >> 1)) / size + 0.5);
      // The outline was drawn with y pointing down: turn the faces up.
      const m = new THREE.Mesh(geo, mat);
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      parent.add(m);
    }
  }
  /** Bead-blasted aluminium: a very fine, even grain. */
  const blasted = relief(5, [30, 30], 2);
  const alloy = (color: string, rough: number) => {
    const m = std(color, rough, 0.78);
    m.bumpMap = blasted;
    m.bumpScale = 0.12;
    m.userData.shine = [0.4, 1]; // or the lamp over it burns a white hole in the lid
    return m;
  };
  /**
   * A closed MacBook: a base with a soft underside standing on four feet, a
   * hairline of shadow, and a thin lid; the finger notch in front, the hinge
   * behind and the sockets in its sides.
   */
  function macbook(w: number, d: number, h: number, r: number, metal: THREE.Material, mark: THREE.Material, parent: THREE.Object3D) {
    const black = std("#08080a", 0.5);
    const FOOT = 0.0011;
    const lidH = 0.0036;
    const baseH = h - lidH - 0.0004 - FOOT;
    const base = slab(w, d, baseH, r, metal, 0, FOOT + baseH / 2, 0, parent, Math.min(0.0032, baseH * 0.42));
    slab(w - 0.0022, d - 0.0022, 0.0008, r - 0.001, black, 0, FOOT + baseH + 0.0002, 0, parent, 0.0002);
    const lid = slab(w, d, lidH, r, metal, 0, h - lidH / 2, 0, parent, 0.00085);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(0.0065, 0.006, FOOT * 2, black, sx * (w / 2 - 0.028), FOOT, sz * (d / 2 - 0.026), parent, 20);
    rbox(0.062, 0.0017, 0.0026, 0.0008, black, 0, FOOT + baseH - 0.0006, d / 2 - 0.001, parent);
    rbox(w * 0.76, 0.0024, 0.002, 0.0008, black, 0, FOOT + baseH, -d / 2 + 0.0009, parent);
    for (const [sx, z, len] of [[-1, -0.052, 0.013], [-1, -0.03, 0.0085], [-1, -0.013, 0.0085], [1, -0.05, 0.014], [1, -0.024, 0.0085]]) {
      rbox(0.0012, 0.0026, len, 0.0006, black, sx * (w / 2 - 0.00035), FOOT + baseH * 0.52, z - d * 0.12, parent);
    }
    lidMark(0.045, mark, parent, h + 0.00006);
    return [base, lid];
  }
  // The space-black 14-inch Pro docked on the monitor's base, lid shut.
  const DOCK = { x: 0, y: TOP + 0.0072, z: -0.171 };
  {
    const pro = new THREE.Group();
    pro.position.set(DOCK.x, DOCK.y, DOCK.z);
    rig.add(pro);
    const mark = std("#a2a3a8", 0.16, 0.6);
    macbook(0.3126, 0.2212, 0.0155, 0.0135, alloy("#5c5d64", 0.36), mark, pro).forEach((m) => markHot(m, "console"));
    // It is on its own: nothing is plugged into it.
  }

  // ── table lamp (left) ──────────────────────────────────────────────────
  // A pleated fabric shade on a white stem and a round wooden foot.
  const lampL = new THREE.Group();
  lampL.position.set(-0.455, TOP, -0.28);
  rig.add(lampL);
  {
    // Pale ash: broad flames of grain down the middle of the board, straighter
    // toward its sides, with fine dark lines where each year's growth ends.
    const wood = track(
      new THREE.MeshStandardMaterial({
        userData: { bake: "#d9b884" },
        color: "#e8c998",
        roughness: 0.55,
        map: tex(512, 512, (g, w, h) => {
          const px = g.createImageData(w, h);
          const pale = [231, 198, 138];
          const dark = [176, 122, 66];
          for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
              const u = x / w;
              const v = y / h;
              const wave = 0.5 * Math.sin(u * 5 + 1.7 * Math.sin(v * 4.2)) + 0.22 * Math.sin(u * 13 + v * 9);
              const flame = 2.6 * Math.exp(-(((v - 0.46 - 0.05 * Math.sin(u * 4)) / 0.2) ** 2)) * (u - 0.2);
              const year = v * 15 + wave + flame * 2.4;
              const late = (year - Math.floor(year)) ** 5;
              const fibre = Math.sin(v * 900 + Math.sin(u * 7) * 3) * Math.sin(u * 23 + v * 61);
              const k = Math.min(1, Math.max(0, 0.14 + late * 0.72 + 0.12 * Math.sin(v * 7 + u * 2) + 0.05 * fibre));
              for (let c = 0; c < 3; c++) px.data[4 * (y * w + x) + c] = pale[c] + (dark[c] - pale[c]) * k;
              px.data[4 * (y * w + x) + 3] = 255;
            }
          g.putImageData(px, 0, 0);
        }),
      }),
    );
    const R = 0.052;
    cyl(R - 0.001, R - 0.001, 0.0016, std("#1b1a19", 0.9), 0, 0.0008, 0, lampL);
    lathe(
      [
        [R - 0.001, 0.0016],
        [R, 0.004],
        [R, 0.029],
        [R - 0.0025, 0.0315],
      ],
      wood,
      0,
      0,
      0,
      lampL,
    );
    // The top is a separate disc so the grain runs straight across it.
    const lid = new THREE.Mesh(track(new THREE.CircleGeometry(R - 0.0025, 56)), wood);
    lid.rotation.x = -Math.PI / 2;
    lid.position.y = 0.0315;
    lampL.add(lid);
    cyl(0.0085, 0.0095, 0.005, white, 0, 0.034, 0, lampL, 24);
    cyl(0.006, 0.006, 0.16, white, 0, 0.112, 0, lampL, 20);
  }
  // Sheer ribbon wound over the frame in wide folds, no two the same width and
  // none quite upright. Where one laps over the next there are two layers of
  // cloth, and less light gets through.
  const FOLDS = 26;
  const shadeMat = track(
    new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      toneMapped: false,
      uniforms: { uL: { value: 1 }, uRoom: { value: 0.2 } },
      vertexShader: `centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vV;
        void main(){ vP = position; vN = normalMatrix * normalize(vec3(position.x, 0.215 * length(position.xz), position.z)); vec4 m = modelViewMatrix * vec4(position, 1.0); vV = -m.xyz; gl_Position = projectionMatrix * m; }`,
      fragmentShader: `centroid varying vec3 vP; centroid varying vec3 vN; centroid varying vec3 vV; uniform float uL; uniform float uRoom;
        float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        // Where fold i begins, at height t (0 at the hem, 1 at the top).
        float edge(float i, float t){ float n = mod(i, ${FOLDS}.0); return i + 0.5 * h(vec2(n, 3.0)) + (h(vec2(n, 5.0)) - 0.5) * 0.9 * (t - 0.5); }
        void main(){
          float toward = dot(normalize(vN), normalize(vV));
          float facing = min(abs(toward), 1.0);
          float inside = smoothstep(0.0, 0.2, -toward);
          float a = atan(vP.z, vP.x);
          float up = vP.y / 0.135 + 0.5;
          float u = (a / 6.2831853 + 1.0) * ${FOLDS}.0;
          float px = length(fwidth(vP)) / (6.2831853 * length(vP.xz)) * ${FOLDS}.0 + 0.004;
          float lap = 0.0;
          float lip = 0.0;
          float slope = 0.5;
          for (float k = -2.0; k < 1.5; k += 1.0) {
            float i = floor(u) + k;
            float e = edge(i, up);
            float wide = 0.24 + 0.3 * h(vec2(mod(i, ${FOLDS}.0), 9.0)) + 0.16 * (0.5 - up);
            lap = max(lap, smoothstep(-px, px, u - e) * smoothstep(-px, px, e + wide - u));
            float s = (u - e) / (0.03 + px);
            lip = max(lip, exp(-s * s));
            float along = (u - e) / (edge(i + 1.0, up) - e);
            if (along >= 0.0 && along < 1.0) slope = along;
          }
          // The weave, where it is large enough to see.
          vec2 w = vec2(a * 420.0, vP.y * 5200.0);
          float weave = 1.0 + (0.045 * sin(w.x) * sin(w.y)) * smoothstep(0.05, 0.015, px) + 0.035 * (h(vec2(floor(a * 260.0), 1.0)) - 0.5);
          // The bulb shows through, low in the shade, where it is seen most squarely.
          float d = length(vP - vec3(0.0, -0.012, 0.0));
          float glow = 0.0030 / (d * d);
          float low = (vP.y + 0.02) / 0.034;
          float hot = exp(-low * low) * pow(facing, 5.0);
          float layers = mix(1.0, 0.69, lap) * (1.0 - 0.16 * lip) * (0.93 + 0.12 * slope);
          float hem = smoothstep(0.0668, 0.0655, abs(vP.y));
          float t = (0.6 + 0.3 * glow + 0.72 * hot) * layers * weave * mix(0.5, 1.0, hem) * (0.86 + 0.14 * facing);
          t = mix(t, t * 0.8 + 0.75, inside);
          vec3 warm = mix(vec3(1.0, 0.47, 0.16), vec3(1.0, 0.76, 0.36), smoothstep(0.4, 1.35, t)) * 1.14;
          vec3 cloth = vec3(0.78, 0.72, 0.62) * uRoom * (0.55 + 0.45 * facing) * layers * weave;
          gl_FragColor = vec4(cloth + warm * t * uL * mix(vec3(1.0, 0.55, 0.3), vec3(1.0), uL), 1.0);
        }`,
    }),
  );
  const shadeGeo = track(new THREE.CylinderGeometry(0.048, 0.077, 0.135, 312, 10, true));
  {
    const p = shadeGeo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const a = Math.atan2(z, x);
      const r = Math.hypot(x, z);
      // The folds lie nearly flat; the cloth draws in a little between the hoops.
      const k = (r + 0.0002 * Math.sin(a * FOLDS + 0.8 * Math.sin(a * 5)) - Math.cos((y / 0.0675) * 1.5) * 0.0012) / r;
      p.setX(i, x * k);
      p.setZ(i, z * k);
    }
    shadeGeo.computeVertexNormals();
  }
  const shade = new THREE.Mesh(shadeGeo, shadeMat);
  shade.position.set(0, 0.2045, 0);
  shade.userData.emit = "L";
  lampL.add(shade);
  // The wire hoops it is sewn to.
  for (const [r, y] of [[0.0484, 0.0668], [0.0771, -0.0668]]) {
    const hoop = new THREE.Mesh(track(new THREE.TorusGeometry(r, 0.0007, 8, 72)), std("#8d8372", 0.6));
    hoop.rotation.x = Math.PI / 2;
    hoop.position.y = 0.2045 + y;
    lampL.add(hoop);
  }
  const bulbLMat = track(new THREE.MeshBasicMaterial({ color: "#fff3d6", toneMapped: false }));
  const bulbL = new THREE.Mesh(track(new THREE.SphereGeometry(0.019, 20, 14)), bulbLMat);
  bulbL.position.set(0, 0.2, 0);
  bulbL.userData.emit = "Lbulb";
  lampL.add(bulbL);
  switchBox(0.18, 0.3, 0.18, 0, 0.15, 0, "lampL", lampL);

  // ── succulent → AIOps, still growing ───────────────────────────────────
  // A small rosette, just showing over the rim of a ribbed grey-blue pot on
  // its saucer.
  let leaves!: THREE.InstancedMesh;
  let pebbles!: THREE.InstancedMesh;
  const leafRest: { p: THREE.Vector3; rx: number; ry: number; s: number; inward: number }[] = [];
  const leafAt = new THREE.Object3D();
  leafAt.rotation.order = "YXZ";
  /** Pose the leaves: `grown` 0 (a bud) to 1, `stir` how much they move, `open` spreads them. */
  function poseLeaves(grown: number, stir: number, open: number, t: number) {
    leafRest.forEach((l, i) => {
      // The outer leaves come first.
      const g = THREE.MathUtils.clamp(grown * 1.7 - l.inward * 0.7, 0, 1);
      const pop = 1 - Math.pow(1 - g, 3) * Math.cos(g * 7);
      leafAt.position.copy(l.p);
      leafAt.rotation.set(l.rx * (0.25 + 0.75 * pop) + open * 0.2 + Math.sin(t * 1.3 + i * 1.9) * 0.035 * stir, l.ry + Math.sin(t * 0.9 + i) * 0.05 * stir, 0);
      leafAt.scale.setScalar(Math.max(0.001, l.s * pop * (1 + open * 0.12)));
      leafAt.updateMatrix();
      leaves.setMatrixAt(i, leafAt.matrix);
    });
    leaves.instanceMatrix.needsUpdate = true;
  }
  const plant = new THREE.Group();
  plant.position.set(-0.335, TOP, -0.285);
  rig.add(plant);
  {
    const glaze = std("#82969b", 0.42);
    const POT = { r0: 0.0375, r1: 0.0425, h: 0.078, y: 0.0045 };
    lathe(
      [
        [0, 0],
        [0.036, 0],
        [0.0415, 0.0014],
        [0.0465, 0.0056],
        [0.0488, 0.0108],
        [0.0492, 0.0128],
        [0.0482, 0.0134],
        [0.0471, 0.0122],
        [0.0445, 0.0068],
        [0.04, 0.0045],
        [0, 0.0045],
      ],
      glaze,
      0,
      0,
      0,
      plant,
    );
    // Fine ribs run up the pot and stop under a plain band at the rim.
    const potGeo = track(new THREE.CylinderGeometry(POT.r1, POT.r0, POT.h, 560, 16, true));
    const pp = potGeo.attributes.position;
    for (let i = 0; i < pp.count; i++) {
      const up = pp.getY(i) / POT.h + 0.5;
      const rib = Math.cos(Math.atan2(pp.getZ(i), pp.getX(i)) * 56) * 0.0115 * THREE.MathUtils.smoothstep(0.92 - up, 0, 0.05);
      pp.setX(i, pp.getX(i) * (1 + rib));
      pp.setZ(i, pp.getZ(i) * (1 + rib));
    }
    potGeo.computeVertexNormals();
    const pot = new THREE.Mesh(potGeo, glaze);
    pot.position.y = POT.y + POT.h / 2;
    pot.rotation.y = Math.PI;
    pot.userData.lmDensity = 2600; // enough for every rib to have its own light and shade
    plant.add(pot);
    cyl(POT.r1 - 0.004, POT.r0 - 0.004, POT.h - 0.004, track(new THREE.MeshStandardMaterial({ color: "#8fa2a7", roughness: 0.5, side: THREE.BackSide })), 0, POT.y + POT.h / 2 + 0.002, 0, plant, 48, true);
    const rim = new THREE.Mesh(track(new THREE.TorusGeometry(POT.r1 - 0.002, 0.0023, 10, 72)), glaze);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = POT.y + POT.h;
    plant.add(rim);
    cyl(POT.r0, POT.r0, 0.002, glaze, 0, POT.y + 0.001, 0, plant);
    // soil
    const SOIL = POT.y + POT.h - 0.009;
    const soil = new THREE.Mesh(
      track(new THREE.RingGeometry(0.00005, POT.r1 - 0.0045, 72, 22)),
      track(
        new THREE.MeshStandardMaterial({
          userData: { bake: "#2a211b" },
          roughness: 1,
          map: tex(128, 128, (g, w, h) => {
            g.fillStyle = "#2a211b";
            g.fillRect(0, 0, w, h);
            for (let i = 0; i < 900; i++) {
              g.fillStyle = `rgba(${Math.random() < 0.5 ? "0,0,0" : "120,96,74"},${0.15 + Math.random() * 0.4})`;
              g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 3);
            }
          }),
        }),
      ),
    );
    soil.rotation.x = -Math.PI / 2;
    soil.position.y = SOIL;
    {
      const p = soil.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i) * 1000;
        const y = p.getY(i) * 1000;
        const lump = Math.sin(x * 0.55 + 1.3 * Math.sin(y * 0.4)) * Math.sin(y * 0.62 + 1.1 * Math.sin(x * 0.35)) + 0.6 * Math.sin(x * 1.3 + y * 0.9) * Math.sin(y * 1.5 - x * 0.5);
        p.setZ(i, lump * 0.0011 + 0.002 * Math.exp(-((x + 9) ** 2 + y * y) / 90));
      }
      soil.geometry.computeVertexNormals();
    }
    // Crumbs of compost, bark and a few pale grains of perlite.
    {
      const N = 120;
      pebbles = new THREE.InstancedMesh(track(new THREE.IcosahedronGeometry(1, 1)), std("#ffffff", 0.95), N);
      const o = new THREE.Object3D();
      const c = new THREE.Color();
      // A fixed scatter: the bake has to find them where the page puts them.
      let seed = 7;
      const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
      for (let i = 0; i < N; i++) {
        const a = rnd() * Math.PI * 2;
        const q = Math.sqrt(rnd()) * (POT.r1 - 0.007);
        const size = 0.0006 + rnd() ** 3 * 0.0021;
        o.position.set(Math.cos(a) * q, SOIL + size * 0.35, Math.sin(a) * q);
        o.rotation.set(rnd() * 6, rnd() * 6, rnd() * 6);
        o.scale.set(size * (0.8 + rnd() * 0.6), size * (0.6 + rnd() * 0.4), size * (0.8 + rnd() * 0.8));
        o.updateMatrix();
        pebbles.setMatrixAt(i, o.matrix);
        const kind = rnd();
        pebbles.setColorAt(i, kind > 0.93 ? c.set("#c9c2b4") : c.setHSL(0.05 + rnd() * 0.03, 0.28 + rnd() * 0.2, 0.09 + rnd() * 0.12));
      }
      plant.add(track(pebbles));
    }
    plant.add(soil);
    // The leaves: broad, spoon-shaped and cupped, thick through the middle,
    // with a small point at the tip; pale where they join, flushed at the rim.
    const leafGeo = track(new THREE.BufferGeometry());
    {
      const LONG = 20;
      const ROUND = 20;
      const pos: number[] = [];
      const col: number[] = [];
      const par: number[] = [];
      const idx: number[] = [];
      for (let j = 0; j <= LONG; j++) {
        const t = j / LONG;
        const w = 0.0078 * (0.3 + 0.7 * THREE.MathUtils.smoothstep(t, 0, 0.66)) * Math.max(0, 1 - Math.max(0, (t - 0.56) / 0.44) ** 2.3) ** 0.62 + 0.0002;
        const th = 0.0017 * Math.max(0.05, 1 - Math.max(0, (t - 0.5) / 0.5) ** 2.6) * (0.75 + 0.25 * Math.sin(t * Math.PI));
        for (let i = 0; i < ROUND; i++) {
          const a = (i / ROUND) * Math.PI * 2;
          const x = Math.cos(a) * w;
          const side = Math.cos(a) ** 2; // 1 at the rim, 0 down the middle
          // Rim turned in toward the heart of the rosette, tip curling up.
          const z = Math.sin(a) * th - side * w * 0.36 - 0.0042 * t * t * t;
          pos.push(x, t * 0.0235 + (j === LONG ? 0.0009 : 0), z);
          const rim = THREE.MathUtils.smoothstep(side, 0.75, 1) * THREE.MathUtils.smoothstep(t, 0.35, 0.9);
          const tip = THREE.MathUtils.smoothstep(t, 0.86, 1);
          const pale = 1 - THREE.MathUtils.smoothstep(t, 0, 0.35);
          const blush = Math.min(1, rim * 0.12 + tip * 0.45);
          col.push(0.9 + pale * 0.35 + blush * 0.75, 1 + pale * 0.2 - blush * 0.28, 0.85 + pale * 0.35 - blush * 0.05);
          par.push(i / ROUND, t);
          if (j < LONG) {
            const n = (i + 1) % ROUND;
            const p0 = j * ROUND;
            const p1 = p0 + ROUND;
            idx.push(p0 + i, p1 + i, p0 + n, p0 + n, p1 + i, p1 + n);
          }
        }
      }
      leafGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      leafGeo.setAttribute("uv", new THREE.Float32BufferAttribute(par, 2));
      leafGeo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      leafGeo.setIndex(idx);
      leafGeo.computeVertexNormals();
      leafGeo.userData.lmParam = new Float32Array(par);
    }
    // One rosette, off centre and clear of the rim on a short stem, and two
    // old leaves hanging from it.
    const HEART = new THREE.Vector3(-0.009, SOIL + 0.014, 0.002);
    const COUNT = 19;
    const leafMat = std("#ffffff", 0.42);
    leafMat.vertexColors = true;
    leaves = new THREE.InstancedMesh(leafGeo, leafMat, COUNT);
    const at = new THREE.Object3D();
    at.rotation.order = "YXZ";
    const tint = new THREE.Color();
    for (let i = 0; i < COUNT; i++) {
      const old = i < 2;
      const inward = old ? 0 : (i - 2) / (COUNT - 3); // 0 = outermost, 1 = the heart
      const a = old ? [-1.35, 0.5][i] : i * 2.39996 + 0.4;
      const out = old ? 0.003 : (1 - inward) * 0.0036;
      at.position.set(HEART.x + Math.sin(a) * out, HEART.y - (old ? 0.004 : (1 - inward) * 0.0035), HEART.z + Math.cos(a) * out);
      at.rotation.set(old ? 1.9 : 1.06 - 0.94 * inward ** 0.9 - 0.12 * Math.cos(a - 0.6), a, 0);
      at.scale.setScalar(old ? 0.8 : 1.02 - 0.62 * inward ** 1.3);
      at.updateMatrix();
      leafRest.push({ p: at.position.clone(), rx: at.rotation.x, ry: a, s: at.scale.x, inward });
      leaves.setMatrixAt(i, at.matrix);
      leaves.setColorAt(i, tint.setHSL(0.272 + inward * 0.015 + Math.random() * 0.012, 0.33 + Math.random() * 0.06, old ? 0.17 : 0.19 + inward * 0.09 + Math.random() * 0.02));
    }
    cyl(0.0021, 0.0026, 0.016, std("#5a4a35", 0.9), HEART.x, SOIL + 0.006, HEART.z, plant, 14);
    plant.add(track(leaves));
  }
  hitBox(0.12, 0.15, 0.12, 0, 0.07, 0, "aiops", plant);

  // The power adapter in front of the pot, with a carabiner on its loop and
  // the white lead that runs to the docked laptop.
  {
    const AD = { x: -0.3, z: -0.105 };
    rbox(0.058, 0.026, 0.058, 0.0085, std("#e8e7e3", 0.42), AD.x, TOP + 0.013, AD.z);
    slab(0.045, 0.045, 0.0008, 0.006, std("#d6d5d0", 0.5), AD.x, TOP + 0.0263, AD.z, rig, 0.0002);
    rbox(0.011, 0.0055, 0.006, 0.0015, std("#f4f3f0", 0.4), AD.x, TOP + 0.011, AD.z + 0.031);
    tube(
      [
        [AD.x, TOP + 0.011, AD.z + 0.033],
        [AD.x - 0.004, ON_MAT + 0.0035, AD.z + 0.085],
        [AD.x + 0.03, ON_MAT + 0.0022, AD.z + 0.125],
        [AD.x + 0.075, ON_MAT + 0.0022, AD.z + 0.1],
        [AD.x + 0.1, TOP + 0.004, AD.z + 0.02],
        [AD.x + 0.098, TOP + 0.0035, -0.2],
        [-0.215, TOP + 0.0032, -0.3],
        [-0.222, TOP + 0.004, -0.392],
        [-0.224, TOP - 0.05, -0.412],
      ],
      0.0019,
      std("#ebe9e4", 0.5),
      rig,
      72,
    );
    // strap and carabiner
    rbox(0.012, 0.003, 0.008, 0.001, std("#8b8d90", 0.7), AD.x - 0.034, TOP + 0.006, AD.z + 0.004);
    const clip = new THREE.Mesh(track(new THREE.TorusGeometry(0.0105, 0.0017, 10, 40)), std("#3b3c3f", 0.35, 0.85));
    clip.rotation.x = Math.PI / 2;
    clip.scale.set(1.75, 1, 1);
    clip.position.set(AD.x - 0.058, TOP + 0.0018, AD.z + 0.006);
    rig.add(clip);
  }

  // ── keyboard + wrist rest → stack ──────────────────────────────────────
  // NuPhy Kick75: a 75% board in a pale frosted case. One real keycap per
  // key; the caps dip when the visitor types on their own keyboard.
  const kb = new THREE.Group();
  kb.position.set(0, ON_MAT, 0.07);
  rig.add(kb);
  const kbTilt = new THREE.Group();
  kbTilt.rotation.x = 0.087;
  kbTilt.position.y = 0.0064;
  kb.add(kbTilt);
  const U = 0.01905;
  const CAP_H = 0.0102;
  const CAP_Y = 0.0187;
  const lightKey = "#e6e1d8";
  const modKey = "#8a8a86";
  const key = (u: number, c: string, t: string, code: string) => ({ u, c, t, code });
  /** Empty space in a row. */
  const gap = (u: number) => key(u, "", "", "");
  // "legend|KeyboardEvent.code"; letters, digits and F-keys name their own code.
  const run = (c: string, spec: string) =>
    spec.split(" ").map((p) => {
      const [t, code] = p.split("|");
      return key(1, c, t, code ?? (/^[A-Z]$/.test(t) ? `Key${t}` : /^[0-9]$/.test(t) ? `Digit${t}` : t));
    });
  const light = (spec: string) => run(lightKey, spec);
  const rows = [
    [key(1, "#3fae49", "esc", "Escape"), gap(0.25), ...light("F1 F2 F3 F4"), gap(0.25), ...run(modKey, "F5 F6 F7 F8"), gap(0.25), ...light("F9 F10 F11 F12"), gap(0.25), key(1, modKey, "del", "Delete")],
    [...light("`|Backquote 1 2 3 4 5 6 7 8 9 0 -|Minus =|Equal"), key(2, modKey, "backspace", "Backspace"), gap(0.25), key(1, modKey, "home", "Home")],
    [key(1.5, modKey, "tab", "Tab"), ...light("Q W E R T Y U I O P [|BracketLeft ]|BracketRight"), key(1.5, lightKey, "\\", "Backslash"), gap(0.25), key(1, modKey, "pgup", "PageUp")],
    [key(1.75, modKey, "caps", "CapsLock"), ...light("A S D F G H J K L ;|Semicolon '|Quote"), key(2.25, "#2f62d0", "enter", "Enter"), gap(0.25), key(1, modKey, "pgdn", "PageDown")],
    [key(2.25, modKey, "shift", "ShiftLeft"), ...light("Z X C V B N M ,|Comma .|Period /|Slash"), key(1.75, modKey, "shift", "ShiftRight"), gap(0.25), key(1, modKey, "↑", "ArrowUp")],
    [
      key(1.25, modKey, "ctrl", "ControlLeft"),
      key(1.25, modKey, "opt", "AltLeft"),
      key(1.25, modKey, "cmd", "MetaLeft"),
      key(6.25, "#f2b92a", "", "Space"),
      key(1, modKey, "cmd", "MetaRight"),
      key(1, modKey, "fn", "AltRight"),
      gap(1.25),
      key(1, modKey, "←", "ArrowLeft"),
      key(1, modKey, "↓", "ArrowDown"),
      key(1, modKey, "→", "ArrowRight"),
    ],
  ];
  const KEYS_W = 16.25; // the block, the gap and the navigation column, in key units
  const keys = rows.flatMap((row, r) => {
    let x = 0;
    return row.flatMap((k) => {
      const placed = { ...k, r, x: x + k.u / 2 };
      x += k.u;
      return k.c ? [placed] : [];
    });
  });
  // The case, 333 × 143 mm: a grey tray below, and on it a frame of frosted
  // polycarbonate, screwed down, with the keys sunk in the middle of it.
  const frosted = std("#a9b0af", 0.24);
  frosted.userData.frost = 1;
  const kbBody = slab(0.3318, 0.1421, 0.0088, 0.0174, std("#c3c8c6", 0.5), 0, 0.0044, 0, kbTilt, 0.0022);
  {
    const hw = (KEYS_W * U) / 2 + 0.0012;
    const hd = 3 * U + 0.0012;
    const frame = roundRect(new THREE.Shape(), 0.1665 - 0.0014, 0.07165 - 0.0014, 0.0166);
    frame.holes.push(roundRect(new THREE.Path(), hw + 0.0014, hd + 0.0014, 0.0042));
    markHot(plate(frame, 0.0088, 0.0014, frosted, 0, 0.0132, 0, kbTilt), "stack");
    // The plate the switches stand on.
    box(2 * hw + 0.001, 0.0006, 2 * hd + 0.001, std("#8f9593", 0.55), 0, 0.0101, 0, kbTilt);
    // Long shallow grooves in the rails, and the screws between them.
    const groove = std("#9ba19f", 0.4);
    for (const sz of [-1, 1]) for (const gx of [-0.106, 0.0, 0.106]) rbox(0.082, 0.0008, 0.0026, 0.0004, groove, gx, 0.0174, sz * 0.0652, kbTilt);
    const steel = std("#b9bcc0", 0.28, 0.9);
    const socket = std("#26282a", 0.6);
    for (const sz of [-1, 1]) for (const gx of [-0.1535, -0.053, 0.053, 0.1535]) {
      cyl(0.0021, 0.0021, 0.0008, steel, gx, 0.0177, sz * (Math.abs(gx) > 0.1 ? 0.0615 : 0.0652), kbTilt, 20);
      cyl(0.0009, 0.0009, 0.0009, socket, gx, 0.0178, sz * (Math.abs(gx) > 0.1 ? 0.0615 : 0.0652), kbTilt, 6);
    }
    // Slips of clear green where the two halves meet at the corners.
    const green = std("#8fbfa3", 0.25);
    green.userData.frost = 1;
    for (const [sx, sz, turn] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) {
      const slip = new THREE.Mesh(track(new THREE.TorusGeometry(0.0171, 0.0012, 8, 24, Math.PI / 2)), green);
      slip.rotation.set(Math.PI / 2, 0, (turn * Math.PI) / 2);
      slip.position.set(sx * (0.1665 - 0.0174), 0.0088, sz * (0.07165 - 0.0174));
      kbTilt.add(slip);
    }
    // The clear badge on the right-hand rail, with its pixel mark, and the
    // two yellow sliders on the back edge.
    rbox(0.0084, 0.0022, 0.0165, 0.0011, frosted, 0.1618, 0.0181, 0.0245, kbTilt);
    const mark = new THREE.Mesh(
      track(new THREE.PlaneGeometry(0.0062, 0.014)),
      track(
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          map: tex(56, 128, (g, w, h) => {
            g.fillStyle = "rgba(92,100,102,0.5)";
            ["0110111", "1100101", "0111100", "1011010", "0110011", "1100110", "0101101", "1110010", "0011011", "1101100", "0110101", "1011110", "1100011", "0111010", "1010110", "0110111"].forEach((row, y) =>
              [...row].forEach((v, x) => v === "1" && g.fillRect(x * (w / 7), y * (h / 16), w / 7, h / 16)),
            );
          }),
        }),
      ),
    );
    mark.rotation.x = -Math.PI / 2;
    mark.position.set(0.1618, 0.01925, 0.0245);
    kbTilt.add(mark);
    for (const gx of [-0.118, 0.092]) rbox(0.011, 0.0036, 0.0036, 0.0016, std("#e8b52c", 0.45), gx, 0.0128, -0.0724, kbTilt);
  }
  // A keycap: walls that lean in, soft shoulders and a shallow dish on top.
  // It is a unit cube, stretched to each key; a wide key must not lean in any
  // further than a narrow one, which the vertex shader sees to.
  const capGeo = track(new THREE.BufferGeometry());
  {
    const ROUND = 36;
    // [how far in from the edge (0..1), height, shade: the walls sit in the
    // shadow of their neighbours]
    const rings = [[0.0, -0.5, 0.2], [0.012, -0.36, 0.34], [0.07, -0.08, 0.55], [0.14, 0.2, 0.78], [0.18, 0.36, 0.93], [0.21, 0.445, 1], [0.255, 0.487, 1], [0.32, 0.492, 1], [0.44, 0.468, 1], [0.6, 0.445, 1], [0.78, 0.432, 1], [0.92, 0.428, 1]];
    const SX = U - 0.0021;
    const pos: number[] = [];
    const uv: number[] = [];
    const shade: number[] = [];
    const par: number[] = [];
    const idx: number[] = [];
    rings.forEach(([inset, y, c], r) => {
      // Squarer at the foot, rounder toward the dish.
      const e = 0.2 + 0.42 * Math.min(1, inset * 2.2);
      for (let i = 0; i < ROUND; i++) {
        const a = ((i + 0.5) / ROUND) * Math.PI * 2;
        const x = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** e * 0.5 * (1 - inset);
        const z = Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** e * 0.5 * (1 - inset);
        // The top sits back a little: the front wall slopes more than the rear.
        pos.push(x * SX, y * CAP_H, (z - 0.035 * (y + 0.5)) * SX);
        uv.push(x + 0.5, z + 0.5);
        shade.push(c, c, c);
        par.push(i / ROUND, r < 5 ? r * 0.018 : 0.09 + ((r - 5) / 6) * 0.91);
        if (r) {
          const n = (i + 1) % ROUND;
          const p0 = (r - 1) * ROUND;
          const p1 = r * ROUND;
          idx.push(p0 + i, p1 + i, p0 + n, p0 + n, p1 + i, p1 + n);
        }
      }
    });
    const last = (rings.length - 1) * ROUND;
    for (let i = 1; i < ROUND - 1; i++) idx.push(last, last + i + 1, last + i);
    capGeo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    capGeo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    capGeo.setAttribute("color", new THREE.Float32BufferAttribute(shade, 3));
    capGeo.setIndex(idx);
    capGeo.computeVertexNormals();
    // Back to a unit cube; the normals are weighted so that the instances'
    // stretching brings them out right.
    const n = capGeo.attributes.normal;
    for (let i = 0; i < n.count; i++) n.setXYZ(i, n.getX(i) * SX, n.getY(i) * CAP_H, n.getZ(i) * SX);
    capGeo.scale(1 / SX, 1 / CAP_H, 1 / SX);
    capGeo.attributes.normal = n;
    capGeo.userData.lmParam = new Float32Array(par);
  }
  /**
   * Keycaps and leaves carry one flat amount of light each. This gives it a
   * direction, so their sides and curves show, and a highlight.
   */
  const shapeInstanced = (mat: THREE.MeshStandardMaterial, key: string, vertex: (v: string) => string = (v) => v) => {
    mat.customProgramCacheKey = () => key;
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = vertex(shader.vertexShader);
      if (key === "keycap") {
        shader.uniforms.tPrint = { value: printed };
        shader.vertexShader = "varying vec3 vPrint;\n" + shader.vertexShader.replace(
          "#include <project_vertex>",
          `#include <project_vertex>
          vec3 onBoard = ( instanceMatrix * vec4( transformed, 1.0 ) ).xyz;
          vPrint = vec3( onBoard.x / ${(KEYS_W * U).toFixed(6)} + 0.5, onBoard.z / ${(6 * U).toFixed(6)} + 0.5, position.y );`,
        );
        // Print only on the tops. Dark print darkens the key; white lifts it.
        shader.fragmentShader = "uniform sampler2D tPrint; varying vec3 vPrint;\n" + shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec2 print = texture2D( tPrint, vPrint.xy ).rg * smoothstep( 0.4, 0.43, vPrint.z );
          diffuseColor.rgb *= 1.0 - 0.7 * print.r;
          float lum = max( diffuseColor.r, max( diffuseColor.g, diffuseColor.b ) );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( lum * 1.5 + 0.06 ), print.g * 0.92 );`,
        );
      }
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <lights_fragment_maps>",
        `irradiance += vec3( lightMapIntensity );
        {
          vec3 toLamp = normalize( ( viewMatrix * vec4( -0.45, 0.8, -0.25, 0.0 ) ).xyz );
          irradiance *= 0.42 + 0.72 * max( 0.0, dot( normal, toLamp ) * 0.75 + 0.25 );
          ${key === "leaf" ? `// A thin leaf lit from behind glows yellow-green; its skin has a dull bloom.
          float behind = max( 0.0, -dot( normal, toLamp ) ) + 0.35 * pow( 1.0 - abs( dot( normal, geometryViewDir ) ), 2.0 );
          irradiance += vec3( lightMapIntensity ) * vec3( 0.75, 0.8, 0.25 ) * behind * 0.5;` : ""}
          reflectedLight.directSpecular += diffuseColor.rgb * min( BRDF_GGX( toLamp, geometryViewDir, normal, material ), vec3( 1.2 ) ) * smoothstep( 0.05, 0.5, dot( normal, toLamp ) ) * 2.0;
          radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness );
        }`,
      );
    };
  };
  // What is printed on the keys, for the whole board on one map: red where the
  // print is dark (on pale keys), green where it is white (on the others).
  const PX = 128;
  const printed = tex(KEYS_W * PX, 6 * PX, (g) => {
    const above: Record<string, string> = { "1": "!", "2": "@", "3": "#", "4": "$", "5": "%", "6": "^", "7": "&", "8": "*", "9": "(", "0": ")", "-": "_", "=": "+", "[": "{", "]": "}", "\\": "|", ";": ":", "'": '"', ",": "<", ".": ">", "/": "?", "`": "~" };
    g.fillStyle = "#000";
    g.fillRect(0, 0, KEYS_W * PX, 6 * PX);
    g.textAlign = "center";
    g.textBaseline = "middle";
    for (const k of keys) {
      if (!k.t) continue;
      g.fillStyle = g.strokeStyle = k.c === lightKey ? "#f00" : "#0f0";
      const x = k.x * PX;
      const y = (k.r + 0.5) * PX - 5;
      const say = (t: string, dx: number, dy: number, size: number, weight = 500) => {
        g.font = `${weight} ${size}px ${DISPLAY}`;
        g.fillText(t, x + dx, y + dy);
      };
      if (above[k.t]) {
        say(above[k.t], 0, -15, 23);
        say(k.t, 0, 15, 23);
      } else if (/^F\d/.test(k.t)) {
        // A small sign over the number: what the key does on a Mac.
        const n = Number(k.t.slice(1));
        g.lineWidth = 2.6;
        g.beginPath();
        if (n < 3) {
          g.arc(x, y - 14, n === 1 ? 4 : 5.5, 0, 7);
          for (let a = 0; a < 8; a++) {
            const c = Math.cos((a * Math.PI) / 4);
            const q = Math.sin((a * Math.PI) / 4);
            g.moveTo(x + c * 9, y - 14 + q * 9);
            g.lineTo(x + c * 12, y - 14 + q * 12);
          }
        } else if (n === 4) {
          g.arc(x - 2, y - 16, 6.5, 0, 7);
          g.moveTo(x + 3, y - 11);
          g.lineTo(x + 8, y - 6);
        } else if (n === 7 || n === 9) {
          const f = n === 7 ? -1 : 1;
          for (const o of [-6, 5]) {
            g.moveTo(x + o - f * 5, y - 20);
            g.lineTo(x + o + f * 5, y - 14);
            g.lineTo(x + o - f * 5, y - 8);
            g.closePath();
          }
        } else if (n === 8) {
          g.moveTo(x - 9, y - 20);
          g.lineTo(x, y - 14);
          g.lineTo(x - 9, y - 8);
          g.closePath();
          g.moveTo(x + 5, y - 20);
          g.lineTo(x + 5, y - 8);
          g.moveTo(x + 10, y - 20);
          g.lineTo(x + 10, y - 8);
        } else if (n > 9) {
          g.moveTo(x - 11, y - 17);
          g.lineTo(x - 6, y - 17);
          g.lineTo(x, y - 22);
          g.lineTo(x, y - 6);
          g.lineTo(x - 6, y - 11);
          g.lineTo(x - 11, y - 11);
          g.closePath();
          for (let o = 0; o < n - 10; o++) {
            g.moveTo(x + 5 + o * 5, y - 14 - 4 - o * 2);
            g.lineTo(x + 5 + o * 5, y - 14 + 4 + o * 2);
          }
        } else g.roundRect(x - 9, y - 21, 18, 13, 3);
        g.stroke();
        say(k.t, 0, 14, 19);
      } else if (/^[A-Z]$/.test(k.t)) {
        say(k.t, 0, 0, 36);
        // The two home keys have a small raised bar.
        if (k.t === "F" || k.t === "J") g.fillRect(x - 11, y + 27, 22, 3.5);
      } else if (/^[←↓→↑]$/.test(k.t)) {
        const turn = "→↓←↑".indexOf(k.t) * (Math.PI / 2);
        g.lineWidth = 4;
        g.lineCap = "round";
        g.lineJoin = "round";
        g.beginPath();
        [[-4, -8], [4, 0], [-4, 8]].forEach(([a, b], n) => {
          const qx = x + a * Math.cos(turn) - b * Math.sin(turn);
          const qy = y + a * Math.sin(turn) + b * Math.cos(turn);
          if (n) g.lineTo(qx, qy);
          else g.moveTo(qx, qy);
        });
        g.stroke();
      } else {
        g.letterSpacing = "2px";
        say(k.t.toUpperCase(), 1, 0, 21, 600);
        g.letterSpacing = "0px";
      }
    }
  });
  printed.colorSpace = THREE.NoColorSpace;
  printed.flipY = false;
  const capMat = std("#ffffff", 0.5);
  capMat.vertexColors = true;
  capMat.bumpMap = relief(4, [2, 2], 2); // the dry, fine grain of PBT
  capMat.bumpScale = 0.05;
  shapeInstanced(capMat, "keycap", (v) =>
    v
      .replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
        float wide = length(instanceMatrix[0].xyz) / ${(U - 0.0021).toFixed(5)};
        objectNormal.x *= wide;`)
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n transformed.x = sign(position.x) * (0.5 - (0.5 - abs(position.x)) / wide);"),
  );
  shapeInstanced(leaves.material as THREE.MeshStandardMaterial, "leaf");
  shapeInstanced(pebbles.material as THREE.MeshStandardMaterial, "crumb");
  const caps = new THREE.InstancedMesh(capGeo, capMat, keys.length);
  const m4 = new THREE.Matrix4();
  // How far down each key is (0..1), what is drawn, and which are held.
  const keyDown = new Float32Array(keys.length);
  const keySeat = new Float32Array(keys.length);
  const held = new Map<number, number>();
  const codeToKey = new Map(keys.map((k, i) => [k.code, i]));
  const letterKeys = keys.flatMap((k, i) => (/^Key/.test(k.code) ? [i] : []));
  function seatKey(i: number) {
    const k = keys[i];
    m4.makeScale(k.u * U - 0.0021, CAP_H, U - 0.0021);
    m4.setPosition((k.x - KEYS_W / 2) * U, CAP_Y - keyDown[i] * 0.0026, (k.r - 2.5) * U);
    caps.setMatrixAt(i, m4);
    keySeat[i] = keyDown[i];
  }
  {
    const col = new THREE.Color();
    keys.forEach((k, i) => {
      seatKey(i);
      caps.setColorAt(i, col.set(k.c));
    });
    caps.instanceMatrix.needsUpdate = true;
    if (caps.instanceColor) caps.instanceColor.needsUpdate = true;
    kbTilt.add(track(caps));
    markHot(caps, "stack");
  }
  {
    // The red volume knob in the top right corner, standing above the keys: a
    // round foot and a thick cross with rounded arms.
    const red = std("#dc2f2b", 0.38);
    const kx = (KEYS_W / 2 - 0.5) * U;
    const kz = -2.5 * U;
    cyl(0.0086, 0.0092, 0.0075, red, kx, 0.0162, kz, kbTilt, 40);
    const cross = new THREE.Shape();
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2;
      const r = 0.0094 * (0.6 + 0.4 * Math.abs(Math.cos(2 * a)) ** 0.62);
      if (i) cross.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      else cross.moveTo(r, 0);
    }
    plate(cross, 0.0082, 0.0014, red, kx, 0.0236, kz, kbTilt).rotation.y = Math.PI / 4 + 0.15;
  }
  // The wrist rest: a soft grey cushion on a thin tray, with its yellow pull
  // tab. 355 × 84 × 19 mm.
  const REST_Z = 0.1185;
  const rest = new THREE.Mesh(new THREE.PlaneGeometry(2, 2, 330, 96), std("#9d999a", 0.94));
  {
    track(rest.geometry);
    const W = 0.351;
    const H = 0.0225;
    const D = 0.08;
    const p = rest.geometry.attributes.position;
    // Its folds, traced from a photograph of it. Each is a line the cloth
    // folds along: `deep` is how far it drops on the line's left and rises on
    // its right (or the other way, if negative), `wide` how broad the fold is
    // where it starts; it opens out and fades toward the other end.
    const crease = (deep: number, wide: number, ...at: [number, number][]) => {
      const line = new THREE.CatmullRomCurve3(at.map(([x, y]) => new THREE.Vector3((x / 1500 - 0.5) * W, 0, ((y - 345) / 230 - 0.5) * D))).getPoints(18);
      const reach = wide * 5;
      const box = new THREE.Box3().setFromPoints(line).expandByScalar(reach);
      return (x: number, z: number) => {
        if (x < box.min.x || x > box.max.x || z < box.min.z || z > box.max.z) return 0;
        let near = Infinity;
        let off = 0; // distance to the side of the line
        let past = 0; // and beyond its ends
        let way = 0;
        for (let i = 0; i < line.length - 1; i++) {
          const ax = line[i].x;
          const az = line[i].z;
          const bx = line[i + 1].x - ax;
          const bz = line[i + 1].z - az;
          const t = Math.min(1, Math.max(0, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz)));
          const dx = x - ax - bx * t;
          const dz = z - az - bz * t;
          const d = dx * dx + dz * dz;
          if (d < near) {
            near = d;
            const long = Math.hypot(bx, bz);
            off = (bx * dz - bz * dx) / long;
            past = (bx * dx + bz * dz) / long;
            way = (i + t) / (line.length - 1);
          }
        }
        const w = wide * (1 + 1.3 * way);
        const q = off / w;
        const fade = Math.min(1, way * 9 + 0.25) * (1 - way) ** 0.8;
        // Past the ends of the line it dies away.
        return deep * fade * 2 * q * Math.exp(-q * q * 0.9 - (past / w) ** 2);
      };
    };
    const creases = [
      crease(0.0031, 0.0042, [490, 528], [480, 470], [455, 415], [410, 380], [330, 356]),
      crease(-0.0023, 0.0036, [492, 526], [508, 470], [535, 420], [585, 385]),
      crease(-0.0028, 0.0039, [455, 565], [452, 520], [425, 488], [365, 466], [280, 436]),
      crease(0.002, 0.0044, [300, 420], [240, 445], [190, 490]),
      crease(0.0015, 0.0052, [560, 350], [585, 372], [640, 384]),
      crease(0.0033, 0.0045, [908, 524], [858, 480], [834, 430], [862, 385], [950, 358]),
      crease(-0.0021, 0.0034, [912, 520], [905, 470], [930, 420], [985, 392]),
      crease(-0.0035, 0.0044, [985, 565], [974, 520], [1012, 498], [1072, 470], [1088, 425], [1050, 385]),
      crease(0.0021, 0.0044, [1080, 478], [1150, 428], [1260, 398], [1390, 384]),
      crease(-0.0016, 0.0031, [1175, 566], [1205, 545], [1245, 530]),
      crease(-0.0018, 0.0031, [1262, 568], [1300, 545], [1345, 526]),
      crease(-0.0016, 0.0031, [1345, 566], [1385, 542], [1430, 520]),
      crease(0.0015, 0.0034, [120, 560], [150, 520], [215, 500]),
    ];
    // Close the rows up toward the edges, where it turns down.
    const spread = (t: number) => Math.sin((t * Math.PI) / 2) * 0.35 + t * 0.65;
    for (let i = 0; i < p.count; i++) {
      const u = spread(p.getX(i));
      const v = spread(p.getY(i));
      // A cushion with rounded ends, full in the middle and tucked in below.
      const end = Math.max(0, 1 - Math.abs(u) ** 16) ** 0.5;
      const X = (u * W) / 2;
      const Z = (-v * D * (0.62 + 0.38 * end)) / 2;
      const top = (Math.max(0, 1 - Math.abs(v) ** 3.4) * Math.max(0, 1 - Math.abs(u) ** 22)) ** 0.46;
      // The foam gives a little where two wrists rest, and the loose cover has
      // gathered there.
      let fold = 0;
      for (const [cx, cz, w, deep] of [[-0.062, 0.016, 0.02, 0.0034], [0.045, 0.014, 0.023, 0.0038]]) fold -= deep * Math.exp(-(((X - cx) / w) ** 2) - ((Z - cz) / 0.032) ** 2);
      for (const c of creases) fold += c(X, Z);
      fold += 0.0005 * Math.sin(X * 47 + Z * 60) * Math.sin(X * 19 - Z * 35 + 1);
      fold *= Math.min(1, top * 1.25);
      p.setXYZ(i, X, H * (top - 0.5) + fold, Z);
    }
    rest.geometry.computeVertexNormals();
    rest.position.set(0, 0.0048 + H / 2, REST_Z);
    kb.add(rest);
  }
  slab(0.3552, 0.0856, 0.0056, 0.014, std("#d5d9da", 0.34), 0, 0.0028, REST_Z + 0.0006, kb, 0.0014);
  rbox(0.018, 0.003, 0.016, 0.001, std("#e7b53a", 0.7), -0.184, 0.0075, REST_Z + 0.006, kb);
  markHot(kbBody, "stack");
  markHot(rest, "stack");

  // The mouse: a satin shell set into a rubber body whose walls stand almost
  // upright; the buttons are split up to the wheel.
  {
    const mouse = new THREE.Group();
    mouse.position.set(0.265, ON_MAT, 0.165);
    mouse.rotation.y = 0.5;
    rig.add(mouse);
    const HALF = 0.0535;
    /**
     * Its outline from above: full and round at the palm, a shallow waist for
     * the thumb, and a broad front with two definite corners.
     */
    const edge = (a: number): [number, number] => {
      const c = Math.cos(a);
      const v = Math.sin(a); // +z is the palm end
      const z = Math.sign(v) * Math.abs(v) ** (v < 0 ? 0.62 : 0.84) * HALF;
      const t = z / HALF;
      const waist = 0.0016 * Math.exp(-(((t + 0.12) / 0.34) ** 2)) * (c < 0 ? 1.3 : 0.7);
      return [Math.sign(c) * (Math.abs(c) ** (v < 0 ? 0.52 : 0.76) * (0.0308 - 0.0026 * Math.max(0, -t) - waist)), z];
    };
    // Tall, nearly upright walls, highest at the palm; the shell over them is
    // shallow, and falls away to the front.
    const rimAt = (z: number) => 0.0258 + 0.0016 * Math.cos((z / HALF - 0.35) * 2) - 0.0052 * Math.max(0, -z / HALF - 0.1) ** 1.6;
    const domeAt = (r: number, z: number) => rimAt(z) + 0.0002 + 0.0088 * Math.max(0, 1 - r ** 2.1) ** 0.9 * (1 - 0.35 * Math.max(0, -z / HALF));
    const ROUND = 96;
    const ringed = (rings: number, at: (a: number, r: number) => [number, number, number], par: (a: number, r: number, x: number, z: number) => [number, number], mat: THREE.Material, up: boolean) => {
      const pos: number[] = [];
      const lm: number[] = [];
      const idx: number[] = [];
      for (let r = 0; r <= rings; r++)
        for (let i = 0; i <= ROUND; i++) {
          const q = at((i / ROUND) * Math.PI * 2, r / rings);
          pos.push(...q);
          lm.push(...par(i / ROUND, r / rings, q[0], q[2]));
          if (r && i) {
            const b = r * (ROUND + 1) + i;
            const c = b - ROUND - 1;
            if (up) idx.push(c - 1, c, b - 1, c, b, b - 1);
            else idx.push(c - 1, b - 1, c, c, b - 1, b);
          }
        }
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(lm, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      geo.userData.lmParam = new Float32Array(lm);
      const m = new THREE.Mesh(geo, mat);
      mouse.add(m);
      return m;
    };
    const rubber = std("#1f1f21", 0.74);
    const satin = std("#303134", 0.36, 0.05);
    satin.bumpMap = blasted;
    satin.bumpScale = 0.05;
    // The walls, from the foot up to the rim and over its narrow lip.
    const wall: [number, number][] = [[0.9, 0], [0.955, 0.03], [0.985, 0.12], [0.99, 0.35], [0.985, 0.62], [0.985, 0.85], [0.98, 0.95], [0.962, 0.995], [0.94, 1], [0.922, 0.985], [0.915, 0.95]];
    ringed(
      wall.length - 1,
      (a, r) => {
        const [k, h] = wall[Math.round(r * (wall.length - 1))];
        const [x, z] = edge(a);
        return [x * k, 0.0008 + h * rimAt(z), z * (0.5 + 0.5 * k)];
      },
      (a, r) => [a, r],
      rubber,
      false,
    );
    ringed(
      22,
      (a, r) => {
        const [x, z] = edge(a);
        const q = Math.max(0.002, r) * 0.93;
        return [x * q, domeAt(r, z * q), z * q];
      },
      (_a, _r, x, z) => [x / 0.064 + 0.5, z / 0.112 + 0.5],
      satin,
      true,
    );
    const topAt = (x: number, z: number) => {
      const [ex, ez] = edge(Math.atan2(z / HALF, x / 0.03));
      return domeAt(Math.min(1, Math.hypot(x, z) / Math.hypot(ex, ez) / 0.93), z);
    };
    // Button split, wheel in its slot, and the maker's mark.
    const dark = std("#0c0c0d", 0.7);
    tube(Array.from({ length: 9 }, (_, i): [number, number, number] => [0, topAt(0, -0.047 + i * 0.0042) + 0.00005, -0.047 + i * 0.0042]), 0.00034, dark, mouse, 40);
    rbox(0.0082, 0.006, 0.0205, 0.0026, dark, 0, topAt(0, -0.031) - 0.0024, -0.031, mouse).rotation.x = -0.24;
    const wheel = cyl(0.0098, 0.0098, 0.0058, std("#5a5b5e", 0.55), 0, topAt(0, -0.031) - 0.0062, -0.031, mouse, 48);
    wheel.rotation.z = Math.PI / 2;
    for (const wx of [-0.0021, 0.0021]) {
      const hoop = new THREE.Mesh(track(new THREE.TorusGeometry(0.0098, 0.0005, 8, 48)), dark);
      hoop.rotation.y = Math.PI / 2;
      hoop.position.copy(wheel.position).setX(wx);
      mouse.add(hoop);
    }
    const logo = new THREE.Mesh(
      track(new THREE.PlaneGeometry(0.0135, 0.0068)),
      track(
        new THREE.MeshBasicMaterial({
          transparent: true,
          depthWrite: false,
          map: tex(256, 128, (g, w, h) => {
            g.fillStyle = "rgba(236,236,238,0.85)";
            g.font = `500 92px ${DISPLAY}`;
            g.textAlign = "center";
            g.textBaseline = "middle";
            g.fillText("logi", w / 2, h / 2 - 6);
          }),
        }),
      ),
    );
    const LZ = 0.012;
    logo.rotation.x = -Math.PI / 2 + Math.atan2(topAt(0, LZ - 0.003) - topAt(0, LZ + 0.003), 0.006);
    logo.position.set(0, topAt(0, LZ) + 0.0003, LZ);
    mouse.add(logo);
  }

  const lampAt = [0, 1].map(() => ({ value: new THREE.Vector3() })); // where the two lamps' bulbs are
  const lensOn = { value: 1 }; // the desk lamp's brightness, for its reflection
  // ── laptop + glasses → signals ─────────────────────────────────────────
  // The silver laptop, lid shut, with a pair of black glasses resting on it.
  const lap = new THREE.Group();
  lap.position.set(0.398, TOP, -0.16);
  lap.rotation.y = -0.03;
  rig.add(lap);
  // A 15-inch Air: 340 × 238 × 11.5 mm.
  const LAP_T = 0.0115;
  macbook(0.3404, 0.2376, LAP_T, 0.0135, alloy("#d3d3d2", 0.4), std("#6f7073", 0.1, 0.8), lap).forEach((m) => markHot(m, "signals"));
  {
    // Two leads end in its left side. The thin one is the MagSafe charger, a
    // small flat head with its light on; the other, with the long plug, is
    // the monitor's USB-C. Both come round from behind the docked laptop: one
    // up over the back edge of the desk, one down from the monitor.
    const plug = std("#161719", 0.4);
    const braid = std("#1d1e21", 0.7);
    const rubberLead = std("#0f1011", 0.46);
    const MAG = -0.079;
    const USB = -0.052;
    rbox(0.0072, 0.0052, 0.0172, 0.0024, plug, -0.1737, 0.0064, MAG, lap);
    cyl(0.0019, 0.0025, 0.006, plug, -0.1798, 0.0064, MAG, lap, 20).rotation.z = Math.PI / 2;
    rbox(0.0026, 0.0026, 0.0084, 0.0012, std("#a9abad", 0.25, 0.8), -0.1709, 0.0062, USB, lap);
    rbox(0.021, 0.0062, 0.0108, 0.0028, plug, -0.1822, 0.0062, USB, lap);
    cyl(0.0024, 0.0031, 0.011, plug, -0.1975, 0.0062, USB, lap, 20).rotation.z = Math.PI / 2;
    // Paths are on the desk; bring them into the laptop's own frame.
    lap.updateMatrixWorld(true);
    const here = (x: number, y: number, z: number): [number, number, number] => {
      const v = lap.worldToLocal(new THREE.Vector3(x, y, z));
      return [v.x, v.y, v.z];
    };
    tube([here(0.03, TOP - 0.05, -0.415), here(0.045, TOP + 0.006, -0.402), here(0.09, TOP + 0.003, -0.372), here(0.135, TOP + 0.019, -0.327), here(0.163, TOP + 0.031, -0.29), here(0.186, TOP + 0.02, -0.263), [-0.196, 0.0082, MAG - 0.004], [-0.182, 0.0064, MAG]], 0.0017, braid, lap, 96);
    tube([here(0.03, TOP + 0.2, -0.315), here(0.042, TOP + 0.1, -0.335), here(0.075, TOP + 0.022, -0.34), here(0.125, TOP + 0.03, -0.305), here(0.153, TOP + 0.041, -0.273), here(0.173, TOP + 0.024, -0.247), [-0.214, 0.0078, USB - 0.003], [-0.202, 0.0062, USB]], 0.0024, rubberLead, lap, 96);
    const led = new THREE.Mesh(track(new THREE.CircleGeometry(0.0008, 12)), track(new THREE.MeshBasicMaterial({ color: "#4dff8a", toneMapped: false })));
    led.rotation.x = -Math.PI / 2;
    led.position.set(-0.1737, 0.00905, MAG);
    lap.add(led);
  }
  {
    // Black acetate glasses, folded, lying back on their arms with the
    // lenses turned up toward the chair.
    // Polished: black, with bright glints along the edges that face the lamp.
    const frame = std("#030304", 0.13);
    frame.userData.shine = [0.8, 0.8]; // how much of the lamps, and of the room, it mirrors
    const LENS = { w: 0.026, h: 0.0205, x: 0.0325 };
    const gl = new THREE.Group();
    gl.position.set(-0.052, LAP_T + 0.0162, 0.068);
    gl.rotation.order = "YXZ";
    gl.rotation.set(-0.96, 0.14, 0);
    lap.add(gl);
    /** The eye of the frame: flat along the brow and wide there, round below. */
    const eye = <T extends THREE.Path>(path: T, inset: number, sx: number) => {
      for (let i = 0; i <= 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const c = Math.cos(a);
        const v = Math.sin(a);
        const y = Math.sign(v) * Math.abs(v) ** (v > 0 ? 0.6 : 0.86) * (LENS.h - inset);
        const x = Math.sign(c) * Math.abs(c) ** 0.66 * (LENS.w - inset) * (1 + 0.075 * (y / LENS.h)) + sx * 0.0012 * (y / LENS.h);
        if (i) path.lineTo(x, y);
        else path.moveTo(x, y);
      }
      return path;
    };
    // The lenses only show what they reflect: a little of the room, more
    // toward a glancing view, and the desk lamp as a smear of light.
    const lensMat = track(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
        uniforms: { uAt: lampAt[1], uOn: lensOn },
        vertexShader: `varying vec3 vW; varying vec3 vN; void main(){
          // Domed, so the lamp shows in them near the brow.
          vN = normalize(mat3(modelMatrix) * normalize(vec3(position.x * 9.0, position.y * 18.0, 1.0)));
          vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `varying vec3 vW; varying vec3 vN; uniform vec3 uAt; uniform float uOn;
          void main(){
            vec3 v = normalize(cameraPosition - vW);
            vec3 n = normalize(vN) * sign(dot(vN, v));
            float g = clamp(1.0 - dot(n, v), 0.0, 1.0);
            float f = 0.04 + 0.96 * g * g * g * g * g;
            float at = max(dot(reflect(-v, n), normalize(uAt - vW)), 0.0);
            vec3 c = vec3(0.30, 0.25, 0.22) * f + vec3(1.0, 0.8, 0.56) * uOn * (0.12 * pow(at, 24.0) + 2.4 * smoothstep(0.989, 0.997, at));
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    [-1, 1].forEach((sx, k) => {
      const rimShape = eye(new THREE.Shape(), 0, sx);
      rimShape.holes.push(eye(new THREE.Path(), 0.0021, sx));
      const rimGeo = track(new THREE.ExtrudeGeometry(rimShape, { depth: 0.0026, bevelEnabled: true, bevelThickness: 0.0004, bevelSize: 0.0004, bevelSegments: 2 }));
      rimGeo.userData.lm = "slab";
      const lensGeo = track(new THREE.ShapeGeometry(eye(new THREE.Shape(), 0.0016, sx)));
      const r = new THREE.Mesh(rimGeo, frame);
      r.position.set(sx * LENS.x, 0, -0.0013);
      gl.add(r);
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(sx * LENS.x, 0, 0.0004);
      gl.add(lens);
      // hinge, then the arm folded across behind the lenses, one over the other
      const hx = sx * (LENS.x + LENS.w + 0.0008);
      const back = -0.02 - k * 0.0042;
      rbox(0.0045, 0.0065, 0.007, 0.0012, frame, hx, 0.011, -0.004, gl);
      tube(
        [
          [hx, 0.011, -0.006],
          [hx - sx * 0.006, 0.0108, -0.015 - k * 0.003],
          [hx - sx * 0.06, 0.0095, back],
          [hx - sx * 0.112, 0.007, back - 0.001],
          [hx - sx * 0.128, 0.001, back - 0.0015],
        ],
        0.0017,
        frame,
        gl,
        40,
      );
    });
    rbox(0.0145, 0.0036, 0.0026, 0.001, frame, 0, 0.009, 0, gl);
    hitBox(0.16, 0.06, 0.17, 0.02, LAP_T + 0.03, -0.02, "signals", lap);
  }

  // ── phone → contact ────────────────────────────────────────────────────
  // An iPhone in grey titanium, face up on the mat, showing the time.
  const phone = new THREE.Group();
  phone.position.set(-0.28, ON_MAT, 0.15);
  phone.rotation.y = 0.22;
  rig.add(phone);
  const PHONE = { w: 0.0716, d: 0.1476, t: 0.0083 };
  const phoneScr = document.createElement("canvas");
  phoneScr.width = 300;
  phoneScr.height = 620;
  const phoneTex = track(new THREE.CanvasTexture(phoneScr));
  phoneTex.colorSpace = THREE.SRGBColorSpace;
  phoneTex.anisotropy = maxAniso;
  /** Picked up: it lights, shows the wallpaper, and has a message. */
  let phoneAwake = false;
  function drawPhone() {
    const now = new Date();
    const stamp = `${phoneAwake ? "on" : "off"}${now.getHours()}:${now.getMinutes()}`;
    if (stamp === phoneKey) return;
    phoneKey = stamp;
    const g = phoneScr.getContext("2d")!;
    const w = phoneScr.width;
    const h = phoneScr.height;
    // The glass has the frame's rounded corners.
    g.clearRect(0, 0, w, h);
    g.save();
    g.beginPath();
    g.roundRect(0, 0, w, h, 40);
    g.clip();
    g.fillStyle = "#020203";
    g.fillRect(0, 0, w, h);
    if (phoneAwake) {
      // The same photograph, cropped to its peak.
      g.drawImage(paper, 60, 0, (paper.height * w) / h, paper.height, 0, 0, w, h);
      const dim = g.createLinearGradient(0, 0, 0, h);
      dim.addColorStop(0, "rgba(4,16,34,0.5)");
      dim.addColorStop(0.45, "rgba(4,16,34,0.05)");
      dim.addColorStop(1, "rgba(4,10,20,0.55)");
      g.fillStyle = dim;
      g.fillRect(0, 0, w, h);
      g.fillStyle = "rgba(244,246,250,0.9)";
      g.beginPath();
      g.roundRect(16, 436, w - 32, 84, 20);
      g.fill();
      g.fillStyle = "#1fae68";
      g.beginPath();
      g.roundRect(30, 458, 40, 40, 11);
      g.fill();
      g.textAlign = "left";
      g.fillStyle = "#fff";
      g.font = `700 22px ${DISPLAY}`;
      g.fillText("@", 39, 485);
      g.fillStyle = "#14181e";
      g.font = `700 19px ${DISPLAY}`;
      g.fillText("Page me", 84, 473);
      g.fillStyle = "#4b5563";
      g.font = `500 15px ${DISPLAY}`;
      g.fillText("Email or LinkedIn", 84, 497);
    }
    // always-on display: dimmed date and time
    g.textAlign = "center";
    g.fillStyle = phoneAwake ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.5)";
    g.font = `500 22px ${DISPLAY}`;
    g.fillText(fmtDate.format(now).replace(",", ""), w / 2, 112);
    g.fillStyle = phoneAwake ? "rgba(255,255,255,0.96)" : "rgba(255,255,255,0.66)";
    g.font = `700 88px ${DISPLAY}`;
    g.fillText(clockText(now), w / 2, 204);
    // the island
    g.fillStyle = "#000";
    g.beginPath();
    g.roundRect(w / 2 - 44, 22, 88, 26, 13);
    g.fill();
    g.restore();
    phoneTex.needsUpdate = true;
  }
  drawPhone();
  const phoneBody = slab(PHONE.w, PHONE.d, PHONE.t, 0.0115, std("#a5a6a4", 0.36, 0.7), 0, PHONE.t / 2, 0, phone, 0.0014);
  slab(PHONE.w - 0.0022, PHONE.d - 0.0022, 0.0006, 0.0105, std("#050506", 0.12), 0, PHONE.t + 0.0001, 0, phone, 0.0002);
  {
    const glass = new THREE.Mesh(track(new THREE.PlaneGeometry(PHONE.w - 0.006, PHONE.d - 0.006)), track(new THREE.MeshBasicMaterial({ map: phoneTex, toneMapped: false, transparent: true })));
    glass.rotation.x = -Math.PI / 2;
    glass.position.y = PHONE.t + 0.00048;
    phone.add(glass);
  }
  markHot(phoneBody, "contact");
  hitBox(0.11, 0.045, 0.18, 0, 0.02, 0, "contact", phone);

  // ── desk lamp (right) ──────────────────────────────────────────────────
  // IKEA gooseneck: a flared white foot, a thin white stem, a yellow
  // flexible neck bent over, a small white cone of a head, and a yellow cord
  // with an inline switch.
  const lampR = new THREE.Group();
  lampR.position.set(0.5, TOP, -0.335);
  rig.add(lampR);
  const yellow = std("#e3aa1e", 0.6);
  const lampWhite = std("#f3f1ec", 0.4);
  // 12 cm weighted foot: a low cone that flares out to a thin rim.
  lathe(
    [
      [0, 0],
      [0.059, 0],
      [0.0605, 0.0025],
      [0.0595, 0.006],
      [0.05, 0.0105],
      [0.036, 0.0165],
      [0.024, 0.0235],
      [0.015, 0.032],
      [0.0095, 0.041],
      [0.0066, 0.05],
      [0, 0.05],
    ],
    lampWhite,
    0,
    0,
    0,
    lampR,
  );
  const STEM_TOP = 0.305;
  cyl(0.006, 0.006, STEM_TOP - 0.045, lampWhite, 0, (STEM_TOP + 0.045) / 2, 0, lampR, 20);
  // The gooseneck goes up, over and down toward the keyboard: most of a half
  // circle, in a plane turned a little to the left of straight ahead.
  const NECK: [number, number, number][] = [
    [0, STEM_TOP - 0.004, 0],
    [0, STEM_TOP + 0.03, 0],
  ];
  {
    const R = 0.07;
    const dx = -0.46;
    const dz = 0.888;
    for (const deg of [30, 60, 90, 120, 150]) {
      const t = THREE.MathUtils.degToRad(deg);
      const out = R * (1 - Math.cos(t));
      NECK.push([dx * out, STEM_TOP + 0.03 + R * Math.sin(t), dz * out]);
    }
  }
  tube(NECK, 0.0064, yellow, lampR, 56);
  // The head carries on from the end of the neck.
  const headAt = new THREE.Vector3(...NECK[NECK.length - 1]);
  const headDir = headAt.clone().sub(new THREE.Vector3(...NECK[NECK.length - 2])).normalize();
  const HEAD = 0.085; // neck to mouth
  const bulbRMat = track(new THREE.MeshBasicMaterial({ color: "#fff1cf", toneMapped: false }));
  {
    const head = new THREE.Group();
    head.name = "head";
    head.position.copy(headAt);
    head.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), headDir);
    lampR.add(head);
    // A trumpet: 13 mm at the neck, 50 mm at the mouth, ending in a straight band.
    lathe(
      [
        [0.0064, -0.006],
        [0.0068, 0],
        [0.0085, 0.016],
        [0.0125, 0.034],
        [0.0185, 0.052],
        [0.0245, 0.069],
        [0.025, 0.072],
        [0.025, HEAD],
      ],
      track(new THREE.MeshStandardMaterial({ color: "#f3f1ec", roughness: 0.4, side: THREE.DoubleSide })),
      0,
      0,
      0,
      head,
      40,
    );
    // The LED sits behind a lens, a little way inside the mouth.
    const bulb = new THREE.Mesh(track(new THREE.CircleGeometry(0.0235, 32)), bulbRMat);
    bulb.rotation.x = -Math.PI / 2;
    bulb.position.y = HEAD - 0.003;
    bulb.userData.emit = "R";
    bulb.name = "bulb";
    head.add(bulb);
  }
  {
    // The cord runs along the back of the desk and drops behind it.
    tube(
      [
        [0.5, TOP + 0.005, -0.392],
        [0.43, TOP + 0.004, -0.376],
        [0.33, TOP + 0.004, -0.362],
        [0.24, TOP + 0.004, -0.37],
        [0.17, TOP + 0.004, -0.385],
        [0.14, TOP - 0.03, -0.41],
      ],
      0.0026,
      yellow,
    );
    rbox(0.07, 0.018, 0.025, 0.006, lampWhite, 0.24, TOP + 0.009, -0.37);
  }
  switchBox(0.2, 0.44, 0.24, -0.04, 0.22, 0.06, "lampR", lampR);

  scene.updateMatrixWorld(true);
  const up = (y: number, z: number) => new THREE.Vector3(0, y, z).normalize();
  hots.push(
    { id: "console", label: "monitor · unlock", pos: screen.getWorldPosition(new THREE.Vector3()), normal: new THREE.Vector3(0, 0, 1), dist: 1.2, w: 0.76 },
    { id: "aiops", label: "succulent · AIOps, still growing", pos: worldOf(plant, 0, 0.06, 0), normal: up(0.45, 0.9), dist: 0.48 },
    { id: "stack", label: "keyboard · stack", pos: worldOf(kb, 0, 0.01, 0.045), normal: up(0.76, 0.65), dist: 0.55, w: 0.37 },
    { id: "signals", label: "laptop · signals", pos: worldOf(lap, 0, 0.02, 0), normal: up(0.7, 0.72), dist: 0.8, w: 0.36 },
    { id: "contact", label: "phone · contact", pos: worldOf(phone, 0, 0.01, 0), normal: up(0.86, 0.5), dist: 0.5 },
  );

  // ── light ──────────────────────────────────────────────────────────────
  // Baked: see lightmap.ts. Four greyscale lightmaps for the room and four
  // for the desk and what is on it, one per source: the table lamp, the desk
  // lamp, the monitor and the window. The shader adds them up, each times a
  // colour that says how bright that source is now.
  const SOURCES = ["l", "r", "m", "a"] as const;
  const grey = document.createElement("canvas");
  grey.width = grey.height = 1;
  const lmTex = [0, 1].map(() =>
    SOURCES.map(() => {
      const t = track(new THREE.Texture(grey));
      t.format = THREE.RedFormat;
      t.flipY = false;
      t.generateMipmaps = false;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.channel = 1;
      return t;
    }),
  );
  const lmSlots = lmTex.map((set) => set.map((t) => ({ value: t })));
  const lmLevel = SOURCES.map(() => ({ value: new THREE.Color(0, 0, 0) }));
  // Beyond the baked light: what each surface reflects. A lightmap says how
  // much light arrives, not from where, so on its own everything looks like
  // chalk. The lamps' and the monitor's places are known, so three things are
  // worked out per pixel from the baked amounts (which already carry the
  // shadows): highlights from each lamp; the picture on the monitor mirrored
  // in anything in front of it, sharp or smeared by how rough the surface is;
  // and how fine grain in cloth, leather and paint catches the light.
  const monAt = { value: new THREE.Vector3() };
  const LM_CHUNK = `
    vec3 wPos = vWPos;
    vec3 wN = inverseTransformDirection( normal, viewMatrix );
    vec3 wG = inverseTransformDirection( nonPerturbedNormal, viewMatrix );
    vec3 wV = normalize( cameraPosition - wPos );
    // Stored as a cube root, so the dark end keeps its detail.
    vec4 lm = vec4( texture2D( tLmL, vLightMapUv ).r, texture2D( tLmR, vLightMapUv ).r, texture2D( tLmM, vLightMapUv ).r, texture2D( lightMap, vLightMapUv ).r );
    // It only has 256 steps, and on a wide smooth desk each would show as the
    // edge of a patch: half a step of noise, finer than the eye sees, hides them.
    lm = max( lm + ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0 * step( 0.004, lm ), 0.0 );
    lm = lm * lm * lm * uLmK;
    vec3 eL = lm.x * uLmL; vec3 eR = lm.y * uLmR; vec3 eM = lm.z * uLmM; vec3 eA = lm.w * uLmA;
    vec3 dL = normalize( uAtL - wPos ); vec3 dR = normalize( uAtR - wPos ); vec3 dM = normalize( uAtM - wPos );
    // Light that only grazes a surface must not flare on it.
    #define SHINE(d, m) ( min( BRDF_GGX( normalize( ( viewMatrix * vec4( d, 0.0 ) ).xyz ), geometryViewDir, normal, m ), vec3( 0.22 ) + m.specularColor * 2.2 ) * uShine.x * smoothstep( 0.0, 0.3, dot( wN, d ) ) )
    #define GRAIN(d) clamp( ( 0.35 + max( dot( wN, d ), 0.0 ) ) / ( 0.35 + max( dot( wG, d ), 0.0 ) ), 0.35, 1.8 )
    eL *= GRAIN( dL ); eR *= GRAIN( dR ); eM *= GRAIN( dM );
    // Frosted plastic: light goes in and comes out again round the edges.
    irradiance += ( eL + eR + eM + eA ) * ( 1.0 + uFrost * ( 0.15 + 1.1 * pow( 1.0 - abs( dot( wN, wV ) ), 2.0 ) ) );
    #ifdef CLOTH
      // The curtain hangs beside the open room, whose dusk comes in from the
      // left: it lights one flank of every fold and leaves the other in shade.
      float flank = max( 0.0, dot( wG, normalize( vec3( -0.78, 0.12, 0.62 ) ) ) );
      irradiance += ( uLmA * 0.55 + uLmL * 0.05 + uLmR * 0.0011 ) * 0.27 * ( 0.12 + flank * flank * 0.95 ) * smoothstep( 3.4, 0.4, wPos.y );
    #endif
    {
      // Lamps: a bulb has size, so its highlight is never tighter than it is.
      PhysicalMaterial m2 = material;
      m2.roughness = clamp( material.roughness + 0.02 / distance( uAtL, wPos ), 0.0, 1.0 );
      reflectedLight.directSpecular += eL * SHINE( dL, m2 );
      m2.roughness = clamp( material.roughness + 0.01 / distance( uAtR, wPos ), 0.0, 1.0 );
      reflectedLight.directSpecular += eR * SHINE( dR, m2 );
      // The monitor: follow the mirrored line of sight to the screen's plane.
      vec3 r = reflect( -wV, wN );
      float t = ( uAtM.z - wPos.z ) / min( r.z, -0.02 );
      vec2 hit = ( wPos + r * t - uAtM ).xy / uScr + 0.5;
      float cone = material.roughness * material.roughness * 1.5 * t / uScr.y + 0.012;
      vec2 in2 = smoothstep( vec2( -cone ), vec2( cone ), hit ) * smoothstep( vec2( -cone ), vec2( cone ), 1.0 - hit );
      float spread = 1.0 / ( 1.0 + 2.2 * cone * cone );
      vec3 seen = textureLod( tScr, clamp( hit, 0.01, 0.99 ), log2( max( 1.0, cone * 1150.0 ) ) ).rgb;
      float open = smoothstep( 0.0, 0.03, lm.z ) * smoothstep( 0.02, -0.12, r.z ) * step( uAtM.z, wPos.z );
      reflectedLight.directSpecular += seen * in2.x * in2.y * spread * open * uScrLevel * EnvironmentBRDF( normal, geometryViewDir, material.specularColor, 1.0, material.roughness );
      radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness ) * uShine.y * smoothstep( 0.0, 0.06, lm.w + lm.x * 0.5 + lm.z * 0.5 + 0.02 );
    }`;
  const LM_HEAD =
    "uniform sampler2D tLmL; uniform sampler2D tLmR; uniform sampler2D tLmM; uniform sampler2D tScr; uniform vec3 uLmL; uniform vec3 uLmR; uniform vec3 uLmM; uniform vec3 uLmA; uniform vec3 uAtL; uniform vec3 uAtR; uniform vec3 uAtM; uniform vec2 uScr; uniform float uScrLevel; uniform vec4 uLmK; uniform float uFrost; uniform vec2 uShine; varying vec3 vWPos;\n";
  const scrLevel = { value: 1 };
  function bakedLight(mat: THREE.MeshStandardMaterial, atlas: number) {
    mat.lightMap = lmTex[atlas][3];
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.tLmL = lmSlots[atlas][0];
      shader.uniforms.tLmR = lmSlots[atlas][1];
      shader.uniforms.tLmM = lmSlots[atlas][2];
      shader.uniforms.uLmL = lmLevel[0];
      shader.uniforms.uLmR = lmLevel[1];
      shader.uniforms.uLmM = lmLevel[2];
      shader.uniforms.uLmA = lmLevel[3];
      shader.uniforms.uAtL = lampAt[0];
      shader.uniforms.uAtR = lampAt[1];
      shader.uniforms.uAtM = monAt;
      shader.uniforms.uScr = { value: new THREE.Vector2(SW, SH) };
      shader.uniforms.tScr = { value: paperTex };
      shader.uniforms.uLmK = { value: new THREE.Vector4(...LM.k[atlas]) };
      shader.uniforms.uScrLevel = scrLevel;
      shader.uniforms.uFrost = { value: (mat.userData.frost as number | undefined) ?? 0 };
      shader.uniforms.uShine = { value: new THREE.Vector2(...((mat.userData.shine as [number, number] | undefined) ?? [1, 1])) };
      shader.vertexShader = "varying vec3 vWPos;\n" + shader.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n vWPos = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      if (mat.userData.sway) {
        // The curtain stirs in the draught, the hem more than the top; however
        // hard it blows, it stays this side of the wall.
        Object.assign(shader.uniforms, mat.userData.sway);
        shader.fragmentShader = "#define CLOTH\n" + shader.fragmentShader;
        shader.vertexShader = "uniform float uSway; uniform float uGust;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          transformed.z += ( sin( uSway * 0.7 + position.x * 3.2 ) * 0.008 + sin( uSway * 1.9 - position.x * 6.0 ) * 0.006 * uGust ) * ( 1.0 + uGust * 0.6 ) * ( 1.0 - 0.75 * position.y / ${CURTAIN_H.toFixed(1)} );
          transformed.z = max( transformed.z, -0.053 );`,
        );
      }
      shader.fragmentShader = LM_HEAD + shader.fragmentShader.replace("#include <lights_fragment_maps>", LM_CHUNK);
    };
    mat.customProgramCacheKey = () => (mat.userData.sway ? "baked-cloth" : "baked");
  }
  // A material used in the room and on the desk needs a copy for each lightmap.
  const lmOwner = new Map<THREE.Material, number>();
  const lmCopy = new Map<THREE.Material, THREE.MeshStandardMaterial>();
  function litMaterial(mat: THREE.MeshStandardMaterial, atlas: number) {
    const owner = lmOwner.get(mat);
    if (owner === undefined) {
      lmOwner.set(mat, atlas);
      bakedLight(mat, atlas);
      return mat;
    }
    if (owner === atlas) return mat;
    let copy = lmCopy.get(mat);
    if (!copy) {
      copy = track(mat.clone());
      bakedLight(copy, atlas);
      lmCopy.set(mat, copy);
    }
    return copy;
  }
  // Keycaps and leaves are instanced, so they cannot each have a place in the
  // lightmap. Each one is tinted with the light that reaches it instead.
  const white1 = track(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1));
  white1.needsUpdate = true;

  // Every lit mesh, in scene order: the order the lightmap data is stored in.
  type Lit = { mesh: THREE.Mesh; atlas: number; charts: Chart[]; from?: THREE.Mesh; each: number; base?: Float32Array };
  const lit: Lit[] = [];
  {
    const taken = new Set<THREE.BufferGeometry>();
    scene.traverse((o) => {
      const m = o as THREE.Mesh;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (!m.isMesh || !mat.isMeshStandardMaterial || mat.transparent) return;
      let atlas = 0;
      for (let p = m.parent; p; p = p.parent) if (p === rig) atlas = 1;
      const inst = m as THREE.InstancedMesh;
      const from = m.userData.lmFrom as THREE.Mesh | undefined;
      const charts = from ? [] : chartsOf(m.geometry);
      if (inst.isInstancedMesh) {
        mat.lightMap = white1;
        mat.lightMapIntensity = Math.PI;
        lit.push({ mesh: m, atlas, charts, each: inst.count, base: inst.instanceColor ? Float32Array.from(inst.instanceColor.array as Float32Array) : undefined });
        return;
      }
      // Two meshes sharing a geometry each need their own place in the lightmap.
      if (taken.has(m.geometry)) m.geometry = track(m.geometry.clone());
      taken.add(m.geometry);
      m.material = litMaterial(mat, atlas);
      lit.push({ mesh: m, atlas, charts, from, each: 0 });
    });
  }
  const baking = import.meta.env.DEV && new URLSearchParams(location.search).has("bake");
  if (!baking) unseen.forEach((m) => (m.visible = false));
  let layout = LM.rects;
  if (baking) {
    // Bake time: size each chart from the surface it covers and pack them.
    const sizes: [number, number][][] = [[], []];
    const where: [number, number, number][] = []; // lit index, first slot, slots
    lit.forEach((e, i) => {
      const list = sizes[e.atlas];
      const first = list.length;
      if (e.each) for (let k = 0; k < e.each * e.charts.length; k++) list.push([8, 8]);
      else if (!e.from) {
        const fixed = e.mesh.userData.lmSize as [number, number] | undefined;
        const density = (e.mesh.userData.lmDensity as number | undefined) ?? (e.atlas ? 950 : 280);
        const slabby = e.mesh.geometry.userData.lm === "slab";
        chartSpans(e.mesh.geometry, e.charts, e.mesh.matrixWorld).forEach(([su, sv], k) => {
          // The underside of a slab is rarely seen; its edge is long and plain.
          const d = density * (slabby && k === 0 ? 0.3 : 1);
          const w = fixed ? fixed[0] : Math.min(slabby && k === 2 ? 900 : 1300, Math.max(2, Math.ceil(su * d)));
          const h = fixed ? fixed[1] : Math.min(1300, Math.max(2, Math.ceil(sv * d)));
          list.push([w + 2 * PAD, h + 2 * PAD]);
        });
      }
      where.push([i, first, list.length - first]);
    });
    sizes.forEach((list, a) => {
      const big = list.map(([w, h], k) => [w * h, w, h, k]).sort((p, q) => q[0] - p[0]).slice(0, 14);
      console.info(`lightmap ${a}: ${list.length} charts, ${(list.reduce((t, [w, h]) => t + w * h, 0) / LM.size ** 2 * 100).toFixed(0)}% of the area; largest ${big.map(([, w, h]) => `${w}x${h}`).join(" ")}`);
    });
    const packed = sizes.map((list) => pack(list, LM.size));
    layout = where.map(([i, first, n]) => packed[lit[i].atlas].slice(first, first + n).flat());
  }
  const stale = !baking && (layout.length !== lit.length || lit.some((e, i) => LM.verts[i] !== e.mesh.geometry.attributes.position.count));
  if (stale) console.warn("The lightmaps do not match the scene. Re-bake (tools/bake).");
  const rectsOf = (i: number): Rect[] => {
    const flat = layout[i] ?? [];
    return Array.from({ length: flat.length / 4 }, (_, k) => flat.slice(4 * k, 4 * k + 4) as Rect);
  };
  // Lightmap coordinates that slide as the desk rises (the wall, the curtain).
  const sliding: { attr: THREE.BufferAttribute; base: Float32Array; perMetre: number; rows: THREE.BufferAttribute; skirt: number }[] = [];
  if (!stale) {
    lit.forEach((e, i) => {
      if (e.each) return;
      const geo = e.mesh.geometry;
      const n = geo.attributes.position.count;
      let uv1: Float32Array;
      if (e.from) {
        // Round the stand-in's side at the same height above the floor.
        const [x, y, w, h] = rectsOf(lit.findIndex((o) => o.mesh === e.from))[0];
        const y0 = e.mesh.getWorldPosition(new THREE.Vector3()).y;
        uv1 = new Float32Array(n * 2);
        for (let v = 0; v < n; v++) {
          uv1[2 * v] = (x + PAD + geo.attributes.uv.getX(v) * (w - 2 * PAD)) / LM.size;
          uv1[2 * v + 1] = (y + PAD + THREE.MathUtils.clamp((y0 + geo.attributes.position.getY(v)) / PROBE_H, 0, 1) * (h - 2 * PAD)) / LM.size;
        }
      } else uv1 = placeCharts(n, e.charts, rectsOf(i), LM.size);
      const attr = new THREE.BufferAttribute(uv1, 2);
      geo.setAttribute("uv1", attr);
      e.mesh.userData.lmUv = attr;
      const rise = e.mesh.userData.lmRise as number | undefined;
      if (rise) sliding.push({ attr, base: uv1.slice(), perMetre: (rectsOf(i)[0][3] - 2 * PAD) / LM.size / rise, rows: geo.attributes.position as THREE.BufferAttribute, skirt: (e.mesh.userData.lmSkirt as number | undefined) ?? 0 });
    });
  }
  /** Move the wall's and curtain's light up with the desk. */
  function slideLight(y: number) {
    for (const s of sliding) {
      // The strip hidden by the skirting board is black. It must not be
      // stretched out from behind it, so the foot of the wall starts higher.
      const k = s.skirt / UNDER;
      const foot = s.skirt ? Math.max(0, (s.skirt - k * (UNDER - y)) / (1 - k)) : 0;
      for (let v = 0; v < s.attr.count; v++) s.attr.setY(v, s.base[2 * v + 1] + (s.rows.getY(v) > 0.01 ? y : -foot) * s.perMetre);
      s.attr.needsUpdate = true;
    }
  }
  // The lightmaps themselves. Until they arrive, and if they never do, the
  // scene is lit flat.
  const lightmapsIn = Promise.all(
    ["room", "desk"].flatMap((name, a) =>
      SOURCES.map(
        (src, k) =>
          new Promise<void>((done) => {
            const img = new Image();
            img.onload = () => {
              // Drawing may have begun with the 1-pixel stand-in: drop that
              // copy, or the graphics card keeps its size and shows nothing.
              lmTex[a][k].dispose();
              lmTex[a][k].image = img;
              lmTex[a][k].needsUpdate = true;
              done();
            };
            img.onerror = () => done();
            img.src = `/lightmap/${name}-${src}.webp?v=${LM.v}`;
          }),
      ),
    ),
  );
  {
    const g = grey.getContext("2d")!;
    g.fillStyle = "#555";
    g.fillRect(0, 0, 1, 1);
    for (const t of lmTex.flat()) t.needsUpdate = true;
  }
  scene.updateMatrixWorld(true);
  const lampRest = [worldOf(lampL, 0, 0.2, 0), worldOf(lampR, headAt.x + headDir.x * HEAD, headAt.y + headDir.y * HEAD, headAt.z + headDir.z * HEAD)];
  const monRest = screen.getWorldPosition(new THREE.Vector3());
  /** The lights ride on the desk. */
  function moveLights(y: number) {
    lampRest.forEach((p, k) => lampAt[k].value.copy(p).setY(p.y + y));
    monAt.value.copy(monRest).setY(monRest.y + y);
  }
  moveLights(0);
  // How bright each source is at full, and its colour. Set by measuring the
  // photographs of the desk: orange light near the lamps, and a dusk in the
  // rest of the room that is nearer mauve than brown.
  const GAIN = [5.2, 640, 2.5, 13.5];
  const TINT = [new THREE.Color(1, 0.515, 0.21), new THREE.Color(1, 0.505, 0.2), new THREE.Color(0.72, 0.79, 0.95), new THREE.Color(1, 0.745, 0.78)];
  const DAYLIGHT = new THREE.Color(1, 0.97, 0.92);
  // A filament coming up or dying away is orange before it is yellow.
  const EMBER = new THREE.Color(1, 0.4, 0.09);
  const lightNow = [0, 0, 0, 0];
  let lightSig = "";
  const instTint = new THREE.Color();
  /** Set the four sources' levels (0..1; the window's is the daylight). */
  function setLight(L: number, R: number, S: number, day: number) {
    // By day the lamps are the same lamps, but the eye has stopped down.
    const amount = [L * (1 - 0.45 * day), R * (1 - 0.45 * day), S * (1 - 0.3 * day), 0.16 + day * 0.36];
    const key = amount.map((a) => a.toFixed(3)).join();
    if (key === lightSig) return;
    lightSig = key;
    amount.forEach((a, k) => {
      lightNow[k] = a * GAIN[k];
      lmLevel[k].value.copy(k === 3 ? instTint.copy(TINT[3]).lerp(DAYLIGHT, day) : k === 2 ? TINT[2] : instTint.copy(EMBER).lerp(TINT[k], Math.min(1, a))).multiplyScalar(lightNow[k] * Math.PI);
    });
    // The instanced meshes: each instance's own colour times its light.
    lit.forEach((e, i) => {
      if (!e.each || !e.base) return;
      const inst = e.mesh as THREE.InstancedMesh;
      const got = LM.inst[i];
      const out = inst.instanceColor!.array as Float32Array;
      for (let n = 0; n < e.each; n++) {
        instTint.setRGB(0, 0, 0);
        for (let k = 0; k < 4; k++) {
          const c = lmLevel[k].value;
          const amt = (got ? got[4 * n + k] : 0.1) / Math.PI;
          instTint.r += c.r * amt;
          instTint.g += c.g * amt;
          instTint.b += c.b * amt;
        }
        // Bright light is eased off, or the lettering on pale keys washes out.
        const ease = 1.2 / (1 + 0.42 * Math.max(instTint.r, instTint.g, instTint.b));
        instTint.multiplyScalar(ease);
        out[3 * n] = e.base[3 * n] * instTint.r;
        out[3 * n + 1] = e.base[3 * n + 1] * instTint.g;
        out[3 * n + 2] = e.base[3 * n + 2] * instTint.b;
      }
      inst.instanceColor!.needsUpdate = true;
    });
  }

  if (baking) {
    // tools/bake reads the whole scene through this: every lit mesh in world
    // space with its lightmap coordinates, and the things that give light.
    const b64 = (a: ArrayBufferView) => {
      const bytes = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
      let out = "";
      for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return btoa(out);
    };
    const shape = (mesh: THREE.Mesh, world: THREE.Matrix4, uv1: Float32Array | null) => {
      const geo = mesh.geometry;
      const n = geo.attributes.position.count;
      const pos = new Float32Array(n * 3);
      const nrm = new Float32Array(n * 3);
      const v = new THREE.Vector3();
      const nm = new THREE.Matrix3().getNormalMatrix(world);
      for (let i = 0; i < n; i++) {
        v.fromBufferAttribute(geo.attributes.position, i).applyMatrix4(world).toArray(pos, 3 * i);
        v.fromBufferAttribute(geo.attributes.normal, i).applyMatrix3(nm).normalize().toArray(nrm, 3 * i);
      }
      const idx = geo.index ? Uint32Array.from(geo.index.array) : Uint32Array.from({ length: n }, (_, i) => i);
      return { pos: b64(pos), nrm: b64(nrm), idx: b64(idx), uv: uv1 ? b64(uv1) : null };
    };
    (window as unknown as { __bake: () => unknown }).__bake = () => {
      scene.updateMatrixWorld(true);
      const meshes: unknown[] = [];
      const m4b = new THREE.Matrix4();
      lit.forEach((e, i) => {
        const mat = e.mesh.material as THREE.MeshStandardMaterial;
        const color = (mat.userData.bake as string | undefined) ?? `#${mat.color.getHexString()}`;
        const common = { i, atlas: e.atlas, color, role: (e.mesh.userData.bakeRole as string | undefined) ?? "" };
        if (e.each) {
          const inst = e.mesh as THREE.InstancedMesh;
          const per = e.charts.length;
          for (let n = 0; n < e.each; n++) {
            inst.getMatrixAt(n, m4b);
            m4b.premultiply(inst.matrixWorld);
            const rects = rectsOf(i).slice(n * per, (n + 1) * per);
            meshes.push({ ...common, kind: "target", inst: n, ...shape(inst, m4b, placeCharts(inst.geometry.attributes.position.count, e.charts, rects, LM.size)) });
          }
        } else {
          const kind = e.from ? "solid" : e.mesh.visible ? "target" : "probe";
          meshes.push({ ...common, kind, ...shape(e.mesh, e.mesh.matrixWorld, e.from ? null : (e.mesh.geometry.attributes.uv1.array as Float32Array)) });
        }
      });
      scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && m.userData.emit) meshes.push({ i: -1, atlas: -1, color: "#ffffff", role: "", kind: `emit:${m.userData.emit}`, ...shape(m, m.matrixWorld, null) });
      });
      return {
        size: LM.size,
        pad: PAD,
        rects: layout,
        verts: lit.map((e) => e.mesh.geometry.attributes.position.count),
        each: lit.map((e) => [e.each, e.charts.length]),
        meshes,
      };
    };
  }

  // ── camera ─────────────────────────────────────────────────────────────
  const home = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const want = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  const look = new THREE.Vector3();
  let aspect = 1;
  let selected: Hot | null = null;
  const tanV = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  // The close-ups' distances were set for a 30 degree lens.
  const CLOSE = Math.tan(THREE.MathUtils.degToRad(15)) / tanV;

  // How far the desk has risen above sitting height.
  let rigY = 0;
  let rigT = 0;
  let stageW = 1;
  let stageH = 1;
  const consoleHot = hots.find((h) => h.id === "console")!;
  // Where the name and job title end, with some air round them (see `resize`).
  const nameBox = { right: 0, bottom: 0 };
  const ahead = new THREE.Vector3();
  const across = new THREE.Vector3();
  const upward = new THREE.Vector3();
  const panel = new THREE.Vector3(); // the monitor's top left corner, from the camera

  function place() {
    const portrait = aspect < 0.9;
    // The detail panel sits at the bottom up to 760px wide, else on the right.
    const sheetBottom = matchMedia("(max-width: 760px)").matches;
    // The desk fills the frame, with a little room either side, seen from
    // about where the photographs were taken. The view follows the desk most
    // of the way up when it is raised.
    const dist = Math.max(1.3, portrait ? 0.62 / (tanV * aspect) : DD / 2 + 0.605 / (tanV * aspect));
    const lift = rigY * 0.8;
    // From standing height, looking down over the desk, the way it was
    // photographed: from lower down everything on it is squashed flat.
    home.look.set(0, TOP + (portrait ? 0.06 : 0.165) + lift, -0.03);
    home.pos.set(-0.03, TOP + (portrait ? 0.95 : 0.74) + lift, dist);
    // The name sits on the wall, clear of the monitor. In a window where the
    // two would meet, look a little higher, which moves the desk down.
    for (let n = 0; n < 4; n++) {
      ahead.subVectors(home.look, home.pos).normalize();
      across.crossVectors(ahead, camera.up).normalize();
      panel.copy(consoleHot.pos).add(upward.set(-PW / 2, SH / 2 + BEZEL + rigY, 0)).sub(home.pos);
      const deep = panel.dot(ahead) * tanV * 2;
      const x = (0.5 + panel.dot(across) / (deep * aspect)) * stageW;
      const y = (0.5 - panel.dot(upward.crossVectors(across, ahead)) / deep) * stageH;
      if (x > nameBox.right || y > nameBox.bottom) break;
      home.look.y += ((nameBox.bottom - y + 1) / stageH) * deep;
    }
    if (!selected) {
      want.pos.copy(home.pos);
      want.look.copy(home.look);
      return;
    }
    const h = selected;
    // The nav floats over the top of the stage.
    const bar = window.innerWidth <= 880 ? 96 : 61;
    const free0 = 1 - bar / Math.max(bar * 2, stageH);
    const p = h.pos.clone();
    p.y += rigY;
    if (h === consoleHot) {
      // Square on, with the screen filling most of the stage: the HTML
      // desktop is laid over it, so there is no panel to make room for.
      const d = Math.max(0.45, SW / (2 * tanV * aspect * 0.9), SH / (2 * tanV * 0.86 * free0));
      p.y += (1 - free0) * d * tanV; // centred in what the nav leaves
      want.look.copy(p);
      want.pos.copy(p).addScaledVector(h.normal, d);
      return;
    }
    // Far enough back that the whole object fits in the part of the view the
    // panel leaves free (all of the width above a bottom sheet, about half
    // of it beside a side panel).
    const free = sheetBottom ? 0.9 : 0.52;
    const d = Math.max(h.dist * CLOSE * (sheetBottom ? 1.3 : 1), (h.w ?? 0.2) / (2 * tanV * aspect * free));
    const right = new THREE.Vector3(h.normal.z, 0, -h.normal.x).normalize();
    const shift = new THREE.Vector3();
    if (sheetBottom) shift.y = -0.22 * 2 * d * tanV; // sheet covers the bottom half
    else shift.copy(right).multiplyScalar(0.2 * 2 * d * tanV * aspect); // panel on the right
    want.look.copy(p).add(shift);
    want.pos.copy(p).addScaledVector(h.normal, d).add(shift);
    want.pos.y = Math.max(0.35, want.pos.y);
  }

  // ── lens ───────────────────────────────────────────────────────────────
  // A mild
  // depth of field softens the room in close-ups only (the wide view is in
  // focus front to back, like the photographs); a little bloom lets the
  // lamps and the screen glow; a last pass darkens the corners slightly.
  const fine = !small;
  const target = track(new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: small ? 2 : 4 }));
  if (fine) target.depthTexture = new THREE.DepthTexture(4, 4);
  const composer = new EffectComposer(renderer, target);
  // Of the composer's two buffers the scene is always drawn in the second
  // (see `draw`). The first only takes the blurred copy: no edges to smooth.
  composer.renderTarget1.samples = 0;
  composer.renderTarget1.depthBuffer = false;
  composer.renderTarget1.depthTexture = null;
  function draw() {
    composer.readBuffer = composer.renderTarget2;
    composer.writeBuffer = composer.renderTarget1;
    composer.render();
  }
  composer.addPass(new RenderPass(scene, camera));
  // The blur needs the depth of the frame it is blurring: that is in whichever
  // buffer the composer hands the pass to read.
  class DofPass extends ShaderPass {
    render(...args: Parameters<ShaderPass["render"]>) {
      this.uniforms.tDepth.value = args[2].depthTexture;
      super.render(...args);
    }
  }
  const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }";
  const dof = new DofPass({
    uniforms: {
      tDiffuse: { value: null },
      tDepth: { value: null },
      uNear: { value: camera.near },
      uFar: { value: camera.far },
      uFocus: { value: 2 },
      uAperture: { value: 0 },
      uPx: { value: new THREE.Vector2(1, 1) },
    },
    vertexShader: VERT,
    // Each pixel gathers from a disc as wide as it is out of focus. A sample
    // only counts if it is at least that blurred itself, so sharp things do
    // not smear into the soft background behind them.
    fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tDepth;
      uniform float uNear; uniform float uFar; uniform float uFocus; uniform float uAperture; uniform vec2 uPx;
      varying vec2 vUv;
      float dist(vec2 uv){ float z = texture2D(tDepth, uv).x * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
      float coc(float d){ return min(abs(d - uFocus) / d * uAperture, 8.0); }
      void main(){
        float c0 = coc(dist(vUv));
        vec3 sum = texture2D(tDiffuse, vUv).rgb;
        // What is in focus is left exactly as it was drawn.
        if (c0 < 0.2) { gl_FragColor = vec4(sum, 1.0); return; }
        float n = 1.0;
        for (int i = 1; i <= 22; i++){
          float f = float(i);
          float r = sqrt(f / 22.0) * c0;
          vec2 uv = vUv + vec2(cos(f * 2.39996), sin(f * 2.39996)) * r * uPx;
          float w = clamp(coc(dist(uv)) - r + 1.0, 0.0, 1.0);
          sum += texture2D(tDiffuse, uv).rgb * w;
          n += w;
        }
        gl_FragColor = vec4(sum / n, 1.0);
      }`,
  });
  if (fine) composer.addPass(dof);
  let focus = 2;
  let aperture = 0;
  // Only the bulbs are brighter than white, so only they glow.
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.5, 1);
  composer.addPass(bloom);
  // The glow is added in the last pass, rather than by painting it over the
  // whole frame first, which would cost as much as drawing the frame again.
  {
    const quad = bloom.fsQuad;
    const paint = quad.render.bind(quad);
    quad.render = (r) => {
      if (quad.material !== bloom.blendMaterial) paint(r);
    };
  }
  const lens = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, tGlow: { value: null } },
    vertexShader: VERT,
    // Bright light keeps its colour, as it does in the photographs: lamplight on
    // a white desk is orange right up to the lamp. (The usual "neutral" curve
    // turns it pale.) Below that nothing is changed, so the picture on the
    // monitor looks as it should. Only the bulbs themselves burn out to white.
    fragmentShader: `uniform sampler2D tDiffuse; uniform sampler2D tGlow; varying vec2 vUv;
      vec3 film(vec3 c){
        float low = min(c.r, min(c.g, c.b));
        float peak = max(c.r, max(c.g, c.b));
        // Darken the shadows without colouring them: black things stay black.
        c *= 1.0 - (low < 0.08 ? low - 6.25 * low * low : 0.04) / max(peak, 0.0001);
        peak = max(c.r, max(c.g, c.b));
        if (peak < 0.74) return c;
        float soft = 1.0 - 0.0676 / (peak - 0.48);
        c *= soft / peak;
        return mix(c, vec3(soft), 1.0 - 1.0 / (0.045 * (peak - soft) + 1.0) + 0.8 * smoothstep(4.5, 8.0, peak));
      }
      void main(){
        // To the screen's colours first, then the finishing, all in one pass.
        vec4 glow = texture2D(tGlow, vUv);
        gl_FragColor = vec4(film(texture2D(tDiffuse, vUv).rgb + glow.rgb * glow.a), 1.0);
        #include <colorspace_fragment>
        vec4 c = gl_FragColor;
        vec2 d = vUv - 0.5;
        c.rgb *= mix(1.0, 0.76, smoothstep(0.2, 0.95, dot(d, d) * 2.2));
        // A print's curve: deeper shadows, cool in the dark and warm in the light.
        float l = dot(c.rgb, vec3(0.299, 0.587, 0.114));
        c.rgb = mix(c.rgb, c.rgb * c.rgb * (3.0 - 2.0 * c.rgb), 0.1);
        c.rgb += mix(vec3(-0.004, 0.0, 0.009), vec3(0.008, 0.002, -0.008), smoothstep(0.05, 0.7, l));
        // Dither, finer than the eye can see: without it, soft light on a wall falls into bands.
        vec2 q = gl_FragCoord.xy;
        float n = fract(52.9829189 * fract(dot(q, vec2(0.06711056, 0.00583715)))) + fract(52.9829189 * fract(dot(q + 47.0, vec2(0.06711056, 0.00583715)))) - 1.0;
        c.rgb += n / 255.0;
        gl_FragColor = c;
      }`,
  });
  lens.uniforms.tGlow.value = bloom.renderTargetsHorizontal[0].texture;
  composer.addPass(lens);

  // How many pixels to draw. 1 is about 2.8 million a frame, which most
  // computers manage; `pace` raises it while frames keep coming on time, up to
  // every pixel the screen has, and lowers it when they do not. Close-ups are
  // blurred behind, which costs more, so they have a level of their own, never
  // finer than the wide view's. What it settles on is where the next visit
  // starts, and what proved too much is not tried again for three days.
  const QMAX = 1.6;
  const WIDE = 0;
  const CLOSE_UP = 1;
  const level = [reduced ? QMAX : 1, QMAX];
  const ceiling = [QMAX, QMAX];
  let mode = WIDE;
  const quality = () => (mode === WIDE ? level[WIDE] : Math.min(level[WIDE], level[CLOSE_UP]));
  /** Nothing left to gain: the screen has no more pixels, or this is plenty. */
  let atFull = false;
  const today = Math.floor(Date.now() / 864e5);
  let failedOn = 0;
  try {
    const [wide, close, day] = (localStorage.getItem("rack-quality") ?? "").split(",").map(Number);
    if (wide) level[WIDE] = Math.min(QMAX, Math.max(0.5, wide));
    if (close) level[CLOSE_UP] = Math.min(QMAX, Math.max(0.5, close));
    failedOn = day || 0;
    if (today - failedOn < 3) level.forEach((q, i) => (ceiling[i] = q));
  } catch {
    /* storage blocked */
  }
  let stillSig = "";
  let stillAt = 0;
  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return;
    stageW = w;
    stageH = h;
    aspect = w / h;
    // A big, dense screen (4K at 2x) would mean eight million pixels a frame,
    // so there is a ceiling. An ordinary screen may be drawn finer than it is:
    // shrunk to fit, thin lines and small type come out cleaner.
    const dpr = window.devicePixelRatio || 1;
    const start = Math.min(dpr, small ? 1.5 : 2, Math.sqrt(2.8e6 / (w * h)));
    const most = Math.min(2, Math.max(dpr, small ? 1 : 1.5), Math.sqrt(6.5e6 / (w * h)));
    atFull = start * quality() >= most;
    renderer.setPixelRatio(Math.max(0.75, Math.min(most, start * quality())));
    renderer.setSize(w, h, false);
    const pr = renderer.getPixelRatio();
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    // The glow round the bulbs is soft: a quarter of the pixels do.
    bloom.setSize(Math.round((w * pr) / 2), Math.round((h * pr) / 2));
    // Blur is set in pixels of a 900px-tall frame, so it looks the same at any size.
    const ph = h * renderer.getPixelRatio();
    dof.uniforms.uPx.value.set(ph / 900 / (w * renderer.getPixelRatio()), 1 / 900);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    const name = stage.querySelector(".ident")?.getBoundingClientRect();
    const box = stage.getBoundingClientRect();
    if (name) Object.assign(nameBox, { right: name.right - box.left + 22, bottom: name.bottom - box.top + 14 });
    place();
    dirty = true;
    stillSig = "";
  }

  // ── interaction ────────────────────────────────────────────────────────
  const ray = new THREE.Raycaster();
  const ptr = new THREE.Vector2(0, 0);
  const par = new THREE.Vector2(0, 0);
  const byId = (id: string | null) => hots.find((h) => h.id === id) ?? null;

  // The things that switch: both lamps and the desk's motor.
  let lampROn = true;
  let lampRLevel = 1;
  let lampLOn = true;
  let lampLLevel = 1;
  let deskUp = false;
  let overToggle: string | null = null;
  /** The key under the pointer: it goes down as if a finger were on it. */
  let overKey = -1;
  let overHot: string | null = null;
  // Air moved by the pointer or the desk; the curtain and the plant feel it.
  let gust = 0;
  const toggleHint = (t: string) =>
    t === "lampR"
      ? `desk lamp · switch ${lampROn ? "off" : "on"}`
      : t === "lampL"
        ? `table lamp · switch ${lampLOn ? "off" : "on"}`
        : `standing desk · ${deskUp ? "lower it" : "raise it"}`;
  function toggle(t: string) {
    if (t === "lampR") lampROn = !lampROn;
    else if (t === "lampL") lampLOn = !lampLOn;
    else if (t === "desk") deskUp = !deskUp;
    dirty = true;
  }
  // The visitor's own keyboard works the one on the desk.
  function onKeyDown(e: KeyboardEvent) {
    endIntro();
    const i = codeToKey.get(e.code);
    if (i === undefined) return;
    held.set(i, time);
    keyDown[i] = 1;
    dirty = true;
  }
  function onKeyUp(e: KeyboardEvent) {
    const i = codeToKey.get(e.code);
    // The OS swallows key-ups while Cmd is down; letting go of it frees all.
    if (e.key === "Meta") held.clear();
    else if (i !== undefined) held.delete(i);
    dirty = true;
  }
  const onBlur = () => held.clear();
  const orbit = { yaw: 0, pitch: 0, nowYaw: 0, nowPitch: 0 };
  let drag: { x: number; y: number; id: number; moved: boolean } | null = null;
  let dragged = false;

  function pickRaw(e: PointerEvent | MouseEvent) {
    const r = canvas.getBoundingClientRect();
    ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ptr, camera);
    const hit = ray.intersectObjects(hitTargets, false)[0];
    overKey = hit?.object === caps ? (hit.instanceId ?? -1) : -1;
    return hit?.object ?? null;
  }
  function clearHover() {
    canvas.style.cursor = "";
    on.hover(null, 0, 0);
  }
  function onDown(e: PointerEvent) {
    if (e.button !== 0) return;
    // A press during the opening skips it, and does nothing else.
    const skipped = introOn;
    endIntro();
    drag = { x: e.clientX, y: e.clientY, id: e.pointerId, moved: false };
    dragged = skipped;
  }
  function onMove(e: PointerEvent) {
    // At the computer the view stays square on to the screen.
    if (drag && e.pointerId === drag.id && selected !== consoleHot) {
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      // A sideways drag looks around the desk. On touch, a mostly vertical
      // drag is the page scrolling, so it is left alone.
      if (!drag.moved && Math.hypot(dx, dy) > 6 && (e.pointerType !== "touch" || Math.abs(dx) > Math.abs(dy))) {
        drag.moved = true;
        dragged = true;
        canvas.setPointerCapture?.(e.pointerId);
        on.hover(null, 0, 0);
      }
      if (drag.moved) {
        orbit.yaw = THREE.MathUtils.clamp(orbit.yaw - dx * 0.0045, -0.7, 0.7);
        orbit.pitch = THREE.MathUtils.clamp(orbit.pitch + dy * 0.003, -0.3, 0.38);
        drag.x = e.clientX;
        drag.y = e.clientY;
        canvas.style.cursor = "grabbing";
        dirty = true;
        return;
      }
    }
    if (e.pointerType === "touch" || introOn) return;
    const o = pickRaw(e);
    const h = o?.userData.hot ? byId(o.userData.hot) : null;
    overToggle = (o?.userData.toggle as string | undefined) ?? null;
    gust = Math.min(1.6, gust + Math.abs(ptr.x - par.x) * 0.9);
    overHot = h?.id ?? null;
    par.copy(ptr);
    canvas.style.cursor = h || overToggle ? "pointer" : selected === consoleHot ? "" : "grab";
    on.hover(overToggle ? toggleHint(overToggle) : h && h !== selected ? h.label : null, e.clientX, e.clientY);
    dirty = true;
  }
  function onUp(e: PointerEvent) {
    if (drag && e.pointerId === drag.id) drag = null;
  }
  function onLeave() {
    clearHover();
    overToggle = null;
    overKey = -1;
    overHot = null;
    par.set(0, 0);
    dirty = true;
  }
  function onClick(e: MouseEvent) {
    // The click that ends a drag is not a choice.
    if (dragged) {
      dragged = false;
      return;
    }
    const o = pickRaw(e);
    on.hover(null, 0, 0);
    const t = o?.userData.toggle as string | undefined;
    if (t) {
      toggle(t);
      // Under a mouse the hint stays up and now says the opposite.
      if (overToggle) on.hover(toggleHint(t), e.clientX, e.clientY);
      return;
    }
    const h = o?.userData.hot ? byId(o.userData.hot) : null;
    // A second click on the monitor (a double-click, or an impatient one
    // while it unlocks) is not a request to leave it.
    if (h === consoleHot && selected === consoleHot) return;
    on.select(h && h !== selected ? h.id : null);
  }
  canvas.addEventListener("pointerdown", onDown);
  canvas.addEventListener("pointermove", onMove);
  canvas.addEventListener("pointerup", onUp);
  canvas.addEventListener("pointercancel", onUp);
  canvas.addEventListener("pointerleave", onLeave);
  canvas.addEventListener("click", onClick);
  const onWheel = () => endIntro();
  canvas.addEventListener("wheel", onWheel, { passive: true });
  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onBlur);
  // After a lost GPU context comes back, the reduced-motion path (which only
  // draws on change) needs telling that the canvas is blank.
  const onRestore = () => {
    dirty = true;
    stillSig = "";
  };
  canvas.addEventListener("webglcontextrestored", onRestore);

  // ── loop ───────────────────────────────────────────────────────────────
  // Dark theme is the evening in the photos; the light theme opens the curtain.
  let day = document.documentElement.getAttribute("data-theme") === "light" ? 1 : 0;
  const themeWatch = new MutationObserver(() => (dirty = true));
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });

  let visible = true;
  const io = new IntersectionObserver((es) => {
    visible = es[0].isIntersecting;
  });
  io.observe(stage);
  const ro = new ResizeObserver(resize);
  ro.observe(stage);
  // Keeps the clocks current under reduced motion.
  const minute = window.setInterval(() => (dirty = true), 20_000);

  // ── the opening ────────────────────────────────────────────────────────
  // It opens inside the photograph, filling the stage: the Annapurna range
  // from Poon Hill, moving. Then the camera draws back, and the mountains
  // turn out to be the monitor on a desk in Ottawa. The lamps come up, the
  // clock appears and a ripple crosses the keys. Any click, key or scroll
  // ends it at once. Seen once a visit; after that a short version plays.
  const HOLD = 1.5; // in the mountains
  const PULL = 3.0; // back to the desk
  let introT = reduced ? HOLD + PULL : 0;
  let introOn = !reduced;
  let introRate = 1;
  /** Seconds since the desk came into view; what comes on, comes on by this. */
  let room = reduced ? 99 : 0;
  try {
    if (sessionStorage.getItem("rack-seen")) {
      introT = HOLD * 0.7;
      introRate = 1.7;
    }
    sessionStorage.setItem("rack-seen", "1");
  } catch {
    /* storage blocked: the full version */
  }
  /** The push into the picture at the start, let go as the camera leaves. */
  const smoothDive = () => 0.05 + 0.05 * Math.min(1, introT / HOLD) - 0.1 * smooth(THREE.MathUtils.clamp((introT - HOLD) / 1.6, 0, 1));
  function endIntro() {
    if (!introOn) return;
    introOn = false;
    stage.dataset.act = "desk";
    room = Math.max(room, 1.2);
  }
  const peak = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  /** Where the camera must be for the photograph to cover the whole stage. */
  function atPeak() {
    peak.look.copy(consoleHot.pos);
    const d = Math.min(SW / (2 * tanV * aspect), SH / (2 * tanV)) * 0.94;
    peak.pos.copy(peak.look);
    peak.pos.z += d;
  }

  resize();
  // The camera proper. What is drawn adds a little life to it (see below).
  const cam = home.pos.clone();
  look.copy(home.look);
  if (introOn) {
    atPeak();
    cam.copy(peak.pos);
    look.copy(peak.look);
    stage.dataset.act = "peak";
  } else stage.dataset.act = "desk";
  if (introOn) uiShow = 0;
  const camV = new THREE.Vector3();
  const lookV = new THREE.Vector3();
  const goal = new THREE.Vector3();
  /** Move `v` to `to` like a heavy thing on a damped spring: it starts gently and lands without a bump. */
  function glide(v: THREE.Vector3, to: THREE.Vector3, vel: THREE.Vector3, st: number, dt: number) {
    const w = 2 / st;
    const x = w * dt;
    const e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    for (const c of ["x", "y", "z"] as const) {
      const d = v[c] - to[c];
      const tmp = (vel[c] + w * d) * dt;
      vel[c] = (vel[c] - w * tmp) * e;
      v[c] = to[c] + (d + tmp) * e;
    }
  }
  const smooth = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  let arc = 0;
  let life = 0;
  let alive = 0;
  let dive = 0;
  let pick = 0; // the phone, 0 on the mat to 1 in hand
  let pickV = 0;
  let open = 0; // the plant, spread when looked at
  let waveAt = reduced ? -9 : 99; // when the ripple over the keys began, in room time
  let waveX = 0.5;
  let sway = 0;

  const orbitOff = new THREE.Vector3();
  const corner = new THREE.Vector3();
  /** The screen's outline on the stage, from its four corners. */
  function screenRect(): ScreenRect {
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      corner.set((sx * SW) / 2, (sy * SH) / 2, 0);
      screen.localToWorld(corner).project(camera);
      const x = (corner.x * 0.5 + 0.5) * stageW;
      const y = (-corner.y * 0.5 + 0.5) * stageH;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  }
  const clock = new THREE.Clock();
  let time = 0;
  let raf = 0;
  let settle = 0;
  function frame() {
    raf = requestAnimationFrame(frame);
    if (!visible || document.hidden) {
      clock.getDelta();
      return;
    }
    const dt = Math.min(clock.getDelta(), 0.05);
    time += dt;
    if (reduced) {
      // Reduced motion: no ambient animation; draw only when something changed.
      if (!dirty && settle <= 0) return;
      if (dirty) settle = 1.2;
      settle -= dt;
      dirty = false;
    }
    const using = selected === consoleHot;

    // The desk motor: a steady climb, eased at both ends. The camera, the
    // power lead and the controller's read-out all follow it.
    const rigWant = deskUp ? 1 : 0;
    if (rigT !== rigWant) {
      rigT = reduced ? rigWant : THREE.MathUtils.clamp(rigT + (Math.sign(rigWant - rigT) * dt) / 2.8, 0, 1);
      rigY = RISE * rigT * rigT * (3 - 2 * rigT);
      rig.position.y = rigY;
      hangLead(rigY);
      legMid.position.y = rigY / 2;
      slideLight(rigY);
      moveLights(rigY);
      gust = Math.min(1.2, gust + dt * 1.5);
      place();
    }

    // First visit to the monitor: the password goes in a key at a time,
    // then it unlocks.
    if (using && !unlocked && unlockAt >= 0) {
      const since = time - unlockAt;
      const n = reduced ? 8 : THREE.MathUtils.clamp(Math.floor((since - 0.35) / 0.07), 0, 8);
      if (n > typed) {
        typed = n;
        keyDown[letterKeys[(Math.random() * letterKeys.length) | 0]] = 1;
      }
      if (reduced || since > 1.1) {
        unlocked = true;
        consoleHot.label = "monitor · use the computer";
      }
    }

    // camera
    const px = selected || reduced ? 0 : par.x * 0.08;
    const py = selected || reduced ? 0 : par.y * 0.04;
    // The dragged view eases back to centre once the visitor lets go, and
    // snaps back when they sit down at the computer.
    if (!drag?.moved || using) {
      const back = reduced || using ? 0 : Math.exp(-dt * 0.35);
      orbit.yaw *= back;
      orbit.pitch *= back;
    }
    const ko = reduced ? 1 : 1 - Math.exp(-dt * 9);
    orbit.nowYaw += (orbit.yaw - orbit.nowYaw) * ko;
    orbit.nowPitch += (orbit.pitch - orbit.nowPitch) * ko;
    orbitOff.copy(want.pos).sub(want.look);
    const flat = Math.hypot(orbitOff.x, orbitOff.z);
    const len = orbitOff.length();
    const yaw0 = Math.atan2(orbitOff.x, orbitOff.z) + orbit.nowYaw;
    const pitch0 = Math.min(1.45, Math.atan2(orbitOff.y, flat) + orbit.nowPitch);
    orbitOff.set(Math.sin(yaw0) * Math.cos(pitch0) * len, Math.sin(pitch0) * len, Math.cos(yaw0) * Math.cos(pitch0) * len);
    goal.copy(want.look).add(orbitOff);
    goal.x += px;
    goal.y += py;
    // Stay in front of the wall however far the view is dragged.
    goal.z = Math.max(goal.z, WALL_Z + 0.3);
    if (introOn) {
      introT += dt * introRate;
      const t = THREE.MathUtils.clamp((introT - HOLD) / PULL, 0, 1);
      const e = smooth(t);
      atPeak();
      // Drawing back starts slowly, so the frame of the monitor slides in as
      // a surprise; it swings a little to the left on the way.
      cam.lerpVectors(peak.pos, home.pos, e);
      // Even speed to the eye: the distance to the screen grows by ratio. (Not
      // z itself, which is behind zero on a very wide window.)
      const near = peak.pos.z - peak.look.z;
      cam.z = peak.look.z + near * Math.pow((home.pos.z - peak.look.z) / near, e);
      cam.x -= Math.sin(e * Math.PI) * 0.1;
      cam.y += Math.sin(e * Math.PI) * 0.05;
      look.lerpVectors(peak.look, home.look, smooth(Math.min(1, t * 1.1)));
      if (t > 0.2 && stage.dataset.act === "peak") stage.dataset.act = "desk";
      if (t > 0.34) room += dt * introRate;
      if (t >= 1) introOn = false;
    } else {
      room += dt;
      if (reduced) {
        cam.copy(goal);
        look.copy(want.look);
      } else {
        glide(cam, goal, camV, drag?.moved ? 0.16 : 0.36, dt);
        glide(look, want.look, lookV, drag?.moved ? 0.16 : 0.3, dt);
      }
      cam.z = Math.max(cam.z, WALL_Z + 0.3);
    }
    // On top of that, a held camera: it rises a touch as it travels, leans
    // into a sideways move, and is never quite still. None of it at the
    // computer, where the desktop has to sit exactly on the screen.
    camera.position.copy(cam);
    if (!reduced) {
      const speed = Math.hypot(camV.x, camV.z);
      arc += ((using ? 0 : Math.min(0.06, speed * 0.05)) - arc) * (1 - Math.exp(-dt * 6));
      alive += ((using ? 0 : introOn ? 0.5 : 1) - alive) * (1 - Math.exp(-dt * 4));
      camera.position.y += arc + (Math.sin(time * 0.53) * 0.0022 + Math.sin(time * 0.91 + 1) * 0.0011) * alive;
      camera.position.x += (Math.sin(time * 0.41 + 2) * 0.003 + Math.sin(time * 0.77) * 0.0012) * alive;
    }
    camera.lookAt(look);
    if (!reduced && !using) camera.rotateZ(THREE.MathUtils.clamp(-camV.x * 0.02, -0.03, 0.03));

    // Once the camera has arrived at the unlocked screen, the HTML desktop
    // goes over it and is kept glued to it from then on.
    const arrived = !introOn && cam.distanceTo(want.pos) < 0.035 && Math.abs(orbit.nowYaw) + Math.abs(orbit.nowPitch) < 0.02;
    const show = using && unlocked && (osOn || arrived);
    if (show) {
      camera.updateMatrixWorld();
      on.screen(screenRect());
    } else if (osOn) on.screen(null);
    osOn = show;

    // Keys spring back.
    {
      const kk = reduced ? 1 : 1 - Math.exp(-dt * 26);
      let moved = false;
      for (let i = 0; i < keyDown.length; i++) {
        const since = held.get(i);
        if (since !== undefined && time - since > 2.5) held.delete(i);
        // A ripple runs out across the board from where it began.
        const away = Math.hypot(keys[i].x - waveX * KEYS_W, (keys[i].r - 2.5) * 1.4);
        const crest = (room - waveAt) * 15 - away;
        const to = held.has(i) || i === overKey || (crest > 0 && crest < 1.6) ? 1 : 0;
        if (keyDown[i] !== to) {
          keyDown[i] += (to - keyDown[i]) * kk;
          if (Math.abs(to - keyDown[i]) < 0.02) keyDown[i] = to;
        }
        if (keyDown[i] !== keySeat[i]) {
          seatKey(i);
          moved = true;
        }
      }
      if (moved) caps.instanceMatrix.needsUpdate = true;
    }

    // Light. In the opening the mountains light the room on their own. Then
    // the table lamp stutters and catches, and the desk lamp follows.
    const wantDay = document.documentElement.getAttribute("data-theme") === "light" ? 1 : 0;
    day += (wantDay - day) * (reduced ? 1 : 1 - Math.exp(-dt * 4));
    // Lamps come up faster than they die away.
    const warm = (now: number, on: boolean) => now + ((on ? 1 : 0) - now) * (reduced ? 1 : 1 - Math.exp(-dt * (on ? 9 : 5)));
    lampLLevel = warm(lampLLevel, lampLOn && room > 0.35 && (room > 0.95 || Math.sin(room * 47) > 0.1));
    lampRLevel = warm(lampRLevel, lampROn && room > 1.25);
    const L = lampLLevel;
    const R = lampRLevel;
    const S = 1;
    setLight(L, R, S, day);
    scene.environmentIntensity = 0.1 + 0.3 * L + 0.25 * R + day * 0.25;
    shadeMat.uniforms.uL.value = L;
    lensOn.value = R;
    bars.material.color.setScalar(2.4 * (1 - day));
    shadeMat.uniforms.uRoom.value = 0.05 + 0.1 * R + day * 0.45;
    bulbLMat.color.setRGB(0.16 + 1.7 * L, 0.14 + 1.2 * L * (0.5 + 0.5 * L), 0.1 + 0.5 * L * L);
    bulbRMat.color.setRGB(0.2 + 9.5 * R, 0.18 + 7.4 * R * (0.5 + 0.5 * R), 0.14 + 4.6 * R * R);
    if (!reduced && waveAt === 99 && room > 1.7) waveAt = room;

    // The photograph lives, except while the desktop is laid over it.
    if (!reduced && !osOn) life += dt;
    uiShow = reduced ? 1 : uiShow + ((introOn && room < 0.9 ? 0 : uiWant) - uiShow) * (1 - Math.exp(-dt * 7));
    dive += ((introOn ? smoothDive() : using && !unlocked ? 0.02 : 0) - dive) * (reduced ? 1 : 1 - Math.exp(-dt * 5));
    screenMat.uniforms.uTime.value = life;
    screenMat.uniforms.uLife.value = reduced || !depthTex.image ? 0 : 1;
    screenMat.uniforms.uUi.value = uiShow;
    screenMat.uniforms.uDive.value = dive;
    screenMat.uniforms.uView.value.set(
      THREE.MathUtils.clamp((camera.position.x - consoleHot.pos.x) / SW, -1.1, 1.1) + (introOn ? Math.sin(introT * 0.5) * 0.25 : 0),
      THREE.MathUtils.clamp((camera.position.y - consoleHot.pos.y - rigY) / SW, -0.6, 0.6),
    );

    // Things on the desk answer: the phone is picked up, the plant opens.
    if (!reduced) {
      const held1 = selected?.id === "contact" ? 1 : 0;
      pickV += ((held1 - pick) * 60 - pickV * 11) * dt;
      pick += pickV * dt;
      open += ((selected?.id === "aiops" ? 1 : overHot === "aiops" ? 0.4 : 0) - open) * (1 - Math.exp(-dt * 4));
      gust *= Math.exp(-dt * 1.1);
      if (!osOn) poseLeaves(THREE.MathUtils.clamp((room - 0.9) / 1.3, 0, 1), 1 + gust * 2.5, open, time);
    } else pick = 0;
    phone.position.y = ON_MAT + Math.max(0, pick) * 0.05;
    phone.rotation.x = pick * 0.42;
    phone.rotation.z = pick * -0.05;
    const wake = reduced ? selected?.id === "contact" : pick > 0.25;
    if (wake !== phoneAwake) phoneAwake = wake;
    (scene.background as THREE.Color).copy(bgDark).lerp(bgLight, day);
    (scene.fog as THREE.Fog).color.copy(scene.background as THREE.Color);

    // The curtain moves a little in the draught.
    sway += dt * (1 + gust * 0.8);
    air.uSway.value = reduced ? 0 : sway;
    air.uGust.value = reduced ? 0 : gust;

    drawScreen();
    drawPhone();
    // At the computer the desktop covers the scene and nothing in it moves:
    // once the picture has stopped changing, stop drawing it.
    const sig = osOn ? `${screenKey}|${lightSig}|${rigY.toFixed(4)}|${camera.position.toArray().map((v) => v.toFixed(4))}` : "";
    if (sig && sig === stillSig) {
      if (time - stillAt > 0.5) return;
    } else {
      stillSig = sig;
      stillAt = time;
    }
    if (fine) {
      // Pull focus to whatever the camera is looking at. The lens is only
      // opened for close-ups; the wide view stays sharp throughout.
      const kf = reduced ? 1 : 1 - Math.exp(-dt * 5);
      // (The phone is picked up, a little nearer than where it lay.)
      focus += (camera.position.distanceTo(look) - Math.max(0, pick) * 0.043 - focus) * kf;
      aperture += ((selected && !using ? 11 : 0) - aperture) * kf;
      dof.enabled = aperture > 0.4;
      dof.uniforms.uFocus.value = focus;
      dof.uniforms.uAperture.value = aperture;
    }
    // Before drawing: a change of size wipes the canvas, and must be drawn over
    // before the browser shows it.
    pace();
    draw();
  }

  // ── pace ───────────────────────────────────────────────────────────────
  // Watches how long frames really take, forty at a time, by the middle one,
  // so one hiccup does not count. A browser never shows how much time was left
  // over, so the only way to know if a device can do more is to try: while all
  // is calm it draws finer for forty frames, and goes back if they came later
  // than before. When frames fall behind a smooth 55 a second it gives up
  // sharpness, a step at a time.
  const spans: number[] = [];
  let lastFrame = 0;
  let skipFrames = 20; // the first frames compile shaders
  let best = Infinity; // the quickest pace seen: the screen's own, usually
  let triedFrom = 0; // while trying a finer frame: what to go back to
  let calm = 0; // groups in a row that were on time
  let rough = 0; // and that were not quite
  const meter = new URLSearchParams(location.search).has("fps") ? document.createElement("div") : null;
  if (meter) {
    // ?fps on the address shows the numbers, for checking a real machine.
    meter.style.cssText = "position:absolute;left:12px;bottom:12px;z-index:9;font:12px/1.5 monospace;color:#9dffc4;background:rgba(0,0,0,.72);padding:8px 10px;border-radius:6px;white-space:pre;pointer-events:none";
    stage.append(meter);
    track({ dispose: () => meter.remove() });
  }
  const gpu = () => {
    const gl = renderer.getContext();
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 60);
  };
  function remember() {
    try {
      localStorage.setItem("rack-quality", `${level[WIDE].toFixed(2)},${level[CLOSE_UP].toFixed(2)},${failedOn}`);
    } catch {
      /* storage blocked */
    }
  }
  /** Start counting afresh: what came before was drawn differently. */
  function recount(skip: number) {
    spans.length = 0;
    calm = rough = 0;
    skipFrames = skip;
  }
  function tooMuch(q: number) {
    level[mode] = ceiling[mode] = q;
    triedFrom = 0;
    failedOn = today;
    remember();
  }
  function pace() {
    const now = performance.now();
    const span = now - lastFrame;
    lastFrame = now;
    const was = quality();
    if (renderer.getContext().isContextLost()) {
      // Nothing is being drawn, so nothing is late. If it was lost to a try, the try failed.
      if (triedFrom) {
        tooMuch(triedFrom);
        resize();
      }
      return recount(20);
    }
    const m = fine && selected && selected !== consoleHot ? CLOSE_UP : WIDE;
    if (m !== mode) {
      // A try that was cut short proved nothing.
      if (triedFrom) level[mode] = triedFrom;
      triedFrom = 0;
      mode = m;
      if (quality() !== was) resize();
      return recount(6);
    }
    if (span > 400 || skipFrames-- > 0) return;
    spans.push(span);
    if (spans.length < 40) return;
    const sorted = spans.splice(0).sort((a, b) => a - b);
    const middle = sorted[20];
    if (meter) {
      const px = renderer.getDrawingBufferSize(new THREE.Vector2());
      meter.textContent = `${(1000 / middle).toFixed(0)} fps   slowest 5%: ${sorted[38].toFixed(0)} ms\n${px.x} x ${px.y}   sharpness ${Math.round((100 * renderer.getPixelRatio()) / (window.devicePixelRatio || 1))}% of this screen${triedFrom ? ", trying" : ""}\n${gpu()}`;
    }
    // (It drifts up a little each time, in case the window moved to a slower screen.)
    best = Math.min(best * 1.02, middle);
    const skips = sorted[36] > best * 1.7; // a tenth of the frames came a beat late
    const late = skips || middle > Math.min(18.2, best * 1.25);
    rough = skips ? rough + 1 : 0;
    calm = late || introOn || drag || (selected && mode === WIDE) ? 0 : calm + 1;
    if (triedFrom) {
      if (late) tooMuch(triedFrom);
      else {
        // It held.
        triedFrom = 0;
        remember();
      }
    } else if (middle > 18.2 && was > 0.5) {
      // Straight to about where it needs to be, then finer steps. Frames come
      // on the screen's beat, so just missing it looks like twice the work:
      // from above 1, never below 1 in one go.
      tooMuch(Math.max(was > 1 ? 1 : 0.5, was * Math.max(0.72, Math.min(0.92, Math.sqrt(16.4 / middle)))));
    } else if (rough > 2 && was > 1) {
      tooMuch(Math.max(1, was / 1.2));
    } else if (calm > 1 && !atFull && was < Math.min(ceiling[mode], mode === WIDE ? QMAX : level[WIDE])) {
      triedFrom = was;
      level[mode] = Math.min(ceiling[mode], was * 1.2);
    }
    if (quality() === was) return;
    resize();
    recount(6);
  }
  // Wait for the baked light and the photograph, but not for ever.
  await Promise.race([Promise.all([lightmapsIn, photoIn]), new Promise((done) => setTimeout(done, 6000))]);
  // Nothing but the groups moves: no need to work out each part's place again
  // every frame.
  scene.updateMatrixWorld(true);
  scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) o.matrixAutoUpdate = false;
  });
  // What metal and glass reflect all round: this very room, photographed once
  // from the middle of the desk with the lamps on. The lamps' and the
  // monitor's own reflections are done per pixel (above), so they are hidden.
  {
    const hide = [screen, bulbL, lampR.getObjectByName("bulb")!];
    hide.forEach((o) => (o.visible = false));
    const bg = scene.background;
    scene.background = new THREE.Color("#3d332b"); // the unlit half of the room
    setLight(1, 1, 1, 0);
    scrLevel.value = 0;
    shadeMat.uniforms.uL.value = 1;
    const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
    const eye = new THREE.CubeCamera(0.03, 12, cube);
    eye.position.set(0.05, TOP + 0.3, 0.2);
    scene.add(eye);
    eye.update(renderer, scene);
    scene.remove(eye);
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = track(pmrem.fromCubemap(cube.texture).texture);
    pmrem.dispose();
    cube.dispose();
    scene.background = bg;
    scrLevel.value = 1;
    hide.forEach((o) => (o.visible = true));
    lightSig = "";
  }
  frame();

  return {
    select(id) {
      const next = byId(id);
      if (next) endIntro();
      if (next?.id === "stack") waveAt = room + 0.25;
      // Sitting down at a locked monitor starts the unlock; walking away
      // before it finishes leaves it locked.
      if (!unlocked) {
        unlockAt = next === consoleHot ? (selected === consoleHot ? unlockAt : time) : -1;
        if (next !== consoleHot) typed = 0;
      }
      selected = next;
      clearHover();
      place();
      dirty = true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      clearInterval(minute);
      io.disconnect();
      ro.disconnect();
      themeWatch.disconnect();
      canvas.removeEventListener("pointerdown", onDown);
      canvas.removeEventListener("pointermove", onMove);
      canvas.removeEventListener("pointerup", onUp);
      canvas.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("pointerleave", onLeave);
      canvas.removeEventListener("click", onClick);
      canvas.removeEventListener("wheel", onWheel);
      delete stage.dataset.act;
      canvas.removeEventListener("webglcontextrestored", onRestore);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
      if (osOn) on.screen(null);
      disposables.forEach((d) => d.dispose());
      composer.dispose();
      bloom.dispose();
      renderer.dispose();
    },
  };
}
