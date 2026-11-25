import React from 'react';

/**
 * Barra flotante de herramientas 3D sobre el visor BIM.
 * Controla presets de cámara, modo de render y slider de hora solar.
 */
export default function ToolBar3D({
  onCameraView,
  onFocusSelection,
  hasSelection,
  onSelectRoof,
  onElevate,
  onSelectStorey,
  storeys = [],
  renderMode,
  setRenderMode,
  simMode = 'realtime',
  simHour,
  onHourChange,
  formattedHour,
  fps
}) {
  const cameraButtons = [
    { id: 'reset', icon: 'restart_alt', label: 'Encuadre General (Restablecer Modelo)' },
    { id: 'top', icon: 'crop_free', label: 'Vista Superior / Planta' },
    { id: 'south', icon: 'south', label: 'Fachada Sur / Frontal' },
    { id: 'iso', icon: 'view_in_ar', label: 'Perspectiva Isométrica' },
  ];

  const renderModes = [
    { id: 'normal', label: 'Normal', title: 'Vista sólida estándar con texturas y opacidad normal' },
    { id: 'xray', label: 'Rayos X', title: 'Paredes translúcidas para inspeccionar el interior (mobiliario y sensores)' },
    { id: 'wireframe', label: 'Wireframe', title: 'Estructura alámbrica transparente del modelo BIM' },
  ];

  return (
    <div className="absolute top-2 sm:top-3 left-2 sm:left-3 right-2 sm:right-3 z-20 flex flex-wrap sm:flex-nowrap items-center justify-between gap-1.5 sm:gap-2 pointer-events-none">
      {/* Camera presets + Elevación / Pisos */}
      <div className="flex items-center gap-0.5 sm:gap-1 bg-[#0A0E1A]/90 backdrop-blur-md px-1.5 sm:px-2 py-1 rounded-lg border border-white/10 shadow-lg pointer-events-auto max-w-full overflow-x-auto scrollbar-none">
        {cameraButtons.map(btn => (
          <button
            key={btn.id}
            onClick={() => onCameraView(btn.id)}
            className="p-1 sm:p-1.5 rounded hover:bg-white/10 text-white/70 hover:text-white transition-colors shrink-0"
            title={btn.label}
          >
            <span className="material-symbols-outlined text-[17px] sm:text-[18px]">{btn.icon}</span>
          </button>
        ))}

        {/* Botón Enfocar Selección */}
        {hasSelection && onFocusSelection && (
          <button
            onClick={onFocusSelection}
            className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded bg-cyan-500/25 hover:bg-cyan-500/40 text-cyan-300 border border-cyan-400/40 text-[10px] sm:text-[11px] font-semibold transition-all shadow-xs animate-pulse shrink-0"
            title="Centrar y enfocar la cámara 3D en el elemento seleccionado"
          >
            <span className="material-symbols-outlined text-[14px] sm:text-[15px]">filter_center_focus</span>
            <span className="hidden sm:inline">Enfocar</span>
          </button>
        )}

        <span className="w-px h-3.5 sm:h-4 bg-white/20 mx-0.5 sm:mx-1 shrink-0" />

        {/* Controles de elevación vertical rápida */}
        {onElevate && (
          <div className="flex items-center gap-0.5 shrink-0">
            <button
              onClick={() => onElevate(1.5)}
              className="p-1 rounded hover:bg-white/15 text-white/80 hover:text-white transition-colors flex items-center gap-0.5 text-[11px]"
              title="Subir Nivel / Piso (+1.5m) | Atajo: E"
            >
              <span className="material-symbols-outlined text-[16px] sm:text-[17px]">arrow_upward</span>
              <span className="hidden sm:inline text-[10px]">Subir</span>
            </button>
            <button
              onClick={() => onElevate(-1.5)}
              className="p-1 rounded hover:bg-white/15 text-white/80 hover:text-white transition-colors flex items-center gap-0.5 text-[11px]"
              title="Bajar Nivel / Piso (-1.5m) | Atajo: Q"
            >
              <span className="material-symbols-outlined text-[16px] sm:text-[17px]">arrow_downward</span>
              <span className="hidden sm:inline text-[10px]">Bajar</span>
            </button>
          </div>
        )}

        {/* Selector de pisos / storeys del IFC */}
        {storeys && storeys.length > 0 && onSelectStorey && (
          <select
            onChange={(e) => {
              if (e.target.value !== '') onSelectStorey(parseFloat(e.target.value));
            }}
            defaultValue=""
            className="bg-white/10 text-white text-[10px] sm:text-[11px] rounded px-1 sm:px-1.5 py-1 border border-white/10 outline-none hover:bg-white/20 transition-colors cursor-pointer max-w-[95px] sm:max-w-none truncate shrink-0"
            title="Seleccionar nivel / piso del modelo IFC"
          >
            <option value="" disabled className="bg-[#0A0E1A] text-white/60">↕ Piso IFC...</option>
            {storeys.map(st => (
              <option key={st.guid || st.name} value={st.elevation} className="bg-[#0A0E1A] text-white">
                {st.label || `${st.name} (${st.elevation.toFixed(1)}m)`}
              </option>
            ))}
          </select>
        )}

        {onSelectRoof && (
          <>
            <span className="w-px h-3.5 sm:h-4 bg-white/20 mx-0.5 sm:mx-1 shrink-0" />
            <button
              onClick={onSelectRoof}
              className="flex items-center gap-1 px-1.5 sm:px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[10px] sm:text-[11px] font-medium transition-colors shadow-sm shrink-0"
              title="Seleccionar y enfocar el techo para colocar sensores"
            >
              <span className="material-symbols-outlined text-[14px] sm:text-[15px]">roofing</span>
              <span className="hidden xs:inline">Techo</span>
            </button>
          </>
        )}
      </div>

      {/* Render modes + solar slider + FPS */}
      <div className="flex items-center gap-1 sm:gap-2 pointer-events-auto">
        {/* Render mode selector */}
        <div className="flex items-center gap-0.5 bg-[#0A0E1A]/90 backdrop-blur-sm px-1.5 sm:px-2 py-1 rounded-lg border border-white/10 shadow-sm shrink-0">
          {renderModes.map(mode => (
            <button
              key={mode.id}
              onClick={() => setRenderMode(mode.id)}
              title={mode.title}
              className={`px-1.5 sm:px-2 py-0.5 text-[10px] sm:text-[11px] font-medium rounded transition-colors cursor-pointer ${
                renderMode === mode.id
                  ? 'bg-white/25 text-white shadow-xs font-semibold'
                  : 'text-white/60 hover:text-white/90 hover:bg-white/10'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>

        {/* Solar hour slider (Solo en modo simulación) */}
        {simMode === 'simulation' && (
          <div 
            className="flex items-center gap-1.5 sm:gap-2 bg-[#0A0E1A]/90 backdrop-blur-sm px-2 sm:px-3 py-1 rounded-lg border border-amber-500/40 shadow-sm text-amber-300 shrink-0"
            title="Simulación solar: ajusta la hora del día para calcular sombras, radiación fotovoltaica e iluminación natural del campus"
          >
            <span className="material-symbols-outlined text-amber-400 text-[15px] sm:text-[16px]">wb_sunny</span>
            <input
              type="range"
              min="0"
              max="24"
              step="0.25"
              value={simHour}
              onChange={onHourChange}
              className="w-16 sm:w-20 h-1 bg-white/20 rounded appearance-none cursor-pointer accent-amber-400
                [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3
                [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-amber-400 [&::-webkit-slider-thumb]:cursor-pointer"
            />
            <span className="font-mono text-[10px] sm:text-[11px] text-white/90 tabular-nums min-w-[28px]">{formattedHour}</span>
          </div>
        )}

        {/* FPS (oculto en móviles para ahorrar espacio) */}
        <div className="hidden sm:block bg-[#0A0E1A]/80 backdrop-blur-sm px-2 py-1 rounded-lg border border-white/10 shrink-0">
          <span className="font-mono text-[11px] text-white/60 tabular-nums">{fps} FPS</span>
        </div>
      </div>
    </div>
  );
}
