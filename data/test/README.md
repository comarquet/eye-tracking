# Fichiers de test pour la visualisation Eye-Tracking

Ce dossier contient des fichiers CSV de test pour valider les fonctions du programme.

## Fichiers disponibles

### test_simple_exact.csv
Données de test simples avec des positions exactes pour valider les algorithmes de base.
- Format: time, x, y
- Contient des fixations statiques à des positions précises

### test_all_metrics.csv
Données de test complètes pour valider toutes les métriques calculées.
- Test des saccades
- Test des statistiques de fixation
- Test des métriques de scanpath
- Test de la distribution spatiale

### test_aoi_metrics.csv
Données spécifiques pour tester les métriques AOI (Areas of Interest).
- Time to First Fixation (TTFF)
- Temps de fixation par AOI
- Nombre de fixations par AOI

### test_edge_cases.csv
Cas limites pour tester la robustesse du programme.
- Fixations très courtes
- Saccades rapides
- Positions aux limites

### test_aoi_definitions.json
Définitions des zones d'intérêt (AOI) pour les tests.
- TOP_LEFT: Zone en haut à gauche (50,50 - 250,250)
- TOP_RIGHT: Zone en haut à droite (350,50 - 550,250)
- BOTTOM: Zone en bas (150,350 - 450,550)

## Utilisation

Ces fichiers sont automatiquement intégrés dans l'interface graphique via le menu déroulant "Sélectionner une image" sous la section "Tests".

Les fichiers CSV ont été copiés dans le dossier `data/` avec le suffixe `_raw.csv` pour être compatibles avec le système de chargement de données de l'application.

## Images associées

Des images de test ont été générées dans le dossier `images/` avec les zones AOI visualisées en couleur pour faciliter la compréhension lors de l'analyse.
