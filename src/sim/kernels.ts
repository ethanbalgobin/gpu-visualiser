// src/sim/kernels.ts
import type { Kernel } from "./gpuSim";

export const vecAddKernel: Kernel = {
  regs: 10,
  ops: [
    { kind: "ALU", dst: 5, a: 2, b: 0 }, 
    { kind: "LDG", dst: 6, addr: 5 },

    { kind: "ALU", dst: 5, a: 3, b: 0 },
    { kind: "LDG", dst: 7, addr: 5 },

    { kind: "ALU", dst: 6, a: 6, b: 7 },

    { kind: "ALU", dst: 2, a: 2, b: 9 },
    { kind: "ALU", dst: 3, a: 3, b: 9 },

    { kind: "BRA", pred: 8, targetPc: 0 },
  ],
};