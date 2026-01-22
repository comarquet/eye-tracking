import {
  ParametersManager,
  type AlgorithmParameters,
  type ParameterConfig
} from "./parametersManager.js";

export interface ControlPanelOptions {
  onExport?: () => void;
}

export class ControlPanel {
  private container: HTMLElement;
  private paramsManager: ParametersManager;
  private sliders: Map<keyof AlgorithmParameters, HTMLInputElement>;
  private valueDisplays: Map<keyof AlgorithmParameters, HTMLSpanElement>;
  private sidebar: HTMLElement | null;
  private onExport: (() => void) | null = null;

  constructor(containerId: string, options?: ControlPanelOptions) {
    const container = document.getElementById(containerId);
    if (!container) {
      throw new Error(`Élément ${containerId} introuvable`);
    }
    this.container = container;
    this.paramsManager = ParametersManager.getInstance();
    this.sliders = new Map();
    this.valueDisplays = new Map();
    this.sidebar = document.querySelector('.sidebar');
    this.onExport = options?.onExport || null;

    this.render();
    this.attachEventListeners();
    this.updateSliders();

    // S'abonner aux changements de paramètres pour synchroniser les sliders
    this.paramsManager.subscribe(() => {
      this.updateSliders();
    });
  }

  private render(): void {
    const html = `
      <div class="control-panel">
        <div class="control-panel-header">
          <h3>Paramètres</h3>
          <div class="control-panel-actions">
            <select id="preset-select" class="preset-select">
              <option value="">Choisir un preset...</option>
              ${ParametersManager.PRESETS.map(preset =>
                `<option value="${preset.name}">${preset.displayName}</option>`
              ).join('')}
            </select>
            <button id="reset-params" class="reset-button" title="Réinitialiser aux valeurs par défaut">
              Réinitialiser
            </button>
            <button id="export-json" class="export-button" title="Exporter les métriques en JSON" disabled>
              Exporter JSON
            </button>
          </div>
        </div>

        <div class="control-section" data-algorithm="common">
          <h4>Fixations</h4>
          ${this.renderSlider('minDurationMs')}
        </div>

        <div class="control-section" data-algorithm="IDT">
          <h4>I-DT (Dispersion-Threshold)</h4>
          ${this.renderSlider('spatialRadiusPx')}
        </div>

        <div class="control-section" data-algorithm="IVT">
          <h4>I-VT (Velocity-Threshold)</h4>
          ${this.renderSlider('velocityThresholdPxMs')}
        </div>

        <div class="control-section" data-algorithm="HMM">
          <h4>HMM (Hidden Markov Model)</h4>
          ${this.renderSlider('hmmVelocityMin')}
          ${this.renderSlider('hmmVelocityMax')}
          ${this.renderSlider('hmmIterations')}
          ${this.renderSlider('hmmRestarts')}
        </div>

        <div class="control-section" data-algorithm="heatmap">
          <h4>Heatmap</h4>
          ${this.renderSlider('heatmapRadius')}
          ${this.renderSlider('heatmapSigma')}
          ${this.renderSlider('heatmapGamma')}
        </div>

        <div class="control-section" data-algorithm="predefinedAOI">
          <h4>AOI prédéterminées</h4>
          <div class="control-group">
            <label for="toggle-predefinedAoi" style="cursor: pointer;">
              <span class="param-label">Activer</span>
              <input type="checkbox" id="toggle-predefinedAoi" ${this.paramsManager.get('predefinedAoiEnabled') ? 'checked' : ''} />
            </label>
          </div>
        </div>

        <div class="control-section" data-algorithm="autoAOI">
          <h4>Détection auto des AOI</h4>
          <div class="control-group">
            <label for="toggle-autoAoi" style="cursor: pointer;">
              <span class="param-label">Activer</span>
              <input type="checkbox" id="toggle-autoAoi" ${this.paramsManager.get('autoAoiEnabled') ? 'checked' : ''} />
            </label>
          </div>
          <div id="autoAoi-params" class="${this.paramsManager.get('autoAoiEnabled') ? '' : 'disabled'}">
            ${this.renderSlider('dbscanEpsilon')}
            ${this.renderSlider('dbscanMinPoints')}
            ${this.renderSlider('aoiPadding')}
          </div>
        </div>
      </div>
    `;

    this.container.innerHTML = html;
  }

  private renderSlider(key: keyof AlgorithmParameters): string {
    const config = ParametersManager.CONFIG[key];
    const currentValue = this.paramsManager.get(key);

    return `
      <div class="control-group">
        <label for="slider-${key}">
          <span class="param-label">${config.label}</span>
          <span class="param-value-container">
            <span class="param-value" id="value-${key}">${currentValue}</span>
            <span class="param-unit">${config.unit}</span>
          </span>
        </label>
        <input
          type="range"
          id="slider-${key}"
          class="param-slider"
          min="${config.min}"
          max="${config.max}"
          step="${config.step}"
          value="${currentValue}"
          data-param="${key}"
          title="${config.label}: ${config.min}-${config.max} ${config.unit}"
        />
      </div>
    `;
  }

  private attachEventListeners(): void {
    // Event listeners pour les sliders
    const keys: (keyof AlgorithmParameters)[] = [
      'minDurationMs',
      'spatialRadiusPx',
      'velocityThresholdPxMs',
      'hmmVelocityMin',
      'hmmVelocityMax',
      'hmmIterations',
      'hmmRestarts',
      'heatmapRadius',
      'heatmapSigma',
      'heatmapGamma',
      'dbscanEpsilon',
      'dbscanMinPoints',
      'aoiPadding'
    ];

    keys.forEach(key => {
      const slider = document.getElementById(`slider-${key}`) as HTMLInputElement;
      const valueDisplay = document.getElementById(`value-${key}`) as HTMLSpanElement;

      if (slider && valueDisplay) {
        this.sliders.set(key, slider);
        this.valueDisplays.set(key, valueDisplay);

        // Mise à jour en temps réel lors du déplacement du slider
        slider.addEventListener('input', () => {
          const value = parseFloat(slider.value);
          valueDisplay.textContent = value.toString();
        });

        // Déclencher le recalcul quand l'utilisateur relâche le slider
        slider.addEventListener('change', () => {
          const value = parseFloat(slider.value);
          this.paramsManager.set(key, value);
        });
      }
    });

    // Event listener pour le toggle AOI prédéterminées
    const predefinedAoiToggle = document.getElementById('toggle-predefinedAoi') as HTMLInputElement;
    if (predefinedAoiToggle) {
      predefinedAoiToggle.addEventListener('change', () => {
        const enabled = predefinedAoiToggle.checked ? 1 : 0;
        this.paramsManager.set('predefinedAoiEnabled', enabled);
      });
    }

    // Event listener pour le toggle auto AOI
    const autoAoiToggle = document.getElementById('toggle-autoAoi') as HTMLInputElement;
    const autoAoiParams = document.getElementById('autoAoi-params');
    if (autoAoiToggle && autoAoiParams) {
      autoAoiToggle.addEventListener('change', () => {
        const enabled = autoAoiToggle.checked ? 1 : 0;
        this.paramsManager.set('autoAoiEnabled', enabled);

        if (enabled) {
          autoAoiParams.classList.remove('disabled');
        } else {
          autoAoiParams.classList.add('disabled');
        }
      });
    }

    // Event listener pour le bouton reset
    const resetButton = document.getElementById('reset-params');
    if (resetButton) {
      resetButton.addEventListener('click', () => {
        this.paramsManager.reset();
        this.updateSliders();
      });
    }

    // Event listener pour le select de presets
    const presetSelect = document.getElementById('preset-select') as HTMLSelectElement;
    if (presetSelect) {
      presetSelect.addEventListener('change', () => {
        const presetName = presetSelect.value;
        if (presetName) {
          this.paramsManager.loadPreset(presetName as any);
          this.updateSliders();
          // Réinitialiser le select après chargement
          setTimeout(() => {
            presetSelect.value = '';
          }, 100);
        }
      });
    }

    // Event listener pour le bouton d'export JSON
    const exportButton = document.getElementById('export-json');
    if (exportButton) {
      exportButton.addEventListener('click', () => {
        this.onExport?.();
      });
    }
  }

  public updateSliders(): void {
    const params = this.paramsManager.getAll();

    this.sliders.forEach((slider, key) => {
      const value = params[key];
      slider.value = value.toString();

      const valueDisplay = this.valueDisplays.get(key);
      if (valueDisplay) {
        valueDisplay.textContent = value.toString();
      }
    });
  }

  public updateForAlgorithm(algorithm: 'IDT' | 'IVT' | 'HMM'): void {
    const sections = this.container.querySelectorAll('.control-section');

    sections.forEach((section) => {
      const sectionAlgo = section.getAttribute('data-algorithm');

      // Les sections heatmap, common, predefinedAOI, autoAOI et both restent toujours actives
      if (sectionAlgo === 'heatmap' || sectionAlgo === 'both' || sectionAlgo === 'common' || sectionAlgo === 'predefinedAOI' || sectionAlgo === 'autoAOI') {
        section.classList.remove('disabled');
        return;
      }

      // Activer/désactiver selon l'algorithme sélectionné
      if (sectionAlgo === algorithm) {
        section.classList.remove('disabled');
      } else {
        section.classList.add('disabled');
      }
    });
  }

  public toggle(): void {
    if (this.sidebar) {
      this.sidebar.classList.toggle('collapsed');

      const toggleButton = document.getElementById('toggle-panel');
      if (toggleButton) {
        // Quand sidebar n'est PAS collapsed (ouvert), le bouton doit être en position "panel-open"
        if (this.sidebar.classList.contains('collapsed')) {
          toggleButton.classList.remove('panel-open');
        } else {
          toggleButton.classList.add('panel-open');
        }
      }
    }
  }

  public setExportEnabled(enabled: boolean): void {
    const btn = document.getElementById('export-json') as HTMLButtonElement;
    if (btn) {
      btn.disabled = !enabled;
    }
  }
}
