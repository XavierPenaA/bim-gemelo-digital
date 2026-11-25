import React, { useState, useEffect, useRef } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

/**
 * Modal de Escaneo de Código QR Físico (BLIR)
 * Optimizado para móviles y navegadores:
 * 1. Solicita permisos explícitos de cámara mediante getUserMedia.
 * 2. Soporta cámara en vivo en contextos seguros (localhost / HTTPS).
 * 3. Fallback nativo 100% compatible para HTTP móvil: disparador directo de cámara (<input capture="environment">).
 * 4. Decodifica el GUID del activo y navega directamente en el gemelo digital 3D.
 */
export default function QrScannerModal({ onAssetDetected, onClose }) {
  const [scannerError, setScannerError] = useState(null);
  const [isScanning, setIsScanning] = useState(false);
  const [scannedResult, setScannedResult] = useState(null);
  const [cameras, setCameras] = useState([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [needsUserGesture, setNeedsUserGesture] = useState(false);
  const [isSecure, setIsSecure] = useState(true);

  const scannerInstanceRef = useRef(null);
  const fileInputRef = useRef(null);
  const nativeCameraInputRef = useRef(null);

  // Parsear texto del QR para extraer el GUID del activo
  const processQrText = (rawText) => {
    if (!rawText) return;
    let assetGuid = rawText.trim();

    try {
      // Si el texto es una URL completa (ej: http://.../?asset=XYZ)
      if (rawText.startsWith('http://') || rawText.startsWith('https://')) {
        const urlObj = new URL(rawText);
        const paramGuid = urlObj.searchParams.get('asset') || urlObj.searchParams.get('asset_id');
        if (paramGuid) {
          assetGuid = paramGuid;
        }
      } else if (rawText.includes('?asset=')) {
        const parts = rawText.split('?asset=');
        if (parts[1]) assetGuid = parts[1].split('&')[0];
      }
    } catch (e) {
      console.warn('Error parseando URL del QR:', e);
    }

    setScannedResult(assetGuid);
    stopScanner();

    setTimeout(() => {
      if (onAssetDetected) {
        onAssetDetected(assetGuid);
      }
      onClose();
    }, 1000);
  };

  const stopScanner = async () => {
    if (scannerInstanceRef.current) {
      try {
        if (scannerInstanceRef.current.isScanning) {
          await scannerInstanceRef.current.stop();
        }
        await scannerInstanceRef.current.clear();
      } catch (e) {
        console.warn('Error al detener scanner:', e);
      }
      scannerInstanceRef.current = null;
      setIsScanning(false);
    }
  };

  // Solicitar permiso explícito e iniciar el escáner
  const initScanner = async () => {
    setScannerError(null);
    setNeedsUserGesture(false);

    // Verificar si el navegador soporta mediaDevices
    const isLocal = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
    const isHttps = window.location.protocol === 'https:';
    const secure = isHttps || isLocal || window.isSecureContext;
    setIsSecure(secure);

    if (!navigator?.mediaDevices?.getUserMedia) {
      if (!secure) {
        setScannerError(
          'Tu navegador bloquea la cámara en vivo por estar en HTTP no seguro (IP de red local). Usa el botón "Tomar Foto con Cámara" para escanear directamente con la app de tu celular.'
        );
      } else {
        setScannerError(
          'Tu navegador no soporta acceso a cámara en vivo. Puedes tomar o subir una foto del código QR.'
        );
      }
      return;
    }

    try {
      // 1. Forzar diálogo nativo de permisos del navegador
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' }
      });
      // Permiso concedido: liberar el stream para que html5-qrcode tome el control
      stream.getTracks().forEach(track => track.stop());

      // 2. Obtener lista de cámaras
      try {
        const devices = await Html5Qrcode.getCameras();
        if (devices && devices.length > 0) {
          setCameras(devices);
          const backCam = devices.find(d => 
            d.label.toLowerCase().includes('back') || 
            d.label.toLowerCase().includes('trasera') ||
            d.label.toLowerCase().includes('environment')
          );
          setSelectedCameraId(backCam ? backCam.id : devices[0].id);
        }
      } catch (camErr) {
        console.warn('No se pudieron listar cámaras explícitamente:', camErr);
      }

      // 3. Iniciar html5-qrcode
      const html5QrCode = new Html5Qrcode('qr-reader-box');
      scannerInstanceRef.current = html5QrCode;

      const config = {
        fps: 12,
        qrbox: { width: 230, height: 230 },
        aspectRatio: 1.0
      };

      await html5QrCode.start(
        { facingMode: 'environment' },
        config,
        (decodedText) => processQrText(decodedText),
        () => {} // frames sin QR
      );

      setIsScanning(true);
      setScannerError(null);
    } catch (err) {
      console.warn('Error al solicitar permiso o iniciar cámara:', err);
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setScannerError(
          'Permiso de cámara denegado. Haz clic en "Permitir Cámara" o en el icono de candado/configuración de tu navegador para autorizarla.'
        );
      } else {
        setNeedsUserGesture(true);
        setScannerError(
          'Se requiere presionar el botón "Activar Cámara" para otorgar permiso en tu dispositivo.'
        );
      }
      setIsScanning(false);
    }
  };

  useEffect(() => {
    initScanner();
    return () => {
      stopScanner();
    };
  }, []);

  // Cambiar cámara si hay varias
  const handleSwitchCamera = async (deviceId) => {
    setSelectedCameraId(deviceId);
    if (!scannerInstanceRef.current) return;
    try {
      if (scannerInstanceRef.current.isScanning) {
        await scannerInstanceRef.current.stop();
      }
      await scannerInstanceRef.current.start(
        deviceId,
        { fps: 12, qrbox: { width: 230, height: 230 } },
        (decodedText) => processQrText(decodedText),
        () => {}
      );
    } catch (e) {
      console.warn('Error cambiando de cámara:', e);
    }
  };

  // Procesar imagen capturada con cámara nativa o archivo
  const handleFileScan = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const html5QrCode = scannerInstanceRef.current || new Html5Qrcode('qr-reader-box');
      const result = await html5QrCode.scanFile(file, true);
      processQrText(result);
    } catch (err) {
      alert('No se detectó un código QR legible en la foto. Intenta enfocar más cerca con buena iluminación.');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-3 sm:p-4 animate-fadeIn">
      {/* Contenedor del Modal */}
      <div className="bg-surface border border-border rounded-2xl shadow-2xl max-w-md w-full overflow-hidden flex flex-col">
        
        {/* Header */}
        <div className="px-4 py-3.5 bg-gradient-to-r from-uc-blue to-blue-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-white/15 flex items-center justify-center backdrop-blur-xs">
              <span className="material-symbols-outlined text-[20px]">photo_camera</span>
            </div>
            <div>
              <h2 className="text-xs sm:text-sm font-bold leading-tight">Escanear Código QR Físico</h2>
              <p className="text-[10px] text-white/80">Gemelo Digital UCuenca — BLIR</p>
            </div>
          </div>
          <button
            onClick={() => {
              stopScanner();
              onClose();
            }}
            className="w-7 h-7 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white"
            title="Cerrar"
          >
            <span className="material-symbols-outlined text-[18px]">close</span>
          </button>
        </div>

        {/* Inputs ocultos para captura nativa directa (funciona 100% en celular) */}
        <input
          type="file"
          ref={nativeCameraInputRef}
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={handleFileScan}
        />
        <input
          type="file"
          ref={fileInputRef}
          accept="image/*"
          className="hidden"
          onChange={handleFileScan}
        />

        {/* Cuerpo del Visor de Escaneo */}
        <div className="p-4 sm:p-5 flex flex-col items-center space-y-3.5">
          
          <div className="text-center">
            <p className="text-xs font-semibold text-text">
              Apunta la cámara al sticker de la mesa o activo
            </p>
            <p className="text-[11px] text-text-muted mt-0.5">
              Al enfocar el código, el gemelo digital abrirá sus propiedades automáticamente.
            </p>
          </div>

          {/* Cuadro del visor / cámara */}
          <div className="relative w-full max-w-[280px] sm:max-w-[320px] aspect-square rounded-2xl overflow-hidden bg-black border-2 border-uc-blue/50 shadow-inner flex items-center justify-center">
            
            {/* Contenedor DOM para html5-qrcode */}
            <div id="qr-reader-box" className="w-full h-full" />

            {/* Animación de escaneo láser */}
            {isScanning && !scannedResult && (
              <div className="absolute inset-x-8 top-1/2 -translate-y-1/2 h-0.5 bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_12px_#00E5FF] animate-pulse pointer-events-none" />
            )}

            {/* Mensaje de Resultado Exitoso */}
            {scannedResult && (
              <div className="absolute inset-0 bg-emerald-950/90 backdrop-blur-xs flex flex-col items-center justify-center text-white p-4 animate-scaleUp">
                <div className="w-14 h-14 rounded-full bg-emerald-500/20 border-2 border-emerald-400 flex items-center justify-center mb-2 animate-bounce">
                  <span className="material-symbols-outlined text-[32px] text-emerald-300">check</span>
                </div>
                <h3 className="font-bold text-sm">¡Código QR Detectado!</h3>
                <p className="text-[11px] text-emerald-200 font-mono mt-1 text-center truncate max-w-[220px]">
                  {scannedResult}
                </p>
                <span className="text-[10px] text-white/70 mt-2">Cargando menú de estado...</span>
              </div>
            )}

            {/* Estado cuando la cámara en vivo no está activa o requiere permiso */}
            {(!isScanning && !scannedResult) && (
              <div className="absolute inset-0 bg-surface/95 p-4 flex flex-col items-center justify-center text-center space-y-2">
                <span className="material-symbols-outlined text-[32px] text-uc-blue">photo_camera</span>
                
                {scannerError ? (
                  <p className="text-[11px] text-amber-900 bg-amber-50 p-2 rounded-lg border border-amber-200 leading-snug">
                    {scannerError}
                  </p>
                ) : (
                  <p className="text-xs font-semibold text-text">
                    Permiso de cámara requerido
                  </p>
                )}

                <div className="flex flex-col gap-2 w-full pt-1">
                  <button
                    type="button"
                    onClick={() => initScanner()}
                    className="w-full px-3 py-2 rounded-xl bg-uc-blue hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
                  >
                    <span className="material-symbols-outlined text-[16px]">videocam</span>
                    <span>Activar Permiso de Cámara</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => nativeCameraInputRef.current?.click()}
                    className="w-full px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm active:scale-95 transition-all"
                  >
                    <span className="material-symbols-outlined text-[16px]">camera</span>
                    <span>Tomar Foto Directa con Celular</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Selector de cámara si hay más de una */}
          {cameras.length > 1 && isScanning && (
            <div className="w-full flex items-center gap-2 text-xs">
              <span className="text-text-secondary text-[11px] shrink-0">Cámara:</span>
              <select
                value={selectedCameraId}
                onChange={e => handleSwitchCamera(e.target.value)}
                className="flex-1 bg-surface-alt border border-border rounded-lg px-2 py-1 text-xs text-text outline-none"
              >
                {cameras.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.label || `Cámara ${c.id.substring(0, 8)}`}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Opciones directas para móviles */}
          <div className="w-full pt-2 border-t border-border/70 flex items-center justify-between gap-2 text-xs">
            <button
              type="button"
              onClick={() => nativeCameraInputRef.current?.click()}
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-border bg-surface-alt hover:bg-white text-[11px] font-semibold text-text flex items-center justify-center gap-1 transition-colors"
              title="Abrir la app de cámara nativa del teléfono"
            >
              <span className="material-symbols-outlined text-[15px] text-uc-blue">photo_camera</span>
              <span>Cámara Nativa</span>
            </button>

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 px-2.5 py-1.5 rounded-lg border border-border bg-surface-alt hover:bg-white text-[11px] font-semibold text-text flex items-center justify-center gap-1 transition-colors"
              title="Cargar foto existente de galería"
            >
              <span className="material-symbols-outlined text-[15px] text-text-secondary">image</span>
              <span>Subir Foto</span>
            </button>
          </div>
        </div>

        {/* Footer */}
        <div className="p-3 bg-surface-alt border-t border-border flex justify-end">
          <button
            type="button"
            onClick={() => {
              stopScanner();
              onClose();
            }}
            className="px-4 py-1.5 rounded-xl border border-border bg-white hover:bg-surface text-text-secondary hover:text-text text-xs font-semibold transition-colors"
          >
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
}
