# Experimental video quality mode — RTMPose-S (2026-12-25)

**Staging only.** Under **Erweitert → Qualitätsmodus (RTMPose-S)**, enable the option before uploading a clip, or load the prepared Carving demo and press **Analysieren** to rerun live inference. The prepared demo remains instantaneous and uses the existing PoseNet observations. Switching the option off and reanalyzing runs the original PoseNet pipeline. The selected mode is locked for the duration of a run; pausing/resuming keeps the original plan. Fast mode is disabled when quality mode is selected.

## Architecture

- RTMPose-S is a top-down single-person estimator on a padded, aspect-preserving 192×256 crop of the original decoded frame. It uses the previous accepted pose, motion prediction and a generous crop; every tenth observation still checks localization through the existing PoseNet path. When the RTMPose result is rejected, the original acquisition/reacquisition pipeline remains available. Ambiguous detections are not resolved with invented points.
- The existing standard sampling plan is unchanged (8 Hz for short clips, 5 Hz for clips above 45 seconds, maximum 120 seconds). The existing temporal bridging, metric and coach code is unchanged. The actual engine used is tracked per accepted joint. SimCC scores below 0.30 are omitted; a compatibility mapping for existing visibility gates is applied to accepted points. This is **not a calibrated probability** and scores from different models should not be treated as directly comparable skill ratings.
- The optional static M-model Pose-Check stays separate. S-model worker and video decoder are released at pause/reset/end, and only the model bytes may remain in browser CacheStorage. No video, image, pose or score is sent over the network. The optional model download is explicitly initiated by the user's selected analysis mode. If it is unavailable or the worker fails mid-run, PoseNet continues at the same planned cadence and the result is visibly marked as fallback.
- The dynamic model does not resolve occlusion with physical certainty or provide anatomical 3D angles, ski loading, or edge angle. It does not validate the coaching/skill score.

## Model source and provenance

- OpenMMLab [MMPose / RTMPose](https://github.com/open-mmlab/mmpose/tree/main/configs/body_2d_keypoint/rtmpose), RTMPose-S Body7, 17 COCO keypoints, 256×192 input.
- Official [SDK archive](https://download.openmmlab.com/mmpose/v1/projects/rtmposev1/onnx_sdk/rtmpose-s_simcc-body7_pt-body7_420e-256x192-acd4a1ef_20230504.zip). Browser retrieves the byte-identical [pinned Apache-2.0-tagged Hugging Face mirror](https://huggingface.co/Tau-J/RTMPose/blob/e03a8d333ea186ebe0c0d28efee8c5683d1f62b0/rtmposev1/onnx_sdk/rtmpose-s_simcc-body7_pt-body7_420e-256x192-acd4a1ef_20230504.zip), maintained by the RTMLib author.
- Archive SHA256 `7673922e531014906ca4f0f239b7e233b740146a10b632deaa2a28d45470d802` (20,496,303 bytes); extracted `end2end.onnx` SHA256 `9aeb635b83f86aea45cf45d85798f7eba1a162de8e0d721c44e54fe5eebaf47d` (21,890,172 bytes). Both are validated before use; model file is not redistributed by OpenSkiCoach. The MMPose project is [Apache-2.0](https://github.com/open-mmlab/mmpose/blob/main/LICENSE); exact model-weight redistribution and underlying dataset terms remain uncertain, hence the external fetch and no bundling. Existing vendored ONNX Runtime Web 1.22.0 / MIT, see ONNX-LICENSE.txt and ONNX-THIRD-PARTY-NOTICES.txt.
- Inference in a worker using the existing local one-thread ONNX WASM runtime. The 20 MB ZIP is verified before extracting its one named entry with the browser's native decompression API. Model cache entries are also verified before use. Older browsers without this capability fall back to PoseNet.

## Prior A/B benchmark (local CPU/WASM, not Android)

Eleven held-out [EPFL Ski2DPose](https://www.epfl.ch/labs/cvlab/data/ski-2dpose-dataset/) continuous sequences (66.2 seconds total), 152 annotated frames, 640 sampled observations (standard 8 Hz plus exact annotation timestamps). Same PoseNet acquisition/reacquisition algorithm for all three variants; RTMPose variant predictions are evaluated without annotation-informed crops. Paired frame alignment checked against corresponding annotated WebP samples for every sequence. PCK counts missing joints as misses. Identity proximity is a torso-point proxy, not a verified identity metric. The Carving example has no independent ground truth; its runtime/coverage is a diagnostic only.

| Metric | PoseNet | Hybrid RTMPose-M | Hybrid RTMPose-S |
|---|---:|---:|---:|
| PCK@0.10 | 19.6% | 53.5% | 49.6% |
| PCK@0.20 | 25.7% | 60.4% | 57.8% |
| Approx. matched annotated frames | 56/152 | 90/152 | 87/152 |
| Observation locks | 324/640 | 442/640 | 428/640 |
| End-to-end local decode and processing (warm) | 80.9 s | 144.9 s | 93.0 s |
| Left/right projected knee MAE, conditional on match | 19.1° / 18.1° | 8.1° / 7.1° | 9.4° / 7.9° |
| 30 s Carving decode and processing (warm) | 18.2 s | 52.5 s | 24.8 s |
| Carving observation locks | 237/240 | 240/240 | 240/240 |

The S variant is a promising speed/quality compromise. Several difficult sequences had no matched skier in any variant: acquisition is still a bottleneck. The 90% PCK@0.1 goal is not met end-to-end. Benchmark uses sequential FFmpeg decoding and Node WASM with Sharp resampling; the browser uses its own decoder/canvas and GPU availability may differ. Do not equate reported coverage with accuracy or claim that Android performance is verified.

Run unit checks with `npm test`. Optional exact archive integration test: download the pinned model to a private path and run `RTM_S_ZIP=/path/to/archive.zip npm test`. Do not commit the archive, dataset, annotated frames or private clips.
