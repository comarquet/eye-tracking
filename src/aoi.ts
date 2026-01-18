import type { Fixation, Point, PolygonAOI } from "./types.js";
import { setupCanvas } from "./canvasUtils.js";

function pointInPolygon(point: Point, vertices: Point[]): boolean {
    let inside = false;

    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
        const xi = vertices[i].x, yi = vertices[i].y;
        const xj = vertices[j].x, yj = vertices[j].y;

        const intersect =
            (yi > point.y) !== (yj > point.y) &&
            point.x <
            ((xj - xi) * (point.y - yi)) / (yj - yi + 0.0000001) + xi;

        if (intersect) inside = !inside;
    }

    return inside;
}

export function computePolygonAOITimes(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): Record<string, number> {
    const results: Record<string, number> = {};

    for (const aoi of aoiList) {
        results[aoi.id] = 0;
    }

    for (const f of fixations) {
        const p: Point = { x: f.x, y: f.y };
        const duration = f.endTime - f.startTime;

        for (const aoi of aoiList) {
            if (pointInPolygon(p, aoi.vertices)) {
                results[aoi.id] += duration;
            }
        }
    }

    return results;
}

/**
 * Trouve la première fixation qui tombe dans une AOI et retourne le nom de l'AOI
 * @param fixations Liste des fixations
 * @param aoiList Liste des AOIs
 * @returns Le nom de l'AOI de la première fixation, ou null si aucune fixation ne tombe dans une AOI
 */
export function findFirstFixationInAOI(
    fixations: Fixation[],
    aoiList: PolygonAOI[]
): string | null {
    for (const f of fixations) {
        const p: Point = { x: f.x, y: f.y };
        for (const aoi of aoiList) {
            if (pointInPolygon(p, aoi.vertices)) {
                return aoi.id;
            }
        }
    }
    return null;
}

export function drawPolygonAOIs(aoiList: PolygonAOI[]): void {
    const canvasIds = ["aoi-fix", "aoi-heat"];
    const imageIds = ["stimulus-fix", "stimulus-heat"];
    
    for (let i = 0; i < canvasIds.length; i++) {
        const canvas = setupCanvas(imageIds[i], canvasIds[i]);
        const ctx = canvas.getContext("2d");
        if (!ctx) {
            console.error(`Impossible d'obtenir le contexte 2D pour ${canvasIds[i]}`);
            continue;
        }

        const img = document.getElementById(imageIds[i]) as HTMLImageElement;
        // Calculer le scale basé sur les dimensions naturelles de l'image
        const scaleX = canvas.width / img.naturalWidth;
        const scaleY = canvas.height / img.naturalHeight;

        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Clipper le dessin aux dimensions du canvas
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, canvas.width, canvas.height);
        ctx.clip();

        ctx.lineWidth = 2;
        ctx.font = "16px sans-serif";
        ctx.textBaseline = "top";

        for (const aoi of aoiList) {
            const vertices = aoi.vertices;
            if (vertices.length < 3) continue;

            ctx.beginPath();
            ctx.moveTo(vertices[0].x * scaleX, vertices[0].y * scaleY);
            for (let j = 1; j < vertices.length; j++) {
                ctx.lineTo(vertices[j].x * scaleX, vertices[j].y * scaleY);
            }
            ctx.closePath();

            ctx.fillStyle = "rgba(153, 255, 153, 0.30)";
            ctx.fill();

            ctx.strokeStyle = "rgba(204, 102, 0, 0.9)";
            ctx.stroke();

            // Dessiner le label avec le nom de l'AOI
            const centerX = vertices.reduce((sum, v) => sum + v.x, 0) / vertices.length * scaleX;
            const centerY = vertices.reduce((sum, v) => sum + v.y, 0) / vertices.length * scaleY;

            ctx.font = "bold 14px Arial";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";

            const labelText = aoi.id;
            const textWidth = ctx.measureText(labelText).width;

            // Fond du label
            ctx.fillStyle = "rgba(0, 0, 0, 0.7)";
            ctx.fillRect(centerX - textWidth / 2 - 8, centerY - 12, textWidth + 16, 24);

            // Texte
            ctx.fillStyle = "#fff";
            ctx.fillText(labelText, centerX, centerY);
        }

        ctx.restore();
    }
}

export function drawAOIHistogram(
    aoiTimes: Record<string, number>,
    totalFixationTime: number
): void {
    const canvas = document.getElementById("aoi-histogram") as HTMLCanvasElement | null;
    if (!canvas) {
        console.error("Canvas aoi-histogram introuvable");
        return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) {
        console.error("Impossible d'obtenir le contexte 2D pour l'histogramme");
        return;
    }

    const entries = Object.entries(aoiTimes);
    if (entries.length === 0) return;

    const totalTime = totalFixationTime;

    if (totalTime <= 0) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.font = "16px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Aucune fixation", canvas.width / 2, canvas.height / 2);
        return;
    }

    const normalized = entries.map(([id, t]) => ({
        id,
        time: t,
        proportion: t / totalTime
    }));

    const marginLeft = 60;
    const marginRight = 20;
    const marginTop = 20;
    const marginBottom = 60;

    const plotWidth = canvas.width - marginLeft - marginRight;
    const plotHeight = canvas.height - marginTop - marginBottom;

    const n = normalized.length;
    const barGap = 10;
    const barWidth = Math.max(10, (plotWidth - barGap * (n - 1)) / n);

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.strokeStyle = "black";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(marginLeft, marginTop);
    ctx.lineTo(marginLeft, marginTop + plotHeight);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(marginLeft, marginTop + plotHeight);
    ctx.lineTo(marginLeft + plotWidth, marginTop + plotHeight);
    ctx.stroke();

    ctx.font = "12px sans-serif";
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    const yTicks = [0, 0.25, 0.5, 0.75, 1];
    for (const v of yTicks) {
        const y = marginTop + plotHeight * (1 - v);
        ctx.beginPath();
        ctx.moveTo(marginLeft - 5, y);
        ctx.lineTo(marginLeft, y);
        ctx.stroke();
        ctx.fillText((v * 100).toFixed(0) + " %", marginLeft - 8, y);
    }

    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    const maxBarHeight = plotHeight;

    normalized.forEach((item, index) => {
        const x = marginLeft + index * (barWidth + barGap);
        const barHeight = item.proportion * maxBarHeight;
        const y = marginTop + plotHeight - barHeight;

        ctx.fillStyle = "rgba(0, 120, 255, 0.7)";
        ctx.fillRect(x, y, barWidth, barHeight);

        ctx.strokeStyle = "rgba(0, 0, 0, 0.8)";
        ctx.strokeRect(x, y, barWidth, barHeight);

        const labelY = marginTop + plotHeight + 5;
        ctx.save();
        ctx.translate(x + barWidth / 2, labelY);
        ctx.rotate(0);
        ctx.fillStyle = "black";
        ctx.fillText(item.id, 0, 0);
        ctx.restore();

        ctx.textBaseline = "bottom";
        ctx.fillStyle = "black";
        ctx.fillText(
            (item.proportion * 100).toFixed(1) + "%",
            x + barWidth / 2,
            y - 2
        );
        ctx.textBaseline = "top";
    });

    ctx.font = "14px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(
        "Proportion du temps de fixation par AOI (sur le total image)",
        canvas.width / 2,
        2
    );
}