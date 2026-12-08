// Procedural stand-in for the SLAM map: a winding, rolling tunnel. The robot's position along it
// is its tether payout, so driving forward explores and backing up (or retracing) walks it back.

export const STEP_S = 0.5; // centerline sample spacing, meters
export interface Pt { x: number; y: number; z: number; psi: number }
export interface Cave {
  center: Pt[];
  positions: Float32Array; // xyz per point
  brightness: Float32Array; // 3 per point (same value) for easy coloring
  ringCount: number;
  ringStep: number;
  ptsPerRing: number;
}

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function poseAt(center: Pt[], s: number): Pt {
  const f = Math.min(Math.max(s / STEP_S, 0), center.length - 1.001);
  const i = Math.floor(f);
  const t = f - i;
  const a = center[i];
  const b = center[i + 1];
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, psi: a.psi + (b.psi - a.psi) * t };
}

let cache: Cave | null = null;

export function getCave(): Cave {
  if (cache) return cache;
  const LENGTH = 260;
  const center: Pt[] = [];
  let x = 0, y = 0, psi = 0;
  for (let i = 0; i <= LENGTH / STEP_S; i++) {
    const s = i * STEP_S;
    const curvature = 0.035 * Math.sin(s / 18) + 0.02 * Math.sin(s / 7.3 + 1);
    psi += curvature * STEP_S;
    x += Math.cos(psi) * STEP_S;
    y += Math.sin(psi) * STEP_S;
    const z = 2.2 * Math.sin(s / 38) + 0.8 * Math.sin(s / 13); // gentle slopes
    center.push({ x, y, z, psi });
  }

  const rnd = mulberry32(7);
  const ringStep = 0.1;
  const N = 40;
  const rings = Math.floor((LENGTH - 1) / ringStep);
  const positions = new Float32Array(rings * N * 3);
  let zmin = Infinity, zmax = -Infinity;
  for (let r = 0; r < rings; r++) {
    const p = poseAt(center, r * ringStep + rnd() * 0.05);
    const lx = -Math.sin(p.psi), ly = Math.cos(p.psi);
    for (let k = 0; k < N; k++) {
      const th = ((k + rnd() * 0.4) / N) * Math.PI * 2;
      const c = Math.cos(th), sn = Math.sin(th);
      const ex = 1.1 * Math.sign(c) * Math.sqrt(Math.abs(c)); // rounded-rectangle cross-section
      const ez = 1.0 * Math.sign(sn) * Math.sqrt(Math.abs(sn));
      const rough = 1 + (rnd() - 0.5) * 0.06;
      const o = (r * N + k) * 3;
      positions[o] = p.x + lx * ex * rough;
      positions[o + 1] = p.y + ly * ex * rough;
      const z = p.z + ez * rough;
      positions[o + 2] = z;
      zmin = Math.min(zmin, z);
      zmax = Math.max(zmax, z);
    }
  }
  const brightness = new Float32Array(positions.length);
  for (let i = 0; i < positions.length / 3; i++) {
    const b = 0.25 + 0.75 * ((positions[i * 3 + 2] - zmin) / (zmax - zmin));
    brightness[i * 3] = brightness[i * 3 + 1] = brightness[i * 3 + 2] = b;
  }
  cache = { center, positions, brightness, ringCount: rings, ringStep, ptsPerRing: N };
  return cache;
}
