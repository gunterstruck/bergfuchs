/**
 * M3 extension point: a learned sky segmenter (e.g. a quantised
 * LRASPP-MobileNetV3 run with ONNX Runtime Web/WASM in a worker) can replace
 * the hand-made texture prior of extractSkyline. Not implemented on purpose:
 * WebKit 26 showed memory leaks and crashes with ONNX Runtime Web, so any
 * implementation must first pass a stability test on iOS Safari.
 */
export interface SkySegmenter {
  readonly name: string;
  /** Load weights; may take seconds (WebGPU init on iOS ≈ 3 s). */
  ready(): Promise<void>;
  /** Sky probability 0–1 per pixel, row-major, same size as the frame. */
  segment(rgba: Uint8ClampedArray, width: number, height: number): Promise<Float32Array>;
  dispose(): void;
}

/** Default: no learned model; extractSkyline uses its texture prior. */
export const noSegmenter: SkySegmenter | null = null;
