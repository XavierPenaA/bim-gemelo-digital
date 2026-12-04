import React, { useState, useEffect, useRef } from 'react';
import { Search, Brain, View, Database, Layers, Settings, ShieldAlert, Box, QrCode, X } from 'lucide-react';

/**
 * Paleta rápida de navegación (Ctrl+K / ⌘K) para saltar directamente
 * a módulos, sub-vistas o sensores registrados del Gemelo Digital.
 */
export default function CommandPalette({
  isOpen,
  onClose,
  sensors = [],
  onNavigate,
  onAnalyzeSensor,
  onOpenQrScanner,
}) {
  const [query, setQuery] = useState('');
  const inputRef = useRef(null);

  const handleClose = () => {
    setQuery('');
    onClose();
  };

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const navActions = [
    { id: 'nav-3d', label: 'Monitor 3D Interactivo', hint: 'Visor BIM .frag + Telemetría', icon: View, run: () => onNavigate('monitor-3d') },
    { id: 'nav-activos', label: 'Activos, Préstamos & QR (BLIR)', hint: 'Inventario trazable 3D', icon: Box, run: () => onNavigate('activos') },
    { id: 'nav-widgets', label: 'Analítica · Tablero en Vivo & Predictivo ML', hint: 'Generador multi-métrica + Conformal', icon: Brain, run: () => onNavigate('analitica', 'widgets') },
    { id: 'nav-bi', label: 'Analítica · Consultas Multivariable BI', hint: 'Comparativa CSV / JSON / Agregación', icon: Layers, run: () => onNavigate('analitica', 'bi-query') },
    { id: 'nav-alarms', label: 'Analítica · Registro de Alarmas', hint: 'Alertas preventivas y umbrales', icon: ShieldAlert, run: () => onNavigate('analitica', 'alarms') },
    { id: 'nav-datalake', label: 'Analítica · Data Lakehouse & MLOps', hint: 'Parquet Medallón + Auditoría Ground-Truth', icon: Database, run: () => onNavigate('analitica', 'datalake') },
    { id: 'nav-ifc', label: 'Inventario Espacial IFC', hint: 'Árbol jerárquico IfcBuildingStorey / IfcSpace', icon: Layers, run: () => onNavigate('inventario-ifc') },
    { id: 'nav-admin-models', label: 'Administración · Modelos BIM & .frag', hint: 'Subida e instanciación WebAssembly', icon: Settings, run: () => onNavigate('admin', null, 'models') },
    { id: 'nav-admin-sensors', label: 'Administración · Sensores IoT', hint: 'Descubrimiento MQTT / ThingsBoard / REST', icon: Settings, run: () => onNavigate('admin', null, 'sensors') },
    { id: 'nav-admin-rules', label: 'Administración · Reglas IF-THEN & Cinéticas', hint: 'Automatización preventiva por pronóstico', icon: Settings, run: () => onNavigate('admin', null, 'rules') },
    { id: 'nav-qr', label: 'Escanear Código QR de Activo', hint: 'Localización móvil directa (Camera Fly-To)', icon: QrCode, run: () => onOpenQrScanner && onOpenQrScanner() },
  ];

  const q = query.trim().toLowerCase();
  const filteredNav = navActions.filter(a =>
    !q || a.label.toLowerCase().includes(q) || a.hint.toLowerCase().includes(q)
  );

  const sensorActions = (sensors || []).filter(s =>
    !q ||
    s.sensor_code.toLowerCase().includes(q) ||
    (s.name || '').toLowerCase().includes(q) ||
    (s.metrics || []).some(m => m.toLowerCase().includes(q))
  );

  return (
    <div
      className="fixed inset-0 z-[80] bg-slate-950/45 backdrop-blur-xs flex items-start justify-center pt-16 sm:pt-24 px-4 animate-fadeIn"
      onClick={handleClose}
    >
      <div
        className="bg-white w-full max-w-xl rounded-2xl border border-border shadow-2xl overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border bg-surface-alt">
          <Search size={16} className="text-uc-blue shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') handleClose();
              if (e.key === 'Enter' && filteredNav.length > 0) {
                filteredNav[0].run();
                handleClose();
              }
            }}
            placeholder="Ir a vista, sensor o variable (ej. DHT11, Lakehouse, CO2, Reglas)..."
            className="flex-1 bg-transparent text-xs sm:text-sm text-text placeholder:text-text-muted focus:outline-none"
          />
          <button onClick={handleClose} className="p-1 text-text-muted hover:text-text rounded">
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto p-2 space-y-3 scrollbar-thin">
          {filteredNav.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Módulos y Vistas
              </div>
              <div className="space-y-0.5">
                {filteredNav.map(item => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { item.run(); handleClose(); }}
                      className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl hover:bg-surface-alt text-left transition-colors cursor-pointer group"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <Icon size={15} className="text-text-muted group-hover:text-uc-blue shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-text truncate">{item.label}</div>
                          <div className="text-[11px] text-text-muted truncate">{item.hint}</div>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-text-muted group-hover:text-uc-blue shrink-0">↵</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {sensorActions.length > 0 && (
            <div>
              <div className="px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-text-muted">
                Sensores IoT · Abrir Analítica Predictiva ML
              </div>
              <div className="space-y-1">
                {sensorActions.map(s => {
                  const continuous = (s.metrics_detail || []).filter(d => !d.is_boolean);
                  const primaryKey = continuous[0]?.key || s.metrics?.[0] || 'value';
                  return (
                    <div
                      key={s.sensor_code}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl hover:bg-surface-alt border border-transparent hover:border-border transition"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-mono font-bold text-uc-blue">{s.sensor_code}</div>
                        <div className="text-[11px] text-text-muted truncate">{s.name}</div>
                      </div>
                      <div className="flex flex-wrap gap-1 justify-end">
                        {(continuous.length > 0 ? continuous.slice(0, 4) : [{ key: primaryKey }]).map(m => (
                          <button
                            key={m.key}
                            type="button"
                            onClick={() => {
                              if (onAnalyzeSensor) onAnalyzeSensor(s.sensor_code, m.key);
                              handleClose();
                            }}
                            className="px-2 py-0.5 rounded-md bg-white border border-border hover:border-uc-blue text-[10px] font-mono text-text hover:text-uc-blue cursor-pointer transition"
                          >
                            {m.key}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {filteredNav.length === 0 && sensorActions.length === 0 && (
            <div className="py-8 text-center text-xs text-text-muted">
              No se encontraron coincidencias para "{query}".
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-border bg-surface-alt flex items-center justify-between text-[10px] text-text-muted font-mono">
          <span>Esc para cerrar · Enter para abrir primera coincidencia</span>
          <span>Ctrl+K / ⌘K</span>
        </div>
      </div>
    </div>
  );
}
