import { useContext, useEffect, useRef, useState } from "react";
import { SnapshotCtx } from "./contexts";

// One shared webcam stream for all three demo tiles. Kept open so re-showing the panel is instant.
let streamPromise: Promise<MediaStream> | null = null;
function acquire(): Promise<MediaStream> {
  if (!streamPromise) {
    streamPromise = navigator.mediaDevices?.getUserMedia
      ? navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 }, audio: false })
      : Promise.reject(new Error("Camera access isn't available in this window."));
    streamPromise.catch(() => {
      streamPromise = null; // allow another try next time the panel opens
    });
  }
  return streamPromise;
}

function useWebcam() {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let dead = false;
    acquire()
      .then((st) => !dead && setStream(st))
      .catch((e) => !dead && setError(String(e?.message ?? e)));
    return () => {
      dead = true;
    };
  }, []);
  return { stream, error };
}

function Feed({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.srcObject = stream;
    v.play().catch(() => {});
  }, [stream]);
  return <video ref={ref} autoPlay muted playsInline className="h-full w-full object-cover" />;
}

const TEST_PATTERN = "repeating-linear-gradient(90deg, var(--line) 0 12.5%, var(--panel) 12.5% 25%)";

const TILES = [
  { name: "Front", crosshair: true },
  { name: "Left", crosshair: false },
  { name: "Right", crosshair: false },
];

export function CamerasPanel() {
  const s = useContext(SnapshotCtx);
  const { stream, error } = useWebcam();
  const linkUp = s ? s.link_up : true;
  const payout = s?.payout_m ?? 0;

  return (
    <div className="h-full overflow-auto bg-panel p-3 text-cream">
      <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))" }}>
        {TILES.map((t, i) => {
          // Demo-only readout, so the overlay layout can be judged.
          const dist = (t.crosshair ? 2.4 + 1.6 * Math.sin(payout / 6) : 0.5 + 0.25 * Math.sin(payout / 4 + i)).toFixed(1);
          return (
            <div key={t.name} className="relative aspect-[4/3] overflow-hidden rounded-md border border-line bg-bg">
              {linkUp && stream ? (
                <Feed stream={stream} />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-center text-dim" style={{ background: linkUp ? TEST_PATTERN : "var(--bg)" }}>
                  <p className="rounded-md bg-bg px-3 py-2 text-sm">
                    {!linkUp
                      ? "■ No video: tether link is down"
                      : error
                        ? `No camera available (${error}). Showing a test pattern.`
                        : "Starting camera…"}
                  </p>
                </div>
              )}
              {linkUp && t.crosshair && (
                <svg viewBox="0 0 100 100" className="pointer-events-none absolute inset-0 h-full w-full text-cream" aria-hidden>
                  <path d="M50 42v16M42 50h16" stroke="currentColor" strokeWidth="0.8" fill="none" />
                </svg>
              )}
              <p className="absolute left-2 top-2 rounded bg-bg/80 px-2 py-0.5 text-sm font-semibold">{t.name}</p>
              {linkUp && (
                <p className="absolute bottom-2 left-2 rounded bg-bg/80 px-2 py-0.5 text-sm">
                  {t.crosshair ? "Ahead" : "Wall"} {dist} m
                </p>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-sm text-dim">Demo: one laptop webcam stands in for all three cameras, and distances are simulated.</p>
    </div>
  );
}
