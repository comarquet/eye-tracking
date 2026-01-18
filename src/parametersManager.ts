export interface AlgorithmParameters {
  spatialRadiusPx: number;
  minDurationMs: number;
  velocityThresholdPxMs: number;
  hmmVelocityMin: number;
  hmmVelocityMax: number;
  hmmIterations: number;
  hmmRestarts: number;
  heatmapRadius: number;
  heatmapSigma: number;
  heatmapGamma: number;
  predefinedAoiEnabled: number; // 0 = désactivé, 1 = activé
  autoAoiEnabled: number; // 0 = désactivé, 1 = activé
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

export type PresetName = 'standard' | 'precision' | 'rapide';

export interface Preset {
  name: PresetName;
  displayName: string;
  parameters: AlgorithmParameters;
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
      label: 'Rayon spatial',
      unit: 'px',
      algorithmType: 'IDT'
    },
    minDurationMs: {
      min: 20,
      max: 500,
      step: 10,
      defaultValue: 80,
      label: 'Durée minimale',
      unit: 'ms',
      algorithmType: 'both'
    },
    velocityThresholdPxMs: {
      min: 0.1,
      max: 5.0,
      step: 0.1,
      defaultValue: 1.0,
      label: 'Seuil de vélocité',
      unit: 'px/ms',
      algorithmType: 'IVT'
    },
    hmmVelocityMin: {
      min: 0.01,
      max: 2.0,
      step: 0.01,
      defaultValue: 0.01,
      label: 'Vélocité min',
      unit: 'px/ms',
      algorithmType: 'HMM'
    },
    hmmVelocityMax: {
      min: 0.01,
      max: 5.0,
      step: 0.01,
      defaultValue: 1.0,
      label: 'Vélocité max',
      unit: 'px/ms',
      algorithmType: 'HMM'
    },
    hmmIterations: {
      min: 1,
      max: 50,
      step: 1,
      defaultValue: 10,
      label: 'Itérations EM',
      unit: '',
      algorithmType: 'HMM'
    },
    hmmRestarts: {
      min: 1,
      max: 100,
      step: 1,
      defaultValue: 50,
      label: 'Nombre de grille',
      unit: '',
      algorithmType: 'HMM'
    },
    heatmapRadius: {
      min: 5,
      max: 150,
      step: 5,
      defaultValue: 30,
      label: 'Rayon',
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
      label: 'AOI prédéterminées',
      unit: '',
      algorithmType: 'predefinedAOI'
    },
    autoAoiEnabled: {
      min: 0,
      max: 1,
      step: 1,
      defaultValue: 0,
      label: 'Détection auto AOI',
      unit: '',
      algorithmType: 'autoAOI'
    },
    dbscanEpsilon: {
      min: 20,
      max: 300,
      step: 10,
      defaultValue: 100,
      label: 'Rayon de voisinage',
      unit: 'px',
      algorithmType: 'autoAOI'
    },
    dbscanMinPoints: {
      min: 2,
      max: 10,
      step: 1,
      defaultValue: 3,
      label: 'Fixations min.',
      unit: '',
      algorithmType: 'autoAOI'
    },
    aoiPadding: {
      min: 0,
      max: 100,
      step: 5,
      defaultValue: 20,
      label: 'Marge',
      unit: 'px',
      algorithmType: 'autoAOI'
    }
  };

  public static readonly PRESETS: Preset[] = [
    {
      name: 'standard',
      displayName: 'Standard',
      parameters: {
        spatialRadiusPx: 40,
        minDurationMs: 80,
        velocityThresholdPxMs: 1.0,
        hmmVelocityMin: 0.01,
        hmmVelocityMax: 1.0,
        hmmIterations: 10,
        hmmRestarts: 50,
        heatmapRadius: 30,
        heatmapSigma: 7,
        heatmapGamma: 0.3,
        predefinedAoiEnabled: 1,
        autoAoiEnabled: 0,
        dbscanEpsilon: 100,
        dbscanMinPoints: 3,
        aoiPadding: 20
      }
    },
    {
      name: 'precision',
      displayName: 'Précision élevée',
      parameters: {
        spatialRadiusPx: 25,
        minDurationMs: 100,
        velocityThresholdPxMs: 0.7,
        hmmVelocityMin: 0.01,
        hmmVelocityMax: 0.8,
        hmmIterations: 20,
        hmmRestarts: 80,
        heatmapRadius: 40,
        heatmapSigma: 10,
        heatmapGamma: 0.3,
        predefinedAoiEnabled: 1,
        autoAoiEnabled: 0,
        dbscanEpsilon: 80,
        dbscanMinPoints: 4,
        aoiPadding: 15
      }
    },
    {
      name: 'rapide',
      displayName: 'Rapide',
      parameters: {
        spatialRadiusPx: 60,
        minDurationMs: 50,
        velocityThresholdPxMs: 1.5,
        hmmVelocityMin: 0.01,
        hmmVelocityMax: 1.5,
        hmmIterations: 5,
        hmmRestarts: 20,
        heatmapRadius: 20,
        heatmapSigma: 5,
        heatmapGamma: 0.3,
        predefinedAoiEnabled: 1,
        autoAoiEnabled: 0,
        dbscanEpsilon: 120,
        dbscanMinPoints: 2,
        aoiPadding: 25
      }
    }
  ];

  private constructor() {
    this.listeners = new Set();

    // Charger depuis localStorage ou utiliser les valeurs par défaut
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
      hmmVelocityMin: ParametersManager.CONFIG.hmmVelocityMin.defaultValue,
      hmmVelocityMax: ParametersManager.CONFIG.hmmVelocityMax.defaultValue,
      hmmIterations: ParametersManager.CONFIG.hmmIterations.defaultValue,
      hmmRestarts: ParametersManager.CONFIG.hmmRestarts.defaultValue,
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

    // Clamper la valeur entre min et max
    const clampedValue = Math.max(config.min, Math.min(config.max, value));

    // Arrondir selon le step
    const steppedValue = Math.round(clampedValue / config.step) * config.step;

    // Éviter les arrondis flottants (ex: 0.1 * 3 = 0.30000000000000004)
    const roundedValue = Math.round(steppedValue * 100) / 100;

    this.parameters[key] = roundedValue;
    this.saveToLocalStorage();
    this.notifyListeners();
  }

  public getAll(): AlgorithmParameters {
    return { ...this.parameters };
  }

  public loadPreset(name: PresetName): void {
    const preset = ParametersManager.PRESETS.find(p => p.name === name);
    if (!preset) {
      console.warn(`Preset ${name} introuvable`);
      return;
    }

    this.parameters = { ...preset.parameters };
    this.saveToLocalStorage();
    this.notifyListeners();
  }

  public reset(): void {
    this.parameters = this.getDefaultParameters();
    this.saveToLocalStorage();
    this.notifyListeners();
  }

  public subscribe(callback: (params: AlgorithmParameters) => void): () => void {
    this.listeners.add(callback);

    // Retourner une fonction pour se désabonner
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
        console.error('Erreur lors de la notification du listener:', error);
      }
    });
  }

  private saveToLocalStorage(): void {
    try {
      const json = JSON.stringify(this.parameters);
      localStorage.setItem('eyetracking_params', json);
    } catch (error) {
      console.warn('Impossible de sauvegarder dans localStorage:', error);
    }
  }

  private loadFromLocalStorage(): AlgorithmParameters | null {
    try {
      const stored = localStorage.getItem('eyetracking_params');
      if (!stored) return null;

      const parsed = JSON.parse(stored);

      // Valider que toutes les clés sont présentes
      const keys: (keyof AlgorithmParameters)[] = [
        'spatialRadiusPx',
        'minDurationMs',
        'velocityThresholdPxMs',
        'hmmVelocityMin',
        'hmmVelocityMax',
        'hmmIterations',
        'hmmRestarts',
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
          console.warn('Paramètres localStorage invalides, utilisation des valeurs par défaut');
          return null;
        }
      }

      return parsed as AlgorithmParameters;
    } catch (error) {
      console.warn('Impossible de charger depuis localStorage:', error);
      return null;
    }
  }
}
