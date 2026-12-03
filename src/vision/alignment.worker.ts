import { alignSkyline, type AlignOptions, type AlignResult, type SkylineModel } from '../registration/aligner';
import type { Intrinsics, Pose } from '../render/projection';
import { extractSkyline } from './skyline';

export type AlignmentRequest =
  | { type: 'horizon'; horizon: SkylineModel }
  | { type: 'frame'; id: number; rgba: ArrayBuffer; width: number; height: number; intrinsics: Intrinsics; prior: Pose; options?: Partial<AlignOptions> };

export type AlignmentResponse = {
  type: 'aligned';
  id: number;
  result: AlignResult;
  /** Detected image skyline for the debug view. */
  skylineY: Float32Array;
  confidence: Float32Array;
  width: number;
  height: number;
  milliseconds: number;
};

interface WorkerScope {
  onmessage: ((event: MessageEvent<AlignmentRequest>) => void) | null;
  postMessage(message: unknown, transfer?: Transferable[]): void;
}
const scope = self as unknown as WorkerScope;
let horizon: SkylineModel | null = null;

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === 'horizon') {
    horizon = message.horizon;
    return;
  }
  if (!horizon) return;
  const started = performance.now();
  const skyline = extractSkyline(new Uint8ClampedArray(message.rgba), message.width, message.height);
  const result = alignSkyline(horizon, skyline, message.intrinsics, message.prior, message.options);
  const response: AlignmentResponse = {
    type: 'aligned',
    id: message.id,
    result,
    skylineY: skyline.y,
    confidence: skyline.confidence,
    width: message.width,
    height: message.height,
    milliseconds: performance.now() - started,
  };
  scope.postMessage(response, [skyline.y.buffer, skyline.confidence.buffer]);
};
