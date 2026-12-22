# Step 3 of the bake: take the path tracer's grain out with Intel's Open Image
# Denoise, using its filter made for lightmaps.
# usage: python tools/bake/denoise.py <dir with *.f32>     (pip install oidn tbb)
# Rewrites each .f32 as .dn.f32, which pack.cjs prefers.
import glob, sys
import numpy as np
import oidn

dev = oidn.NewDevice()
oidn.CommitDevice(dev)
for f in sorted(glob.glob(sys.argv[1] + "/*-?.f32")):
    a = np.fromfile(f, "<f4")
    n = int(round(a.size**0.5))
    # Single texels far brighter than all around them ("fireflies") would be
    # smeared into smudges, so they go first: twice, each time down to the
    # median of the 5 x 5 around them.
    img = a.reshape(n, n)
    for _ in range(2):
        near = np.stack([np.roll(img, (dy, dx), (0, 1)) for dy in range(-2, 3) for dx in range(-2, 3)])
        mid = np.partition(near, 12, axis=0)[12]
        del near
        img = np.where(img > mid * 1.5 + 1e-7, mid, img)
    a = img.ravel()
    # Scaled so typical light is around 1, where the filter works best.
    lit = a[a > 0]
    k = float(np.percentile(lit, 90)) if lit.size else 1.0
    src = np.ascontiguousarray(np.repeat((a / k).reshape(n, n, 1), 3, axis=2), dtype="f4")
    dst = np.zeros_like(src)
    flt = oidn.NewFilter(dev, "RTLightmap")
    oidn.SetSharedFilterImage(flt, "color", src, oidn.FORMAT_FLOAT3, n, n)
    oidn.SetSharedFilterImage(flt, "output", dst, oidn.FORMAT_FLOAT3, n, n)
    oidn.CommitFilter(flt)
    oidn.ExecuteFilter(flt)
    err = oidn.GetDeviceError(dev)
    if err and err[0]:
        raise SystemExit(f"{f}: {err}")
    oidn.ReleaseFilter(flt)
    (dst.mean(2) * k).astype("<f4").tofile(f.replace(".f32", ".dn.f32"))
    print(f.split("/")[-1], "mean", float(a.mean()), "->", float(dst.mean() * k), flush=True)
