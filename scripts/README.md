# Scripts de test pour les métriques d'eye-tracking

Ce dossier contient des scripts pour générer et tester les métriques d'eye-tracking de l'application.

## Scripts disponibles

### 1. `generateTestCSV.mjs`
Génère des fichiers CSV de test avec des données simples et prévisibles pour faciliter la vérification manuelle.

**Fichiers générés dans `data/test/` :**
- `test_all_metrics.csv` - Test complet de toutes les métriques
- `test_aoi_metrics.csv` - Test des métriques AOI
- `test_aoi_definitions.json` - Définitions des AOIs pour les tests
- `test_simple_exact.csv` - Test avec des valeurs parfaitement rondes
- `test_edge_cases.csv` - Test des cas limites

**Exécution :**
```bash
npm run generate-test-csv
```

### 2. `testMetrics.mjs`
Charge les fichiers CSV de test et calcule les métriques en utilisant le **code réel** de l'application (fichiers compilés dans `dist/`).

**Métriques testées :**
- Nombre de fixations
- Durée totale, moyenne, médiane des fixations
- Écart-type, min, max des durées
- Nombre de saccades
- Distance moyenne et vitesse moyenne des saccades
- Longueur totale du scanpath
- Aire du convex hull
- Centre de gravité (pondéré par durée)
- Dispersion spatiale
- Surface explorée
- Temps de première fixation (TTFF)
- TTFF par AOI
- Nombre de fixations par AOI
- Détection I-DT et I-VT

**Exécution :**

```bash
npm run build && npm run generate-test-csv && npm run test-metrics
```

## Vérification manuelle

Les fichiers CSV générés contiennent des valeurs rondes et simples pour faciliter la vérification manuelle :

### test_simple_exact.csv
- 3 fixations aux positions (100,100), (200,100), (300,100)
- Durées : 100ms, 200ms, 300ms
- Résultats attendus :
  - Durée moyenne : 200ms
  - Durée médiane : 200ms
  - Durée totale : 600ms
  - Distance moyenne des saccades : 100px
  - Longueur totale du scanpath : 200px

### test_all_metrics.csv
- 5 fixations formant un carré
- Permet de tester toutes les métriques
- Convex hull attendu : 40000 px² (carré de 200×200)

### test_aoi_metrics.csv
- 7 fixations réparties dans 3 AOIs rectangulaires
- Permet de tester les métriques par zone d'intérêt

### test_edge_cases.csv
- Fixation très courte (60ms) qui devrait être ignorée
- Test du seuil de durée minimale (80ms)
