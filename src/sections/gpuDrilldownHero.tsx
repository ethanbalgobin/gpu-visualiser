import { useEffect, useRef } from "react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

export function GpuDrilldownHero() {
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;

    const chipVisual = wrap.querySelector(".chipVisual") as HTMLElement;
    const chipInner = wrap.querySelector(".chipInner") as HTMLElement;
    const overlays = wrap.querySelectorAll(".overlay");
    const overlayLayer = wrap.querySelector(".chipOverlayLayer") as HTMLElement;

    // initial states
    gsap.set(chipVisual, { filter: "blur(0px)", opacity: 1 });
    gsap.set(chipInner, { scale: 1, transformOrigin: "50% 50%" });
    gsap.set(overlayLayer, { opacity: 1 });
    gsap.set(overlays, { opacity: 0, y: 10, filter: "blur(6px)" });

    const tl = gsap.timeline({
      scrollTrigger: {
        trigger: wrap,
        start: "top top",
        end: "+=2200",
        scrub: true,
        pin: true,
        anticipatePin: 1,
        invalidateOnRefresh: true,
      },
    });

    // Beat 1: soften whole chip (ONLY the SVG)
    tl.to(chipVisual, { filter: "blur(10px)", opacity: 0.85, duration: 0.35 }, 0);

    // Beat 2: zoom into chip
    tl.to(chipInner, { scale: 2.8, duration: 0.7, ease: "power2.inOut" }, 0.15);

    // Beat 3: reveal overlays (sharp)
    tl.to(overlays, { opacity: 1, y: 0, filter: "blur(0px)", stagger: 0.08, duration: 0.6 }, 0.45);

    // Beat 4: bring chip back into focus once we’re “inside”
    tl.to(chipVisual, { filter: "blur(0px)", opacity: 1, duration: 0.5 }, 0.65);

    // Ensure ScrollTrigger measures correctly (important with Lenis + responsive)
    ScrollTrigger.refresh();

    return () => {
      tl.scrollTrigger?.kill();
      tl.kill();
    };
  }, []);

  return (
    <section ref={wrapRef} className="relative h-screen bg-black overflow-hidden">
      {/* ambient glow */}
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute -top-40 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-white/10 blur-3xl" />
        <div className="absolute bottom-0 left-0 h-[420px] w-[420px] rounded-full bg-white/5 blur-3xl" />
      </div>

      <div className="relative mx-auto flex h-full max-w-6xl items-center px-6">
        <div className="w-full">
          <div className="mb-6">
            <p className="text-white/60 tracking-wider uppercase text-xs">GPU Visual Breakdown</p>
            <h1 className="mt-3 text-5xl md:text-7xl font-semibold leading-tight">
              From silicon
              <span className="block text-white/50">to warps and memory.</span>
            </h1>
          </div>

          <div className="relative mt-10 rounded-3xl border border-white/10 bg-white/5 p-6 md:p-10 overflow-hidden">
            {/* Stage */}
            <div className="relative">
              {/* Visual layer (blur applies only here) */}
              <div className="chipVisual relative">
                <div className="chipInner">
                  <GpuChipSvg />
                </div>
              </div>

              {/* Overlay layer (never blurred) */}
              <div className="chipOverlayLayer pointer-events-none absolute inset-0">
                <Overlay labelTop="Compute" label="Streaming Multiprocessors" className="left-[10%] top-[18%]" />
                <Overlay labelTop="On-chip" label="L1 / Shared Memory" className="right-[12%] top-[28%]" />
                <Overlay labelTop="Global" label="L2 Cache" className="left-[14%] bottom-[18%]" />
                <Overlay labelTop="I/O" label="Memory Controllers" className="right-[10%] bottom-[14%]" />
              </div>
            </div>

            <p className="mt-6 text-sm text-white/55">
              Scroll to blur the full chip and “dive” into the components. Next we’ll connect this to the live SIMT simulator.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

function Overlay({
  labelTop,
  label,
  className,
}: {
  labelTop: string;
  label: string;
  className: string;
}) {
  return (
    <div
      className={[
        "overlay absolute rounded-xl border border-white/15 bg-black/40 px-3 py-2 backdrop-blur",
        className,
      ].join(" ")}
    >
      <div className="text-xs text-white/60">{labelTop}</div>
      <div className="text-sm font-medium">{label}</div>
    </div>
  );
}

function GpuChipSvg() {
  return (
    <svg viewBox="0 0 900 420" className="w-full h-auto select-none" aria-label="Stylized GPU chip diagram">
      <defs>
        <linearGradient id="g1" x1="0" x2="1">
          <stop offset="0" stopColor="rgba(255,255,255,0.06)" />
          <stop offset="1" stopColor="rgba(255,255,255,0.02)" />
        </linearGradient>
        <linearGradient id="g2" x1="0" x2="1">
          <stop offset="0" stopColor="rgba(255,255,255,0.08)" />
          <stop offset="1" stopColor="rgba(255,255,255,0.03)" />
        </linearGradient>
      </defs>

      <rect x="40" y="30" width="820" height="360" rx="28" fill="url(#g1)" stroke="rgba(255,255,255,0.12)" />
      <rect x="135" y="80" width="630" height="260" rx="18" fill="url(#g2)" stroke="rgba(255,255,255,0.16)" />

      {Array.from({ length: 6 }).map((_, r) =>
        Array.from({ length: 10 }).map((__, c) => (
          <rect
            key={`${r}-${c}`}
            x={160 + c * 58}
            y={105 + r * 38}
            width="46"
            height="28"
            rx="6"
            fill="rgba(255,255,255,0.06)"
            stroke="rgba(255,255,255,0.10)"
          />
        ))
      )}

      <rect x="160" y="335" width="580" height="18" rx="8" fill="rgba(255,255,255,0.08)" />

      {Array.from({ length: 8 }).map((_, i) => (
        <rect key={`mc-${i}`} x={70 + i * 95} y={50} width="60" height="18" rx="8" fill="rgba(255,255,255,0.06)" />
      ))}
      {Array.from({ length: 8 }).map((_, i) => (
        <rect key={`mc2-${i}`} x={70 + i * 95} y={390} width="60" height="18" rx="8" fill="rgba(255,255,255,0.06)" />
      ))}
    </svg>
  );
}