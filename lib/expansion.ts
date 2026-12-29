// Next phase of Villaggio on the flyer floor plan: the new plan and the old plan it replaces.
// Schematic. Order and position follow the two master plan images (Dec 2026); the
// images give no lot numbers, sizes or dates, so the shop split is only indicative.
// Same SVG units as lib/floorplan.ts. The plan grows north (y < 30) and east (x > PLAN.W).
import { PLAN, type Box } from "@/lib/floorplan";

export type PlanView = "today" | "new" | "old";
export type FutureBlock = Box & { split?: number; label?: string };
export type FutureLabel = { key: string; x: number; y: number; size?: number; rot?: number };
export type Future = {
  view: { x: number; y: number; w: number; h: number };
  streets: Box[];
  blocks: FutureBlock[];
  dome?: { x: number; y: number; r: number };
  road: string;
  parking: Box[];
  labels: FutureLabel[];
};

const A = PLAN.anchors, R = PLAN.W;
const OUT = -112, IN = 12; // tops of the outer and inner rows
const ROW = 78, ST = -34; // row depth, top of the street between them
const box = (x1: number, x2: number, y: number, h: number, split?: number, label?: string): FutureBlock => ({ x: x1, y, w: x2 - x1, h, split, label });

const NEW: Future = {
  view: { x: 0, y: -206, w: R + 500, h: 656 },
  streets: [{ x: A.pisa - 120, y: ST, w: R + 410 - (A.pisa - 120), h: 46 }, { x: A.paris, y: OUT, w: A.parisEnd - A.paris, h: 142 }],
  blocks: [
    box(A.pisa - 120, A.paris - 6, OUT, ROW, 14, "outer"),
    box(A.parisEnd + 6, A.oxford - 6, OUT, ROW, 8, "outer"),
    box(A.pisaEnd + 10, A.eastRow - 30, IN, ROW + 14, undefined, "anchor"),
    box(A.eastRow - 22, A.paris - 72, IN, ROW + 14, 5, "inner"),
    box(A.mkEnd + 8, A.oxford - 14, IN, ROW + 14, 6, "inner"),
    box(A.oxford + 6, R + 110, OUT, ROW, 8, "wing"),
    box(R - 140, R + 110, IN, 46, 6, "wing"),
    box(R + 8, R + 100, 96, 130, 2, "beside"),
    box(R + 262, R + 410, OUT, ROW, 3, "wing"),
    box(R + 262, R + 410, IN, ROW, 3, "wing"),
  ],
  road: `M 0 -180 H ${R + 380} Q ${R + 460} -180 ${R + 460} -90 V 450`,
  dome: { x: R + 186, y: ST + 23, r: 66 },
  parking: [{ x: R + 130, y: 130, w: 280, h: 96 }],
  labels: [
    { key: "road", x: 700, y: -180 },
    { key: "road", x: R + 460, y: 230, rot: 90 },
    { key: "mainParking", x: (A.pisa - 120 + A.paris) / 2, y: OUT - 18 },
    { key: "eastParking", x: R + 186, y: OUT - 18 },
    { key: "dome", x: R + 186, y: ST + 23, size: 13 },
    { key: "parking", x: R + 270, y: 178 },
  ],
};

const OLD: Future = {
  view: NEW.view,
  streets: [{ x: A.eastRow - 60, y: ST, w: A.oxford - A.eastRow + 60, h: 46 }],
  blocks: [
    box(A.eastRow - 60, A.paris - 60, OUT, ROW, 5, "outer"),
    box(A.paris - 46, A.parisEnd + 10, OUT, ROW, 2, "outer"),
    box(A.parisEnd + 34, A.parisEnd + 130, OUT, ROW, 2, "outer"),
    box(A.parisEnd + 150, A.oxford - 6, OUT, ROW, 3, "outer"),
    box(A.eastRow - 22, A.paris - 72, IN, ROW + 14, 4, "inner"),
    box(A.mkEnd + 8, A.oxford - 14, IN, ROW + 14, 4, "inner"),
    // separate block across Jalan Boulevard
    box(R + 130, R + 410, OUT, 56, 6, "island"),
    box(R + 354, R + 410, OUT + 60, 200, undefined, "island"),
    box(R + 130, R + 186, OUT + 60, 90, undefined, "island"),
    box(R + 150, R + 240, 90, 58, undefined, "island"),
  ],
  road: `M 0 -180 H ${R - 70} C ${R + 40} -180 ${R + 60} -120 ${R + 60} 20 V 450`,
  parking: [{ x: R + 130, y: 180, w: 280, h: 96 }],
  labels: [
    { key: "road", x: 700, y: -180 },
    { key: "road", x: R + 60, y: 230, rot: 90 },
    { key: "island", x: R + 270, y: 20 },
    { key: "parking", x: R + 270, y: 228 },
  ],
};

export const FUTURE: Record<Exclude<PlanView, "today">, Future> = { new: NEW, old: OLD };
