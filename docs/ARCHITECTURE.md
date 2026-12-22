# Architecture and algorithm contracts

The modular staging app executes real ES modules, not a copy of the stable application's script. Stable v0.9.0 is a frozen, generated standalone snapshot of the tested staging app. Run `npm run build:stable` only for an explicitly reviewed promotion; the builder copies pinned third-party payloads and inlines a bundled app and worker so staging updates do not alter the stable release. All runtime inference is local to the browser. The existing algorithms are retained, including the conservative missing-data rules.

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

`staging/index.html` defines the UI; `src/web/bootstrap.mjs` loads known vendor/model and sample payloads from the versioned v08 asset seed, plus the editable tracking worker, and imports `app.mjs`. The loader **never executes the old application script** in the seed. This transitional approach preserves the exact licensed assets and avoids changing the stable release. The stable builder uses the same seed payloads and code as the modular staging entry point. The seed can later be split into independently versioned vendor libraries, model weights and sample files. The browser adapters, state and UI remain in `app.mjs`; algorithms can already change independently via ES-module imports.

## Validation

Run `npm test`; regression tests use synthetic trajectories and a bundled model-generated example fixture. These prove expected software behavior, not clinical or sporting validity. Before a release, run the three example clips in the actual browser and re-test 120-second distant/occluded footage on representative devices. Build a licensed independent annotation dataset before claiming validated accuracy or skill levels.


## Automatic projection and coaching (staging)

- `src/biomechanics/auto-metrics.mjs`: estimates **broad** vs plausible **profile** projection from body proportions, visible knee directions and optional face cue; neither an actual camera-angle classifier nor a front/rear or ski-travel classifier. A narrow body alone does not establish profile. Each view is confirmed only over three or more consecutive good observations in one identity segment; weak, tiny, ambiguous, filled or missing landmarks do not enter the calculation. Minimum observed torso size 18 px and normalized length .025. These thresholds are exploratory, not calibrated confidence estimates. The UI explicitly distinguishes coverage/model confidence from true measurement accuracy.
- Original projected angles remain in `rawMetrics` for explicitly enabled manual curve review/CSV. Automatic `metrics` withhold flexion outside sustained profile, and withhold the trunk reading without adequate torso evidence. New `projection` values: broad-view projected ankle separation / projected hip width; profile-only signed midpoint-of-wrists offset / projected torso length; descriptive horizontal ankle separation / projected torso length, image torso tilt change per second, torso inclination relative to mean shin inclinations and absolute difference between shin inclinations. The descriptive image signals need adequate observed geometry but not a classified view. Their torso confidence gate is the existing .53 landmark threshold with unchanged geometric/pixel guards; lower limbs require .60 confidence. They are labeled as image-only even for unknown views and never used for comparative coaching or physical ski scores. None is a measured ski or load quantity. Every aggregate has sample count and coverage; report medians and 10–90% ranges only when at least six observations and 15% of sampled clip are usable.
- `src/coaching/auto-coach.mjs`: prefers existing guarded signed-trunk signal detection on uninterrupted comparable broad projections. When that cannot produce an overall score, it may show the original v08 2D image-signal score labeled provisional, using the original raw metrics but never bridging explicit identity/ambiguity/decode gaps. Both paths require a sufficient alternating and visible series; the fallback is not a camera-calibrated technique score. Selects one alternating series, lists candidate intervals, peak tilt and duration deviations, and compares duration within the same image side. Candidate timestamps refer to a projected body signal, not actual ski edge changes. Only rhythm, projected-side similarity and if available flow within that evidence can contribute to the existing score. Profile hand and fore/aft readings remain descriptive. Coaching names a supported issue, links a video moment and suggests a cautious drill; when evidence is inadequate it explains how to obtain a better clip.
- Local user uploads auto-start analysis; examples can be analyzed by tapping the existing button. Detailed curves, comparisons and legacy manual tools are collapsed and optional. No extra inference model, server, or extra network requests; all metrics operate over existing sampled pose records. No 3D or equipment tracking in this release.
- Regression tests cover perspective gating, mirror consistency, quality and gap handling, turn comparisons, and no score in unsuitable data. Testing is not validation of skiing-level classifications or joint-angle accuracy; a labelled ski dataset and instructor review are still required.


## Experimental selected-driver stabilization (staging only)

Opt-in before or after selecting a clip: pause at a visible moment, tap chest/hip once, analyze forward from that timestamp (up to 120 seconds). The unassisted workflow is unchanged. Initial inference searches progressively larger crops around the tap and accepts only a plausible nearby candidate. If the tap has enough local texture, a provisional image-only anchor can also follow briefly until a nearby pose is found.

`src/tracking/visual-anchor.mjs` uses sparse local gradient corners, a grayscale image pyramid, coarse-to-fine normalized patch correlation, reverse-match validation, and a robust translation/isotropic-scale fit. It re-seeds features inside the detected body after pose confirmation, updates a bounded crop around the selected subject, and passes that crop to the same pinned PoseNet adapter at the original video coordinates. The visual preview interpolates crop geometry within a connected segment; cyan marks accepted matched image features. These are not joints and do not create measurements. Only actual pose detections populate posture metrics. No true camera stabilization, rotation reconstruction or physical scale is inferred. If visual tracking and short, recent local pose prediction and one optional intermediate visual frame fail, the selected-mode analysis stops and asks for a new tap; it does not switch globally to another skier. Textureless snow, fast motion, blur, occlusions and lookalike people can defeat this experimental tracker. Synthetic regression tests cover translation, scale fit, identity/loss and crop bounds; device/video evaluation remains necessary. The previous stable standalone bundle is unaffected.


Local browser smoke test with the bundled 7.8 s Slalom clip: the guided path finished 62/62 scheduled samples, 54 feature-supported samples and 53 accepted pose candidates; 93 pose model calls E2E, versus 123 in automatic mode (77% vs 79% observed visible-person coverage; 58% vs 53% measured-KPI coverage). Both took about nine seconds on this cloud browser. The short Cerkno rear-view clip also completed all 20 feature/pose samples. These are exploratory smoke results, not ground-truth accuracy, identity or speed improvements on a phone.
