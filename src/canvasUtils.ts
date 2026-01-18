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

export function setupCanvas(imgId: string, canvasId: string): HTMLCanvasElement {
    const img = document.getElementById(imgId) as HTMLImageElement | null;
    const canvas = document.getElementById(canvasId) as HTMLCanvasElement | null;

    if (!img || !canvas) {
        throw new Error(`Impossible de trouver ${imgId} ou ${canvasId} dans le DOM`);
    }

    canvas.width = img.width;
    canvas.height = img.height;
    return canvas;
}

import type { GazePoint, Fixation, Point } from "./types.js";
import { grahamScan } from "./statistics.js";

/**
 * Dessine l'enveloppe convexe et le centre de gravité pour tous les points
 * @param points Liste de tous les points
 * @param fixations Liste des fixations (pour calculer le centre de gravité)
 */
export function drawConvexHullForPoints(points: GazePoint[], fixations: Fixation[]): void {
    const canvas = document.getElementById("heatmap") as HTMLCanvasElement;
    if (!canvas) {
        console.error("Canvas heatmap introuvable");
        return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D du canvas");
        return;
    }

    const img = document.getElementById("stimulus-heat") as HTMLImageElement;
    // Calculer le scale basé sur les dimensions naturelles de l'image
    const scaleX = canvas.width / img.naturalWidth;
    const scaleY = canvas.height / img.naturalHeight;

    if (points.length < 3) return;

    const simplePoints: Point[] = points.map(p => ({ x: p.x * scaleX, y: p.y * scaleY }));
    const hull = grahamScan(simplePoints);

    if (hull.length < 3) return;

    // Clipper le dessin aux dimensions du canvas
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();

    // Dessiner l'enveloppe convexe
    ctx.beginPath();
    ctx.moveTo(hull[0].x, hull[0].y);
    for (let i = 1; i < hull.length; i++) {
        ctx.lineTo(hull[i].x, hull[i].y);
    }
    ctx.closePath();
    ctx.strokeStyle = "rgba(0, 100, 200, 0.8)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(0, 100, 200, 0.1)";
    ctx.fill();

    // Calculer le centre de gravité basé sur les fixations (pondéré par la durée)
    if (fixations.length > 0) {
        const totalDuration = fixations.reduce((sum, f) => sum + (f.endTime - f.startTime), 0);
        const cogX = fixations.reduce((sum, f) => sum + f.x * scaleX * (f.endTime - f.startTime), 0) / totalDuration;
        const cogY = fixations.reduce((sum, f) => sum + f.y * scaleY * (f.endTime - f.startTime), 0) / totalDuration;

        // Dessiner le centre de gravité
        ctx.beginPath();
        ctx.arc(cogX, cogY, 8, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(0, 100, 200, 0.9)";
        ctx.fill();
        ctx.strokeStyle = "rgba(0, 50, 100, 1)";
        ctx.lineWidth = 2;
        ctx.stroke();
    }

    ctx.restore();
}

/**
 * Dessine l'enveloppe convexe et le centre de gravité pour les fixations
 * @param fixations Liste des fixations
 */
export function drawConvexHullForFixations(fixations: Fixation[]): void {
    const canvas = document.getElementById("fixations") as HTMLCanvasElement;
    if (!canvas) {
        console.error("Canvas fixations introuvable");
        return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D du canvas");
        return;
    }

    const img = document.getElementById("stimulus-fix") as HTMLImageElement;
    // Calculer le scale basé sur les dimensions naturelles de l'image
    const scaleX = canvas.width / img.naturalWidth;
    const scaleY = canvas.height / img.naturalHeight;

    if (fixations.length < 3) return;

    const points: Point[] = fixations.map(f => ({ x: f.x * scaleX, y: f.y * scaleY }));
    const hull = grahamScan(points);

    if (hull.length < 3) return;

    // Clipper le dessin aux dimensions du canvas
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, canvas.width, canvas.height);
    ctx.clip();

    // Dessiner l'enveloppe convexe
    ctx.beginPath();
    ctx.moveTo(hull[0].x, hull[0].y);
    for (let i = 1; i < hull.length; i++) {
        ctx.lineTo(hull[i].x, hull[i].y);
    }
    ctx.closePath();
    ctx.strokeStyle = "rgba(200, 0, 100, 0.8)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = "rgba(200, 0, 100, 0.1)";
    ctx.fill();

    // Calculer le centre de gravité (pondéré par la durée)
    const totalDuration = fixations.reduce((sum, f) => sum + (f.endTime - f.startTime), 0);
    const cogX = fixations.reduce((sum, f) => sum + f.x * scaleX * (f.endTime - f.startTime), 0) / totalDuration;
    const cogY = fixations.reduce((sum, f) => sum + f.y * scaleY * (f.endTime - f.startTime), 0) / totalDuration;

    // Dessiner le centre de gravité
    ctx.beginPath();
    ctx.arc(cogX, cogY, 8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(200, 0, 100, 0.9)";
    ctx.fill();
    ctx.strokeStyle = "rgba(100, 0, 50, 1)";
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.restore();
}