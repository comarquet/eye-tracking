import type { PolygonAOI } from "./types.js";

export const POLYGON_AOIS_MAP: Record<string, PolygonAOI[]> = {
    "i05june05_static_street_boston_p1010764": [
        {
            id: "AOI-1",
            vertices: [
                { x: 660, y: 350 },
                { x: 810, y: 350 },
                { x: 810, y: 460 },
                { x: 660, y: 460 }
            ]
        },
        {
            id: "AOI-2",
            vertices: [
                { x: 0, y: 0 },
                { x: 200, y: 0 },
                { x: 200, y: 200 },
                { x: 0, y: 200 }
            ]
        }
    ],
    "i1032358": [
        {
            id: "AOI-1",
            vertices: [
                { x: 410, y: 370 },
                { x: 490, y: 370 },
                { x: 490, y: 450 },
                { x: 410, y: 450 }
            ]
        },
        {
            id: "AOI-2",
            vertices: [
                { x: 0, y: 0 },
                { x: 200, y: 0 },
                { x: 200, y: 200 },
                { x: 0, y: 200 }
            ]
        }
    ],
    "i1032393": [
        {
            id: "AOI-1",
            vertices: [
                { x: 450, y: 310 },
                { x: 550, y: 310 },
                { x: 550, y: 430 },
                { x: 450, y: 430 }
            ]
        },
        {
            id: "AOI-2",
            vertices: [
                { x: 80, y: 490 },
                { x: 150, y: 490 },
                { x: 150, y: 560 },
                { x: 80, y: 560 }
            ]
        }
    ],
    "test_simple": [
        {
            id: "TOP_LEFT",
            vertices: [
                { x: 50, y: 50 },
                { x: 250, y: 50 },
                { x: 250, y: 250 },
                { x: 50, y: 250 }
            ]
        },
        {
            id: "TOP_RIGHT",
            vertices: [
                { x: 350, y: 50 },
                { x: 550, y: 50 },
                { x: 550, y: 250 },
                { x: 350, y: 250 }
            ]
        },
        {
            id: "BOTTOM",
            vertices: [
                { x: 150, y: 350 },
                { x: 450, y: 350 },
                { x: 450, y: 550 },
                { x: 150, y: 550 }
            ]
        }
    ],
    "test_all_metrics": [
        {
            id: "TOP_LEFT",
            vertices: [
                { x: 50, y: 50 },
                { x: 250, y: 50 },
                { x: 250, y: 250 },
                { x: 50, y: 250 }
            ]
        },
        {
            id: "TOP_RIGHT",
            vertices: [
                { x: 350, y: 50 },
                { x: 550, y: 50 },
                { x: 550, y: 250 },
                { x: 350, y: 250 }
            ]
        },
        {
            id: "BOTTOM",
            vertices: [
                { x: 150, y: 350 },
                { x: 450, y: 350 },
                { x: 450, y: 550 },
                { x: 150, y: 550 }
            ]
        }
    ],
    "test_aoi": [
        {
            id: "TOP_LEFT",
            vertices: [
                { x: 50, y: 50 },
                { x: 250, y: 50 },
                { x: 250, y: 250 },
                { x: 50, y: 250 }
            ]
        },
        {
            id: "TOP_RIGHT",
            vertices: [
                { x: 350, y: 50 },
                { x: 550, y: 50 },
                { x: 550, y: 250 },
                { x: 350, y: 250 }
            ]
        },
        {
            id: "BOTTOM",
            vertices: [
                { x: 150, y: 350 },
                { x: 450, y: 350 },
                { x: 450, y: 550 },
                { x: 150, y: 550 }
            ]
        }
    ],
    "test_edge_cases": [
        {
            id: "TOP_LEFT",
            vertices: [
                { x: 50, y: 50 },
                { x: 250, y: 50 },
                { x: 250, y: 250 },
                { x: 50, y: 250 }
            ]
        },
        {
            id: "TOP_RIGHT",
            vertices: [
                { x: 350, y: 50 },
                { x: 550, y: 50 },
                { x: 550, y: 250 },
                { x: 350, y: 250 }
            ]
        },
        {
            id: "BOTTOM",
            vertices: [
                { x: 150, y: 350 },
                { x: 450, y: 350 },
                { x: 450, y: 550 },
                { x: 150, y: 550 }
            ]
        }
    ]
};

export const POLYGON_AOIS: PolygonAOI[] = [];

// Ces paramètres sont maintenant gérés par ParametersManager (src/parametersManager.ts)
// et peuvent être modifiés dynamiquement via l'interface utilisateur

// export const SPATIAL_RADIUS_PX = 40;
// export const MIN_DURATION_MS = 80;
// export const VELOCITY_THRESHOLD_PX_MS = 1.0; // 2000 px/s pour IVT - adapté aux données 240 Hz
// export const HEATMAP_RADIUS = 30;
// export const HEATMAP_SIGMA = 7;