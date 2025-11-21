import type { PolygonAOI } from "./types.js";

export const POLYGON_AOIS: PolygonAOI[] = [
    {
        id: "AOI-parasol",
        vertices: [
            { x: 89, y: 446 },
            { x: 108, y: 449 },
            { x: 110, y: 429 },
            { x: 140, y: 408 },
            { x: 112, y: 401 },
            { x: 113, y: 330 },
            { x: 332, y: 312 },
            { x: 110, y: 188 },
            { x: 2, y: 220 },
            { x: 2, y: 309 },
            { x: 91, y: 315 },
            { x: 87, y: 406 },
            { x: 58, y: 411 },
            { x: 89, y: 427 },
            { x: 89, y: 446 }
        ]
    },
    {
        id: "AOI-island",
        vertices: [
            { x: 333, y: 332 },
            { x: 632, y: 334 },
            { x: 616, y: 319 },
            { x: 584, y: 332 },
            { x: 580, y: 299 },
            { x: 326, y: 297 }
        ]
    }
];

// paramètres de détection de fixations
export const SPATIAL_RADIUS_PX = 40;
export const MIN_DURATION_MS = 80;

// paramètres heatmap
export const HEATMAP_RADIUS = 30;
export const HEATMAP_SIGMA = 7;