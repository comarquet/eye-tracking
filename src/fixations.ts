import type { GazePoint, Fixation } from "./types.js";
import { setupCanvas } from "./canvasUtils.js";

export function computeFixations(
    points: GazePoint[],
    spatialRadiusPx: number,
    minDurationMs: number
): Fixation[] {
    if (points.length === 0) return [];

    const sorted = [...points].sort((a, b) => a.t - b.t);

    const fixations: Fixation[] = [];
    let cluster: GazePoint[] = [];
    let sumX = 0;
    let sumY = 0;
    let index = 1;

    const flushCluster = () => {
        if (cluster.length === 0) return;
        const startTime = cluster[0].t;
        const endTime = cluster[cluster.length - 1].t;
        const duration = endTime - startTime;

        if (duration >= minDurationMs) {
            const cx = sumX / cluster.length;
            const cy = sumY / cluster.length;
            fixations.push({ x: cx, y: cy, startTime, endTime, index: index++ });
        }

        cluster = [];
        sumX = 0;
        sumY = 0;
    };

    for (const p of sorted) {
        if (cluster.length === 0) {
            cluster.push(p);
            sumX = p.x;
            sumY = p.y;
            continue;
        }

        const centerX = sumX / cluster.length;
        const centerY = sumY / cluster.length;
        const dx = p.x - centerX;
        const dy = p.y - centerY;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist <= spatialRadiusPx) {
            cluster.push(p);
            sumX += p.x;
            sumY += p.y;
        } else {
            flushCluster();
            cluster.push(p);
            sumX = p.x;
            sumY = p.y;
        }
    }

    flushCluster();
    return fixations;
}

export function drawFixations(fixations: Fixation[]): void {
    const canvas = setupCanvas("stimulus-fix", "fixations");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D du canvas fixations");
        return;
    }

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineWidth = 2;
    ctx.font = "16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < fixations.length; i++) {
        const f = fixations[i];

        const duration = f.endTime - f.startTime;
        const baseRadius = 10;
        const radius = baseRadius + duration / 50;

        if (i > 0) {
            const prev = fixations[i - 1];
            ctx.beginPath();
            ctx.moveTo(prev.x, prev.y);
            ctx.lineTo(f.x, f.y);
            ctx.strokeStyle = "rgba(255, 200, 0, 0.9)";
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 165, 0, 0.7)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 140, 0, 1)";
        ctx.stroke();

        ctx.fillStyle = "#000";
        ctx.fillText(String(f.index), f.x, f.y);
    }
}