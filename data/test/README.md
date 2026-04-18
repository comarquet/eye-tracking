# Test Files for Eye-Tracking Visualization

This folder contains CSV test files to validate the program's functions.

## Available Files

### test_simple_exact.csv
Simple test data with exact positions to validate base algorithms.
- Format: time, x, y
- Contains static fixations at precise positions

### test_all_metrics.csv
Comprehensive test data to validate all computed metrics.
- Saccade tests
- Fixation statistics tests
- Scanpath metrics tests
- Spatial distribution tests

### test_aoi_metrics.csv
Specific data for testing AOI (Areas of Interest) metrics.
- Time to First Fixation (TTFF)
- Fixation time per AOI
- Fixation count per AOI

### test_edge_cases.csv
Edge cases for testing program robustness.
- Very short fixations
- Fast saccades
- Boundary positions

### test_aoi_definitions.json
Area of interest (AOI) definitions for tests.
- TOP_LEFT: Upper-left zone (50,50 - 250,250)
- TOP_RIGHT: Upper-right zone (350,50 - 550,250)
- BOTTOM: Bottom zone (150,350 - 450,550)

## Usage

These files are automatically integrated into the graphical interface via the "Select Image" dropdown under the "Tests" section.

The CSV files have been copied into the `data/` folder with the `_raw.csv` suffix to be compatible with the application's data loading system.

## Associated Images

Test images have been generated in the `images/` folder with AOI zones visualized in color to aid understanding during analysis.
