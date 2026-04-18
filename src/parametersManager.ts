export interface AlgorithmParameters {
  spatialRadiusPx: number;
  minDurationMs: number;
  velocityThresholdPxMs: number;
  hmmIterations: number;
  hmmRestarts: number;
  hmmDirichletConcentration: number;
  heatmapRadius: number;
  heatmapSigma: number;
  heatmapGamma: number;
  predefinedAoiEnabled: number; // 0 = disabled, 1 = enabled
  autoAoiEnabled: number; // 0 = disabled, 1 = enabled
  dbscanEpsilon: number;
  dbscanMinPoints: number;
  aoiPadding: number;
}

export interface ParameterConfig {
  min: number;
  max: number;
  step: number;
  defaultValue: number;
  label: string;
  unit: string;
  algorithmType: 'IDT' | 'IVT' | 'HMM' | 'both' | 'heatmap' | 'predefinedAOI' | 'autoAOI';
}

export class ParametersManager {
  private static instance: ParametersManager;
  private parameters: AlgorithmParameters;
  private listeners: Set<(params: AlgorithmParameters) => void>;

  public static readonly CONFIG: Record<keyof AlgorithmParameters, ParameterConfig> = {
    spatialRadiusPx: {
      min: 10,
      max: 150,
      step: 5,
      defaultValue: 40,
      label: 'Spatial Radius',
      unit: 'px',
      algorithmType: 'IDT'
    },
    minDurationMs: {
      min: 20,
      max: 500,
      step: 10,
      defaultValue: 80,
      label: 'Min Duration',
      unit: 'ms',
      algorithmType: 'both'
    },
    velocityThresholdPxMs: {
      min: 0.1,
      max: 5.0,
      step: 0.1,
      defaultValue: 1.0,
      label: 'Velocity Threshold',
      unit: 'px/ms',
      algorithmType: 'IVT'
    },
    hmmIterations: {
      min: 1,
      max: 50,
      step: 1,
      defaultValue: 10,
      label: 'EM Iterations',
      unit: '',
      algorithmType: 'HMM'
    },
    hmmRestarts: {
      min: 1,
      max: 20,
      step: 1,
      defaultValue: 10,
      label: 'Dirichlet Restarts',
      unit: '',
      algorithmType: 'HMM'
    },
    hmmDirichletConcentration: {
      min: 1,
      max: 50,
      step: 1,
      defaultValue: 10,
      label: 'Dirichlet Concentration',
      unit: '',
      algorithmType: 'HMM'
    },
    heatmapRadius: {
      min: 5,
      max: 150,
      step: 5,
      defaultValue: 30,
      label: 'Radius',
      unit: 'px',
      algorithmType: 'heatmap'
    },
    heatmapSigma: {
      min: 1,
      max: 50,
      step: 1,
      defaultValue: 7,
      label: 'Sigma',
      unit: 'px',
      algorithmType: 'heatmap'
    },
    heatmapGamma: {
      min: 0.1,
      max: 2.0,
      step: 0.1,
      defaultValue: 0.3,
      label: 'Gamma',
      unit: '',
      algorithmType: 'heatmap'
    },
    predefinedAoiEnabled: {
      min: 0,
      max: 1,
      step: 1,
      defaultValue: 1,
      label: 'Predefined AOIs',
      unit: '',
      algorithmType: 'predefinedAOI'
    },
    autoAoiEnabled: {
      min: 0,
      max: 1,
      step: 1,
      defaultValue: 0,
      label: 'Auto AOI Detection',
      unit: '',
      algorithmType: 'autoAOI'
    },
    dbscanEpsilon: {
      min: 20,
      max: 300,
      step: 10,
      defaultValue: 100,
      label: 'Neighborhood Radius',
      unit: 'px',
      algorithmType: 'autoAOI'
    },
    dbscanMinPoints: {
      min: 2,
      max: 10,
      step: 1,
      defaultValue: 3,
      label: 'Min Fixations',
      unit: '',
      algorithmType: 'autoAOI'
    },
    aoiPadding: {
      min: 0,
      max: 100,
      step: 5,
      defaultValue: 20,
      label: 'Padding',
      unit: 'px',
      algorithmType: 'autoAOI'
    }
  };

  private constructor() {
    this.listeners = new Set();

    const loaded = this.loadFromLocalStorage();
    if (loaded) {
      this.parameters = loaded;
    } else {
      this.parameters = this.getDefaultParameters();
    }
  }

  public static getInstance(): ParametersManager {
    if (!ParametersManager.instance) {
      ParametersManager.instance = new ParametersManager();
    }
    return ParametersManager.instance;
  }

  private getDefaultParameters(): AlgorithmParameters {
    return {
      spatialRadiusPx: ParametersManager.CONFIG.spatialRadiusPx.defaultValue,
      minDurationMs: ParametersManager.CONFIG.minDurationMs.defaultValue,
      velocityThresholdPxMs: ParametersManager.CONFIG.velocityThresholdPxMs.defaultValue,
      hmmIterations: ParametersManager.CONFIG.hmmIterations.defaultValue,
      hmmRestarts: ParametersManager.CONFIG.hmmRestarts.defaultValue,
      hmmDirichletConcentration: ParametersManager.CONFIG.hmmDirichletConcentration.defaultValue,
      heatmapRadius: ParametersManager.CONFIG.heatmapRadius.defaultValue,
      heatmapSigma: ParametersManager.CONFIG.heatmapSigma.defaultValue,
      heatmapGamma: ParametersManager.CONFIG.heatmapGamma.defaultValue,
      predefinedAoiEnabled: ParametersManager.CONFIG.predefinedAoiEnabled.defaultValue,
      autoAoiEnabled: ParametersManager.CONFIG.autoAoiEnabled.defaultValue,
      dbscanEpsilon: ParametersManager.CONFIG.dbscanEpsilon.defaultValue,
      dbscanMinPoints: ParametersManager.CONFIG.dbscanMinPoints.defaultValue,
      aoiPadding: ParametersManager.CONFIG.aoiPadding.defaultValue
    };
  }

  public get(key: keyof AlgorithmParameters): number {
    return this.parameters[key];
  }

  public set(key: keyof AlgorithmParameters, value: number): void {
    const config = ParametersManager.CONFIG[key];

    const clampedValue = Math.max(config.min, Math.min(config.max, value));
    const steppedValue = Math.round(clampedValue / config.step) * config.step;

    // Avoid floating-point rounding issues (e.g. 0.1 * 3 = 0.30000000000000004)
    const roundedValue = Math.round(steppedValue * 100) / 100;

    this.parameters[key] = roundedValue;
    this.saveToLocalStorage();
    this.notifyListeners();
  }

  public getAll(): AlgorithmParameters {
    return { ...this.parameters };
  }

  public reset(): void {
    this.parameters = this.getDefaultParameters();
    this.saveToLocalStorage();
    this.notifyListeners();
  }

  public subscribe(callback: (params: AlgorithmParameters) => void): () => void {
    this.listeners.add(callback);

    return () => {
      this.listeners.delete(callback);
    };
  }

  private notifyListeners(): void {
    const params = this.getAll();
    this.listeners.forEach(listener => {
      try {
        listener(params);
      } catch (error) {
        console.error('Error notifying listener:', error);
      }
    });
  }

  private saveToLocalStorage(): void {
    try {
      const json = JSON.stringify(this.parameters);
      localStorage.setItem('eyetracking_params', json);
    } catch (error) {
      console.warn('Cannot save to localStorage:', error);
    }
  }

  private loadFromLocalStorage(): AlgorithmParameters | null {
    try {
      const stored = localStorage.getItem('eyetracking_params');
      if (!stored) return null;

      const parsed = JSON.parse(stored);

      const keys: (keyof AlgorithmParameters)[] = [
        'spatialRadiusPx',
        'minDurationMs',
        'velocityThresholdPxMs',
        'hmmIterations',
        'hmmRestarts',
        'hmmDirichletConcentration',
        'heatmapRadius',
        'heatmapSigma',
        'heatmapGamma',
        'predefinedAoiEnabled',
        'autoAoiEnabled',
        'dbscanEpsilon',
        'dbscanMinPoints',
        'aoiPadding'
      ];

      for (const key of keys) {
        if (typeof parsed[key] !== 'number') {
          console.warn('Invalid localStorage parameters, using defaults');
          return null;
        }
      }

      return parsed as AlgorithmParameters;
    } catch (error) {
      console.warn('Cannot load from localStorage:', error);
      return null;
    }
  }
}
