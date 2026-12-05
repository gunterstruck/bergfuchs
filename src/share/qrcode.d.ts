/**
 * The one function of „qrcode“ that BergFuchs uses: building the module matrix from segments.
 * Declared here instead of pulling in @types/qrcode, which brings the Node.js types along.
 */
declare module 'qrcode' {
  export interface QRCodeSegment {
    data: string | Uint8Array;
    mode: 'byte' | 'alphanumeric' | 'numeric';
  }
  export interface QRCode {
    modules: { size: number; data: Uint8Array };
    version: number;
  }
  export function create(segments: QRCodeSegment[], options?: { errorCorrectionLevel?: 'L' | 'M' | 'Q' | 'H' }): QRCode;
}
