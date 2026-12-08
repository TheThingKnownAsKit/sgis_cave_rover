import { useContext, useEffect, useRef } from "react";
import * as THREE from "three";
import { AppContext, SnapshotCtx } from "./contexts";
import { getCave, poseAt, STEP_S } from "./cave";
import { MAP_VIEWS, setView, useMapView, type MapView } from "./mapview";
import { Button } from "./ui/button";

const css = (name: string, fallback: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

/** How far along the tunnel the robot has ever been. Survives the panel being hidden and shown. */
const explored = { max: 0 };

export function MapPanel() {
  const host = useRef<HTMLDivElement>(null);
  const s = useContext(SnapshotCtx);
  const app = useContext(AppContext);
  const view = useMapView();
  const live = useRef<{ s: number; view: MapView }>({ s: 0, view: "follow" });
  live.current.s = s?.payout_m ?? 0;
  live.current.view = view;
  const recolor = useRef<() => void>(() => {});

  useEffect(() => {
    const el = host.current!;
    const cave = getCave();

    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 600);
    camera.up.set(0, 0, 1);

    // Point cloud: brightness encodes height, in a single hue so it works in red-light mode too.
    const colors = new Float32Array(cave.positions.length);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(cave.positions, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    const cloud = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.07, vertexColors: true, sizeAttenuation: true }));
    cloud.frustumCulled = false;
    scene.add(cloud);

    // The tether, laid along the path the robot took.
    const pathPos = new Float32Array(cave.center.length * 3);
    cave.center.forEach((p, i) => {
      pathPos[i * 3] = p.x;
      pathPos[i * 3 + 1] = p.y;
      pathPos[i * 3 + 2] = p.z - 0.9;
    });
    const pathGeo = new THREE.BufferGeometry();
    pathGeo.setAttribute("position", new THREE.BufferAttribute(pathPos, 3));
    const pathMat = new THREE.LineBasicMaterial();
    const path = new THREE.Line(pathGeo, pathMat);
    path.frustumCulled = false;
    scene.add(path);

    // Robot marker: a box with a nose so heading is obvious.
    const robotMat = new THREE.MeshBasicMaterial();
    const robot = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.25), robotMat);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.35, 12), robotMat);
    nose.rotation.z = -Math.PI / 2;
    nose.position.x = 0.5;
    robot.add(body, nose);
    scene.add(robot);

    const apply = () => {
      const base = new THREE.Color(css("--cream", "#efe6d2"));
      for (let i = 0; i < cave.brightness.length; i++) {
        const b = cave.brightness[i];
        colors[i * 3] = base.r * b;
        colors[i * 3 + 1] = base.g * b;
        colors[i * 3 + 2] = base.b * b;
      }
      (geo.attributes.color as THREE.BufferAttribute).needsUpdate = true;
      renderer.setClearColor(new THREE.Color(css("--bg", "#0e0c0b")));
      pathMat.color.set(css("--cream", "#efe6d2"));
      robotMat.color.set(css("--marker", "#ff4d3d"));
    };
    recolor.current = apply;
    apply();

    const resize = () => {
      const w = Math.max(1, el.clientWidth);
      const h = Math.max(1, el.clientHeight);
      renderer.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();

    const camPos = new THREE.Vector3();
    const camLook = new THREE.Vector3();
    const tPos = new THREE.Vector3();
    const tLook = new THREE.Vector3();
    const up = new THREE.Vector3();
    let inited = false;
    let raf = 0;

    const frame = () => {
      raf = requestAnimationFrame(frame);
      const { s: dist, view: v } = live.current;
      explored.max = Math.max(explored.max, dist);

      const p = poseAt(cave.center, dist);
      robot.position.set(p.x, p.y, p.z - 0.85);
      robot.rotation.z = p.psi;

      // The map "builds" as the robot explores: reveal rings up to a little past where it has been.
      const rings = Math.min(cave.ringCount, Math.floor((explored.max + 10) / cave.ringStep));
      geo.setDrawRange(0, rings * cave.ptsPerRing);
      pathGeo.setDrawRange(0, Math.min(cave.center.length, Math.floor(dist / STEP_S) + 2));

      const fx = Math.cos(p.psi), fy = Math.sin(p.psi);
      if (v === "follow") {
        tPos.set(p.x - fx * 6, p.y - fy * 6, p.z + 1.6);
        tLook.set(p.x + fx * 5, p.y + fy * 5, p.z - 0.4);
        up.set(0, 0, 1);
      } else if (v === "top") {
        tPos.set(p.x, p.y, p.z + 45);
        tLook.set(p.x, p.y, p.z);
        up.set(fx, fy, 0);
      } else {
        const mid = poseAt(cave.center, explored.max / 2);
        const span = Math.max(30, explored.max);
        tPos.set(mid.x + span * 0.3, mid.y - span * 0.75, mid.z + span * 0.65);
        tLook.set(mid.x, mid.y, mid.z);
        up.set(0, 0, 1);
      }
      if (!inited) {
        camPos.copy(tPos);
        camLook.copy(tLook);
        inited = true;
      } else {
        camPos.lerp(tPos, 0.08);
        camLook.lerp(tLook, 0.08);
      }
      camera.position.copy(camPos);
      camera.up.lerp(up, 0.15).normalize();
      camera.lookAt(camLook);
      renderer.render(scene, camera);
    };
    frame();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      geo.dispose();
      pathGeo.dispose();
      pathMat.dispose();
      robotMat.dispose();
      (cloud.material as THREE.Material).dispose();
      body.geometry.dispose();
      nose.geometry.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  // Re-read theme colors after the theme attribute has actually changed.
  useEffect(() => {
    const id = requestAnimationFrame(() => recolor.current());
    return () => cancelAnimationFrame(id);
  }, [app.theme]);

  const cave = getCave();
  const here = poseAt(cave.center, s?.payout_m ?? 0);
  const climb = here.z - cave.center[0].z;

  return (
    <div className="relative h-full bg-bg text-cream">
      <div ref={host} className="absolute inset-0" />
      <div className="absolute left-3 top-3 flex flex-wrap gap-2">
        {MAP_VIEWS.map((m) => (
          <Button key={m.id} size="sm" variant={view === m.id ? "outline" : "ghost"} className="bg-panel" onClick={() => setView(m.id)}>
            {m.label}
          </Button>
        ))}
      </div>
      <p className="absolute bottom-3 left-3 rounded-md bg-panel px-3 py-1.5 text-sm">
        Explored {explored.max.toFixed(0)} m · Height from start {climb >= 0 ? "+" : ""}{climb.toFixed(1)} m · {app.keyFor("map.view")} changes the view
      </p>
    </div>
  );
}
