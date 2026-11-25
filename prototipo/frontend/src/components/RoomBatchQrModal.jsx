import React, { useState, useEffect } from 'react';
import QRCode from 'qrcode';
import { 
  fetchIfcModels, 
  fetchIfcSpaces, 
  fetchIfcElements, 
  fetchAssets, 
  importSpaceAssets,
  fetchNetworkInfo 
} from '../services/api';

/**
 * Modal para Generar e Imprimir Pliego Masivo de Etiquetas QR por Aula y Modelo IFC (BLIR)
 * Características avanzadas:
 * 1. Filtrado por Modelo IFC específico (Arquitectura/Mobiliario, Instalaciones MEP, etc.) o todos.
 * 2. Extracción de objetos reales del aula desde el modelo IFC.
 * 3. Selección interactiva: marcar o desmarcar individualmente o en lote qué objetos imprimir.
 * 4. Diferenciación visual clara de categorías (Mobiliario, Climatización, Iluminación, Artefactos, etc.).
 * 5. Registro automático en base de datos BLIR de los objetos seleccionados.
 * 6. Pliego listo para imprimir en papel autoadhesivo que respeta únicamente los seleccionados.
 */
export default function RoomBatchQrModal({ initialRoom, onClose }) {
  const [models, setModels] = useState([]);
  const [selectedModel, setSelectedModel] = useState('ALL');
  const [spaces, setSpaces] = useState([]);
  const [selectedRoom, setSelectedRoom] = useState(initialRoom || '');
  const [elements, setElements] = useState([]);
  const [selectedGuids, setSelectedGuids] = useState(new Set());
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [qrMap, setQrMap] = useState({});
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [feedback, setFeedback] = useState('');

  // Host para que los códigos QR apunten a la IP Wi-Fi de la red local
  const [hostUrl, setHostUrl] = useState(window.location.origin);

  // 1. Cargar lista de modelos IFC, espacios e IP de red al inicio
  useEffect(() => {
    fetchNetworkInfo().then(info => {
      if (info?.phone_url) setHostUrl(info.phone_url);
    });
    Promise.all([
      fetchIfcModels().catch(() => []),
      fetchIfcSpaces().catch(() => ({ spaces: [] }))
    ]).then(([modelsData, spacesData]) => {
      setModels(modelsData || []);
      const spList = spacesData?.spaces || [];
      setSpaces(spList);
      if (!selectedRoom && spList.length > 0) {
        // Preferir aulas típicas si existen en la lista
        const preferred = spList.find(s => s.label.includes('A102') || s.label.includes('A103') || s.label.includes('Living') || s.label.includes('Kitchen'));
        setSelectedRoom(preferred ? (preferred.label || preferred.name) : (spList[0].label || spList[0].name));
      }
    });
  }, []);

  // 2. Cargar objetos del IFC y de la base de datos para el aula y modelo seleccionados
  const loadRoomElements = async (modelId, roomName) => {
    if (!roomName) return;
    setLoading(true);
    try {
      // 1. Obtener objetos del IFC correspondientes a este espacio
      const [ifcItems, dbAssets] = await Promise.all([
        fetchIfcElements(modelId, roomName).catch(() => []),
        fetchAssets().catch(() => [])
      ]);

      const dbMap = new Map();
      dbAssets.forEach(a => {
        if (a.current_space === roomName || a.origin_space === roomName) {
          dbMap.set(a.element_guid, a);
        }
      });

      // Combinar elementos del IFC con su estado en BD
      const combined = [];
      const seenGuids = new Set();

      ifcItems.forEach(item => {
        seenGuids.add(item.element_guid);
        const existingDb = dbMap.get(item.element_guid);
        combined.push({
          ...item,
          is_registered: !!existingDb,
          status: existingDb ? existingDb.status : 'DISPONIBLE'
        });
      });

      // Añadir cualquier activo de BD que esté en el aula pero no esté en el resultado del IFC
      dbAssets.forEach(a => {
        if ((a.current_space === roomName || a.origin_space === roomName) && !seenGuids.has(a.element_guid)) {
          seenGuids.add(a.element_guid);
          combined.push({
            element_guid: a.element_guid,
            express_id: a.express_id || 0,
            name: a.name,
            raw_name: a.name,
            category: a.category || 'IFCFURNISHINGELEMENT',
            category_label: a.category?.includes('Furnishing') ? 'Mobiliario' : 'Equipamiento General',
            category_icon: a.category?.includes('Furnishing') ? 'chair' : 'inventory_2',
            category_color: 'text-blue-700 bg-blue-50 border-blue-200',
            space: a.current_space || roomName,
            model_name: 'Registrado en BD',
            is_registered: true,
            status: a.status
          });
        }
      });

      setElements(combined);
      // Por defecto, seleccionar todos los objetos para impresión
      const allGuids = new Set(combined.map(e => e.element_guid));
      setSelectedGuids(allGuids);

      // Generar códigos QR para todos los elementos encontrados
      const qrs = {};
      for (const item of combined) {
        const guid = item.element_guid;
        const targetUrl = `${hostUrl}/?asset=${encodeURIComponent(guid)}`;
        try {
          const qrData = await QRCode.toDataURL(targetUrl, {
            width: 280,
            margin: 2,
            color: { dark: '#001781', light: '#FFFFFF' },
            errorCorrectionLevel: 'M'
          });
          qrs[guid] = qrData;
        } catch (e) {}
      }
      setQrMap(qrs);
    } catch (e) {
      console.warn('Error cargando elementos del aula:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedRoom) {
      loadRoomElements(selectedModel, selectedRoom);
    }
  }, [selectedModel, selectedRoom, hostUrl]);

  // Selección individual
  const toggleGuid = (guid) => {
    setSelectedGuids(prev => {
      const next = new Set(prev);
      if (next.has(guid)) {
        next.delete(guid);
      } else {
        next.add(guid);
      }
      return next;
    });
  };

  // Seleccionar / Deseleccionar todos
  const toggleSelectAll = () => {
    if (selectedGuids.size === filteredElements.length) {
      setSelectedGuids(new Set());
    } else {
      setSelectedGuids(new Set(filteredElements.map(e => e.element_guid)));
    }
  };

  // Registrar en lote en la base de datos BLIR
  const handleRegisterSelected = async () => {
    const toRegister = elements.filter(e => selectedGuids.has(e.element_guid) && !e.is_registered);
    if (toRegister.length === 0) {
      setFeedback('Todos los objetos seleccionados ya están registrados en el inventario.');
      setTimeout(() => setFeedback(''), 3000);
      return;
    }

    setImporting(true);
    try {
      const res = await importSpaceAssets(toRegister);
      setFeedback(`¡Se registraron ${res.count || toRegister.length} objetos en el inventario BLIR de ${selectedRoom}!`);
      setTimeout(() => setFeedback(''), 4000);
      // Actualizar estado local
      setElements(prev => prev.map(e => selectedGuids.has(e.element_guid) ? { ...e, is_registered: true } : e));
    } catch (e) {
      alert('Error al registrar activos: ' + e.message);
    } finally {
      setImporting(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  // Filtrado por categoría
  const availableCategories = Array.from(new Set(elements.map(e => e.category_label).filter(Boolean)));

  const filteredElements = elements.filter(e => {
    if (categoryFilter === 'ALL') return true;
    return e.category_label === categoryFilter;
  });

  const selectedCount = filteredElements.filter(e => selectedGuids.has(e.element_guid)).length;
  const unregisteredCount = filteredElements.filter(e => selectedGuids.has(e.element_guid) && !e.is_registered).length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-xs p-0 sm:p-4 animate-fadeIn">
      <div className="bg-surface border-0 sm:border border-border rounded-none sm:rounded-2xl shadow-2xl max-w-5xl w-full h-full sm:h-auto max-h-screen sm:max-h-[94vh] flex flex-col overflow-hidden">
        
        {/* HEADER DEL MODAL */}
        <div className="px-3 sm:px-5 py-3 sm:py-4 bg-uc-blue text-white flex items-center justify-between shrink-0 shadow-xs">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px] sm:text-[24px]">grid_view</span>
            </div>
            <div className="min-w-0">
              <h2 className="text-xs sm:text-sm font-bold leading-tight truncate">
                Pliego de Códigos QR por Aula y Modelo IFC
              </h2>
              <p className="text-[10px] sm:text-[11px] text-white/80 truncate">
                Selección e impresión física de etiquetas para mobiliario del edificio
              </p>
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

        {/* BARRA DE FILTROS Y CONTROLES */}
        <div className="p-3 sm:p-4 bg-surface-alt border-b border-border space-y-2.5 sm:space-y-3 shrink-0">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2 sm:gap-3">
            
            {/* 1. Selector de Modelo IFC */}
            <div>
              <label className="text-[11px] font-semibold text-text block mb-1 flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-uc-blue">view_in_ar</span>
                <span>Modelo IFC:</span>
              </label>
              <select
                value={selectedModel}
                onChange={e => setSelectedModel(e.target.value)}
                className="w-full bg-white border border-border rounded-lg px-2.5 py-1.5 text-xs text-text font-medium outline-none focus:border-uc-blue shadow-2xs"
              >
                <option value="ALL">Todos los Modelos IFC federados</option>
                {models.map(m => (
                  <option key={m.id || m.filename} value={m.filename || m.id}>
                    {m.label || m.filename}
                  </option>
                ))}
              </select>
            </div>

            {/* 2. Selector de Aula / Espacio */}
            <div>
              <label className="text-[11px] font-semibold text-text block mb-1 flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-uc-blue">meeting_room</span>
                <span>Aula / Espacio:</span>
              </label>
              <select
                value={selectedRoom}
                onChange={e => setSelectedRoom(e.target.value)}
                className="w-full bg-white border border-border rounded-lg px-2.5 py-1.5 text-xs text-text font-medium outline-none focus:border-uc-blue shadow-2xs"
              >
                {spaces.map(s => (
                  <option key={s.guid || s.code || s.label} value={s.label || s.name}>
                    {s.label || s.name} ({s.storey || 'Campus'})
                  </option>
                ))}
              </select>
            </div>

            {/* 3. Filtro de Categoría de Activo */}
            <div>
              <label className="text-[11px] font-semibold text-text block mb-1 flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-uc-blue">category</span>
                <span>Tipo de Objeto:</span>
              </label>
              <select
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
                className="w-full bg-white border border-border rounded-lg px-2.5 py-1.5 text-xs text-text font-medium outline-none focus:border-uc-blue shadow-2xs"
              >
                <option value="ALL">Todas las Categorías ({elements.length})</option>
                {availableCategories.map(cat => {
                  const count = elements.filter(e => e.category_label === cat).length;
                  return (
                    <option key={cat} value={cat}>
                      {cat} ({count})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* BARRA DE ACCIÓN Y SELECCIÓN */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-3 pt-2 border-t border-border/60">
            {/* Controles de Selección */}
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              <label className="flex items-center gap-1.5 cursor-pointer select-none text-xs font-semibold text-text">
                <input
                  type="checkbox"
                  checked={filteredElements.length > 0 && selectedCount === filteredElements.length}
                  onChange={toggleSelectAll}
                  className="w-4 h-4 rounded text-uc-blue focus:ring-uc-blue cursor-pointer"
                />
                <span>Seleccionar Todos</span>
              </label>

              <span className="text-[11px] sm:text-xs text-text-muted">
                (<strong>{selectedCount}</strong> de {filteredElements.length} seleccionados)
              </span>
            </div>

            {/* Botones de Acción */}
            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap w-full sm:w-auto">
              {unregisteredCount > 0 && (
                <button
                  type="button"
                  onClick={handleRegisterSelected}
                  disabled={importing || selectedCount === 0}
                  className="flex-1 sm:flex-initial px-3 py-1.5 rounded-lg border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                  title="Guardar estos objetos oficialmente en el inventario BLIR del gemelo digital"
                >
                  <span className="material-symbols-outlined text-[15px]">save</span>
                  <span>{importing ? 'Guardando...' : `Registrar (${unregisteredCount})`}</span>
                </button>
              )}

              <button
                type="button"
                onClick={handlePrint}
                disabled={selectedCount === 0}
                className="flex-1 sm:flex-initial px-3.5 sm:px-4 py-1.5 rounded-lg bg-uc-blue hover:bg-blue-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-2xs transition-colors disabled:opacity-40"
                title="Imprimir únicamente los stickers seleccionados en una hoja autoadhesiva"
              >
                <span className="material-symbols-outlined text-[16px]">print</span>
                <span>Imprimir ({selectedCount})</span>
              </button>
            </div>
          </div>
        </div>

        {/* FEEDBACK BANNER */}
        {feedback && (
          <div className="bg-emerald-50 px-3 sm:px-4 py-2 border-b border-emerald-200 text-xs text-emerald-800 font-semibold flex items-center gap-2 shrink-0 animate-fadeIn">
            <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
            <span>{feedback}</span>
          </div>
        )}

        {/* CUERPO DEL PLIEGO / CUADRÍCULA DE STICKERS */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-5 scrollbar-thin bg-surface">
          {loading ? (
            <div className="p-10 sm:p-16 text-center text-text-muted">
              <div className="w-7 h-7 border-2 border-uc-blue border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <span className="text-xs font-medium">Analizando modelo IFC y generando códigos QR para {selectedRoom}...</span>
            </div>
          ) : filteredElements.length === 0 ? (
            <div className="p-10 sm:p-16 text-center border-2 border-dashed border-border rounded-2xl bg-surface-alt space-y-2">
              <span className="material-symbols-outlined text-[36px] sm:text-[40px] text-text-muted">inventory_2</span>
              <h3 className="font-bold text-sm text-text">No se encontraron objetos en {selectedRoom}</h3>
              <p className="text-xs text-text-muted max-w-md mx-auto">
                No hay elementos catalogados para esta combinación de aula y modelo IFC. Prueba cambiando de aula o seleccionando "Todos los Modelos IFC".
              </p>
            </div>
          ) : (
            <div
              id="printable-room-batch-sheet"
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3.5"
            >
              {filteredElements.map((item) => {
                const isSelected = selectedGuids.has(item.element_guid);
                const qrImage = qrMap[item.element_guid];

                return (
                  <div
                    key={item.element_guid}
                    onClick={() => toggleGuid(item.element_guid)}
                    className={`room-sticker-card p-3 rounded-xl border-2 transition-all relative cursor-pointer select-none ${
                      isSelected
                        ? 'is-selected bg-white border-uc-blue shadow-2xs'
                        : 'is-unselected bg-slate-50/70 border-dashed border-slate-300 opacity-50 hover:opacity-75'
                    }`}
                  >
                    {/* Checkbox de selección individual */}
                    <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-border/70">
                      <label 
                        className="flex items-center gap-1.5 cursor-pointer"
                        onClick={e => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleGuid(item.element_guid)}
                          className="w-4 h-4 rounded text-uc-blue focus:ring-uc-blue cursor-pointer"
                        />
                        <span className={`text-[10px] font-bold ${isSelected ? 'text-uc-blue' : 'text-text-muted'}`}>
                          {isSelected ? 'Seleccionado para Imprimir' : 'Omitido'}
                        </span>
                      </label>

                      {/* Badge de Categoría diferenciada */}
                      <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[8px] font-bold border ${item.category_color || 'bg-slate-100 text-slate-700'}`}>
                        <span className="material-symbols-outlined text-[11px]">{item.category_icon || 'inventory_2'}</span>
                        <span>{item.category_label || item.category}</span>
                      </span>
                    </div>

                    <div className="flex gap-3 items-center">
                      {/* Código QR */}
                      <div className="shrink-0 flex flex-col items-center">
                        {qrImage ? (
                          <img
                            src={qrImage}
                            alt="QR"
                            className="w-20 h-20 rounded border border-border p-0.5 bg-white shadow-2xs"
                          />
                        ) : (
                          <div className="w-20 h-20 rounded bg-surface-alt flex items-center justify-center text-[9px] text-text-muted">
                            Generando...
                          </div>
                        )}
                        <span className="text-[7px] font-mono text-text-muted mt-0.5 uppercase tracking-wider">
                          Escanear
                        </span>
                      </div>

                      {/* Contenido descriptivo del Sticker */}
                      <div className="flex-1 min-w-0 flex flex-col justify-between py-0.5 space-y-1">
                        <div>
                          <div className="flex items-center justify-between border-b border-border/60 pb-0.5 mb-1">
                            <span className="text-[8px] font-bold text-uc-blue leading-none tracking-tight">
                              UNIVERSIDAD DE CUENCA
                            </span>
                            <span className="text-[7px] font-mono text-text-muted">
                              BLIR
                            </span>
                          </div>
                          
                          <h4 className="font-bold text-xs text-text leading-tight truncate" title={item.name}>
                            {item.name}
                          </h4>
                          
                          <p className="text-[9px] text-text-muted truncate mt-0.5">
                            Aula: <strong className="text-text">{selectedRoom}</strong>
                          </p>
                        </div>

                        <div className="border-t border-border/60 pt-1 flex items-center justify-between text-[7px] font-mono text-text-muted">
                          <span title={item.element_guid}>ID: <strong className="text-text">{item.element_guid.substring(0, 10)}...</strong></span>
                          <span className={item.is_registered ? 'text-emerald-700 font-semibold' : 'text-blue-700 font-semibold'}>
                            {item.is_registered ? 'Registrado' : 'IFC Directo'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* FOOTER DEL MODAL */}
        <div className="p-3.5 bg-surface-alt border-t border-border flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-text-muted flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[15px] text-emerald-600">wifi</span>
            <span>URL escaneable para celular:</span>
            <strong className="text-text font-mono">{hostUrl}</strong>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-1.5 rounded-lg border border-border bg-white hover:bg-surface text-text-secondary hover:text-text text-xs font-semibold"
            >
              Cerrar
            </button>
            <button
              type="button"
              onClick={handlePrint}
              disabled={selectedCount === 0}
              className="px-4 py-1.5 rounded-lg bg-uc-blue hover:bg-blue-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-2xs disabled:opacity-40"
            >
              <span className="material-symbols-outlined text-[16px]">print</span>
              <span>Imprimir {selectedCount} Stickers Seleccionados</span>
            </button>
          </div>
        </div>
      </div>

      {/* ESTILOS DE IMPRESIÓN FÍSICA PARA PAPEL AUTOADHESIVO */}
      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #printable-room-batch-sheet, #printable-room-batch-sheet * {
            visibility: visible !important;
          }
          /* Ocultar del papel físico las tarjetas que el usuario desmarcó */
          .room-sticker-card.is-unselected {
            display: none !important;
          }
          #printable-room-batch-sheet {
            position: fixed !important;
            left: 5mm !important;
            top: 5mm !important;
            right: 5mm !important;
            display: grid !important;
            grid-template-columns: repeat(3, 1fr) !important;
            gap: 4mm !important;
            background: white !important;
          }
          .room-sticker-card.is-selected {
            border: 2px solid #001781 !important;
            box-shadow: none !important;
            page-break-inside: avoid !important;
            background: white !important;
          }
        }
      `}</style>
    </div>
  );
}
