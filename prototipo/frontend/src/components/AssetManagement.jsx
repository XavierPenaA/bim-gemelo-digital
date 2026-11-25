import React, { useState, useEffect } from 'react';
import { fetchAssets, returnAsset, reassignAsset, deleteAsset } from '../services/api';
import QrCodeModal from './QrCodeModal';
import RoomBatchQrModal from './RoomBatchQrModal';

const STATUS_BADGES = {
  DISPONIBLE: { label: 'Disponible', shortLabel: 'Disponible', color: 'bg-emerald-50 text-emerald-800 border-emerald-300', icon: 'check_circle' },
  PRESTADO: { label: 'En Préstamo Temporal', shortLabel: 'En préstamo', color: 'bg-amber-50 text-amber-900 border-amber-300 animate-pulse', icon: 'swap_horiz' },
  MOVIDO: { label: 'Movido', shortLabel: 'Movido', color: 'bg-purple-50 text-purple-800 border-purple-300', icon: 'open_with' },
  REASIGNADO: { label: 'Nueva Asignación', shortLabel: 'Nueva aula', color: 'bg-blue-50 text-blue-800 border-blue-300', icon: 'home_pin' },
  EN_MANTENIMIENTO: { label: 'En Mantenimiento', shortLabel: 'En taller', color: 'bg-rose-50 text-rose-800 border-rose-300', icon: 'build' },
  DE_BAJA: { label: 'Fuera de Servicio', shortLabel: 'De baja', color: 'bg-slate-100 text-slate-800 border-slate-300', icon: 'block' }
};

export default function AssetManagement({ onFocusIn3D }) {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [spaceFilter, setSpaceFilter] = useState('ALL');
  const [feedback, setFeedback] = useState('');
  const [selectedQrAsset, setSelectedQrAsset] = useState(null);
  const [showRoomBatchModal, setShowRoomBatchModal] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await fetchAssets();
      setAssets(data);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleReturn = async (id, name) => {
    try {
      await returnAsset(id);
      setFeedback(`¡"${name}" ha sido devuelto a su sala de origen!`);
      setTimeout(() => setFeedback(''), 4000);
      loadData();
    } catch (e) {
      alert("Error al devolver activo: " + e.message);
    }
  };

  const handleReassign = async (id, name, currentSpace) => {
    try {
      await reassignAsset(id, currentSpace);
      setFeedback(`¡"${name}" ha sido reasignado definitivamente a ${currentSpace}!`);
      setTimeout(() => setFeedback(''), 4000);
      loadData();
    } catch (e) {
      alert("Error al reasignar: " + e.message);
    }
  };

  const handleDelete = async (id, name) => {
    if (!confirm(`¿Eliminar el registro del activo "${name}"?`)) return;
    try {
      await deleteAsset(id);
      loadData();
    } catch (e) {
      alert("Error al eliminar: " + e.message);
    }
  };

  // KPIs
  const totalAssets = assets.length;
  const borrowedAssets = assets.filter(a => a.status === 'PRESTADO').length;
  const reassignedAssets = assets.filter(a => a.status === 'REASIGNADO' || a.status === 'MOVIDO').length;
  const availableAssets = assets.filter(a => a.status === 'DISPONIBLE').length;

  // Filtrado
  const filteredAssets = assets.filter(a => {
    const matchSearch = (a.name || '').toLowerCase().includes(search.toLowerCase()) ||
                        (a.element_guid || '').toLowerCase().includes(search.toLowerCase()) ||
                        (a.assigned_to || '').toLowerCase().includes(search.toLowerCase()) ||
                        (a.current_space || '').toLowerCase().includes(search.toLowerCase());
    const matchStatus = statusFilter === 'ALL' || a.status === statusFilter;
    const matchSpace = spaceFilter === 'ALL' || a.current_space === spaceFilter || a.origin_space === spaceFilter;
    return matchSearch && matchStatus && matchSpace;
  });

  const uniqueSpaces = Array.from(new Set(assets.flatMap(a => [a.origin_space, a.current_space]).filter(Boolean)));

  return (
    <div className="flex-1 min-h-0 h-full flex flex-col p-2.5 sm:p-5 bg-surface-alt overflow-hidden">
      {/* Header y Acciones */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2.5 mb-2.5 sm:mb-3 shrink-0">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-uc-blue flex items-center gap-1.5 sm:gap-2">
            <span className="material-symbols-outlined text-[20px] sm:text-[22px]">inventory_2</span>
            Gestión de Activos, Préstamos y Movimientos
          </h2>
          <p className="text-[10px] sm:text-[11px] text-text-secondary mt-0.5">
            Monitorea el estado de mobiliario y equipos en el gemelo digital, traza préstamos entre salas y confirma reasignaciones espaciales.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
          <button
            onClick={() => setShowRoomBatchModal(true)}
            className="flex-1 sm:flex-initial bg-uc-blue hover:bg-uc-blue/90 text-white border border-transparent px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-all active:scale-95"
            title="Generar pliego completo de stickers QR para todas las mesas de un aula"
          >
            <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
            <span>Pliego QR por Aula</span>
          </button>
          <button
            onClick={loadData}
            className="bg-white hover:bg-surface-alt border border-border px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 shadow-2xs transition-all active:scale-95"
          >
            <span className="material-symbols-outlined text-[16px] text-uc-blue">refresh</span>
            <span className="hidden xs:inline">Actualizar</span>
          </button>
        </div>
      </div>

      {/* FEEDBACK BANNER */}
      {feedback && (
        <div className="mb-2.5 bg-emerald-50 border border-emerald-200 px-3 py-1.5 rounded-xl text-xs text-emerald-800 flex items-center gap-2 shadow-2xs animate-fadeIn shrink-0">
          <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
          <span className="font-semibold">{feedback}</span>
        </div>
      )}

      {/* KPIs Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-3 mb-2.5 sm:mb-3 shrink-0">
        <div className="bg-white border border-border rounded-xl p-2.5 sm:p-3 shadow-2xs">
          <span className="text-[9px] sm:text-[10px] font-semibold text-text-secondary uppercase tracking-wider block">Total Activos</span>
          <div className="text-lg sm:text-xl font-bold text-text mt-0.5">{totalAssets}</div>
          <span className="text-[9px] sm:text-[10px] text-text-muted mt-0.5 block truncate">En el Gemelo</span>
        </div>

        <div className="bg-amber-50/60 border border-amber-200 rounded-xl p-3 shadow-2xs">
          <span className="text-[10px] font-semibold text-amber-800 uppercase tracking-wider flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-ping" />
            En Préstamo
          </span>
          <div className="text-xl font-bold text-amber-900 mt-0.5">{borrowedAssets}</div>
          <span className="text-[10px] text-amber-700 mt-0.5 block">Trasladados temporalmente</span>
        </div>

        <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3 shadow-2xs">
          <span className="text-[10px] font-semibold text-blue-800 uppercase tracking-wider block">Reasignados / Movidos</span>
          <div className="text-xl font-bold text-blue-900 mt-0.5">{reassignedAssets}</div>
          <span className="text-[10px] text-blue-700 mt-0.5 block">Nueva sala definitiva</span>
        </div>

        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-3 shadow-2xs">
          <span className="text-[10px] font-semibold text-emerald-800 uppercase tracking-wider block">Disponibles</span>
          <div className="text-xl font-bold text-emerald-900 mt-0.5">{availableAssets}</div>
          <span className="text-[10px] text-emerald-700 mt-0.5 block">En ubicación de origen</span>
        </div>
      </div>

      {/* Barra de Filtros y Búsqueda */}
      <div className="bg-white border border-border rounded-xl p-3 mb-3 shadow-2xs flex flex-col md:flex-row gap-2.5 items-center justify-between shrink-0">
        <div className="flex-1 w-full md:w-auto relative">
          <span className="material-symbols-outlined absolute left-3 top-2 text-[17px] text-text-muted">search</span>
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="Buscar por nombre, GUID, responsable o sala..."
            className="w-full pl-9 pr-3 py-1.5 bg-surface-alt border border-border rounded-lg text-xs text-text outline-none focus:border-uc-blue"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {/* Filtro Estado */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-surface-alt border border-border rounded-lg px-2.5 py-1.5 text-xs text-text outline-none focus:border-uc-blue"
          >
            <option value="ALL">Todos los Estados</option>
            <option value="PRESTADO">En Préstamo</option>
            <option value="REASIGNADO">Reasignados</option>
            <option value="MOVIDO">Movidos</option>
            <option value="DISPONIBLE">Disponibles</option>
            <option value="EN_MANTENIMIENTO">En Mantenimiento</option>
          </select>

          {/* Filtro Espacio */}
          <select
            value={spaceFilter}
            onChange={e => setSpaceFilter(e.target.value)}
            className="bg-surface-alt border border-border rounded-lg px-2.5 py-1.5 text-xs text-text outline-none focus:border-uc-blue"
          >
            <option value="ALL">Todas las Salas</option>
            {uniqueSpaces.map(sp => (
              <option key={sp} value={sp}>{sp}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Tabla de Activos: Ocupa todo el alto restante de la pantalla */}
      <div className="bg-white border border-border rounded-xl shadow-2xs overflow-hidden flex-1 flex flex-col min-h-0">
        <div className="overflow-x-auto overflow-y-auto flex-1 min-h-0 scrollbar-thin">
          <table className="w-full text-left text-xs">
            <thead className="bg-uc-blue text-white sticky top-0 z-10 shadow-xs">
              <tr>
                <th className="px-4 py-3 font-semibold">Activo / Mobiliario</th>
                <th className="px-4 py-3 font-semibold">Estado</th>
                <th className="px-4 py-3 font-semibold">Ubicación (Origen a Actual)</th>
                <th className="px-4 py-3 font-semibold">Responsable / Prestatario</th>
                <th className="px-4 py-3 font-semibold">Coordenadas 3D</th>
                <th className="px-4 py-3 font-semibold text-right">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-text-muted">
                    <div className="w-6 h-6 border-2 border-uc-blue border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                    Cargando activos del gemelo digital...
                  </td>
                </tr>
              ) : filteredAssets.length === 0 ? (
                <tr>
                  <td colSpan={6} className="text-center py-12 text-text-muted">
                    <span className="material-symbols-outlined text-[36px] opacity-40 block mb-2">inventory_2</span>
                    No se encontraron activos con los filtros seleccionados.
                    <p className="text-[11px] mt-1">Selecciona cualquier objeto en el Monitor 3D para registrarlo como activo.</p>
                  </td>
                </tr>
              ) : (
                filteredAssets.map(asset => {
                  const cfg = STATUS_BADGES[asset.status] || STATUS_BADGES.DISPONIBLE;
                  const isMoved = asset.origin_space !== asset.current_space;

                  return (
                    <tr key={asset.id} className="hover:bg-surface-alt/80 transition-colors">
                      {/* Nombre y GUID */}
                      <td className="px-4 py-3.5">
                        <div className="font-bold text-text flex items-center gap-1.5">
                          <span className="material-symbols-outlined text-[16px] text-uc-blue">chair</span>
                          <span>{asset.name}</span>
                        </div>
                        <span className="text-[10px] font-mono text-text-muted select-all block mt-0.5">
                          {asset.element_guid}
                        </span>
                      </td>

                      {/* Estado */}
                      <td className="px-4 py-3.5">
                        <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-bold border ${cfg.color}`}>
                          <span className="material-symbols-outlined text-[13px]">{cfg.icon}</span>
                          {cfg.label}
                        </span>
                      </td>

                      {/* Origen vs Actual */}
                      <td className="px-4 py-3.5">
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-text">{asset.origin_space}</span>
                          {isMoved && (
                            <>
                              <span className="material-symbols-outlined text-[14px] text-amber-600">arrow_forward</span>
                              <span className="font-bold text-amber-800 bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">
                                {asset.current_space}
                              </span>
                            </>
                          )}
                        </div>
                        {asset.notes && (
                          <span className="text-[10px] text-text-muted italic block mt-0.5 line-clamp-1" title={asset.notes}>
                            {asset.notes}
                          </span>
                        )}
                      </td>

                      {/* Responsable */}
                      <td className="px-4 py-3.5 text-text-secondary">
                        {asset.assigned_to ? (
                          <div className="flex items-center gap-1 font-medium text-text">
                            <span className="material-symbols-outlined text-[14px] text-uc-blue">person</span>
                            <span>{asset.assigned_to}</span>
                          </div>
                        ) : (
                          <span className="text-text-muted italic">Sin asignar</span>
                        )}
                      </td>

                      {/* Coordenadas */}
                      <td className="px-4 py-3.5 font-mono text-[11px] text-text-secondary">
                        {asset.position_x != null ? (
                          <span>X: {asset.position_x.toFixed(1)}, Y: {asset.position_y.toFixed(1)}, Z: {asset.position_z.toFixed(1)}</span>
                        ) : (
                          <span className="text-text-muted italic">No registradas</span>
                        )}
                      </td>

                      {/* Acciones */}
                      <td className="px-4 py-3.5 text-right space-x-1 whitespace-nowrap">
                        {/* Etiqueta QR */}
                        <button
                          onClick={() => setSelectedQrAsset({
                            guid: asset.element_guid,
                            name: asset.name,
                            origin_space: asset.origin_space,
                            current_space: asset.current_space,
                            status: asset.status,
                            type: asset.category
                          })}
                          className="bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 px-2 py-1 rounded-lg font-bold text-[11px] transition-colors inline-flex items-center gap-1"
                          title="Generar e imprimir etiqueta de código QR para este activo"
                        >
                          <span className="material-symbols-outlined text-[13px]">qr_code</span>
                          QR
                        </button>

                        {/* Ver en 3D */}
                        <button
                          onClick={() => onFocusIn3D && onFocusIn3D(asset)}
                          className="bg-uc-blue/10 hover:bg-uc-blue text-uc-blue hover:text-white px-2.5 py-1 rounded-lg font-medium text-[11px] transition-colors"
                          title="Localizar y enfocar en el visor 3D"
                        >
                          Ver en 3D
                        </button>

                        {/* Devolver a origen si está prestado */}
                        {asset.status === 'PRESTADO' && (
                          <button
                            onClick={() => handleReturn(asset.id, asset.name)}
                            className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 px-2.5 py-1 rounded-lg font-medium text-[11px] transition-colors"
                            title="Devolver a su sala de origen"
                          >
                            Devolver
                          </button>
                        )}

                        {/* Reasignar permanente si está prestado o movido */}
                        {(asset.status === 'PRESTADO' || asset.status === 'MOVIDO') && (
                          <button
                            onClick={() => handleReassign(asset.id, asset.name, asset.current_space)}
                            className="bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-300 px-2.5 py-1 rounded-lg font-medium text-[11px] transition-colors"
                            title="Hacer que la sala actual sea su nuevo hogar definitivo"
                          >
                            Reasignar
                          </button>
                        )}

                        {/* Eliminar */}
                        <button
                          onClick={() => handleDelete(asset.id, asset.name)}
                          className="text-text-muted hover:text-danger p-1 rounded transition-colors"
                          title="Eliminar registro"
                        >
                          <span className="material-symbols-outlined text-[16px]">delete</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal de Código QR y Ficha Imprimible Individual */}
      {selectedQrAsset && (
        <QrCodeModal
          asset={selectedQrAsset}
          onClose={() => setSelectedQrAsset(null)}
        />
      )}

      {/* Modal de Pliego Masivo de QR por Aula */}
      {showRoomBatchModal && (
        <RoomBatchQrModal
          initialRoom={spaceFilter !== 'ALL' ? spaceFilter : ''}
          onClose={() => {
            setShowRoomBatchModal(false);
            loadData();
          }}
        />
      )}
    </div>
  );
}
