import { useEffect, useRef } from "react";
import * as PIXI from "pixi.js";
import type { FrameSnapshot } from "../sim/gpuSim";

type Props = {
  getSnapshot: () => FrameSnapshot;
  height?: number;
};

export function WarpViz({ getSnapshot, height = 420 }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const appRef = useRef<PIXI.Application | null>(null);

  const getSnapshotRef = useRef(getSnapshot);
  useEffect(() => {
    getSnapshotRef.current = getSnapshot;
  }, [getSnapshot]);

  useEffect(() => {
    if (!hostRef.current) return;

    const host = hostRef.current;
    let destroyed = false;
    let mountedCanvas: HTMLCanvasElement | null = null;

    const app = new PIXI.Application();
    appRef.current = app;

    (async () => {
      try {
        await app.init({
          resizeTo: host,
          backgroundAlpha: 0,
          antialias: true,
          autoDensity: true,
          resolution: window.devicePixelRatio || 1,
        });

        if (destroyed) {
          app.destroy(true);
          return;
        }

        mountedCanvas = app.canvas;
        host.appendChild(mountedCanvas);

        const root = new PIXI.Container();
        app.stage.addChild(root);

        const hud = new PIXI.Text({
          text: "",
          style: new PIXI.TextStyle({
            fontFamily: "ui-sans-serif, system-ui, -apple-system",
            fontSize: 12,
            fill: 0xffffff,
          }),
        });
        hud.alpha = 0.75;
        hud.position.set(16, 12);
        root.addChild(hud);

        const labels = new PIXI.Container();
        root.addChild(labels);
        const labelTexts: PIXI.Text[] = [];

        const g = new PIXI.Graphics();
        root.addChild(g);

        const pad = 20;
        const top = 56;
        const warpGap = 18;
        const laneGap = 6;
        const laneRadius = 3.2;

        const COLORS = {
          run: 0x22c55e, // green
          memwait: 0xf59e0b, // amber/orange
          done: 0x6b7280, // dim gray (finished)
          inactive: 0xef4444, // red (inactive lanes)
        };

        const GLOW = {
          run: 0x22c55e, // green glow
          memwait: 0xf59e0b, // amber glow
        };

        app.ticker.add(() => {
          const snap = getSnapshotRef.current();

          const w = app.renderer.width;
          const h = app.renderer.height;

          hud.text = `cycle ${snap.cycle.toLocaleString()}  •  warps ${snap.warps.length}  •  lanes ${snap.warpSize}`;

          while (labelTexts.length < snap.warps.length) {
            const t = new PIXI.Text({
              text: "",
              style: new PIXI.TextStyle({
                fontFamily: "ui-sans-serif, system-ui, -apple-system",
                fontSize: 11,
                fill: 0xffffff,
              }),
            });
            t.alpha = 0.45;
            labels.addChild(t);
            labelTexts.push(t);
          }
          for (let i = 0; i < labelTexts.length; i++) {
            labelTexts[i].visible = i < snap.warps.length;
          }

          g.clear();

          g.roundRect(10, 8, w - 20, h - 16, 16);
          g.fill({ color: 0xffffff, alpha: 0.06 });
          g.stroke({ color: 0xffffff, alpha: 0.1, width: 1 });

          const usableWidth = w - pad * 2;
          const lanesPerRow = snap.warpSize;

          const totalLaneGaps = (lanesPerRow - 1) * laneGap;
          const laneSpan = usableWidth - totalLaneGaps;
          const laneStep = laneSpan / lanesPerRow;

          for (let wi = 0; wi < snap.warps.length; wi++) {
            const warp = snap.warps[wi];
            const y = top + wi * warpGap;

            const label = labelTexts[wi];
            label.text = `w${wi} pc:${warp.pc} ${warp.state}`;
            label.position.set(pad, y - 14);

            let stateAlpha = 0.1;
            let lineColor = 0xffffff;
            if (warp.state === "MEMWAIT") {
              stateAlpha = 0.18;
              lineColor = COLORS.memwait;
            } else if (warp.state === "DONE") {
              stateAlpha = 0.08;
              lineColor = COLORS.done;
            }

            g.moveTo(pad, y);
            g.lineTo(w - pad, y);
            g.stroke({ color: lineColor, alpha: stateAlpha, width: 1 });

            for (let lane = 0; lane < snap.warpSize; lane++) {
              const bit = BigInt(1) << BigInt(lane);
              const active = (warp.activeMask & bit) !== BigInt(0);

              const x = pad + lane * (laneStep + laneGap) + laneStep * 0.5;

              const v = warp.laneR6[lane] | 0;
              const jitter = ((v & 7) / 7) * 0.6;
              const r = laneRadius + jitter;

              // base alpha
              let alpha = active ? 0.92 : 0.12;

              let color = COLORS.run;
              if (!active) color = COLORS.inactive;
              if (warp.state === "DONE")
                color = active ? COLORS.done : COLORS.inactive;
              if (warp.state === "MEMWAIT" && active) color = COLORS.memwait;

              if (warp.state === "MEMWAIT" && active) {
                const t = app.ticker.lastTime / 1000;
                alpha =
                  0.35 + 0.6 * (0.5 + 0.5 * Math.sin(t * 6 + lane * 0.15));
              }

              if (warp.state === "DONE") alpha = active ? 0.4 : 0.14;

              if (active && warp.state !== "DONE") {
                const glowColor =
                  warp.state === "MEMWAIT" ? GLOW.memwait : GLOW.run;
                g.circle(x, y, r + 3.5);
                g.fill({ color: glowColor, alpha: 0.08 });
              }

              g.circle(x, y, r);
              g.fill({ color, alpha });
            }
          }

          g.roundRect(10, h - 72, w - 20, 56, 16);
          g.fill({ color: 0xffffff, alpha: 0.03 });
        });
      } catch (err) {
        console.error("Pixi init failed:", err);
      }
    })();

    return () => {
      destroyed = true;

      const app = appRef.current;
      appRef.current = null;

      if (mountedCanvas && host.contains(mountedCanvas)) {
        host.removeChild(mountedCanvas);
      }

      try {
        app?.destroy(true);
      } catch {
        //
      }
    };
  }, []);

  return (
    <div
      ref={hostRef}
      style={{ height }}
      className="rounded-2xl border border-white/10 bg-white/5 overflow-hidden"
    />
  );
}
