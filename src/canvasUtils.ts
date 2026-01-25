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

import type { GazePoint, Fixation, Point, PolygonAOI } from "./types.js";
import { grahamScan } from "./statistics.js";

export function getCanvasScale(canvas: HTMLCanvasElement, img: HTMLImageElement): { scaleX: number; scaleY: number } {
    return {
        scaleX: canvas.width / img.naturalWidth,
        scaleY: canvas.height / img.naturalHeight
    };
}

export type DrawAOIOptions = {
    isDashed?: boolean;
    colors?: Array<{ fill: string; stroke: string }>;
    clearCanvas?: boolean;
};

export function drawPolygonAOIs(
    aoiList: PolygonAOI[], 
    canvasId?: string, 
    imageId?: string, 
    options: DrawAOIOptions = {}
): void {
    const canvasIds = canvasId ? [canvasId] : ["aoi-fix", "aoi-heat"];
    const imageIds = imageId ? [imageId] : ["stimulus-fix", "stimulus-heat"];
    
    const defaultColors = options.colors || [
        { fill: "rgba(153, 255, 153, 0.30)", stroke: "rgba(204, 102, 0, 0.9)" }
    ];

    const autoColors = [
        { fill: "rgba(255, 99, 132, 0.25)", stroke: "rgba(255, 99, 132, 0.9)" },
        { fill: "rgba(54, 162, 235, 0.25)", stroke: "rgba(54, 162, 235, 0.9)" },
        { fill: "rgba(255, 206, 86, 0.25)", stroke: "rgba(255, 206, 86, 0.9)" },
        { fill: "rgba(75, 192, 192, 0.25)", stroke: "rgba(75, 192, 192, 0.9)" },
        { fill: "rgba(153, 102, 255, 0.25)", stroke: "rgba(153, 102, 255, 0.9)" },
        { fill: "rgba(255, 159, 64, 0.25)", stroke: "rgba(255, 159, 64, 0.9)" },
        { fill: "rgba(199, 199, 199, 0.25)", stroke: "rgba(199, 199, 199, 0.9)" },
        { fill: "rgba(83, 102, 255, 0.25)", stroke: "rgba(83, 102, 255, 0.9)" }
    ];

    const colors = options.isDashed ? autoColors : defaultColors;
    const shouldClear = options.clearCanvas !== false;
    
    for (let i = 0; i < canvasIds.length; i++) {
        // Ne pas redimensionner le canvas si on ne veut pas l'effacer
        const canvas = setupCanvas(imageIds[i], canvasIds[i], shouldClear);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            console.error(`Impossible d'obtenir le contexte 2D pour ${canvasIds[i]}`);
            continue;
        }

        const img = document.getElementById(imageIds[i]) as HTMLImageElement;
        const { scaleX, scaleY } = getCanvasScale(canvas, img);

        if (shouldClear) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, canvas.width, canvas.height);
        ctx.clip();

        ctx.lineWidth = options.isDashed ? 3 : 2;
        ctx.font = "16px sans-serif";
        ctx.textBaseline = "top";

        for (let aoiIdx = 0; aoiIdx < aoiList.length; aoiIdx++) {
            const aoi = aoiList[aoiIdx];
            const vertices = aoi.vertices;
            if (vertices.length < 3) continue;

            const color = colors[aoiIdx % colors.length];

            ctx.beginPath();
            ctx.moveTo(vertices[0].x * scaleX, vertices[0].y * scaleY);
            for (let j = 1; j < vertices.length; j++) {
                ctx.lineTo(vertices[j].x * scaleX, vertices[j].y * scaleY);
            }
            ctx.closePath();

            ctx.fillStyle = color.fill;
            ctx.fill();

            ctx.strokeStyle = color.stroke;
            if (options.isDashed) {
                ctx.setLineDash([8, 4]);
            }
            ctx.stroke();
            ctx.setLineDash([]);

            const centerX = vertices.reduce((sum, v) => sum + v.x, 0) / vertices.length * scaleX;
            const centerY = vertices.reduce((sum, v) => sum + v.y, 0) / vertices.length * scaleY;

            ctx.font = "bold 14px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            const labelText = aoi.id;
            const textWidth = ctx.measureText(labelText).width;

            ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
            ctx.fillRect(centerX - textWidth / 2 - 8, centerY - 12, textWidth + 16, 24);

            ctx.fillStyle = "#fff";
            ctx.fillText(labelText, centerX, centerY);
        }

        ctx.restore();
    }
}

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
    const { scaleX, scaleY } = getCanvasScale(canvas, img);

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

export function drawFixations(fixations: Fixation[]): void {
    const canvas = setupCanvas("stimulus-fix", "fixations");
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D du canvas fixations");
        return;
    }

    const img = document.getElementById("stimulus-fix") as HTMLImageElement;
    const { scaleX, scaleY } = getCanvasScale(canvas, img);

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();

    ctx.lineWidth = 2;
    ctx.font = "16px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (let i = 0; i < fixations.length; i++) {
        const f = fixations[i];

        const duration = f.endTime - f.startTime;
        const baseRadius = 10;
        const radius = baseRadius + duration / 50;

        const scaledX = f.x * scaleX;
        const scaledY = f.y * scaleY;

        if (i > 0) {
            const prev = fixations[i - 1];
            const prevScaledX = prev.x * scaleX;
            const prevScaledY = prev.y * scaleY;
            ctx.beginPath();
            ctx.moveTo(prevScaledX, prevScaledY);
            ctx.lineTo(scaledX, scaledY);
            ctx.strokeStyle = "rgba(255, 200, 0, 0.9)";
            ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(scaledX, scaledY, radius, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 165, 0, 0.7)";
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 140, 0, 1)";
        ctx.stroke();

        ctx.fillStyle = "#000";
        ctx.fillText(String(f.index), scaledX, scaledY);
    }

    ctx.restore();
}