// Script de débogage pour comparer I-VT et I-DT
import { readFileSync } from 'fs';

// ============================================================================
// FONCTIONS DE CALCUL DES FIXATIONS (copiées de fixations.ts)
// ============================================================================

function computeFixationsIDT(points, spatialRadiusPx, minDurationMs) {
    if (points.length === 0) return [];

    const sorted = [...points].sort((a, b) => a.t - b.t);

    const fixations = [];
    let cluster = [];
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

function computeFixationsIVT(points, velocityThreshold, minDurationMs) {
    if (points.length < 2) return [];

    const sorted = [...points].sort((a, b) => a.t - b.t);
    const fixations = [];
    let cluster = [];
    let index = 1;

    const flushCluster = () => {
        if (cluster.length === 0) return;
        const startTime = cluster[0].t;
        const endTime = cluster[cluster.length - 1].t;
        const duration = endTime - startTime;

        if (duration >= minDurationMs) {
            const cx = cluster.reduce((sum, p) => sum + p.x, 0) / cluster.length;
            const cy = cluster.reduce((sum, p) => sum + p.y, 0) / cluster.length;
            fixations.push({ x: cx, y: cy, startTime, endTime, index: index++ });
        }

        cluster = [];
    };

    for (let i = 0; i < sorted.length; i++) {
        const p = sorted[i];

        if (i === 0) {
            cluster.push(p);
            continue;
        }

        const prev = sorted[i - 1];
        const dx = p.x - prev.x;
        const dy = p.y - prev.y;
        const dt = p.t - prev.t;

        if (dt === 0) {
            cluster.push(p);
            continue;
        }

        const velocity = Math.sqrt(dx * dx + dy * dy) / dt;

        if (velocity <= velocityThreshold) {
            cluster.push(p);
        } else {
            flushCluster();
            cluster.push(p);
        }
    }

    flushCluster();
    return fixations;
}

// ============================================================================
// FONCTION DE TEST POINT DANS POLYGONE
// ============================================================================

function pointInPolygon(point, vertices) {
    let inside = false;

    for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
        const xi = vertices[i].x, yi = vertices[i].y;
        const xj = vertices[j].x, yj = vertices[j].y;

        const intersect =
            (yi > point.y) !== (yj > point.y) &&
            point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 0.0000001) + xi;

        if (intersect) inside = !inside;
    }

    return inside;
}

// ============================================================================
// CHARGEMENT DES DONNÉES
// ============================================================================

function loadRawGazeData(filePath) {
    const text = readFileSync(filePath, 'utf-8');
    const lines = text.trim().split(/\r?\n/);
    const header = lines[0].split(',');

    const colX = header.indexOf('x');
    const colY = header.indexOf('y');
    const colT = header.indexOf('time');

    const points = [];

    for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(',');
        const x = parseFloat(row[colX]);
        const y = parseFloat(row[colY]);
        const t = parseFloat(row[colT]) * 1000;

        if (!isNaN(x) && !isNaN(y) && !isNaN(t)) {
            points.push({ x, y, t });
        }
    }

    return points;
}

// ============================================================================
// SCRIPT PRINCIPAL
// ============================================================================

const AOI_1 = {
    id: "AOI-1",
    vertices: [
        { x: 660, y: 350 },
        { x: 810, y: 350 },
        { x: 810, y: 460 },
        { x: 660, y: 460 }
    ]
};

const SPATIAL_RADIUS_PX = 40;
const MIN_DURATION_MS = 80;
const VELOCITY_THRESHOLD_PX_MS = 2.0;

const filePath = './data/i05june05_static_street_boston_p1010764_raw.csv';
const points = loadRawGazeData(filePath);

console.log(`Total points: ${points.length}`);

// Calculer les fixations avec I-DT
const fixationsIDT = computeFixationsIDT(points, SPATIAL_RADIUS_PX, MIN_DURATION_MS);
console.log(`\n=== I-DT ===`);
console.log(`Total fixations: ${fixationsIDT.length}`);

let countInAOI_IDT = 0;
for (const f of fixationsIDT) {
    if (pointInPolygon({ x: f.x, y: f.y }, AOI_1.vertices)) {
        countInAOI_IDT++;
        console.log(`Fixation ${f.index} dans AOI-1: (${f.x.toFixed(2)}, ${f.y.toFixed(2)}), durée: ${(f.endTime - f.startTime).toFixed(0)}ms`);
    }
}
console.log(`Fixations dans AOI-1: ${countInAOI_IDT}`);

// Calculer les fixations avec I-VT
const fixationsIVT = computeFixationsIVT(points, VELOCITY_THRESHOLD_PX_MS, MIN_DURATION_MS);
console.log(`\n=== I-VT ===`);
console.log(`Total fixations: ${fixationsIVT.length}`);

let countInAOI_IVT = 0;
for (const f of fixationsIVT) {
    if (pointInPolygon({ x: f.x, y: f.y }, AOI_1.vertices)) {
        countInAOI_IVT++;
        console.log(`Fixation ${f.index} dans AOI-1: (${f.x.toFixed(2)}, ${f.y.toFixed(2)}), durée: ${(f.endTime - f.startTime).toFixed(0)}ms`);
    }
}
console.log(`Fixations dans AOI-1: ${countInAOI_IVT}`);

// Afficher les premières fixations I-VT pour comparaison
console.log(`\n=== Premières 10 fixations I-VT ===`);
for (let i = 0; i < Math.min(10, fixationsIVT.length); i++) {
    const f = fixationsIVT[i];
    const inAOI = pointInPolygon({ x: f.x, y: f.y }, AOI_1.vertices);
    console.log(`Fixation ${f.index}: (${f.x.toFixed(2)}, ${f.y.toFixed(2)}), durée: ${(f.endTime - f.startTime).toFixed(0)}ms, dans AOI-1: ${inAOI}`);
}
