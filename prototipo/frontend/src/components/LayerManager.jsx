import React, { useState, useEffect } from 'react';

/**
 * Gestor de capas del Gemelo Digital (Modelos .frag y Red IoT).
 */
export default function LayerManager({ layers, setLayers }) {
  const [models, setModels] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch('/api/admin/models')
      .then(r => r.json())
      .then(data => {
        if (data && data.length > 0) {
          setModels(data);
        } else {
          setModels([]);
        }
      })
      .catch(() => {
        setModels([]);
      })
      .finally(() => setLoading(false));

    fetch('/api/devices')
      .then(r => r.json())
      .then(data => setSensors(data || []))
      .catch(() => {});
  }, []);

  return (
    <div className="bg-surface border border-border rounded-xl p-3 shadow-sm flex flex-col gap-2">
      <div className="flex items-center justify-between pb-2 border-b border-border">
        <div className="flex items-center gap-1.5">
          <span className="material-symbols-outlined text-uc-blue text-[16px]">layers</span>
          <span className="text-xs font-bold text-text">Capas Gemelo Digital</span>
        </div>
        <span className="text-[10px] text-text-muted font-mono">Motor Fragments</span>
      </div>
      
      <div className="space-y-1.5 font-mono text-[11px]">
        {/* Capas Modelos 3D */}
        {models.length === 0 && (
          <div className="flex items-center justify-between p-2 rounded-md bg-surface-alt border border-border">
            <span className="text-text-muted text-[10px]">
              {loading ? 'Cargando modelos...' : 'Sin modelos 3D registrados'}
            </span>
          </div>
        )}
        {models.map(m => {
          const mId = m.id || m.name; // Use ID if available, else name
          return (
            <div key={mId} className="flex items-center justify-between p-2 rounded-md bg-surface-alt border border-border hover:border-uc-blue/50 transition-colors">
              <label className="flex items-center gap-2 cursor-pointer w-full">
                <input
                  type="checkbox"
                  checked={layers[mId] !== false}
                  onChange={(e) => setLayers((prev) => ({ ...prev, [mId]: e.target.checked }))}
                  className="w-4 h-4 rounded border-border text-uc-blue focus:ring-uc-blue cursor-pointer"
                />
                <div>
                  <span className="text-text font-semibold block font-sans text-xs">{m.name || mId}</span>
                  <span className="text-text-muted text-[10px]">Modelo BIM</span>
                </div>
              </label>
            </div>
          );
        })}

        {/* Capa Sensores IoT */}
        <div className="flex items-center justify-between p-2 rounded-md bg-surface-alt border border-border hover:border-uc-blue/50 transition-colors">
          <label className="flex items-center gap-2 cursor-pointer w-full">
            <input
              type="checkbox"
              checked={layers.iot !== false}
              onChange={(e) => setLayers((prev) => ({ ...prev, iot: e.target.checked }))}
              className="w-4 h-4 rounded border-border text-uc-red focus:ring-uc-red cursor-pointer"
            />
            <div>
              <span className="text-text font-semibold block font-sans text-xs">Red Sensores IoT 3D</span>
              <span className="text-text-muted text-[10px]">{sensors.length} Nodos Vinculados</span>
            </div>
          </label>
        </div>

        {/* Capa Activos y Préstamos 3D */}
        <div className="flex items-center justify-between p-2 rounded-md bg-surface-alt border border-border hover:border-amber-500/50 transition-colors">
          <label className="flex items-center gap-2 cursor-pointer w-full">
            <input
              type="checkbox"
              checked={layers.assets !== false}
              onChange={(e) => setLayers((prev) => ({ ...prev, assets: e.target.checked }))}
              className="w-4 h-4 rounded border-border text-amber-600 focus:ring-amber-600 cursor-pointer"
            />
            <div>
              <span className="text-text font-semibold block font-sans text-xs">Activos & Préstamos 3D</span>
              <span className="text-text-muted text-[10px]">Mobiliario y Trayectorias</span>
            </div>
          </label>
        </div>
      </div>
    </div>
  );
}
