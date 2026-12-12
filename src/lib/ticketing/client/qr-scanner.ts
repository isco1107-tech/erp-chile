/**
 * Lectura de códigos QR desde la cámara en vivo (Aether Puerta). Solo navegador.
 * Mismo criterio que el lector de Bodega (`src/lib/warehouse-mobile/client/scanner.ts`):
 * el lector nativo (`BarcodeDetector`) si existe, y si no (iPhone) `@zxing/library`
 * cargado solo en ese caso. Es aparte del de Bodega porque aquel acepta solo
 * códigos de barras con dígito verificador, y una entrada trae un QR.
 */

export interface QrScanner {
  readonly engine: 'native' | 'zxing';
  scan(video: HTMLVideoElement): Promise<string | null>;
  dispose(): void;
}

interface NativeDetector {
  detect(source: CanvasImageSource): Promise<Array<{ rawValue: string }>>;
}

interface NativeDetectorConstructor {
  new (options: { formats: string[] }): NativeDetector;
  getSupportedFormats?: () => Promise<string[]>;
}

/** Ancho al que se reduce el fotograma antes de decodificar con el lector en JavaScript. */
const ZXING_WIDTH = 720;

async function createNativeQrScanner(Ctor: NativeDetectorConstructor): Promise<QrScanner | null> {
  if (Ctor.getSupportedFormats) {
    const supported = await Ctor.getSupportedFormats().catch(() => [] as string[]);
    if (!supported.includes('qr_code')) return null;
  }
  const detector = new Ctor({ formats: ['qr_code'] });
  return {
    engine: 'native',
    async scan(video) {
      if (video.readyState < 2) return null;
      const found = await detector.detect(video).catch(() => []);
      const value = found[0]?.rawValue?.trim();
      return value ? value : null;
    },
    dispose() {},
  };
}

async function createZxingQrScanner(): Promise<QrScanner> {
  const zxing = await import('@zxing/library');
  const reader = new zxing.QRCodeReader();
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  return {
    engine: 'zxing',
    async scan(video) {
      if (!context || video.readyState < 2 || video.videoWidth === 0) return null;
      // Cuadrado central: ahí se apunta el QR.
      const side = Math.min(video.videoWidth, video.videoHeight);
      const left = Math.round((video.videoWidth - side) / 2);
      const top = Math.round((video.videoHeight - side) / 2);
      const size = Math.max(1, Math.round(Math.min(side, ZXING_WIDTH)));
      canvas.width = size;
      canvas.height = size;
      context.drawImage(video, left, top, side, side, 0, 0, size, size);
      const { data } = context.getImageData(0, 0, size, size);
      const luminance = new Uint8ClampedArray(size * size);
      for (let i = 0, j = 0; i < data.length; i += 4, j++) {
        luminance[j] = (data[i]! * 299 + data[i + 1]! * 587 + data[i + 2]! * 114) / 1000;
      }
      try {
        const source = new zxing.RGBLuminanceSource(luminance, size, size);
        return reader.decode(new zxing.BinaryBitmap(new zxing.HybridBinarizer(source))).getText().trim() || null;
      } catch {
        return null;
      } finally {
        reader.reset();
      }
    },
    dispose() {},
  };
}

export async function createQrScanner(): Promise<QrScanner> {
  const Native = (globalThis as { BarcodeDetector?: NativeDetectorConstructor }).BarcodeDetector;
  if (Native) {
    const native = await createNativeQrScanner(Native).catch(() => null);
    if (native) return native;
  }
  return createZxingQrScanner();
}
