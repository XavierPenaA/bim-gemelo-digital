import React, { useState, useEffect, useRef } from 'react';
import QRCode from 'qrcode';
import { fetchNetworkInfo } from '../services/api';

/**
 * Modal para Generar e Imprimir Etiquetas de Código QR Físico (BLIR)
 * Permite:
 * 1. Visualizar código QR de alta resolución con URL directa al objeto en el gemelo digital.
 * 2. Imprimir sticker físico universitario para pegar en el aula (mesa, silla, proyector, etc.).
 * 3. Copiar enlace directo o compartir para escanear desde cualquier celular.
 * 4. Configurar IP / Host personalizado para pruebas en red WiFi universitaria o local.
 */
export default function QrCodeModal({ asset, onClose }) {
  const [customHost, setCustomHost] = useState(window.location.origin);
  const [copied, setCopied] = useState(false);
  const [showHostConfig, setShowHostConfig] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState(null);
  const printAreaRef = useRef(null);

  useEffect(() => {
    fetchNetworkInfo().then(info => {
      if (info?.phone_url) setCustomHost(info.phone_url);
    });
  }, []);

  const assetGuid = asset?.guid || asset?.element_guid || 'ACTIVO-UCUENCA';
  const assetName = asset?.name || 'Mueble / Equipo Universitario';
  const originSpace = asset?.origin_space || asset?.properties?.['Espacio'] || 'Aula por Defecto';
  const currentSpace = asset?.current_space || originSpace;
  const assetStatus = asset?.status || 'DISPONIBLE';
  const category = asset?.type || asset?.category || 'IfcBuildingElement';

  // URL generada para que al escanear desde un celular abra el objeto directamente
  const assetUrl = `${customHost}/?asset=${encodeURIComponent(assetGuid)}`;

  useEffect(() => {
    QRCode.toDataURL(assetUrl, {
      width: 400,
      margin: 2,
      color: {
        dark: '#001781', // Azul institucional UCuenca
        light: '#FFFFFF'
      },
      errorCorrectionLevel: 'H'
    })
      .then(url => setQrDataUrl(url))
      .catch(err => console.error('Error generando QR:', err));
  }, [assetUrl]);

  const handleCopyLink = () => {
    navigator.clipboard.writeText(assetUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    });
  };

  const handleDownloadQr = () => {
    if (!qrDataUrl) return;
    const a = document.createElement('a');
    a.href = qrDataUrl;
    a.download = `QR_${assetGuid.substring(0, 12)}_${assetName.replace(/\s+/g, '_')}.png`;
    a.click();
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-fadeIn">
      {/* Contenedor Modal */}
      <div className="bg-surface border-0 sm:border border-border rounded-none sm:rounded-2xl shadow-2xl max-w-xl w-full h-full sm:h-auto max-h-screen sm:max-h-[92vh] flex flex-col overflow-hidden">
        
        {/* Header del Modal */}
        <div className="px-3 sm:px-5 py-3 sm:py-4 bg-gradient-to-r from-uc-blue to-blue-800 text-white flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/15 flex items-center justify-center backdrop-blur-xs shrink-0">
              <span className="material-symbols-outlined text-[20px] sm:text-[24px]">qr_code_2</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold leading-tight truncate">Etiqueta de Activo & Código QR</h2>
              <p className="text-[10px] sm:text-[11px] text-white/80 truncate">Sistema BLIR — Universidad de Cuenca</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center transition-colors text-white shrink-0 ml-2"
            title="Cerrar modal"
          >
            <span className="material-symbols-outlined text-[18px] sm:text-[20px]">close</span>
          </button>
        </div>

        {/* Cuerpo del Modal */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 space-y-3 sm:space-y-4 scrollbar-thin">
          
          {/* Explicación simple */}
          <div className="bg-blue-50/80 border border-blue-200 rounded-xl p-2.5 sm:p-3 text-xs text-blue-900 flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] sm:text-[20px] text-blue-600 shrink-0 mt-0.5">info</span>
            <div className="space-y-1">
              <p className="font-semibold text-blue-950 text-[11px] sm:text-xs">¿Cómo funciona esta etiqueta en el aula física?</p>
              <p className="text-[10px] sm:text-[11px] leading-relaxed text-blue-900/90">
                1. <strong>Imprime la etiqueta</strong> en papel adhesivo y pégala en el objeto en el aula real (mesa, silla, proyector).<br />
                2. Cualquier persona que <strong>escanee este QR con la cámara de su celular</strong> verá inmediatamente en pantalla qué objeto es, si está en el aula correcta o si fue prestado, y el visor 3D volará hacia él.
              </p>
            </div>
          </div>

          {/* FICHA / STICKER IMPRIMIBLE */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                <span className="material-symbols-outlined text-[14px] sm:text-[15px] text-uc-blue">badge</span>
                Vista Previa del Sticker Adhesivo:
              </span>
              <span className="text-[9px] sm:text-[10px] text-text-muted">Formato 85 x 55 mm</span>
            </div>

            {/* Tarjeta Sticker */}
            <div
              ref={printAreaRef}
              id="printable-asset-sticker"
              className="bg-white border-2 border-uc-blue rounded-xl p-3 sm:p-3.5 shadow-md flex flex-col xs:flex-row gap-3 sm:gap-3.5 items-center relative overflow-hidden"
            >
              {/* Franja decorativa UCuenca */}
              <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-uc-blue via-blue-600 to-uc-red" />

              {/* QR Code */}
              <div className="shrink-0 flex flex-col items-center">
                {qrDataUrl ? (
                  <img
                    src={qrDataUrl}
                    alt="Código QR del Activo"
                    className="w-28 h-28 sm:w-32 sm:h-32 rounded-lg border border-border p-1 bg-white shadow-2xs"
                  />
                ) : (
                  <div className="w-32 h-32 rounded-lg bg-surface-alt flex items-center justify-center animate-pulse">
                    <span className="text-[10px] text-text-muted">Generando QR...</span>
                  </div>
                )}
                <span className="text-[8px] font-mono text-text-muted mt-1 uppercase tracking-wider">
                  Escanea con tu cámara
                </span>
              </div>

              {/* Información del Activo para la etiqueta */}
              <div className="flex-1 min-w-0 flex flex-col justify-between py-1">
                <div>
                  {/* Encabezado Institucional */}
                  <div className="flex items-center justify-between border-b border-border/80 pb-1 mb-1.5">
                    <div className="flex items-center gap-1.5">
                      <div className="w-5 h-5 rounded bg-uc-blue flex items-center justify-center text-white font-bold text-[9px]">
                        UC
                      </div>
                      <span className="text-[10px] font-bold text-uc-blue tracking-tight leading-none">
                        UNIVERSIDAD DE CUENCA
                      </span>
                    </div>
                    <span className="text-[8px] font-bold uppercase px-1.5 py-0.5 rounded bg-uc-blue/10 text-uc-blue">
                      BLIR ASSET
                    </span>
                  </div>

                  {/* Nombre del objeto */}
                  <h3 className="font-bold text-xs text-text leading-tight truncate" title={assetName}>
                    {assetName}
                  </h3>
                  <p className="text-[10px] font-mono text-text-muted mt-0.5 truncate">{category}</p>
                </div>

                <div className="space-y-1 my-1.5 text-[10px]">
                  <div className="flex justify-between items-center bg-surface-alt px-1.5 py-0.5 rounded">
                    <span className="text-text-secondary">Aula Oficial (Origen):</span>
                    <strong className="text-text truncate max-w-[130px]">{originSpace}</strong>
                  </div>
                  <div className="flex justify-between items-center bg-surface-alt px-1.5 py-0.5 rounded">
                    <span className="text-text-secondary">Ubicación Actual:</span>
                    <strong className={`truncate max-w-[130px] ${currentSpace !== originSpace ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {currentSpace}
                    </strong>
                  </div>
                </div>

                {/* Código de inventario / GUID */}
                <div className="border-t border-border/60 pt-1 flex items-center justify-between text-[8px] text-text-muted font-mono">
                  <span>ID: <strong className="text-text select-all">{assetGuid.substring(0, 16)}...</strong></span>
                  <span>Ver. Digital 3D</span>
                </div>
              </div>
            </div>
          </div>

          {/* Enlace y Configuración de Red para Celulares */}
          <div className="bg-surface-alt border border-border rounded-xl p-3 space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-text flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-uc-blue">link</span>
                Enlace Directo del Activo:
              </label>
              <button
                type="button"
                onClick={() => setShowHostConfig(!showHostConfig)}
                className="text-[10px] text-uc-blue hover:underline flex items-center gap-0.5"
              >
                <span className="material-symbols-outlined text-[12px]">settings</span>
                <span>{showHostConfig ? 'Ocultar IP' : 'Cambiar IP para celular'}</span>
              </button>
            </div>

            {/* Input para configurar la IP de la laptop/servidor en la red WiFi local */}
            {showHostConfig && (
              <div className="bg-white border border-border rounded-lg p-2 space-y-1 text-xs">
                <label className="text-[10px] text-text-muted block">
                  Si vas a escanear con un celular en la red WiFi de la universidad o casa, pon la IP local de tu computadora en lugar de "localhost":
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={customHost}
                    onChange={e => setCustomHost(e.target.value)}
                    className="flex-1 bg-surface-alt border border-border rounded px-2 py-1 text-[11px] font-mono outline-none focus:border-uc-blue"
                    placeholder="Ej: http://192.168.1.15:5173"
                  />
                  <button
                    onClick={() => setCustomHost(window.location.origin)}
                    className="px-2 py-1 bg-surface-alt hover:bg-border rounded text-[10px] font-medium"
                    title="Restablecer al origen actual"
                  >
                    Origen
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <input
                type="text"
                readOnly
                value={assetUrl}
                className="flex-1 bg-white border border-border rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-text-secondary select-all outline-none"
              />
              <button
                type="button"
                onClick={handleCopyLink}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-all ${
                  copied
                    ? 'bg-emerald-600 text-white'
                    : 'bg-white border border-border text-text hover:bg-surface-alt'
                }`}
                title="Copiar enlace directo"
              >
                <span className="material-symbols-outlined text-[14px]">
                  {copied ? 'check' : 'content_copy'}
                </span>
                <span>{copied ? '¡Copiado!' : 'Copiar'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Footer con Acciones */}
        <div className="p-3 sm:p-4 bg-surface-alt border-t border-border flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={handleDownloadQr}
            className="px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-xl border border-border bg-white hover:bg-surface text-text text-xs font-medium flex items-center gap-1.5 transition-colors"
            title="Descargar imagen PNG del QR"
          >
            <span className="material-symbols-outlined text-[16px] text-text-secondary">download</span>
            <span className="hidden xs:inline">Descargar PNG</span>
          </button>

          <div className="flex items-center gap-2 w-full xs:w-auto justify-end">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 sm:py-2 rounded-xl border border-border bg-white hover:bg-surface text-text-secondary hover:text-text text-xs font-medium transition-colors"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="flex-1 xs:flex-initial px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-uc-blue hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-sm transition-all active:scale-[0.98]"
              title="Imprimir sticker físico de inventario"
            >
              <span className="material-symbols-outlined text-[16px]">print</span>
              <span>Imprimir Etiqueta</span>
            </button>
          </div>
        </div>
      </div>

      {/* Estilos específicos para impresión directa de la etiqueta en papel o adhesivo */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-asset-sticker, #printable-asset-sticker * {
            visibility: visible !important;
          }
          #printable-asset-sticker {
            position: fixed !important;
            left: 10mm !important;
            top: 10mm !important;
            width: 85mm !important;
            border: 2px solid #001781 !important;
            box-shadow: none !important;
            background: #ffffff !important;
            color: #000000 !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>
    </div>
  );
}
