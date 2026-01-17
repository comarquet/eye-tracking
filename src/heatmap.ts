import type { GazePoint } from "./types.js";
import { setupCanvas } from "./canvasUtils.js";

function computeDensityMap(
    points: GazePoint[],
    width: number,
    height: number,
    radius: number,
    sigma?: number
): Float32Array {
    const density = new Float32Array(width * height);
    const s = sigma ?? radius / 2;
    const twoSigma2 = 2 * s * s;

    for (const p of points) {
        const cx = Math.round(p.x);
        const cy = Math.round(p.y);
        const w = p.weight ?? 1;

        const xMin = Math.max(0, cx - radius);
        const xMax = Math.min(width - 1, cx + radius);
        const yMin = Math.max(0, cy - radius);
        const yMax = Math.min(height - 1, cy + radius);

        for (let y = yMin; y <= yMax; y++) {
            const dy = y - cy;
            for (let x = xMin; x <= xMax; x++) {
                const dx = x - cx;
                const dist2 = dx * dx + dy * dy;

                if (dist2 > radius * radius) continue;

                const k = Math.exp(-dist2 / twoSigma2);
                const idx = y * width + x;
                density[idx] += w * k;
            }
        }
    }

    return density;
}

function colormapJet(t: number): { r: number; g: number; b: number } {
    t = Math.max(0, Math.min(1, t));
    let r = 0, g = 0, b = 0;

    if (t < 0.25) {
        const tt = t / 0.25;
        g = Math.round(255 * tt);
        b = 255;
    } else if (t < 0.5) {
        const tt = (t - 0.25) / 0.25;
        g = 255;
        b = Math.round(255 * (1 - tt));
    } else if (t < 0.75) {
        const tt = (t - 0.5) / 0.25;
        r = Math.round(255 * tt);
        g = 255;
    } else {
        const tt = (t - 0.75) / 0.25;
        r = 255;
        g = Math.round(255 * (1 - tt));
    }

    return { r, g, b };
}

function createHeatmapImageData(
    density: Float32Array,
    width: number,
    height: number,
    gamma: number
): ImageData {
    const imageData = new ImageData(width, height);
    const data = imageData.data;

    let maxVal = 0;
    for (let i = 0; i < density.length; i++) {
        if (density[i] > maxVal) maxVal = density[i];
    }
    if (maxVal === 0) return imageData;

    for (let i = 0; i < density.length; i++) {
        const v = density[i];
        const offset = i * 4;

        if (v <= 0) {
            data[offset + 3] = 0;
            continue;
        }

        const norm = Math.pow(v / maxVal, gamma);

        const { r, g, b } = colormapJet(norm);

        data[offset] = r;
        data[offset + 1] = g;
        data[offset + 2] = b;
        data[offset + 3] = Math.round(255 * norm);
    }

    return imageData;
}

export function renderHeatmap(points: GazePoint[], radius: number, sigma: number, gamma: number): void {
    const canvas = setupCanvas("stimulus-heat", "heatmap");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D du canvas heatmap");
        return;
    }

    const img = document.getElementById("stimulus-heat") as HTMLImageElement;
    // Calculer le scale basé sur les dimensions naturelles de l'image
    const scaleX = canvas.width / img.naturalWidth;
    const scaleY = canvas.height / img.naturalHeight;

    // Appliquer le scale aux points avant de calculer la heatmap
    const scaledPoints = points.map(p => ({
        ...p,
        x: p.x * scaleX,
        y: p.y * scaleY
    }));

    const { width, height } = canvas;

    const density = computeDensityMap(
        scaledPoints,
        width,
        height,
        radius,
        sigma
    );

    const heatmapData = createHeatmapImageData(density, width, height, gamma);
    ctx.putImageData(heatmapData, 0, 0);
}
