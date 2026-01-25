import type { AlgorithmParameters } from "./parametersManager.js";
import type { GazePoint } from "./types.js";

// ============================================================================
// CHARGEMENT DE DONNÉES CSV
// ============================================================================

export async function loadRawGazeData(url: string): Promise<GazePoint[]> {
    const text = await fetch(url).then(r => {
        if (!r.ok) throw new Error("Impossible de charger le CSV");
        return r.text();
    });

    const lines = text.trim().split(/\r?\n/);
    const header = lines[0].split(",");

    const colX = header.indexOf("x");
    const colY = header.indexOf("y");
    const colT = header.indexOf("time");

    if (colX === -1 || colY === -1 || colT === -1) {
        throw new Error("Colonnes x, y ou time absentes dans le CSV");
    }

    const points: GazePoint[] = [];

    for (let i = 1; i < lines.length; i++) {
        const row = lines[i].split(",");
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
// EXPORT DE DONNÉES
// ============================================================================

export interface ExportData {
  metadata: {
    exportDate: string;
    imageId: string;
    algorithm: string;
    parameters: AlgorithmParameters;
  };
  fixationStatistics: {
    count: number;
    totalDurationMs: number;
    meanDurationMs: number;
    medianDurationMs: number;
  };
  saccadeStatistics: {
    count: number;
    meanDistancePx: number;
    meanVelocityPxMs: number;
  };
  scanpathMetrics: {
    totalLengthPx: number;
    convexHullAreaPx2: number;
  };
  spatialDistribution: {
    dispersionPx: number;
    centerOfGravity: { x: number; y: number };
  };
  predefinedAOI: Record<string, {
    fixationCount: number;
    totalTimeMs: number;
    ttffMs: number | null;
    meanTimePerFixationMs: number;
  }> | null;
  autoAOI: Record<string, {
    fixationCount: number;
    totalTimeMs: number;
    ttffMs: number | null;
    meanTimePerFixationMs: number;
  }> | null;
  fixations: Array<{
    index: number;
    x: number;
    y: number;
    startTimeMs: number;
    endTimeMs: number;
    durationMs: number;
  }>;
  saccades: Array<{
    index: number;
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    distancePx: number;
    velocityPxMs: number;
  }>;
}

export function buildExportData(
  metricsData: any,
  imageId: string,
  algorithm: string,
  parameters: AlgorithmParameters
): ExportData {
  const {
    saccades,
    fixStats,
    scanpathMetrics,
    spatialDist,
    ttff,
    fixCount,
    aoiTimes,
    totalFixationTime,
    fixations,
    autoAOIs,
    autoAoiTtff,
    autoAoiTimes,
    predefinedAoiEnabled,
    autoAoiEnabled
  } = metricsData;

  // Build predefined AOI data
  let predefinedAOI: ExportData['predefinedAOI'] = null;
  if (predefinedAoiEnabled && Object.keys(aoiTimes).length > 0) {
    predefinedAOI = {};
    for (const aoiId of Object.keys(aoiTimes)) {
      const count = fixCount[aoiId] as number;
      const totalTime = aoiTimes[aoiId] as number;
      predefinedAOI[aoiId] = {
        fixationCount: count,
        totalTimeMs: totalTime,
        ttffMs: ttff[aoiId] !== null ? ttff[aoiId] : null,
        meanTimePerFixationMs: count > 0 ? totalTime / count : 0
      };
    }
  }

  // Build auto AOI data
  let autoAOI: ExportData['autoAOI'] = null;
  if (autoAoiEnabled && autoAOIs && autoAOIs.length > 0) {
    autoAOI = {};
    for (const aoi of autoAOIs) {
      const totalTime = autoAoiTimes[aoi.id] as number;
      autoAOI[aoi.id] = {
        fixationCount: aoi.fixationCount,
        totalTimeMs: totalTime,
        ttffMs: autoAoiTtff[aoi.id] !== null ? autoAoiTtff[aoi.id] : null,
        meanTimePerFixationMs: aoi.fixationCount > 0 ? totalTime / aoi.fixationCount : 0
      };
    }
  }

  // Calculate saccade averages
  const avgSaccadeDist = saccades.length > 0
    ? saccades.reduce((s: number, a: any) => s + a.distance, 0) / saccades.length
    : 0;
  const avgSaccadeVel = saccades.length > 0
    ? saccades.reduce((s: number, a: any) => s + a.velocity, 0) / saccades.length
    : 0;

  return {
    metadata: {
      exportDate: new Date().toISOString(),
      imageId,
      algorithm,
      parameters
    },
    fixationStatistics: {
      count: fixStats.count,
      totalDurationMs: totalFixationTime,
      meanDurationMs: fixStats.meanDuration,
      medianDurationMs: fixStats.medianDuration
    },
    saccadeStatistics: {
      count: saccades.length,
      meanDistancePx: avgSaccadeDist,
      meanVelocityPxMs: avgSaccadeVel
    },
    scanpathMetrics: {
      totalLengthPx: scanpathMetrics.totalLength,
      convexHullAreaPx2: scanpathMetrics.convexHullArea
    },
    spatialDistribution: {
      dispersionPx: spatialDist.dispersion,
      centerOfGravity: spatialDist.centerOfGravity
    },
    predefinedAOI,
    autoAOI,
    fixations: fixations.map((fix: any, idx: number) => ({
      index: idx + 1,
      x: fix.x,
      y: fix.y,
      startTimeMs: fix.startTime,
      endTimeMs: fix.endTime,
      durationMs: fix.endTime - fix.startTime
    })),
    saccades: saccades.map((sac: any, idx: number) => ({
      index: idx + 1,
      startX: sac.startX,
      startY: sac.startY,
      endX: sac.endX,
      endY: sac.endY,
      distancePx: sac.distance,
      velocityPxMs: sac.velocity
    }))
  };
}

export function downloadJson(data: object, filename: string): void {
  const jsonString = JSON.stringify(data, null, 2);
  const blob = new Blob([jsonString], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function generateFilename(imageId: string): string {
  const now = new Date();
  const timestamp = now.toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `metrics_${imageId}_${timestamp}.json`;
}
