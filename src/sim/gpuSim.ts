export type Op =
  | { kind: "ALU"; dst: number; a: number; b: number }
  | { kind: "MUL"; dst: number; a: number; b: number }
  | { kind: "LDG"; dst: number; addr: number }
  | { kind: "BRA"; pred: number; targetPc: number }
  | { kind: "EXIT" };

export type Kernel = {
  regs: number;
  ops: Op[];
};

export type SimConfig = {
  warpSize: number;
  residentWarps: number;
  globalMemLatency: number;
  mulLatency: number;
  issueWidth: number;
};

export type WarpState = {
  pc: number;
  activeMask: bigint; 
  done: boolean;
  regs: Int32Array;
};

export type SimStats = {
  cycle: number;
  issued: number;
  stalled: number;
  memTransactions: number;
  divergenceEvents: number;
};

export type WarpVizState = "RUN" | "DONE" | "MEMWAIT";

export type FrameSnapshot = {
  cycle: number;
  warpSize: number;
  warps: Array<{
    pc: number;
    activeMask: bigint;
    state: WarpVizState;
    laneR6: Int32Array;
  }>;
};

type PendingEvent =
  | { readyCycle: number; warp: number; laneMask: bigint; dst: number; valueByLane: Int32Array }
  | { readyCycle: number; warp: number; laneMask: bigint; dst: number; valueScalar: number };

export class GpuSim {
  readonly cfg: SimConfig;
  readonly kernel: Kernel;
  readonly globalMem: Int32Array;

  warps: WarpState[] = [];
  stats: SimStats = { cycle: 0, issued: 0, stalled: 0, memTransactions: 0, divergenceEvents: 0 };

  private pending: PendingEvent[] = [];
  private rrWarp = 0;

  private warpHasPendingForMask(warp: number, mask: bigint): boolean {
  for (let i = 0; i < this.pending.length; i++) {
    const ev = this.pending[i];
    if (ev.warp !== warp) continue;
    if ((ev.laneMask & mask) !== BigInt(0)) return true;
  }
  return false;
  }

  getFrameSnapshot(): FrameSnapshot {
    const warps = this.warps.map((w, wi) => {
        let state: WarpVizState = "RUN";
        if (w.done) state = "DONE";
        else if (this.warpHasPendingForMask(wi, w.activeMask)) state = "MEMWAIT";

        const laneR6 = new Int32Array(this.cfg.warpSize);
        for (let lane = 0; lane < this.cfg.warpSize; lane++) {
        laneR6[lane] = this.getReg(wi, lane, 6);
        }

        return {
        pc: w.pc,
        activeMask: w.activeMask,
        state,
        laneR6,
        };
    });

    return {
        cycle: this.stats.cycle,
        warpSize: this.cfg.warpSize,
        warps,
    };
  }

  constructor(cfg: SimConfig, kernel: Kernel, globalMemWords: number) {
    this.cfg = cfg;
    this.kernel = kernel;
    this.globalMem = new Int32Array(globalMemWords);

    const fullMask = (BigInt(1) << BigInt(cfg.warpSize)) - BigInt(1);

    for (let w = 0; w < cfg.residentWarps; w++) {
      this.warps.push({
        pc: 0,
        activeMask: fullMask,
        done: false,
        regs: new Int32Array(cfg.warpSize * kernel.regs),
      });

      for (let lane = 0; lane < cfg.warpSize; lane++) {
        this.setReg(w, lane, 0, lane);
      }
    }
  }

  getReg(warp: number, lane: number, reg: number) {
    const base = lane * this.kernel.regs;
    return this.warps[warp].regs[base + reg];
  }
  setReg(warp: number, lane: number, reg: number, value: number) {
    const base = lane * this.kernel.regs;
    this.warps[warp].regs[base + reg] = value | 0;
  }

  tick() {
    const cycle = this.stats.cycle;

    if (this.pending.length) {
      let write = 0;
      for (let i = 0; i < this.pending.length; i++) {
        const ev = this.pending[i];
        if (ev.readyCycle <= cycle) {
          for (let lane = 0; lane < this.cfg.warpSize; lane++) {
            const bit = BigInt(1) << BigInt(lane);
            if ((ev.laneMask & bit) !== BigInt(0)) {
              if ("valueByLane" in ev) this.setReg(ev.warp, lane, ev.dst, ev.valueByLane[lane]);
              else this.setReg(ev.warp, lane, ev.dst, ev.valueScalar);
            }
          }
        } else {
          this.pending[write++] = ev;
        }
      }
      this.pending.length = write;
    }

    let issuedThisCycle = 0;
    for (let slot = 0; slot < this.cfg.issueWidth; slot++) {
      const warpIndex = this.pickNextWarp();
      if (warpIndex === -1) break;

      const w = this.warps[warpIndex];
      const op = this.kernel.ops[w.pc];

      if (!op) {
        w.done = true;
        continue;
      }

      const mask = w.activeMask;
      if (mask === BigInt(0)) {
        w.done = true;
        continue;
      }

      if (op.kind === "ALU") {
        for (let lane = 0; lane < this.cfg.warpSize; lane++) {
          const bit = BigInt(1) << BigInt(lane);
          if ((mask & bit) === BigInt(0)) continue;
          const v = (this.getReg(warpIndex, lane, op.a) + this.getReg(warpIndex, lane, op.b)) | 0;
          this.setReg(warpIndex, lane, op.dst, v);
        }
        w.pc++;
      } else if (op.kind === "MUL") {
        const values = new Int32Array(this.cfg.warpSize);
        for (let lane = 0; lane < this.cfg.warpSize; lane++) {
          const bit = BigInt(1) << BigInt(lane);
          if ((mask & bit) === BigInt(0)) continue;
          values[lane] = (this.getReg(warpIndex, lane, op.a) * this.getReg(warpIndex, lane, op.b)) | 0;
        }
        this.pending.push({
          readyCycle: cycle + this.cfg.mulLatency,
          warp: warpIndex,
          laneMask: mask,
          dst: op.dst,
          valueByLane: values,
        });
        w.pc++;
      } else if (op.kind === "LDG") {
        const lineWords = 16;
        const touchedLines = new Set<number>();

        const values = new Int32Array(this.cfg.warpSize);
        for (let lane = 0; lane < this.cfg.warpSize; lane++) {
          const bit = BigInt(1) << BigInt(lane);
          if ((mask & bit) === BigInt(0)) continue;
          const addr = this.getReg(warpIndex, lane, op.addr) | 0;
          const wordAddr = addr | 0;
          const line = (wordAddr / lineWords) | 0;
          touchedLines.add(line);
          values[lane] = this.globalMem[wordAddr % this.globalMem.length] | 0;
        }

        this.stats.memTransactions += touchedLines.size;

        this.pending.push({
          readyCycle: cycle + this.cfg.globalMemLatency,
          warp: warpIndex,
          laneMask: mask,
          dst: op.dst,
          valueByLane: values,
        });
        w.pc++;
      } else if (op.kind === "BRA") {
        let takenMask = BigInt(0);
        let notMask = BigInt(0);

        for (let lane = 0; lane < this.cfg.warpSize; lane++) {
          const bit = BigInt(1) << BigInt(lane);
          if ((mask & bit) === BigInt(0)) continue;
          const pred = this.getReg(warpIndex, lane, op.pred);
          if (pred !== 0) takenMask |= bit;
          else notMask |= bit;
        }

        if (takenMask !== BigInt(0) && notMask !== BigInt(0)) {
          this.stats.divergenceEvents++;
          const deferredPc = w.pc + 1;
          for (let lane = 0; lane < this.cfg.warpSize; lane++) {
            const bit = BigInt(1) << BigInt(lane);
            if ((notMask & bit) !== BigInt(0)) this.setReg(warpIndex, lane, 1, deferredPc);
          }
          w.activeMask = takenMask;
          w.pc = op.targetPc;
        } else if (takenMask !== BigInt(0)) {
          w.pc = op.targetPc;
        } else {
          w.pc++;
        }
      } else if (op.kind === "EXIT") {
        w.done = true;
      }

      issuedThisCycle++;
      this.stats.issued++;
    }

    if (issuedThisCycle === 0) this.stats.stalled++;

    for (let wi = 0; wi < this.warps.length; wi++) {
      const w = this.warps[wi];
      if (w.done) continue;

      if (w.activeMask === BigInt(0)) {
        let newMask = BigInt(0);
        let pc = -1;
        for (let lane = 0; lane < this.cfg.warpSize; lane++) {
          const deferred = this.getReg(wi, lane, 1);
          if (deferred !== 0) {
            newMask |= BigInt(1) << BigInt(lane);
            pc = deferred;
            this.setReg(wi, lane, 1, 0);
          }
        }
        if (newMask !== BigInt(0) && pc >= 0) {
          w.activeMask = newMask;
          w.pc = pc;
        }
      }
    }

    this.stats.cycle++;
  }

  run(cycles: number) {
    for (let i = 0; i < cycles; i++) this.tick();
  }

  private pickNextWarp(): number {
    const n = this.warps.length;
    for (let tries = 0; tries < n; tries++) {
      const idx = (this.rrWarp + tries) % n;
      const w = this.warps[idx];
      if (!w.done && !this.warpHasPendingForMask(idx, w.activeMask)) {
        this.rrWarp = (idx + 1) % n;
        return idx;
      }
    }
    return -1;
  }
}