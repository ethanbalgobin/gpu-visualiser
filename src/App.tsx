import { useEffect, useMemo, useRef, useState } from "react";
import Lenis from "@studio-freight/lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { GpuSim, type SimStats } from "./sim/gpuSim";
import { vecAddKernel } from "./sim/kernels";
import { WarpViz } from "./viz/WarpViz";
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
      {/* 3D GPU Interactive Section */}
      <section className="mx-auto w-full max-w-6xl px-4 sm:px-6 md:px-8 py-12 sm:py-16 md:py-20 lg:py-24">
        <p className="text-white/60 tracking-wider uppercase text-xs">
          GPU • Interactive
        </p>
        <h2 className="mt-3 text-3xl sm:text-4xl md:text-5xl font-semibold">
          Spin it. Touch it. Learn it.
        </h2>
        <p className="mt-4 text-sm sm:text-base text-white/60 max-w-2xl">
          Rotate the GPU and tap hotspots to explore the hardware, then dive
          into the simulator.
        </p>

        <div className="mt-10">
          <GpuViewer />
        </div>
        
        {/* Scroll cue */}
        <div className="mt-12 flex flex-col items-center gap-3 text-white/40 animate-pulse">
          <p className="text-sm font-medium">Scroll to explore the simulation</p>
          <div className="w-px h-16 bg-linear-to-b from-white/40 via-white/20 to-transparent" />
        </div>
      </section>
      <div className="hero relative h-[120vh] overflow-hidden">
        <div className="heroGlow absolute inset-0 opacity-0 pointer-events-none">
          <div className="absolute inset-0 blur-3xl opacity-30 bg-linear-to-b from-white/10 to-transparent" />
        </div>

        <div className="max-w-6xl mx-auto px-4 sm:px-6 md:px-8 pt-16 sm:pt-20 md:pt-24">
          <p className="text-white/60 tracking-wider uppercase text-xs">
            GPU Cinema Simulator
          </p>
          <h1 className="text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-semibold leading-tight mt-4">
            See how a GPU thinks
            <span className="block text-white/50">
              warp-by-warp, cycle-by-cycle.
            </span>
          </h1>

          <div className="mt-8 sm:mt-10 grid md:grid-cols-2 gap-5 sm:gap-6 md:gap-8">
            <div className="rounded-2xl border border-white/15 bg-white/5 p-6 md:p-8 backdrop-blur-sm transition-all duration-300 hover:border-white/20 hover:bg-white/7">
              <h2 className="text-lg font-semibold text-white/95">Controls</h2>

              <div className="mt-6 space-y-5">
                <label className="block group">
                  <div className="flex justify-between text-sm text-white/80 mb-2">
                    <span className="font-medium">Load pressure</span>
                    <span className="font-semibold text-white">{Math.round(load * 100)}%</span>
                  </div>
                  <input
                    className="w-full h-2 bg-white/10 rounded-full appearance-none cursor-pointer accent-white transition-all group-hover:bg-white/15"
                    style={{
                      background: `linear-gradient(to right, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.3) ${load * 100}%, rgba(255,255,255,0.1) ${load * 100}%, rgba(255,255,255,0.1) 100%)`
                    }}
                    type="range"
                    min={0}
                    max={1}
                    step={0.01}
                    value={load}
                    onChange={(e) => setLoad(parseFloat(e.target.value))}
                  />
                  <p className="text-xs text-white/45 mt-2.5 leading-relaxed">
                    Higher load increases effective memory latency (contention).
                  </p>
                </label>

                <label className="block group">
                  <div className="flex justify-between text-sm text-white/80 mb-2">
                    <span className="font-medium">Cycles per frame</span>
                    <span className="font-semibold text-white">{cyclesPerFrame}</span>
                  </div>
                  <input
                    className="w-full h-2 bg-white/10 rounded-full appearance-none cursor-pointer accent-white transition-all group-hover:bg-white/15"
                    style={{
                      background: `linear-gradient(to right, rgba(255,255,255,0.3) 0%, rgba(255,255,255,0.3) ${(cyclesPerFrame / 200) * 100}%, rgba(255,255,255,0.1) ${(cyclesPerFrame / 200) * 100}%, rgba(255,255,255,0.1) 100%)`
                    }}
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

                <div className="flex gap-3 pt-2">
                  <button
                    className="px-5 py-2.5 rounded-xl bg-white text-black font-semibold transition-all duration-200 hover:bg-white/90 hover:scale-[1.02] active:scale-[0.98] shadow-lg"
                    onClick={() => setRunning((v) => !v)}
                  >
                    {running ? "Pause" : "Play"}
                  </button>
                  <button
                    className="px-5 py-2.5 rounded-xl border border-white/20 bg-white/5 text-white/90 font-medium transition-all duration-200 hover:bg-white/10 hover:border-white/30 hover:scale-[1.02] active:scale-[0.98]"
                    onClick={() => window.location.reload()}
                  >
                    Reset
                  </button>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/15 bg-white/5 p-6 md:p-8 backdrop-blur-sm transition-all duration-300 hover:border-white/20 hover:bg-white/7">
              <h2 className="text-lg font-semibold text-white/95">Live metrics</h2>
              <div className="mt-6 grid grid-cols-2 gap-4 text-sm">
                <Metric label="Cycle" value={s.cycle.toLocaleString()} />
                <Metric label="Issued" value={s.issued.toLocaleString()} />
                <Metric label="Stalled cycles" value={s.stalled.toLocaleString()} />
                <Metric label="Mem transactions" value={s.memTransactions.toLocaleString()} />
                <Metric label="Divergence events" value={s.divergenceEvents.toLocaleString()} />
                <Metric
                  label="Est. IPC"
                  value={s.cycle ? (s.issued / s.cycle).toFixed(3) : "0.000"}
                />
              </div>

              <div className="mt-6 text-xs text-white/45 leading-relaxed">
                PixiJS is rendering the lanes below (GPU-accelerated WebGL).
              </div>
            </div>
          </div>
        </div>
      </div>
      {/* Warp Visualization Section */}
      <section className="max-w-6xl mx-auto px-4 sm:px-6 md:px-8 pb-16 sm:pb-20 md:pb-24 pt-12 sm:pt-16">
        <div className="grid lg:grid-cols-2 gap-5 sm:gap-6 md:gap-8">
          <div className="rounded-2xl border border-white/15 bg-white/5 p-6 md:p-8 backdrop-blur-sm transition-all duration-300 hover:border-white/20 hover:bg-white/7">
            <h2 className="text-xl font-semibold text-white/95">Warp lanes</h2>
            <p className="text-white/50 text-sm mt-2 leading-relaxed">
              Active lanes glow. Memory waits pulse. Done warps fade.
            </p>

            <div className="mt-6">
              <WarpViz
                getSnapshot={() => simRef.current.getFrameSnapshot()}
                height={420}
              />
            </div>
          </div>

          <div className="rounded-2xl border border-white/15 bg-white/5 p-6 md:p-8 backdrop-blur-sm transition-all duration-300 hover:border-white/20 hover:bg-white/7">
            <h2 className="text-xl font-semibold text-white/95">What you're seeing</h2>

            <ul className="mt-6 space-y-4 text-sm text-white/70">
              <li className="flex items-start gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-white/40 mt-1.5 shrink-0" />
                <div>
                  <span className="text-white/95 font-semibold">Warp</span>: a group
                  of lanes executing the same instruction.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-white/40 mt-1.5 shrink-0" />
                <div>
                  <span className="text-white/95 font-semibold">Active mask</span>:
                  which lanes are participating right now.
                </div>
              </li>
              <li className="flex items-start gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-white/40 mt-1.5 shrink-0" />
                <div>
                  <span className="text-white/95 font-semibold">Memory wait</span>:
                  lanes stall while loads complete (simulated latency).
                </div>
              </li>
              <li className="flex items-start gap-3">
                <div className="w-1.5 h-1.5 rounded-full bg-white/40 mt-1.5 shrink-0" />
                <div>
                  <span className="text-white/95 font-semibold">Load pressure</span>
                  : increases effective global memory latency.
                </div>
              </li>
            </ul>

            <div className="mt-8 rounded-xl border border-white/15 bg-black/30 p-4 text-xs text-white/50 leading-relaxed">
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
    <div className="rounded-xl border border-white/15 bg-black/30 p-4 transition-all duration-200 hover:bg-black/40 hover:border-white/20">
      <div className="text-white/60 text-xs uppercase tracking-wider mb-1.5">{label}</div>
      <div className="text-xl font-bold text-white/95 mt-1">{value}</div>
    </div>
  );
}
