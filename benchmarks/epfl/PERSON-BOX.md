# Independent person detector and bounding-box tracking (2026-12-23)

**Decision: continue research; do not activate in the normal staging or stable app yet.** The independent person detector improves whole-body framing substantially. It is not yet a robust end-to-end pose improvement on the production observation schedule, and a real-browser front-facing clip still loses its selected person. The old optional feature remains paused.

## Models and method

- NanoDet-Plus, OpenCV Zoo 2022nov FP32, 416×416 input, [model directory and Apache-2.0 license](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_nanodet). SHA-256 `4b82da9944b88577175ee23a459dce2e26e6e4be573def65b1055dc2d9720186`, 3.8 MB. Person-class confidence plus suppression of overlapping boxes, selected initial torso click, velocity and local box association, conservative envelope that expands immediately but shrinks gradually. Only actual PoseNet observations generate joints.
- Appearance adds a coarse clothing-color histogram (not face identification), slightly wider association and a second detector view for weak/missing evidence. The hybrid and fallback variants test alternative ways to recover from missing boxes using recent pose evidence. The automatic-assist variant uses the detector only when the original automatic logic has no lock; it does not require a tap. YOLOX from the [OpenCV Zoo](https://github.com/opencv/opencv_zoo/tree/main/models/object_detection_yolox) was tested as a larger alternative, 35.8 MB, SHA-256 `c5c2d13e59ae883e6af3b45daea64af4833a4951c92d116ec270d9ddbe998063`.
- Same official EPFL validation split as previous [guided benchmark](GUIDED.md), now **all eleven** validation sequences, 152 annotated frames and 1,710 visible mapped GT joints. The five prior videos are development cases; six additional clips with 29 labels were not used for initial design and were evaluated with fixed first-frame taps. Later variants were informed by the resulting tests; do not describe the subsequent comparisons as blind independent validation.
- Reference annotations determine PCK and approximate target match only, never the tracker input. The first pass adds exact annotation frames to the app's sample schedule; the second pass does **not** add those frames and scores each annotation against the closest normal sample. The distance in time may penalize points even if the pose at the sampled instant is correct; this applies equally to all paired runs. These are Node WASM tests (ONNX Runtime Web 1.22.0, single thread and the frozen PoseNet), not Android throughput measurements. Early failures are counted as misses, not removed.
- PCK@10% is the fraction of all visible human-label landmarks within 10% of the labeled body's maximum visible extent. Crop containment means all labeled visible body points lie inside the reported crop; auto uses its reported inference crop when available, otherwise next pose-based preview. Box target match uses overlap and center proximity, while pose target match uses torso proximity. Neither is exhaustive identity annotation. No physical angle, ski skill or total-score validation follows from these numbers.

## Initial comparison (extra annotated observations)

| Variant | PCK@10% | Matched pose frames | All visible points inside crop | Early stops |
|---|---:|---:|---:|---:|
| Automatic baseline | 336/1710 (19.6%) | 56/152 | 48/152 | 0/11 |
| Person box + pose | 507/1710 (29.6%) | 82/152 | 105/152 | 3/11 |
| Person box + clothing appearance | 461/1710 (27.0%) | 78/152 | 101/152 | 2/11 |
| Reduced detector cadence + pose hybrid | 289/1710 (16.9%) | 50/152 | 64/152 | 4/11 |
| Person box with pose fallback | 385/1710 (22.5%) | 69/152 | 90/152 | 3/11 |
| Automatic + detector rescue | 335/1710 (19.6%) | 64/152 | 55/152 | 0/11 |

On the extra six clips: baseline 21/320 (6.6%), person box 65/320 (20.3%), appearance 73/320 (22.8%). On the original 10.72 s front clip, appearance restores 57.0% PCK instead of plain person-box 13.2% and auto 52.1%; the larger YOLOX scored 54.4% on the same initial comparison but was substantially more expensive in single-thread WASM. The detector-only crop does **not** establish joint angle quality: among approximately matched frames with both joint metrics, left hip MAE grew from 17.0° (26 observations) to 24.3° (64 observations) for the plain box tracker; sample populations differ. Right knee MAE 18.1° (23) versus 14.6° (40).

## Normal sampling (no extra annotation observations)

| Variant | PCK@10% | Matched pose frames | All visible points inside crop | Early stops |
|---|---:|---:|---:|---:|
| Automatic baseline | 398/1710 (23.3%) | 75/152 | 63/152 | 0/11 |
| Person box + appearance | 380/1710 (22.2%) | 77/152 | 103/152 | 2/11 |
| Appearance + adaptive intermediate detection | 383/1710 (22.4%) | 77/152 | 103/152 | 2/11 |

The adaptive variant tried eight detector-only midpoint recoveries and directly recovered one. 90th-percentile absolute label/time offset at most 40 ms per clip. The normal schedule is more representative of the app than the initial extra-observation benchmark; the evidence supports improving framing, not replacing the current pose pipeline.

**Actual browser tests in an isolated local prototype:**
- Cerkno rear-facing 2.5 s sample: 20/20 samples with box and pose, 90% with a visible metric.
- Engelberg 4.5 s multi-person side/oblique clip: 30/36 detector observations with pose, overall analysis completed; 42% with a visible metric. No ground-truth identity labels for these demo clips.
- EPFL front clip from a local private research file: normal browser schedule stopped after 40/85 observations, both before and after the adaptive midpoint retry. Browser canvas pixels, video seek positions and sample timestamps differ from Node's exact FFmpeg decoding. No claim of Android speed or accuracy. The unchanged regular staging and stable entry points were not modified.

The source-only browser prototype is archived as `box-browser-prototype.zip`. It includes no weights, binaries, video or dataset; it was tested locally with the pinned NanoDet and ORT assets. The prototype was deliberately **not deployed**. The core box tests and ten existing app test groups pass.

## Reproduce

Use the EPFL archive download and licensing guidance from [README.md](README.md). Place original data and scripts' model downloads in a private folder, not this repo. Install Node benchmark packages locally, both together (npm otherwise may prune one): `npm install --no-package-lock --no-save sharp@0.35.6 onnxruntime-web@1.22.0`.

```sh
# DATA as in README.md; the detector models are not redistributed here.
mkdir -p "$DATA/detector"
curl -fL 'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/object_detection_nanodet/object_detection_nanodet_2022nov.onnx' -o "$DATA/detector/nanodet.onnx"
curl -fL 'https://media.githubusercontent.com/media/opencv/opencv_zoo/main/models/object_detection_yolox/object_detection_yolox_2022nov.onnx' -o "$DATA/detector/yolox.onnx"
(cd "$DATA" && npm install --no-package-lock --no-save sharp@0.35.6 onnxruntime-web@1.22.0)
while read vid split x y; do
  unzip -p "$DATA/videos.zip" "Videos/$vid/$split.mp4" > "$DATA/$vid-$split.mp4"
  for mode in auto appearance adaptive; do
    NODE_PATH="$DATA/node_modules" node benchmarks/epfl/person-normal.mjs "$PWD" "$DATA" "$vid" "$split" "$mode" "$x" "$y" > "$DATA/$vid-$split-normal-$mode.json"
  done
  for spec in "person-bench.mjs auto" "person-bench.mjs person" "person-appearance.mjs appearance" "person-hybrid.mjs hybrid" "person-fallback.mjs fallback" "person-auto.mjs assist"; do
    set -- $spec
    NODE_PATH="$DATA/node_modules" node "benchmarks/epfl/$1" "$PWD" "$DATA" "$vid" "$split" "$2" "$x" "$y" > "$DATA/$vid-$split-$2.json"
  done
done <<'SEEDS'
5UHRvqx1iuQ 1 .459 .37
qxfgw1Kd98A 1 .495 .445
uLW74013Wp0 0 .686 .418
5UHRvqx1iuQ 0 .70 .49
zW1bF2PsB0M 0 .36 .575
oKQFABiOTw8 0 .469 .267
oKQFABiOTw8 1 .5625 .589
oKQFABiOTw8 2 .74 .418
qxfgw1Kd98A 0 .427 .433
uLW74013Wp0 1 .535 .522
zW1bF2PsB0M 1 .89 .319
SEEDS
# Three YOLOX diagnostics (same seeds).
NODE_PATH="$DATA/node_modules" node benchmarks/epfl/person-yolox.mjs "$PWD" "$DATA" 5UHRvqx1iuQ 1 yolox .459 .37
NODE_PATH="$DATA/node_modules" node benchmarks/epfl/person-yolox.mjs "$PWD" "$DATA" qxfgw1Kd98A 1 yolox .495 .445
NODE_PATH="$DATA/node_modules" node benchmarks/epfl/person-yolox.mjs "$PWD" "$DATA" oKQFABiOTw8 1 yolox .5625 .589
node benchmarks/epfl/person-box.test.mjs
```

See `person-box-results.json` for aggregate and per-clip raw summaries. Next: benchmark actual browser frame timestamps on the same videos, consider a lightweight tracker with detector reinitialization and confidence-gated fallback to the original mode. Separate human-box recall and tracking recall from pose accuracy; preserve user-selectable identity when multiple people appear.
