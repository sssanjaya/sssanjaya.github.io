// Draws public/wallpaper-depth.webp, the map that lets the monitor's
// photograph move (src/scripts/living.ts).
//   red   how near things are: sky 0, snow peaks, ridge, mist, near hill, trees 1
//   green the trees, which sway
//   blue  the sky, whose clouds drift
// The ridge lines were traced by hand from the photo, in a 1024 x 576 frame;
// the trees are found by how dark they are. usage: node tools/wallpaper/depth.cjs
const path = require("path");
const root = path.join(__dirname, "../..");
const sharp = require(path.join(root, "node_modules/sharp"));
const W = 1024;
const H = 576;
const PEAKS = [[0, 226], [20, 240], [50, 226], [90, 198], [111, 180], [135, 186], [170, 218], [215, 256], [270, 256], [290, 246], [312, 254], [330, 278], [385, 302], [455, 302], [500, 265], [530, 288], [575, 311], [660, 312], [1024, 420]];
const RIDGE = [[0, 372], [200, 372], [300, 346], [345, 334], [380, 314], [410, 302], [450, 304], [490, 317], [530, 319], [590, 309], [650, 317], [700, 324], [740, 339], [780, 347], [800, 344], [830, 366], [890, 377], [1024, 400]];
const HILL = [[0, 900], [640, 520], [740, 446], [830, 402], [890, 379], [940, 369], [985, 356], [1024, 343]];
const at = (line, x) => {
  for (let i = 1; i < line.length; i++) {
    const [x0, y0] = line[i - 1];
    const [x1, y1] = line[i];
    if (x <= x1) return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
  }
  return line[line.length - 1][1];
};
const step = (a, b, v) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
(async () => {
  const lum = await sharp(path.join(root, "public/wallpaper.webp")).resize(W, H).greyscale().raw().toBuffer();
  const trees = Buffer.alloc(W * H);
  const base = Buffer.alloc(W * H);
  const sky = Buffer.alloc(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const p = at(PEAKS, x);
      const r = at(RIDGE, x);
      const h = at(HILL, x);
      let d = 0.1 * step(p - 2, p + 2, y);
      d += (0.16 + 0.24 * step(r, H, y)) * step(r - 2, r + 3, y);
      d = Math.max(d, (0.42 + 0.16 * step(h, H, y)) * step(h - 2, h + 3, y));
      base[i] = d * 255;
      sky[i] = 255 * (1 - step(Math.min(p, r, h) - 26, Math.min(p, r, h) - 6, y));
      // The stand on the right has sunlit greens in it, so it is let off lighter.
      const right = x > 540 && y > 425 + Math.max(0, 640 - x) * 0.7;
      const left = (y > 525 && x > 244 && x < 440) || (y > 558 && x > 122 && x < 186);
      const cut = right && x > 900 ? 118 : right ? 84 : left ? 52 : 0;
      trees[i] = lum[i] < cut ? 255 : 0;
    }
  const one = (b, blur) => sharp(b, { raw: { width: W, height: H, channels: 1 } }).blur(blur).extractChannel(0).raw().toBuffer();
  const near = await one(trees, 2.2);
  const far = await one(base, 1.4);
  const clouds = await one(sky, 5);
  const out = Buffer.alloc(W * H * 3);
  for (let i = 0; i < W * H; i++) {
    const t = Math.min(1, (near[i] / 255) * 1.7);
    out[3 * i] = far[i] + (255 - far[i]) * t;
    out[3 * i + 1] = 255 * t;
    out[3 * i + 2] = clouds[i];
  }
  const info = await sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 82, effort: 6 }).toFile(path.join(root, "public/wallpaper-depth.webp"));
  console.log(`${info.width}x${info.height}, ${(info.size / 1024).toFixed(0)} KB`);
})();
