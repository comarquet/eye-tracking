# Test Scripts for Eye-Tracking Metrics

This folder contains scripts to generate and test the eye-tracking metrics of the application.

## Available Scripts

### 1. `generateTestCSV.mjs`
Generates test CSV files with simple and predictable data for easy manual verification.

**Files generated in `data/test/`:**
- `test_all_metrics.csv` - Comprehensive test for all metrics
- `test_aoi_metrics.csv` - AOI metrics test
- `test_aoi_definitions.json` - AOI definitions for tests
- `test_simple_exact.csv` - Test with perfectly round values
- `test_edge_cases.csv` - Edge case tests

**Run:**
```bash
npm run generate-test-csv
```

### 2. `testMetrics.mjs`
Loads test CSV files and computes metrics using the **actual application code** (compiled files in `dist/`).

**Metrics tested:**
- Fixation count
- Total, mean, and median fixation duration
- Standard deviation, min, max of durations
- Saccade count
- Mean saccade distance and velocity
- Total scanpath length
- Convex hull area
- Center of gravity (duration-weighted)
- Spatial dispersion
- Explored surface area
- Time to first fixation (TTFF)
- TTFF per AOI
- Fixation count per AOI
- I-DT and I-VT detection

**Run:**

```bash
npm run build && npm run generate-test-csv && npm run test-metrics
```

## Manual Verification

The generated CSV files contain round and simple values for easy manual verification:

### test_simple_exact.csv
- 3 fixations at positions (100,100), (200,100), (300,100)
- Durations: 100ms, 200ms, 300ms
- Expected results:
  - Mean duration: 200ms
  - Median duration: 200ms
  - Total duration: 600ms
  - Mean saccade distance: 100px
  - Total scanpath length: 200px

### test_all_metrics.csv
- 5 fixations forming a square
- Tests all metrics
- Expected convex hull: 40000 px² (200x200 square)

### test_aoi_metrics.csv
- 7 fixations spread across 3 rectangular AOIs
- Tests per-area-of-interest metrics

### test_edge_cases.csv
- Very short fixation (60ms) that should be ignored
- Tests the minimum duration threshold (80ms)
