# Experimental static Pose Check (staging only)

The normal video tracker and score are unchanged. After the run, up to five actual observed frame timestamps are proposed from the existing tracking sequence. The user can also pause at a frame and select it; the nearest unique tracked pose seeds padded 1.6x and 2.0x body crops from the original decoded frame. Small (<72 px) or ambiguous/missing identity detections are rejected. The static model runs both crops in IMAGE mode, retains consistent keypoints (within 7.5% of the body extent; confidence >= .53), rejects mismatched torso positions, and suppresses joint angles differing by >15 degrees between crops. Agreement is not ground truth or calibrated uncertainty. Angles are projected 2D and rounded to 5 degrees. No static pose contributes to the dynamic overall score. No physical load, ski edge angle or claim of 90% accuracy.

## Model choice

Private repeatable diagnostic on all 152 official validation images of EPFL Ski2DPose, with ground-truth-informed crop (not an end-to-end tracking benchmark). Baseline numbers in ../benchmarks/epfl/README.md. 12 mapped points, visible annotations denominator, missing guesses count as incorrect. Run with Python 3.12, mediapipe 0.10.32, Pillow, numpy, private original EPFL archives, and official model files full.task and heavy.task:
`python benchmarks/epfl/pose-landmarker-bench.py /path/to/private-data full heavy > result.json`.

| Model | Matched frames | PCK@.10 | PCK@.20 | Median CPU inference |
| --- | ---: | ---: | ---: | ---: |
| PoseNet known-crop baseline | 90 / 152 | 35.0% | 42.1% | See baseline report |
| MediaPipe Full, one crop | 113 / 152 | 52.5% | 66.0% | 31 ms |
| MediaPipe Heavy, one crop | 116 / 152 | 56.2% | 65.7% | 68 ms |
| MediaPipe Heavy, crop agreement | 111 / 152 | 52.8% | 59.6% | 136 ms (two passes) |

Heavy's two-crop mean absolute conditional knee-angle errors were 10.2° (n=57) and 12.1° (n=59), hips 15.7° and 13.3°, trunk 4.8°. Dropping disagreed points reduces coverage; conditional errors aren't comparable at identical coverage. The Python diagnostic uses min(presence,visibility), the JS API may expose visibility only. Actual app uses tracker-derived bounds rather than ground-truth cropping, plus torso/geometry and angle-agreement guards. Browser and Android latency are not implied by Python timing. The 90% PCK@.10 target is not met; ski-specific training and athlete/video-disjoint validation remain necessary. Potential candidates: RTMPose (open source Apache 2.0, verify weights rights); skier-specific AlphaPose of Zwölfer et al. (2026, doi:10.3390/s26061951, code/data upon request; 98% reported on own test set, weight availability and terms not verified). Do not ingest data or implied rights without consent.

## Vendor assets / rights

- MediaPipe Tasks Vision JS/WASM 0.10.32, unmodified npm package files, Apache-2.0, Google LLC, https://www.npmjs.com/package/@mediapipe/tasks-vision/v/0.10.32 and https://github.com/google-ai-edge/mediapipe . `vision_bundle.mjs`, `vision_wasm_internal.js/.wasm`, `vision_wasm_nosimd_internal.js/.wasm`. Apache license copy: MEDIAPIPE-LICENSE.txt.
- MediaPipe BlazePose GHUM Pose Landmarker Heavy float16 version 1 (Apache-2.0; upstream model card https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Heavy whose SHA matches official artifact). Original source https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/1/pose_landmarker_heavy.task ; SHA256 64437af838a65d18e5ba7a0d39b465540069bc8aae8308de3e318aad31fcbc7b. Split into two exact pieces only to fit the web upload limit; browser reassembles and verifies the hash. Both model and runtime hosted same origin, loaded only when checking a frame. No private video or labels included here. Model card warns about head occlusion, multiple people and distant persons; a crop cannot recover lost pixels. Use for approximate visual review, not safety-critical actions.
