# Eye-Tracking Visualization Library

TypeScript library for eye-tracking data analysis and visualization. It detects ocular fixations, generates heatmaps, computes advanced metrics, and automatically identifies areas of interest (AOI).

## Table of Contents

- [Installation](#installation)
- [Project Structure](#project-structure)
- [Data Types](#data-types)
- [Detection Algorithms](#detection-algorithms)
- [Main Modules](#main-modules)
- [Configurable Parameters](#configurable-parameters)
- [Data Export](#data-export)

## Installation

### Prerequisites

- Node.js (v18+)
- TypeScript (^5.9.3)

### Running the Web Application

Open `index.html` in a browser after compilation. A local server is recommended to avoid CORS issues:

```bash
python3 -m http.server
```

## Project Structure

```
eye-tracking/
├── src/
│   ├── main.ts              # Entry point, orchestration
│   ├── types.ts             # TypeScript type definitions
│   ├── fixations.ts         # Detection algorithms (I-DT, I-VT, HMM)
│   ├── statistics.ts        # Metrics computation (saccades, scanpath)
│   ├── heatmap.ts           # Heatmap generation
│   ├── aoi.ts               # AOI management (manual and automatic via DBSCAN)
│   ├── data.ts              # CSV data loading and JSON export
│   ├── canvasUtils.ts       # Canvas drawing utilities
│   ├── parametersManager.ts # Centralized parameter management
│   ├── controlPanel.ts      # User interface
│   └── config.ts            # Configuration and predefined AOIs
├── dist/                    # Compiled JavaScript
├── data/                    # Eye-tracking datasets (CSV)
├── images/                  # Stimulus images
└── index.html               # Web interface
```

## Data Types

### GazePoint

Represents a raw gaze point captured by the eye-tracker.

```typescript
type GazePoint = {
    x: number;       // X coordinate in pixels
    y: number;       // Y coordinate in pixels
    t: number;       // Timestamp in milliseconds
    weight?: number; // Optional weight for the heatmap
};
```

### Fixation

Represents a detected ocular fixation.

```typescript
type Fixation = {
    x: number;         // Center X position
    y: number;         // Center Y position
    startTime: number; // Fixation start time (ms)
    endTime: number;   // Fixation end time (ms)
    index: number;     // Sequence number
};
```

### Saccade

Represents a rapid movement between two fixations.

```typescript
type Saccade = {
    startFixation: number;  // Start fixation index
    endFixation: number;    // End fixation index
    distance: number;       // Euclidean distance (px)
    duration: number;       // Duration (ms)
    velocity: number;       // Average velocity (px/ms)
    amplitude: number;      // Amplitude (px)
    direction: number;      // Direction in radians
};
```

### PolygonAOI

Defines an area of interest as a polygon.

```typescript
type PolygonAOI = {
    id: string;          // Unique identifier
    vertices: Point[];   // Polygon vertices [{x, y}, ...]
};
```

## Detection Algorithms

The library provides three fixation detection algorithms:

### I-DT (Dispersion-Threshold)

Algorithm based on spatial dispersion. Groups consecutive points whose dispersion remains below a threshold.

```typescript
import { computeFixationsIDT } from './fixations';

const fixations = computeFixationsIDT(
    gazePoints,      // Raw gaze points
    spatialRadiusPx, // Max spatial radius (default: 40px)
    minDurationMs    // Minimum duration (default: 80ms)
);
```

### I-VT (Velocity-Threshold)

Algorithm based on velocity. Classifies each point according to its speed relative to the previous point.

```typescript
import { computeFixationsIVT } from './fixations';

const fixations = computeFixationsIVT(
    gazePoints,
    velocityThresholdPxMs, // Velocity threshold (default: 1.0 px/ms)
    minDurationMs          // Minimum duration (default: 80ms)
);
```

### HMM (Hidden Markov Model)

Two-state probabilistic model (fixation/saccade). **Self-adaptive**: uses a GMM for emission initialization, empirical estimation of pi and A, and multistart with Dirichlet noise.

**HMM parameters are not exposed in the UI** because the default values are optimal for most cases. For advanced API usage:

```typescript
import { computeFixationsHMM } from './fixations';

const fixations = computeFixationsHMM(
    gazePoints,
    minDurationMs,            // Minimum duration (default: 80ms)
    emIterations,             // Number of Baum-Welch iterations (default: 10)
    numRestarts,              // Number of Dirichlet restarts (default: 10)
    dirichletConcentration    // Noise concentration (default: 10)
);
```

## Main Modules

### data.ts - Data Loading

```typescript
import { loadRawGazeData } from './data';

// Load raw data (format: time,x,y)
const points = await loadRawGazeData('./data/image_raw.csv');
```

**Expected CSV format (raw data)**:
```csv
time,x,y
0.000000,507.82,396.67
0.004167,507.82,394.56
```

### statistics.ts - Metrics

```typescript
import {
    computeSaccades,
    computeScanpathMetrics,
    computeSpatialDistribution
} from './statistics';

// Compute saccades between fixations
const saccades = computeSaccades(fixations);

// Visual scanpath metrics
const scanpath = computeScanpathMetrics(fixations, saccades);
// Returns: totalLength, convexHullArea, meanSaccadeLength,
//          meanSaccadeVelocity, fixationToSaccadeRatio

// Spatial distribution
const spatial = computeSpatialDistribution(fixations);
// Returns: centerOfGravity, dispersion, coverage
```

### heatmap.ts

```typescript
import { renderHeatmap } from './heatmap';

// Generate a heatmap on the active canvas
renderHeatmap(
    gazePoints,    // Gaze points
    radius,        // Kernel radius (default: 30)
    sigma,         // Gaussian standard deviation (default: 7)
    gamma          // Gamma correction (default: 0.3)
);
```

### aoi.ts - AOI Management

Manages predefined and automatic areas of interest (AOI).

```typescript
import {
    detectAutoAOIs,
    computeAOITimes,
    computeTimeToFirstFixationPerAOI,
    pointInPolygon,
    findFirstFixationInAOI
} from './aoi';

// Automatically detect AOIs with DBSCAN
const autoAOIs = detectAutoAOIs(
    fixations,
    epsilon,     // Clustering radius (default: 100px)
    minPoints,   // Minimum number of fixations (default: 3)
    padding      // Margin around the hull (default: 20px)
);

// Compute time spent in each AOI
const aoiTimes = computeAOITimes(fixations, aoiList);

// Compute time to first fixation per AOI
const ttff = computeTimeToFirstFixationPerAOI(fixations, aoiList);

// Check if a point is inside a polygon
const isInside = pointInPolygon(point, polygon.vertices);

// Find the first fixation in an AOI
const firstFix = findFirstFixationInAOI(fixations, aoiList);
```

### canvasUtils.ts - Drawing Utilities

Functions for drawing fixations, AOIs, and other visual elements on the canvas.

```typescript
import {
    drawPolygonAOIs,
    drawFixations,
    setupCanvas,
    drawConvexHullForFixations
} from './canvasUtils';

// Set up the canvas
const canvas = setupCanvas("image-id", "canvas-id");

// Draw automatic AOIs (dashed style)
drawPolygonAOIs(autoAOIs, "canvas-id", "image-id", { isDashed: true });

// Draw predefined AOIs (solid style)
drawPolygonAOIs(predefinedAOIs, "canvas-id", "image-id");

// Draw fixations
drawFixations(fixations);

// Draw convex hull of fixations
drawConvexHullForFixations(fixations);
```

### fixations.ts - Fixation Metrics

```typescript
import {
    computeFixationStatistics,
    computeFixationCountPerAOI,
    computeFirstFixation
} from './fixations';

// Global fixation statistics
const stats = computeFixationStatistics(fixations);
// Returns: count, meanDuration, totalDuration, minDuration, maxDuration,
//          medianDuration, standardDeviation

// Fixation count per AOI
const counts = computeFixationCountPerAOI(fixations, polygonAOIs);

// First fixation and latency
const firstFix = computeFirstFixation(fixations, polygonAOIs);
// Returns: fixation, aoiId, latency
```

## Configurable Parameters

The `ParametersManager` centralizes all parameters via a singleton:

```typescript
import { ParametersManager } from './parametersManager';

const params = ParametersManager.getInstance();

// Read a parameter
const radius = params.get('spatialRadiusPx');

// Update a parameter
params.set('minDurationMs', 100);

// Get all parameters
const allParams = params.getAll();

// Subscribe to changes
params.subscribe((key, value) => {
    console.log(`${key} changed to ${value}`);
});

// Reset to defaults
params.reset();
```

### Parameter List

| Parameter | Description | Default |
|-----------|-------------|---------|
| `spatialRadiusPx` | Spatial radius for I-DT | 40 |
| `minDurationMs` | Minimum fixation duration | 80 |
| `velocityThresholdPxMs` | Velocity threshold for I-VT | 1.0 |
| `hmmIterations` | Baum-Welch iterations for HMM | 10 |
| `hmmRestarts` | Dirichlet restarts for HMM | 10 |
| `hmmDirichletConcentration` | Dirichlet noise concentration | 10 |
| `heatmapRadius` | Heatmap kernel radius | 30 |
| `heatmapSigma` | Heatmap Gaussian sigma | 7 |
| `heatmapGamma` | Heatmap gamma correction | 0.3 |
| `dbscanEpsilon` | DBSCAN radius for auto-AOI | 100 |
| `dbscanMinPoints` | Minimum points for auto-AOI | 3 |
| `aoiPadding` | Margin around auto-AOI | 20 |
| `predefinedAoiEnabled` | Enable predefined AOIs | 1 |
| `autoAoiEnabled` | Enable automatic AOIs | 0 |

## Data Export

```typescript
import { buildExportData, downloadJson, generateFilename } from './data';

// Build the export object
const exportData = buildExportData(
    metricsData,  // Object containing all computed metrics
    imageId,      // Image ID
    algorithm,    // Algorithm used ('IDT', 'IVT', 'HMM')
    parameters    // Parameters used
);

// Generate a filename with timestamp
const filename = generateFilename(imageId);

// Download as JSON
downloadJson(exportData, filename);
```

### Exported JSON Structure

```json
{
  "metadata": {
    "exportDate": "2024-01-15T10:30:00.000Z",
    "imageId": "image_01",
    "algorithm": "IDT",
    "parameters": { ... }
  },
  "fixationStatistics": {
    "count": 45,
    "totalDurationMs": 10552,
    "meanDurationMs": 234.5,
    "medianDurationMs": 220.0
  },
  "saccadeStatistics": {
    "count": 44,
    "meanDistancePx": 156.3,
    "meanVelocityPxMs": 0.42
  },
  "scanpathMetrics": {
    "totalLengthPx": 6877.2,
    "convexHullAreaPx2": 245678
  },
  "spatialDistribution": {
    "dispersionPx": 187.4,
    "centerOfGravity": { "x": 512, "y": 384 }
  },
  "predefinedAOI": {
    "AOIp1": {
      "fixationCount": 12,
      "totalTimeMs": 2340,
      "ttffMs": 456,
      "meanTimePerFixationMs": 195
    }
  },
  "autoAOI": {
    "AOIa1": {
      "fixationCount": 8,
      "totalTimeMs": 1560,
      "ttffMs": 234,
      "meanTimePerFixationMs": 195
    }
  },
  "fixations": [
    {
      "index": 1,
      "x": 512,
      "y": 384,
      "startTimeMs": 0,
      "endTimeMs": 234,
      "durationMs": 234
    }
  ],
  "saccades": [
    {
      "index": 1,
      "startX": 512,
      "startY": 384,
      "endX": 600,
      "endY": 400,
      "distancePx": 89.4,
      "velocityPxMs": 0.45
    }
  ]
}
```
