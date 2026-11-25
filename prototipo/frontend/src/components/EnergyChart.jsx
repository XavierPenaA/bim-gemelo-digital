import React from 'react';

/**
 * Gráfica de área para curva solar vs demanda (SVG Dinámico).
 * Recibe array de puntos del historial: { hour, solar, demand }
 */
export default function EnergyChart({ chartData, currentHour }) {
  // SVG Viewport Dimensions
  const W = 400;
  const H = 140;
  const PAD_Y = 20;

  if (!chartData || chartData.length === 0) {
    return (
      <div className="w-full h-36 bg-surface-alt border border-border rounded-xl flex items-center justify-center text-text-muted text-xs">
        Recolectando datos...
      </div>
    );
  }

  // Encontrar el valor máximo para escalar la gráfica
  const maxVal = Math.max(
    25, // Mínimo scale
    ...chartData.map(d => Math.max(d.solar, d.demand))
  ) * 1.2;

  // Mapear un punto de datos a coordenadas SVG
  const mapCoords = (val, index) => {
    const x = (index / Math.max(1, chartData.length - 1)) * W;
    const y = H - PAD_Y - (val / maxVal) * (H - PAD_Y * 2);
    return { x, y };
  };

  // Generar path para la curva Solar
  const solarPath = chartData.map((d, i) => {
    const { x, y } = mapCoords(d.solar, i);
    return `${i === 0 ? 'M' : 'L'} ${x},${y}`;
  }).join(' ');

  // Generar path para el área Solar (cerrando al fondo)
  const solarArea = `${solarPath} L ${W},${H - PAD_Y} L 0,${H - PAD_Y} Z`;

  // Generar path para la curva Demanda
  const demandPath = chartData.map((d, i) => {
    const { x, y } = mapCoords(d.demand, i);
    return `${i === 0 ? 'M' : 'L'} ${x},${y}`;
  }).join(' ');

  return (
    <div className="bg-surface border border-border rounded-xl p-3 shadow-sm flex flex-col">
      <div className="flex items-center justify-between mb-2 pb-2 border-b border-border">
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-uc-blue text-[16px]">show_chart</span>
          <span className="text-xs font-bold text-text">Generación vs Demanda (Histórico)</span>
        </div>
        <div className="flex items-center gap-3 font-mono text-[10px]">
          <span className="flex items-center gap-1 text-text">
            <span className="inline-block w-2 h-1 bg-warning rounded-full" /> Solar
          </span>
          <span className="flex items-center gap-1 text-text">
            <span className="inline-block w-2 h-1 bg-info rounded-full" /> Demanda
          </span>
        </div>
      </div>

      <div className="flex-1 relative w-full h-full min-h-[120px]">
        <svg className="w-full h-full overflow-visible" preserveAspectRatio="none" viewBox={`0 0 ${W} ${H}`}>
          <defs>
            <linearGradient id="solarGrad" x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--color-warning)" stopOpacity="0.3" />
              <stop offset="100%" stopColor="var(--color-warning)" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid Lines */}
          <line stroke="var(--color-border)" strokeWidth="1" x1="0" x2={W} y1={PAD_Y} y2={PAD_Y} />
          <line stroke="var(--color-border)" strokeWidth="1" strokeDasharray="4 4" x1="0" x2={W} y1={(H-PAD_Y)/2 + PAD_Y/2} y2={(H-PAD_Y)/2 + PAD_Y/2} />
          <line stroke="var(--color-border)" strokeWidth="1" x1="0" x2={W} y1={H-PAD_Y} y2={H-PAD_Y} />

          {/* Áreas y Curvas */}
          <path d={solarArea} fill="url(#solarGrad)" />
          <path d={solarPath} fill="none" stroke="var(--color-warning)" strokeWidth="2.5" strokeLinejoin="round" />
          <path d={demandPath} fill="none" stroke="var(--color-info)" strokeDasharray="3 4" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  );
}
