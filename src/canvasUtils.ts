export function waitForImage(imgId: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const img = document.getElementById(imgId) as HTMLImageElement | null;
        if (!img) {
            reject(new Error(`Image avec id="${imgId}" introuvable`));
            return;
        }

        if (img.complete) {
            resolve();
            return;
        }

        img.addEventListener("load", () => resolve(), { once: true });
        img.addEventListener("error", () => reject(new Error("Erreur de chargement de l'image")), {
            once: true,
        });
    });
}

export function setupCanvas(imgId: string, canvasId: string, forceResize: boolean = true): HTMLCanvasElement {
    const img = document.getElementById(imgId) as HTMLImageElement | null;
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;

    if (!img || !canvas) {
        throw new Error(`Impossible de trouver ${imgId} ou ${canvasId} dans le DOM`);
    }

    // Ne redimensionner que si nécessaire ou forcé
    if (forceResize || canvas.width !== img.width || canvas.height !== img.height) {
        canvas.width = img.width;
        canvas.height = img.height;
    }
    return canvas;
}

import type { GazePoint, Fixation, Point } from "./types.js";
import { grahamScan } from "./statistics.js";

type ConvexHullStyle = {
    strokeColor: string;
    fillColor: string;
    cogFillColor: string;
    cogStrokeColor: string;
};

export function drawConvexHull(
    points: Array<{ x: number; y: number; t?: number }>,
    fixations: Fixation[],
    canvasId: string,
    imageId: string,
    style?: ConvexHullStyle
): void {
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement;
    if (!canvas) {
        console.error(`Canvas ${canvasId} introuvable`);
        return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D du canvas");
        return;
    }

    const img = document.getElementById(imageId) as HTMLImageElement;
    const scaleX = canvas.width / img.naturalWidth;
    const scaleY = canvas.height / img.naturalHeight;

    if (points.length < 3) return;

    const simplePoints: Point[] = points.map(p => ({ x: p.x * scaleX, y: p.y * scaleY }));
    const hull = grahamScan(simplePoints);

    if (hull.length < 3) return;

    const defaultStyle: ConvexHullStyle = {
        strokeColor: "rgba(0, 100, 200, 0.8)",
        fillColor: "rgba(0, 100, 200, 0.1)",
        cogFillColor: "rgba(0, 100, 200, 0.9)",
        cogStrokeColor: "rgba(0, 50, 100, 1)"
    };

    const activeStyle = style || defaultStyle;

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();

    ctx.beginPath();
    ctx.moveTo(hull[0].x, hull[0].y);
    for (let i = 1; i < hull.length; i++) {
        ctx.lineTo(hull[i].x, hull[i].y);
    }
    ctx.closePath();
    ctx.strokeStyle = activeStyle.strokeColor;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = activeStyle.fillColor;
    ctx.fill();

    if (fixations.length > 0) {
        const totalDuration = fixations.reduce((sum, f) => sum + (f.endTime - f.startTime), 0);
        const cogX = fixations.reduce((sum, f) => sum + f.x * scaleX * (f.endTime - f.startTime), 0) / totalDuration;
        const cogY = fixations.reduce((sum, f) => sum + f.y * scaleY * (f.endTime - f.startTime), 0) / totalDuration;

        ctx.beginPath();
        ctx.arc(cogX, cogY, 8, 0, Math.PI * 2);
        ctx.fillStyle = activeStyle.cogFillColor;
        ctx.fill();
        ctx.strokeStyle = activeStyle.cogStrokeColor;
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    ctx.restore();
}

export function drawConvexHullForPoints(points: GazePoint[], fixations: Fixation[]): void {
    drawConvexHull(points, fixations, "heatmap", "stimulus-heat", {
        strokeColor: "rgba(0, 100, 200, 0.8)",
        fillColor: "rgba(0, 100, 200, 0.1)",
        cogFillColor: "rgba(0, 100, 200, 0.9)",
        cogStrokeColor: "rgba(0, 50, 100, 1)"
    });
}

export function drawConvexHullForFixations(fixations: Fixation[]): void {
    drawConvexHull(fixations, fixations, "fixations", "stimulus-fix", {
        strokeColor: "rgba(200, 0, 100, 0.8)",
        fillColor: "rgba(200, 0, 100, 0.1)",
        cogFillColor: "rgba(200, 0, 100, 0.9)",
        cogStrokeColor: "rgba(100, 0, 50, 1)"
    });
}