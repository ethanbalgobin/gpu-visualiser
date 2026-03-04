import { useEffect, useMemo, useRef, useState } from "react";
import Lenis from "@studio-freight/lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { GpuSim, type SimStats } from "./sim/gpuSim";
import { vecAddKernel } from "./sim/kernels";
import { WarpViz } from "./viz/WarpViz";
import { PhysicalGpuHero } from "./sections/physicalGpuHero";
import { GpuViewer } from "./components/GpuViewer";

gsap.registerPlugin(ScrollTrigger);

export default function App() {
  const [load, setLoad] = useState(0.6);
  const [running, setRunning] = useState(true);
  const [cyclesPerFrame, setCyclesPerFrame] = useState(20);

  const sim = useMemo(() => {
    const s = new GpuSim(
      {
        warpSize: 32,
        residentWarps: 8,
        globalMemLatency: 40 + Math.floor(200 * load),
        mulLatency: 4,
        issueWidth: 1,
      },
      vecAddKernel,
      4096,
    );

    for (let i = 0; i < s.globalMem.length; i++) s.globalMem[i] = (i * 3) | 0;

    for (let w = 0; w < s.warps.length; w++) {
      for (let lane = 0; lane < 32; lane++) {
        s.setReg(w, lane, 8, 1);
        s.setReg(w, lane, 9, 1);

        s.setReg(w, lane, 2, 100 + w * 64);
        s.setReg(w, lane, 3, 200 + w * 64);
        s.setReg(w, lane, 4, 300);
      }
    }

    return s;
  }, [load]);

  const simRef = useRef(sim);
  useEffect(() => {
    simRef.current = sim;
  }, [sim]);

  const [stats, setStats] = useState<SimStats>(sim.stats);

  useEffect(() => {
    const id = window.setInterval(() => {
      setStats({ ...simRef.current.stats });
    }, 120);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const lenis = new Lenis({ lerp: 0.08, smoothWheel: true });

    lenis.on("scroll", ScrollTrigger.update);

    const tick = (time: number) => lenis.raf(time * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    gsap.to(".heroGlow", {
      opacity: 1,
      scrollTrigger: {
        trigger: ".hero",
        start: "top top",
        end: "bottom top",
        scrub: true,
      },
    });

    ScrollTrigger.refresh();

    return () => {
      gsap.ticker.remove(tick);
      lenis.destroy();
      ScrollTrigger.getAll().forEach((st) => st.kill());
    };
  }, []);

  const s = stats;

  useEffect(() => {
    let rafId = 0;

    const loop = () => {
      if (running) {
        simRef.current.run(cyclesPerFrame);
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [running, cyclesPerFrame]);

  return (
    <div className="bg-black text-white min-h-screen">
      <section className="mx-auto w-full max-w-6xl px-6 md:px-8 py-16">
        <p className="text-white/60 tracking-wider uppercase text-xs">
          GPU • Interactive
        </p>
        <h2 className="mt-3 text-4xl md:text-5xl font-semibold">
          Spin it. Touch it. Learn it.
        </h2>
        <p className="mt-4 text-white/60 max-w-2xl">
          Rotate the GPU and tap hotspots to explore the hardware, then dive
          into the simulator.
        </p>

        <div className="mt-8">
          <GpuViewer />
        </div>
      </section>
      <div className="hero relative h-[120vh] overflow-hidden">
        <div className="heroGlow absolute inset-0 opacity-0 pointer-events-none">
          <div className="absolute inset-0 blur-3xl opacity-30 bg-linear-to-b from-white/10 to-transparent" />
        </div>

        <div className="max-w-6xl mx-auto px-6 pt-24">
          <p className="text-white/60 tracking-wider uppercase text-xs">
            GPU Cinema Simulator
          </p>
          <h1 className="text-5xl md:text-7xl font-semibold leading-tight mt-4">
            See how a GPU thinks
            <span className="block text-white/50">
              warp-by-warp, cycle-by-cycle.
            </span>
          </h1>

          <div className="mt-10 grid md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <h2 className="text-lg font-medium">Controls</h2>

              <div className="mt-4 space-y-4">
                <label className="block">
                  <div className="flex justify-between text-sm text-white/70">
                    <span>Load pressure</span>
                    <span>{Math.round(load * 100)}%</span>
                  </div>
                  <input
                    className="w-full mt-2"
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={load}
                    onChange={(e) => setLoad(parseFloat(e.target.value))}
                  />
                  <p className="text-xs text-white/40 mt-2">
                    Higher load increases effective memory latency (contention).
                  </p>
                </label>

                <label className="block">
                  <div className="flex justify-between text-sm text-white/70">
                    <span>Cycles per frame</span>
                    <span>{cyclesPerFrame}</span>
                  </div>
                  <input
                    className="w-full mt-2"
                    type="range"
                    min={1}
                    max={200}
                    step={1}
                    value={cyclesPerFrame}
                    onChange={(e) =>
                      setCyclesPerFrame(parseInt(e.target.value, 10))
                    }
                  />
                </label>

                <div className="flex gap-3">
                  <button
                    className="px-4 py-2 rounded-xl bg-white text-black font-medium"
                    onClick={() => setRunning((v) => !v)}
                  >
                    {running ? "Pause" : "Play"}
                  </button>
                  <button
                    className="px-4 py-2 rounded-xl border border-white/15 text-white/90"
                    onClick={() => window.location.reload()}
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
              <h2 className="text-lg font-medium">Live metrics</h2>
              <div className="mt-4 grid grid-cols-2 gap-4 text-sm">
                <Metric label="Cycle" value={s.cycle} />
                <Metric label="Issued" value={s.issued} />
                <Metric label="Stalled cycles" value={s.stalled} />
                <Metric label="Mem transactions" value={s.memTransactions} />
                <Metric label="Divergence events" value={s.divergenceEvents} />
                <Metric
                  label="Est. IPC"
                  value={s.cycle ? (s.issued / s.cycle).toFixed(3) : "0.000"}
                />
              </div>

              <div className="mt-6 text-xs text-white/40">
                PixiJS is rendering the lanes below (GPU-accelerated WebGL).
              </div>
            </div>
          </div>
        </div>
      </div>
      <section className="max-w-6xl mx-auto px-6 pb-24">
        <div className="grid lg:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-xl font-medium">Warp lanes</h2>
            <p className="text-white/50 text-sm mt-1">
              Active lanes glow. Memory waits pulse. Done warps fade.
            </p>

            <div className="mt-4">
              <WarpViz
                getSnapshot={() => simRef.current.getFrameSnapshot()}
                height={420}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-white/5 p-6">
            <h2 className="text-xl font-medium">What you’re seeing</h2>

            <ul className="mt-4 space-y-3 text-sm text-white/70">
              <li>
                <span className="text-white/90 font-medium">Warp</span>: a group
                of lanes executing the same instruction.
              </li>
              <li>
                <span className="text-white/90 font-medium">Active mask</span>:
                which lanes are participating right now.
              </li>
              <li>
                <span className="text-white/90 font-medium">Memory wait</span>:
                lanes stall while loads complete (simulated latency).
              </li>
              <li>
                <span className="text-white/90 font-medium">Load pressure</span>
                : increases effective global memory latency.
              </li>
            </ul>

            <div className="mt-6 rounded-xl border border-white/10 bg-black/20 p-4 text-xs text-white/50">
              Next: kernel presets (coalesced vs strided vs divergent) + a live
              throughput chart.
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

// eslint-disable-next-line
function Metric({ label, value }: { label: string; value: any }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <div className="text-white/50">{label}</div>
      <div className="text-lg font-semibold mt-1">{value}</div>
    </div>
  );
}
