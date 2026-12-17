import React, { useEffect, useRef, useState } from 'react';
import { ScanBarcode, X, Camera, CameraOff } from 'lucide-react';

interface Props {
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

interface DetectedBarcode {
  rawValue: string;
}

interface BarcodeDetectorLike {
  detect: (source: HTMLVideoElement) => Promise<DetectedBarcode[]>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

export const BarcodeScannerModal: React.FC<Props> = ({ onDetected, onClose }) => {
  const [manualCode, setManualCode] = useState('');
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const supportsCameraDetector =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof window.BarcodeDetector === 'function';

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  const startCamera = async () => {
    setCameraError(null);
    if (!supportsCameraDetector || !window.BarcodeDetector) {
      setCameraError('Live camera barcode detection requires Android Chrome / Edge. Use manual or USB/Bluetooth input below.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false
      });
      streamRef.current = stream;
      setCameraActive(true);

      const detector = new window.BarcodeDetector({
        formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'qr_code']
      });

      const attachAndScan = () => {
        const video = videoRef.current;
        if (!video) {
          rafRef.current = requestAnimationFrame(attachAndScan);
          return;
        }
        if (video.srcObject !== stream) {
          video.srcObject = stream;
          void video.play();
        }
        const scanFrame = async () => {
          if (!streamRef.current || !videoRef.current) return;
          if (videoRef.current.readyState >= 2) {
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0 && codes[0].rawValue) {
                const found = codes[0].rawValue.trim();
                stopCamera();
                onDetected(found);
                onClose();
                return;
              }
            } catch {
              // Ignore single-frame decode errors
            }
          }
          rafRef.current = requestAnimationFrame(() => {
            void scanFrame();
          });
        };
        rafRef.current = requestAnimationFrame(() => {
          void scanFrame();
        });
      };

      attachAndScan();
    } catch (err: unknown) {
      stopCamera();
      setCameraError(
        err instanceof Error
          ? `Camera permission denied or unavailable: ${err.message}`
          : 'Unable to open camera. Use manual or USB/Bluetooth barcode entry below.'
      );
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (manualCode.trim()) {
      stopCamera();
      onDetected(manualCode.trim());
      onClose();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 sm:items-center sm:p-4"
      onClick={() => { stopCamera(); onClose(); }}
    >
      <div
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl space-y-4 sm:rounded-2xl sm:p-6 safe-area-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 font-semibold text-slate-900">
            <ScanBarcode className="h-5 w-5 text-indigo-600" />
            <span>Scan or Enter Barcode</span>
          </div>
          <button
            onClick={() => { stopCamera(); onClose(); }}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
            aria-label="Close Scanner"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Android Chrome Native Camera Scanner */}
        <div className="space-y-2">
          {!cameraActive ? (
            <button
              type="button"
              onClick={() => void startCamera()}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 py-2.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
            >
              <Camera className="h-4 w-4" />
              {supportsCameraDetector
                ? 'Start Live Camera Barcode Scanner (Android Chrome)'
                : 'Try Camera Scanner (Manual Fallback Available)'}
            </button>
          ) : (
            <div className="space-y-2">
              <div className="relative overflow-hidden rounded-xl bg-slate-950">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  className="h-48 w-full object-cover"
                />
                <div className="pointer-events-none absolute inset-x-6 top-1/2 h-0.5 -translate-y-1/2 bg-rose-500/80 shadow" />
              </div>
              <button
                type="button"
                onClick={stopCamera}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-100 py-2 text-xs font-semibold text-slate-700"
              >
                <CameraOff className="h-3.5 w-3.5" /> Stop Camera
              </button>
            </div>
          )}

          {cameraError && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-[11px] text-amber-800">
              {cameraError}
            </p>
          )}
        </div>

        <p className="text-xs text-slate-500">
          Or use a Bluetooth/USB scanner / type an EAN-13 barcode (demo: <code className="rounded bg-slate-100 px-1">8901030865432</code>).
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <input
            type="text"
            autoFocus={!cameraActive}
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Scan or type barcode..."
            className="w-full rounded-xl border border-slate-300 px-4 py-3 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="submit"
            className="w-full rounded-xl bg-indigo-600 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
          >
            Lookup SKU
          </button>
        </form>
      </div>
    </div>
  );
};
