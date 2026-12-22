# Architecture and algorithm contracts

The modular staging app executes real ES modules, not a copy of the stable application's script. Stable v08 is deliberately frozen until promotion. All runtime inference is local to the browser. The existing algorithms are retained, including the conservative missing-data rules.

## Data flow

Video frame -> PoseNet inference worker (with main-thread fallback) -> subject/ROI tracker -> temporal cleanup and interpolation -> joint measurements -> score functions -> coaching advice and dashboard.

## Tracking

- `src/tracking/pose-engine.mjs`: browser adapter. `poseRunner()` returns `boot()`, `detect(video, roi)`, `close()`. Detection returns an array of candidate poses in original full-frame normalized coordinates. `pose-worker.js` accepts init/scan messages with IDs and transferable pixel buffers, returns results/errors. An alternative model can adapt to this API without changing scoring/UI.
- ROI objects: `{x,y,w,h}` normalized in the original frame. No upscaling beyond sampled data; keep a clear record of generated versus observed coordinates.
- Pose: sparse array using landmark indices (0 nose, 11/12 shoulders, 23/24 hips, 25/26 knees, 27/28 ankles, 13–16 arms; 2,5 eyes, 7,8 ears). Each valid point `{x,y,visibility,filled?}`, x/y normalized 0..1. Visibility is model confidence, not calibrated probability. Missing points are undefined; `filled:true` denotes interpolation for visual overlay only.
- `subject.mjs`: `focusFrame(scan, previous, t, aspect, searchAt, index, motion)` detects the same subject across crops and handles ambiguity. `scan(roi)` must return candidate poses mapped into the original frame. Do not guess identity after ambiguous overlaps.
- `temporal.mjs`: `longPlan(duration,start?,options?)`, `bridgePoses(rows,aspect)`, `upperNearest(rows,t)`. Provides up to 120s sampling, conservative gap handling, and binary time lookup.

## Biomechanics

`measureJoints(pose, aspect, rawPose?)` returns degrees or null:
- kl/kr: knee flexion from hip/knee/ankle, 0° extended.
- hl/hr: hip flexion from shoulder/hip/knee.
- tr: unsigned projected trunk inclination relative to image vertical.

`stabilize(rows,aspect)` returns rows with cleaned pose and metrics; no filled points contribute to measurements. Aspect=width/height. Rows are ordered by time and carry segment IDs, focus/box metadata, ambiguous-person and decode-gap flags when available. `ski-axis.mjs` and `turns.mjs` support optional manual measurements; these are not automatic physical measurements.

## Scoring and coaching

- `coachScore(rows,{ready})`: recognizes a recurring signed trunk signal and produces rhythm/symmetry scores or an explicit not-evaluable status.
- `sk8evaluate(rows,{ready})`: overall score when there is sufficient evidence, plus control indicators and separate descriptive movement/fore-aft scales. Its weak-point result drives coaching; not a calibrated professional-level classifier.
- `src/coaching`: pure data-to-advice functions (`turnAdvice`, `techniqueAdvice`, `freeDrill`) consumed by the UI. Do not equate extremes of projected motion with better skiing.

For missing or unsuitable conditions return null/status, not fabricated zeros. A replacement implementation should respect existing contracts and have fixtures showing failures as well as successes. Label new metrics as measured, estimated or not available, and state valid perspective/skill task.

## Web and assets

`staging/index.html` defines the UI; `src/web/bootstrap.mjs` loads known vendor/model and sample payloads from the versioned v08 asset seed, plus the editable tracking worker, and imports `app.mjs`. The loader **never executes the old application script** in the seed. This transitional approach preserves the exact licensed assets and avoids changing the stable release. The seed can later be split into independently versioned vendor libraries, model weights and sample files. The browser adapters, state and UI remain in `app.mjs`; algorithms can already change independently via ES-module imports.

## Validation

Run `npm test`; regression tests use synthetic trajectories and a bundled model-generated example fixture. These prove expected software behavior, not clinical or sporting validity. Before a release, run the three example clips in the actual browser and re-test 120-second distant/occluded footage on representative devices. Build a licensed independent annotation dataset before claiming validated accuracy or skill levels.

