# Eye-Tracking Visualization Library

Bibliothèque TypeScript pour l'analyse et la visualisation de données d'eye-tracking. Elle permet de détecter les fixations oculaires, générer des heatmaps, calculer des métriques avancées et identifier automatiquement les zones d'intérêt (AOI).

## Table des matières

- [Installation](#installation)
- [Structure du projet](#structure-du-projet)
- [Types de données](#types-de-données)
- [Algorithmes de détection](#algorithmes-de-détection)
- [Modules principaux](#modules-principaux)
- [Paramètres configurables](#paramètres-configurables)
- [Export des données](#export-des-données)

## Installation

### Prérequis

- Node.js (v18+)
- TypeScript (^5.9.3)

### Lancer l'application web

Ouvrir `index.html` dans un navigateur après compilation. Un serveur local est recommandé pour éviter les problèmes CORS :

```bash
python3 -m http.server
```

## Structure du projet

```
visualisation/
├── src/
│   ├── main.ts              # Point d'entrée, orchestration
│   ├── types.ts             # Définitions des types TypeScript
│   ├── fixations.ts         # Algorithmes de détection (I-DT, I-VT, HMM)
│   ├── statistics.ts        # Calcul des métriques (saccades, scanpath)
│   ├── heatmap.ts           # Génération de heatmaps
│   ├── aoi.ts               # Gestion des AOI (manuelles et automatiques via DBSCAN)
│   ├── csv.ts               # Chargement des données CSV
│   ├── canvasUtils.ts       # Utilitaires de dessin canvas
│   ├── parametersManager.ts # Gestion centralisée des paramètres
│   ├── controlPanel.ts      # Interface utilisateur
│   ├── export.ts            # Export des résultats en JSON
│   └── config.ts            # Configuration et AOI prédéfinies
├── dist/                    # JavaScript compilé
├── data/                    # Datasets d'eye-tracking (CSV)
├── images/                  # Images stimuli
└── index.html               # Interface web
```

## Types de données

### GazePoint

Représente un point de regard brut capturé par l'eye-tracker.

```typescript
type GazePoint = {
    x: number;       // Coordonnée X en pixels
    y: number;       // Coordonnée Y en pixels
    t: number;       // Timestamp en millisecondes
    weight?: number; // Poids optionnel pour la heatmap
};
```

### Fixation

Représente une fixation oculaire détectée.

```typescript
type Fixation = {
    x: number;         // Position X du centre
    y: number;         // Position Y du centre
    startTime: number; // Début de la fixation (ms)
    endTime: number;   // Fin de la fixation (ms)
    index: number;     // Numéro de séquence
};
```

### Saccade

Représente un mouvement rapide entre deux fixations.

```typescript
type Saccade = {
    startFixation: number;  // Index de la fixation de départ
    endFixation: number;    // Index de la fixation d'arrivée
    distance: number;       // Distance euclidienne (px)
    duration: number;       // Durée (ms)
    velocity: number;       // Vitesse moyenne (px/ms)
    amplitude: number;      // Amplitude (px)
    direction: number;      // Direction en radians
};
```

### PolygonAOI

Définit une zone d'intérêt sous forme de polygone.

```typescript
type PolygonAOI = {
    id: string;          // Identifiant unique
    vertices: Point[];   // Sommets du polygone [{x, y}, ...]
};
```

## Algorithmes de détection

La bibliothèque propose trois algorithmes de détection des fixations :

### I-DT (Dispersion-Threshold)

Algorithme basé sur la dispersion spatiale. Regroupe les points consécutifs dont la dispersion reste inférieure à un seuil.

```typescript
import { computeFixationsIDT } from './fixations';

const fixations = computeFixationsIDT(
    gazePoints,      // Points de regard bruts
    spatialRadiusPx, // Rayon spatial max (défaut: 40px)
    minDurationMs    // Durée minimale (défaut: 80ms)
);
```

### I-VT (Velocity-Threshold)

Algorithme basé sur la vélocité. Classifie chaque point selon sa vitesse par rapport au point précédent.

```typescript
import { computeFixationsIVT } from './fixations';

const fixations = computeFixationsIVT(
    gazePoints,
    velocityThresholdPxMs, // Seuil de vélocité (défaut: 0.05 px/ms)
    minDurationMs          // Durée minimale (défaut: 80ms)
);
```

### HMM (Hidden Markov Model)

Modèle probabiliste à deux états (fixation/saccade). Utilise l'algorithme forward-backward avec entraînement Baum-Welch.

```typescript
import { computeFixationsHMM } from './fixations';

const fixations = computeFixationsHMM(
    gazePoints,
    velocityMin,   // Vélocité min pour grid search (défaut: 0.01)
    velocityMax,   // Vélocité max pour grid search (défaut: 0.15)
    iterations,    // Nombre d'itérations EM (défaut: 20)
    restarts,      // Nombre de restarts (défaut: 5)
    minDurationMs  // Durée minimale (défaut: 80ms)
);
```

## Modules principaux

### csv.ts - Chargement des données

```typescript
// Charger des données brutes (format: time,x,y)
const points = await loadRawGazeData('./data/image_raw.csv');
```

**Format CSV attendu (données brutes)** :
```csv
time,x,y
0.000000,507.82,396.67
0.004167,507.82,394.56
```

### statistics.ts - Métriques

```typescript
import {
    computeSaccades,
    computeScanpathMetrics,
    computeSpatialDistribution
} from './statistics';

// Calculer les saccades entre fixations
const saccades = computeSaccades(fixations);

// Métriques du parcours visuel
const scanpath = computeScanpathMetrics(fixations, saccades);
// Retourne: totalLength, convexHullArea, meanSaccadeLength,
//           meanSaccadeVelocity, fixationToSaccadeRatio

// Distribution spatiale
const spatial = computeSpatialDistribution(fixations);
// Retourne: centerOfGravity, dispersion, coverage
```

### heatmap.ts 

```typescript
import { renderHeatmap } from './heatmap';

// Générer une heatmap sur le canvas actif
renderHeatmap(
    gazePoints,    // Points de regard
    radius,        // Rayon du kernel (défaut: 30)
    sigma,         // Écart-type gaussien (défaut: 7)
    gamma          // Correction gamma (défaut: 1.0)
);
```

### aoi.ts - Gestion des AOI

Gère les aires d'intérêt (AOI) prédéfinies et automatiques.

```typescript
import { 
    detectAutoAOIs, 
    drawPolygonAOIs, 
    computeAOITimes,
    computeTimeToFirstFixationPerAOI 
} from './aoi';

// Détecter les AOI automatiquement avec DBSCAN
const autoAOIs = detectAutoAOIs(
    fixations,
    epsilon,     // Rayon de clustering (défaut: 80px)
    minPoints,   // Nombre min de fixations (défaut: 3)
    padding      // Marge autour de l'enveloppe (défaut: 20px)
);

// Dessiner les AOI automatiques (avec style pointillé)
drawPolygonAOIs(autoAOIs, "canvas-id", "image-id", { isDashed: true });

// Dessiner les AOI prédéfinies (style normal)
drawPolygonAOIs(predefinedAOIs);

// Calculer le temps passé dans chaque AOI
const aoiTimes = computeAOITimes(fixations, aoiList);

// Calculer le temps jusqu'à la première fixation par AOI
const ttff = computeTimeToFirstFixationPerAOI(fixations, aoiList);
```

```typescript
import {
    pointInPolygon,
    computePolygonAOITimes,
    findFirstFixationInAOI
} from './aoi';

// Vérifier si un point est dans un polygone
const isInside = pointInPolygon(point, polygon.vertices);

// Calculer le temps passé dans chaque AOI
const aoiTimes = computePolygonAOITimes(fixations, polygonAOIs);

// Trouver la première fixation dans une AOI
const firstFix = findFirstFixationInAOI(fixations, polygonAOIs);
```

### fixations.ts - Métriques de fixation

```typescript
import {
    computeFixationStatistics,
    computeTimeToFirstFixationPerAOI,
    computeFixationCountPerAOI
} from './fixations';

// Statistiques globales des fixations
const stats = computeFixationStatistics(fixations);
// Retourne: count, meanDuration, totalDuration, minDuration, maxDuration

// Time to First Fixation par AOI
const ttff = computeTimeToFirstFixationPerAOI(fixations, polygonAOIs);

// Nombre de fixations par AOI
const counts = computeFixationCountPerAOI(fixations, polygonAOIs);
```

## Paramètres configurables

Le `ParametersManager` centralise tous les paramètres via un singleton :

```typescript
import { ParametersManager } from './parametersManager';

const params = ParametersManager.getInstance();

// Lire un paramètre
const radius = params.get('spatialRadiusPx');

// Modifier un paramètre
params.set('minDurationMs', 100);

// Récupérer tous les paramètres
const allParams = params.getAll();

// S'abonner aux changements
params.subscribe((key, value) => {
    console.log(`${key} changed to ${value}`);
});

// Réinitialiser
params.reset();
```

### Liste des paramètres

| Paramètre | Description | Défaut |
|-----------|-------------|--------|
| `spatialRadiusPx` | Rayon spatial pour I-DT | 40 |
| `minDurationMs` | Durée minimale d'une fixation | 80 |
| `velocityThresholdPxMs` | Seuil de vélocité pour I-VT | 0.05 |
| `hmmVelocityMin` | Vélocité min pour HMM | 0.01 |
| `hmmVelocityMax` | Vélocité max pour HMM | 0.15 |
| `hmmIterations` | Itérations EM pour HMM | 20 |
| `hmmRestarts` | Restarts pour HMM | 5 |
| `heatmapRadius` | Rayon du kernel heatmap | 30 |
| `heatmapSigma` | Sigma gaussien heatmap | 7 |
| `heatmapGamma` | Correction gamma heatmap | 1.0 |
| `dbscanEpsilon` | Rayon DBSCAN pour auto-AOI | 80 |
| `dbscanMinPoints` | Points min pour auto-AOI | 3 |
| `aoiPadding` | Marge autour des auto-AOI | 10 |
| `predefinedAoiEnabled` | Activer AOI prédéfinies | 1 |
| `autoAoiEnabled` | Activer AOI automatiques | 1 |

## Export des données

```typescript
import { buildExportData, downloadJson } from './export';

// Construire l'objet d'export
const exportData = buildExportData(
    fixationStats,        // Statistiques de fixation
    saccades,             // Liste des saccades
    scanpathMetrics,      // Métriques du scanpath
    spatialDistribution,  // Distribution spatiale
    predefinedAOIMetrics, // Métriques AOI prédéfinies (ou null)
    autoAOIMetrics,       // Métriques auto-AOI (ou null)
    fixations,            // Liste des fixations
    imageId,              // ID de l'image
    algorithm,            // Algorithme utilisé ('IDT', 'IVT', 'HMM')
    parameters            // Paramètres utilisés
);

// Télécharger en JSON
downloadJson(exportData, 'results.json');
```

### Structure du JSON exporté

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
    "meanDuration": 234.5,
    "totalDuration": 10552,
    "minDuration": 82,
    "maxDuration": 567
  },
  "saccadeStatistics": {
    "count": 44,
    "meanAmplitude": 156.3,
    "meanVelocity": 0.42
  },
  "scanpathMetrics": {
    "totalLength": 6877.2,
    "convexHullArea": 245678,
    "meanSaccadeLength": 156.3,
    "fixationToSaccadeRatio": 2.34
  },
  "spatialDistribution": {
    "centerOfGravity": { "x": 512, "y": 384 },
    "dispersion": 187.4,
    "coverage": 0.45
  },
  "predefinedAOI": { ... },
  "autoAOI": { ... },
  "fixations": [ ... ],
  "saccades": [ ... ]
}
```