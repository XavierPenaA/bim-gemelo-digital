import React, { useState, useEffect, useMemo } from 'react';
import { 
  fetchBindings, 
  fetchSensors, 
  fetchIfcSpaces, 
  fetchModels, 
  fetchIfcElements,
  fetchAssets,
  importSpaceAssets,
  saveAsset,
  updateAsset,
  createBinding, 
  deleteBinding 
} from '../services/api';
import RoomBatchQrModal from './RoomBatchQrModal';
import QrCodeModal from './QrCodeModal';

export default function SemanticInventory({ modelId, selectedSpatialNode, onClearSelection, onFocusIn3D }) {
  // Vista principal: 'spaces' (Inventario del Aula/Espacio) o 'iot' (Matriz de Sensores IoT)
  const [activeTab, setActiveTab] = useState('spaces'); 

  // Datos globales
  const [spacesData, setSpacesData] = useState({ project: {}, building: {}, storeys: [], spaces: [] });
  const [models, setModels] = useState([]);
  const [sensors, setSensors] = useState([]);
  const [bindings, setBindings] = useState([]);
  const [dbAssets, setDbAssets] = useState([]);
  
  // Elementos de aula y filtros
  const [roomElements, setRoomElements] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingElements, setLoadingElements] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [viewLayout, setViewLayout] = useState('cards'); // 'cards' | 'table'

  // Modales
  const [showBatchQr, setShowBatchQr] = useState(false);
  const [qrModalAsset, setQrModalAsset] = useState(null);
  const [showAddAssetModal, setShowAddAssetModal] = useState(false);
  const [editingAsset, setEditingAsset] = useState(null);
  const [linkingSensor, setLinkingSensor] = useState(null);
  const [selectedSpaceTarget, setSelectedSpaceTarget] = useState('');
  const [customGlobalId, setCustomGlobalId] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Estado del formulario de nuevo activo manual
  const [newAssetForm, setNewAssetForm] = useState({
    name: '',
    category: 'IFCFURNISHINGELEMENT',
    status: 'DISPONIBLE',
    assigned_to: '',
    notes: ''
  });

  // Determinar aula, nivel o categoría seleccionada actualmente
  const currentRoom = useMemo(() => {
    if (!selectedSpatialNode) return null;
    return selectedSpatialNode;
  }, [selectedSpatialNode]);

  // Cargar datos base al inicio o cuando cambie de modelo activo
  useEffect(() => {
    loadBaseData();
  }, [modelId]);

  // Actualizar filtro de categoría cuando el nodo del árbol trae una categoría específica
  useEffect(() => {
    if (selectedSpatialNode?.categoryFilter) {
      setCategoryFilter(selectedSpatialNode.categoryFilter);
      setActiveTab('spaces');
    }
  }, [selectedSpatialNode]);

  // Cargar elementos dinámicos cuando cambia el aula o piso seleccionado
  useEffect(() => {
    if (currentRoom) {
      const spatialTarget = currentRoom.spaceName || currentRoom.rawName || currentRoom.name || currentRoom.label;
      loadRoomData(spatialTarget);
    } else {
      setRoomElements([]);
    }
  }, [currentRoom, modelId]);

  const loadBaseData = async () => {
    setLoading(true);
    try {
      const [spData, b, s, m, a] = await Promise.all([
        fetchIfcSpaces(modelId).catch(() => ({ project: {}, building: {}, storeys: [], spaces: [] })),
        fetchBindings().catch(() => []),
        fetchSensors().catch(() => []),
        fetchModels().catch(() => []),
        fetchAssets().catch(() => [])
      ]);
      setSpacesData(spData || { project: {}, building: {}, storeys: [], spaces: [] });
      setBindings(b || []);
      setSensors(s || []);
      setModels(m || []);
      setDbAssets(a || []);
    } catch (e) {
      console.error("Error cargando inventario base:", e);
    } finally {
      setLoading(false);
    }
  };

  const loadRoomData = async (spatialTarget) => {
    if (!spatialTarget) return;
    setLoadingElements(true);
    try {
      const isGlobal = currentRoom?.type === 'IfcProject' || currentRoom?.type === 'IfcBuilding';
      const filterTarget = isGlobal ? null : spatialTarget;
      const [elems, assets] = await Promise.all([
        fetchIfcElements(modelId, filterTarget).catch(() => []),
        fetchAssets().catch(() => [])
      ]);
      setRoomElements(elems || []);
      setDbAssets(assets || []);
    } catch (err) {
      console.error("Error cargando elementos espaciales:", err);
    } finally {
      setLoadingElements(false);
    }
  };

  // Combinación de elementos IFC del espacio con su estado oficial en base de datos BLIR
  const unifiedRoomItems = useMemo(() => {
    const roomName = (currentRoom?.spaceName || currentRoom?.name || currentRoom?.label || '').toLowerCase();
    const isGlobal = currentRoom?.type === 'IfcProject' || currentRoom?.type === 'IfcBuilding';

    const dbMap = new Map();
    dbAssets.forEach(a => {
      const cur = (a.current_space || '').toLowerCase();
      const orig = (a.origin_space || '').toLowerCase();
      if (isGlobal || cur === roomName || orig === roomName || cur.includes(roomName) || orig.includes(roomName)) {
        dbMap.set(a.element_guid, a);
      }
    });

    const seenGuids = new Set();
    const items = [];

    // 1. Elementos extraídos del IFC
    roomElements.forEach(item => {
      seenGuids.add(item.element_guid);
      const dbMatch = dbMap.get(item.element_guid);
      items.push({
        ...item,
        is_registered: !!dbMatch,
        db_id: dbMatch?.id || null,
        status: dbMatch ? dbMatch.status : 'NO REGISTRADO',
        assigned_to: dbMatch?.assigned_to || null,
        notes: dbMatch?.notes || null,
        is_manual: false
      });
    });

    // 2. Activos de BD registrados manualmente en esta aula que no estén en el IFC
    dbAssets.forEach(a => {
      if ((a.current_space === roomName || a.origin_space === roomName) && !seenGuids.has(a.element_guid)) {
        seenGuids.add(a.element_guid);
        items.push({
          element_guid: a.element_guid,
          express_id: a.express_id || 0,
          name: a.name,
          raw_name: a.name,
          category: a.category || 'IFCFURNISHINGELEMENT',
          category_label: a.category?.includes('Furnishing') ? 'Mobiliario' : 'Equipamiento General',
          category_icon: 'inventory_2',
          category_color: 'text-indigo-800 bg-indigo-50 border-indigo-200',
          space: roomName,
          space_code: currentRoom?.code || '',
          model_name: 'Registro Patrimonial',
          is_registered: true,
          db_id: a.id,
          status: a.status || 'DISPONIBLE',
          assigned_to: a.assigned_to || null,
          notes: a.notes || null,
          is_manual: true
        });
      }
    });

    return items;
  }, [roomElements, dbAssets, currentRoom]);

  // Lista de categorías únicas presentes en esta aula
  const roomCategories = useMemo(() => {
    const cats = new Set();
    unifiedRoomItems.forEach(item => {
      if (item.category_label) cats.add(item.category_label);
    });
    return Array.from(cats);
  }, [unifiedRoomItems]);

  // Filtrado de elementos del aula por categoría y búsqueda
  const filteredRoomItems = useMemo(() => {
    return unifiedRoomItems.filter(item => {
      if (categoryFilter !== 'ALL' && item.category_label !== categoryFilter) {
        return false;
      }
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase();
        const matchName = item.name?.toLowerCase().includes(term);
        const matchRaw = item.raw_name?.toLowerCase().includes(term);
        const matchGuid = item.element_guid?.toLowerCase().includes(term);
        const matchResp = item.assigned_to?.toLowerCase().includes(term);
        const matchStatus = item.status?.toLowerCase().includes(term);
        return matchName || matchRaw || matchGuid || matchResp || matchStatus;
      }
      return true;
    });
  }, [unifiedRoomItems, categoryFilter, searchTerm]);

  // Registro individual o masivo en BLIR
  const handleRegisterItemInBlir = async (item) => {
    try {
      await importSpaceAssets([item]);
      await loadRoomData(currentRoom?.name || currentRoom?.label);
    } catch (err) {
      alert("Error al registrar activo en BLIR.");
    }
  };

  const handleRegisterAllUnregistered = async () => {
    const unregistered = unifiedRoomItems.filter(i => !i.is_registered);
    if (unregistered.length === 0) {
      alert("Todos los elementos de esta aula ya están registrados en el inventario BLIR.");
      return;
    }
    if (!window.confirm(`¿Deseas registrar oficialmente los ${unregistered.length} objetos de esta aula en la base de datos de inventario BLIR?`)) {
      return;
    }
    try {
      await importSpaceAssets(unregistered);
      await loadRoomData(currentRoom?.name || currentRoom?.label);
      alert(`¡Se registraron ${unregistered.length} objetos en el inventario BLIR exitosamente!`);
    } catch (err) {
      alert("Error al importar activos de aula.");
    }
  };

  // Crear activo manual en el aula
  const handleSaveManualAsset = async (e) => {
    e.preventDefault();
    if (!newAssetForm.name.trim()) return;
    const roomName = currentRoom?.name || currentRoom?.label || 'Campus Balzay';
    try {
      const assetGuid = `BLIR-${Date.now().toString(36).toUpperCase()}`;
      await saveAsset({
        element_guid: assetGuid,
        name: newAssetForm.name,
        category: newAssetForm.category,
        origin_space: roomName,
        current_space: roomName,
        status: newAssetForm.status,
        assigned_to: newAssetForm.assigned_to || null,
        notes: newAssetForm.notes || null
      });
      setShowAddAssetModal(false);
      setNewAssetForm({ name: '', category: 'IFCFURNISHINGELEMENT', status: 'DISPONIBLE', assigned_to: '', notes: '' });
      await loadRoomData(roomName);
    } catch (err) {
      alert("Error al guardar el activo manual.");
    }
  };

  // Actualizar estado / préstamo de un activo
  const handleUpdateAssetStatus = async (e) => {
    e.preventDefault();
    if (!editingAsset?.db_id) return;
    try {
      await updateAsset(editingAsset.db_id, {
        status: editingAsset.status,
        assigned_to: editingAsset.assigned_to,
        notes: editingAsset.notes
      });
      setEditingAsset(null);
      await loadRoomData(currentRoom?.name || currentRoom?.label);
    } catch (err) {
      alert("Error al actualizar activo.");
    }
  };

  // Exportar inventario de aula en formato CSV
  const handleExportCsv = () => {
    if (unifiedRoomItems.length === 0) return;
    const headers = ["GUID", "Nombre", "Tipo_IFC", "Categoria", "Aula", "Estado_BLIR", "Responsable"];
    const rows = unifiedRoomItems.map(i => [
      `"${i.element_guid}"`,
      `"${i.name}"`,
      `"${i.category}"`,
      `"${i.category_label}"`,
      `"${i.space}"`,
      `"${i.status}"`,
      `"${i.assigned_to || ''}"`
    ]);
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Inventario_${(currentRoom?.name || 'Aula').replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Sensores IoT unificados para la pestaña IoT
  const unifiedSensors = useMemo(() => {
    return sensors.map(sensor => {
      const binding = bindings.find(b => b.sensor_id === sensor.id);
      const isLinked = Boolean(binding);
      let spaceLabel = 'Sin asignar';
      if (isLinked && binding.ifc_global_id) {
        const matchedSpace = spacesData.spaces?.find(s => s.guid === binding.ifc_global_id || s.code === binding.ifc_global_id);
        spaceLabel = matchedSpace ? (matchedSpace.label || matchedSpace.name) : `Elemento IFC (${binding.ifc_global_id.slice(0, 8)}...)`;
      }
      return { ...sensor, binding, isLinked, spaceLabel };
    });
  }, [sensors, bindings, spacesData]);

  // Desvincular sensor IoT
  const handleUnbind = async (bindingId) => {
    if (!window.confirm("¿Deseas desvincular este sensor del modelo 3D?")) return;
    try {
      await deleteBinding(bindingId);
      await loadBaseData();
    } catch (e) {
      alert("Error al desvincular el sensor.");
    }
  };

  // Guardar vinculación de sensor
  const handleSaveBinding = async (e) => {
    e.preventDefault();
    if (!linkingSensor) return;
    const activeModelId = models?.[0]?.id;
    if (!activeModelId) {
      alert("No hay un modelo registrado. Sube un modelo en Administración primero.");
      return;
    }
    const targetGlobalId = customGlobalId.trim() || selectedSpaceTarget;
    if (!targetGlobalId) {
      alert("Selecciona un espacio o ingresa un GlobalId.");
      return;
    }
    setIsSubmitting(true);
    try {
      await createBinding(activeModelId, linkingSensor.id, targetGlobalId, { x: 0, y: 0, z: 0 });
      setLinkingSensor(null);
      await loadBaseData();
    } catch (err) {
      alert("Error al guardar la vinculación.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="flex-1 p-6 bg-surface-alt overflow-y-auto space-y-5">
      {/* Encabezado Superior con Selector de Pestaña */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/70 pb-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold text-uc-blue">
              {spacesData.project?.name || 'Inventario Espacial & Gemelo Digital'}
            </h2>
            <span className="text-xs bg-uc-blue/10 text-uc-blue font-semibold px-2.5 py-0.5 rounded-full border border-uc-blue/20">
              {spacesData.building?.name || 'Edificio Activo'}
            </span>
          </div>
          <p className="text-xs text-text-secondary mt-1">
            Gestión ontológica de aulas, inventario de mobiliario y equipos extraídos dinámicamente del modelo IFC.
          </p>
        </div>

        {/* Selector de Modo: Inventario de Aula vs Sensores IoT */}
        <div className="flex items-center gap-2 bg-surface p-1 rounded-xl border border-border shadow-2xs">
          <button
            onClick={() => setActiveTab('spaces')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'spaces'
                ? 'bg-uc-blue text-white shadow-2xs'
                : 'text-text-secondary hover:text-text hover:bg-surface-alt'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">meeting_room</span>
            <span>Inventario de Aulas & Equipos</span>
          </button>

          <button
            onClick={() => setActiveTab('iot')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'iot'
                ? 'bg-uc-blue text-white shadow-2xs'
                : 'text-text-secondary hover:text-text hover:bg-surface-alt'
            }`}
          >
            <span className="material-symbols-outlined text-[16px]">sensors</span>
            <span>Matriz de Sensores IoT ({sensors.length})</span>
          </button>

          <button 
            onClick={loadBaseData} 
            disabled={loading}
            className="p-1.5 rounded-lg hover:bg-surface-alt text-text-muted hover:text-text"
            title="Refrescar datos"
          >
            <span className={`material-symbols-outlined text-[16px] ${loading ? 'animate-spin' : ''}`}>
              refresh
            </span>
          </button>
        </div>
      </div>

      {/* PESTAÑA 1: INVENTARIO DE AULAS & EQUIPAMIENTO DINÁMICO */}
      {activeTab === 'spaces' && (
        <div className="space-y-4">
          {currentRoom ? (
            /* DETALLE DE AULA SELECCIONADA */
            <div className="space-y-4">
              {/* Tarjeta de Resumen y Acciones Rápidas del Aula */}
              <div className="bg-surface border border-border rounded-2xl p-5 shadow-2xs space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="w-12 h-12 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                      <span className="material-symbols-outlined text-[28px]">
                        {currentRoom.type === 'IfcBuildingStorey' ? 'layers' :
                         currentRoom.type === 'SpaceCategory' ? 'category' :
                         currentRoom.type === 'IfcBuilding' ? 'domain' : 'meeting_room'}
                      </span>
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="text-lg font-bold text-text">
                          {currentRoom.label || currentRoom.name}
                        </h3>
                        <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-mono font-medium">
                          {currentRoom.type === 'IfcBuildingStorey' ? 'Nivel Completo' :
                           currentRoom.type === 'SpaceCategory' ? (currentRoom.categoryFilter || 'Categoría') :
                           (currentRoom.storey || 'Espacio')}
                        </span>
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5 font-mono">
                        {currentRoom.type === 'IfcBuildingStorey' ? `Piso Arquitectónico (${unifiedRoomItems.length} componentes)` :
                         currentRoom.type === 'SpaceCategory' ? `Categoría IFC (${unifiedRoomItems.length} componentes)` :
                         `GUID IFC: ${currentRoom.guid || 'Sin GUID'}`}
                      </p>
                    </div>
                  </div>

                  {/* Botones de Acción del Aula */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      onClick={() => setShowBatchQr(true)}
                      className="flex items-center gap-1.5 text-xs bg-uc-blue text-white px-3.5 py-2 rounded-xl font-semibold shadow-2xs hover:bg-uc-blue-dark transition-colors"
                      title="Generar pliego autoadhesivo de códigos QR para todos los objetos del aula"
                    >
                      <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                      <span>Pliego QR del Aula</span>
                    </button>

                    <button
                      onClick={handleRegisterAllUnregistered}
                      className="flex items-center gap-1.5 text-xs bg-emerald-600 text-white px-3 py-2 rounded-xl font-semibold shadow-2xs hover:bg-emerald-700 transition-colors"
                      title="Registrar masivamente todos los objetos de esta aula en el inventario BLIR"
                    >
                      <span className="material-symbols-outlined text-[16px]">assignment_turned_in</span>
                      <span>Registrar Todo en BLIR</span>
                    </button>

                    <button
                      onClick={() => setShowAddAssetModal(true)}
                      className="flex items-center gap-1.5 text-xs bg-surface border border-border px-3 py-2 rounded-xl text-text font-semibold hover:bg-surface-alt transition-colors"
                      title="Agregar un activo manual al aula que no esté en el modelo 3D"
                    >
                      <span className="material-symbols-outlined text-[16px]">add_circle</span>
                      <span>+ Activo Manual</span>
                    </button>

                    <button
                      onClick={handleExportCsv}
                      className="flex items-center gap-1.5 text-xs bg-surface border border-border px-3 py-2 rounded-xl text-text font-semibold hover:bg-surface-alt transition-colors"
                      title="Exportar inventario del aula en formato CSV"
                    >
                      <span className="material-symbols-outlined text-[16px]">download</span>
                      <span>Exportar CSV</span>
                    </button>
                  </div>
                </div>

                {/* Métricas KPI del Aula */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-border/60">
                  <div className="p-3 bg-surface-alt rounded-xl border border-border/80">
                    <span className="text-[11px] text-text-muted block font-medium">Total de Objetos en Aula</span>
                    <span className="text-xl font-bold font-mono text-text mt-0.5 block">
                      {unifiedRoomItems.length}
                    </span>
                  </div>

                  <div className="p-3 bg-surface-alt rounded-xl border border-border/80">
                    <span className="text-[11px] text-text-muted block font-medium">Registrados en BLIR</span>
                    <span className="text-xl font-bold font-mono text-emerald-700 mt-0.5 block">
                      {unifiedRoomItems.filter(i => i.is_registered).length}
                    </span>
                  </div>

                  <div className="p-3 bg-surface-alt rounded-xl border border-border/80">
                    <span className="text-[11px] text-text-muted block font-medium">En Préstamo / Uso</span>
                    <span className="text-xl font-bold font-mono text-blue-700 mt-0.5 block">
                      {unifiedRoomItems.filter(i => i.status === 'PRESTADO').length}
                    </span>
                  </div>

                  <div className="p-3 bg-surface-alt rounded-xl border border-border/80">
                    <span className="text-[11px] text-text-muted block font-medium">Categorías de Bienes</span>
                    <span className="text-xl font-bold font-mono text-uc-blue mt-0.5 block">
                      {roomCategories.length}
                    </span>
                  </div>
                </div>
              </div>

              {/* Barra de Filtros y Búsqueda dentro del Aula */}
              <div className="bg-surface border border-border rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
                {/* Categorías */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    onClick={() => setCategoryFilter('ALL')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                      categoryFilter === 'ALL'
                        ? 'bg-uc-blue text-white shadow-2xs'
                        : 'text-text-secondary hover:text-text hover:bg-surface-alt'
                    }`}
                  >
                    Todos ({unifiedRoomItems.length})
                  </button>

                  {roomCategories.map(cat => {
                    const count = unifiedRoomItems.filter(i => i.category_label === cat).length;
                    return (
                      <button
                        key={cat}
                        onClick={() => setCategoryFilter(cat)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                          categoryFilter === cat
                            ? 'bg-uc-blue text-white shadow-2xs'
                            : 'text-text-secondary hover:text-text hover:bg-surface-alt'
                        }`}
                      >
                        {cat} ({count})
                      </button>
                    );
                  })}
                </div>

                {/* Buscador y conmutador de vista */}
                <div className="flex items-center gap-2">
                  <div className="relative">
                    <span className="material-symbols-outlined absolute left-2.5 top-2 text-[15px] text-text-muted">
                      search
                    </span>
                    <input
                      type="text"
                      placeholder="Filtrar en esta aula..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-8 pr-3 py-1 text-xs bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue w-48"
                    />
                  </div>

                  <div className="flex items-center bg-surface-alt border border-border rounded-lg p-0.5">
                    <button
                      onClick={() => setViewLayout('cards')}
                      className={`p-1 rounded ${viewLayout === 'cards' ? 'bg-surface shadow-2xs text-uc-blue' : 'text-text-muted'}`}
                      title="Vista en tarjetas"
                    >
                      <span className="material-symbols-outlined text-[16px]">grid_view</span>
                    </button>
                    <button
                      onClick={() => setViewLayout('table')}
                      className={`p-1 rounded ${viewLayout === 'table' ? 'bg-surface shadow-2xs text-uc-blue' : 'text-text-muted'}`}
                      title="Vista en tabla"
                    >
                      <span className="material-symbols-outlined text-[16px]">table_rows</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Contenido: Elementos del Aula */}
              {loadingElements ? (
                <div className="text-center p-12 bg-surface rounded-2xl border border-border text-text-muted text-xs">
                  <div className="w-6 h-6 border-2 border-uc-blue border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  Extrayendo objetos y mobiliario del aula desde el modelo IFC...
                </div>
              ) : filteredRoomItems.length === 0 ? (
                <div className="text-center p-12 bg-surface rounded-2xl border border-border text-text-muted text-xs">
                  <span className="material-symbols-outlined block text-[32px] mb-2 opacity-50">inventory_2</span>
                  No se encontraron objetos con los filtros aplicados en esta aula.
                </div>
              ) : viewLayout === 'cards' ? (
                /* VISTA EN TARJETAS */
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                  {filteredRoomItems.map(item => (
                    <div 
                      key={item.element_guid}
                      className="bg-surface border border-border rounded-xl p-4 shadow-2xs hover:shadow-sm hover:border-uc-blue/40 transition-all flex flex-col justify-between"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${item.category_color}`}>
                            <span className="material-symbols-outlined text-[13px]">{item.category_icon}</span>
                            <span>{item.category_label}</span>
                          </span>

                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            item.status === 'DISPONIBLE' ? 'bg-emerald-100 text-emerald-800' :
                            item.status === 'PRESTADO' ? 'bg-blue-100 text-blue-800' :
                            item.status === 'EN_MANTENIMIENTO' ? 'bg-amber-100 text-amber-800' :
                            'bg-slate-100 text-slate-600'
                          }`}>
                            {item.status}
                          </span>
                        </div>

                        <div>
                          <h4 className="font-semibold text-text text-sm line-clamp-1" title={item.name}>
                            {item.name}
                          </h4>
                          <p className="text-[11px] text-text-muted line-clamp-1 font-mono mt-0.5" title={item.raw_name}>
                            {item.raw_name || item.category}
                          </p>
                        </div>

                        <div className="text-[11px] text-text-secondary space-y-0.5 font-mono bg-surface-alt p-2 rounded-lg border border-border/60">
                          <div className="truncate">GUID: {item.element_guid}</div>
                          {item.assigned_to && (
                            <div className="text-blue-700 font-semibold truncate">
                              Resp: {item.assigned_to}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Botones de acción individual */}
                      <div className="flex items-center justify-between gap-1.5 pt-3 mt-3 border-t border-border/60">
                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => setQrModalAsset(item)}
                            className="p-1.5 rounded-lg border border-border hover:bg-surface-alt text-text-secondary hover:text-uc-blue transition-colors"
                            title="Ver e imprimir etiqueta de código QR"
                          >
                            <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                          </button>

                          {onFocusIn3D && (
                            <button
                              onClick={() => onFocusIn3D(item)}
                              className="p-1.5 rounded-lg border border-border hover:bg-surface-alt text-text-secondary hover:text-uc-blue transition-colors"
                              title="Localizar elemento en el visor 3D"
                            >
                              <span className="material-symbols-outlined text-[16px]">view_in_ar</span>
                            </button>
                          )}
                        </div>

                        <div>
                          {item.is_registered ? (
                            <button
                              onClick={() => setEditingAsset(item)}
                              className="text-[11px] font-semibold text-uc-blue hover:underline px-2 py-1 rounded hover:bg-uc-blue/5"
                            >
                              Editar / Prestar
                            </button>
                          ) : (
                            <button
                              onClick={() => handleRegisterItemInBlir(item)}
                              className="text-[11px] font-semibold bg-emerald-600 text-white px-2.5 py-1 rounded-lg hover:bg-emerald-700 shadow-2xs"
                            >
                              Registrar BLIR
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* VISTA EN TABLA */
                <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-2xs">
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-surface-alt text-text-secondary font-semibold border-b border-border">
                        <tr>
                          <th className="p-3">Categoría</th>
                          <th className="p-3">Nombre del Objeto</th>
                          <th className="p-3">Familia / Tipo IFC</th>
                          <th className="p-3">GUID</th>
                          <th className="p-3">Estado BLIR</th>
                          <th className="p-3">Responsable</th>
                          <th className="p-3 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border/60">
                        {filteredRoomItems.map(item => (
                          <tr key={item.element_guid} className="hover:bg-surface-alt/60">
                            <td className="p-3">
                              <span className={`inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${item.category_color}`}>
                                <span className="material-symbols-outlined text-[13px]">{item.category_icon}</span>
                                <span>{item.category_label}</span>
                              </span>
                            </td>
                            <td className="p-3 font-semibold text-text">{item.name}</td>
                            <td className="p-3 font-mono text-text-muted">{item.raw_name || item.category}</td>
                            <td className="p-3 font-mono text-text-secondary">{item.element_guid.slice(0, 12)}...</td>
                            <td className="p-3">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                item.status === 'DISPONIBLE' ? 'bg-emerald-100 text-emerald-800' :
                                item.status === 'PRESTADO' ? 'bg-blue-100 text-blue-800' :
                                item.status === 'EN_MANTENIMIENTO' ? 'bg-amber-100 text-amber-800' :
                                'bg-slate-100 text-slate-600'
                              }`}>
                                {item.status}
                              </span>
                            </td>
                            <td className="p-3 text-text-secondary">{item.assigned_to || '-'}</td>
                            <td className="p-3 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => setQrModalAsset(item)}
                                  className="p-1 rounded hover:bg-surface-alt text-text-secondary hover:text-uc-blue"
                                  title="Ver QR"
                                >
                                  <span className="material-symbols-outlined text-[16px]">qr_code_2</span>
                                </button>
                                {item.is_registered ? (
                                  <button
                                    onClick={() => setEditingAsset(item)}
                                    className="text-[11px] font-semibold text-uc-blue hover:underline px-1.5 py-0.5"
                                  >
                                    Editar
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleRegisterItemInBlir(item)}
                                    className="text-[11px] font-semibold bg-emerald-600 text-white px-2 py-0.5 rounded hover:bg-emerald-700"
                                  >
                                    Registrar
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* VISTA GENERAL: DIRECTORIO DE TODAS LAS AULAS DEL MODELO */
            <div className="space-y-4">
              <div className="bg-surface border border-border rounded-2xl p-5 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-base font-bold text-text">
                      Directorio de Aulas & Espacios del Edificio
                    </h3>
                    <p className="text-xs text-text-secondary mt-0.5">
                      Selecciona un aula en la lista o en el árbol lateral para inspeccionar su inventario completo de mobiliario y equipos.
                    </p>
                  </div>
                  <span className="text-xs bg-uc-blue/10 text-uc-blue px-3 py-1 rounded-xl font-bold font-mono">
                    {spacesData.spaces?.length || 0} Aulas Extraídas
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {spacesData.spaces?.map((sp, idx) => {
                  const itemsCount = sp.elements?.length || 0;
                  const catCounts = sp.category_counts || {};

                  return (
                    <div
                      key={sp.guid || idx}
                      onClick={() => onFocusIn3D && onFocusIn3D({ type: 'IfcSpace', ...sp })}
                      className="bg-surface border border-border rounded-xl p-4 shadow-2xs hover:shadow-sm hover:border-uc-blue transition-all cursor-pointer group flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-xs font-mono font-bold bg-slate-100 text-slate-700 px-2 py-0.5 rounded">
                            {sp.storey || 'Piso 1'}
                          </span>
                          <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            {itemsCount} objetos
                          </span>
                        </div>

                        <div>
                          <h4 className="font-bold text-text text-sm group-hover:text-uc-blue transition-colors">
                            {sp.label || sp.name}
                          </h4>
                          <p className="text-[11px] text-text-muted font-mono mt-0.5">
                            GUID: {sp.guid?.slice(0, 16)}...
                          </p>
                        </div>

                        {/* Desglose de categorías del aula */}
                        {Object.keys(catCounts).length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-1">
                            {Object.entries(catCounts).map(([cat, cnt]) => (
                              <span key={cat} className="text-[10px] bg-surface-alt border border-border text-text-secondary px-1.5 py-0.5 rounded">
                                {cat}: {cnt}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="pt-3 mt-3 border-t border-border/60 flex items-center justify-between text-xs text-uc-blue font-semibold">
                        <span>Explorar inventario del aula</span>
                        <span className="material-symbols-outlined text-[16px] group-hover:translate-x-1 transition-transform">
                          arrow_forward
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 2: MATRIZ DE SENSORES IOT & ENLACE SEMÁNTICO */}
      {activeTab === 'iot' && (
        <div className="space-y-4">
          {/* Tarjetas KPI de Estado IoT */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-surface border border-border rounded-xl p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-text-secondary text-xs">
                <span className="font-medium">Total Sensores Físicos</span>
                <span className="material-symbols-outlined text-[16px] text-uc-blue">sensors</span>
              </div>
              <div className="text-xl font-bold text-text mt-1 font-mono">{sensors.length}</div>
              <div className="text-[11px] text-text-muted mt-0.5">Dispositivos en red MQTT/HTTP</div>
            </div>

            <div className="bg-surface border border-border rounded-xl p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-text-secondary text-xs">
                <span className="font-medium">Vinculados en 3D</span>
                <span className="material-symbols-outlined text-[16px] text-emerald-600">link</span>
              </div>
              <div className="text-xl font-bold text-emerald-700 mt-1 font-mono">
                {unifiedSensors.filter(s => s.isLinked).length}
              </div>
              <div className="text-[11px] text-text-muted mt-0.5">Asociados a geometría activa</div>
            </div>

            <div className="bg-surface border border-border rounded-xl p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-text-secondary text-xs">
                <span className="font-medium">Sensores Huérfanos</span>
                <span className="material-symbols-outlined text-[16px] text-amber-600">link_off</span>
              </div>
              <div className="text-xl font-bold font-mono mt-1 text-amber-800">
                {unifiedSensors.filter(s => !s.isLinked).length}
              </div>
              <div className="text-[11px] text-text-muted mt-0.5">Pendientes de asignación</div>
            </div>

            <div className="bg-surface border border-border rounded-xl p-3.5 shadow-2xs">
              <div className="flex items-center justify-between text-text-secondary text-xs">
                <span className="font-medium">Aulas Cubiertas</span>
                <span className="material-symbols-outlined text-[16px] text-uc-blue">pie_chart</span>
              </div>
              <div className="text-xl font-bold text-uc-blue mt-1 font-mono">
                {new Set(unifiedSensors.filter(s => s.isLinked).map(s => s.spaceLabel)).size}
              </div>
              <div className="text-[11px] text-text-muted mt-0.5">Espacios con telemetría</div>
            </div>
          </div>

          {/* Tabla de Sensores */}
          <div className="bg-surface border border-border rounded-xl overflow-hidden shadow-2xs">
            <div className="p-4 border-b border-border bg-surface-alt flex items-center justify-between">
              <h4 className="font-bold text-text text-sm">
                Nodos y Sensores IoT del Gemelo Digital
              </h4>
              <span className="text-xs text-text-muted">
                {sensors.length} nodos activos
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-surface text-text-secondary font-semibold border-b border-border">
                  <tr>
                    <th className="p-3">Código</th>
                    <th className="p-3">Tipo / Magnitud</th>
                    <th className="p-3">Descripción</th>
                    <th className="p-3">Espacio Asignado</th>
                    <th className="p-3">Estado Enlace 3D</th>
                    <th className="p-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {unifiedSensors.map(sensor => (
                    <tr key={sensor.id} className="hover:bg-surface-alt/60">
                      <td className="p-3 font-mono font-bold text-text">{sensor.sensor_code}</td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-semibold text-[11px]">
                          {sensor.type} ({sensor.unit})
                        </span>
                      </td>
                      <td className="p-3 text-text-secondary">{sensor.description || '-'}</td>
                      <td className="p-3 font-semibold text-text">{sensor.spaceLabel}</td>
                      <td className="p-3">
                        {sensor.isLinked ? (
                          <span className="text-emerald-700 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                            Vinculado 3D
                          </span>
                        ) : (
                          <span className="text-amber-700 font-semibold bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                            Huérfano 3D
                          </span>
                        )}
                      </td>
                      <td className="p-3 text-right">
                        {sensor.isLinked ? (
                          <button
                            onClick={() => handleUnbind(sensor.binding?.id)}
                            className="text-xs text-red-600 hover:underline font-semibold"
                          >
                            Desvincular
                          </button>
                        ) : (
                          <button
                            onClick={() => {
                              setLinkingSensor(sensor);
                              setSelectedSpaceTarget(spacesData.spaces?.[0]?.guid || '');
                              setCustomGlobalId('');
                            }}
                            className="text-xs text-uc-blue hover:underline font-semibold"
                          >
                            Vincular a Espacio
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL PLIEGO QR MASIVO POR AULA */}
      {showBatchQr && (
        <RoomBatchQrModal
          initialRoom={currentRoom?.name || currentRoom?.label}
          onClose={() => {
            setShowBatchQr(false);
            if (currentRoom) loadRoomData(currentRoom.name || currentRoom.label);
          }}
        />
      )}

      {/* MODAL QR INDIVIDUAL */}
      {qrModalAsset && (
        <QrCodeModal
          asset={qrModalAsset}
          onClose={() => setQrModalAsset(null)}
        />
      )}

      {/* MODAL AGREGAR ACTIVO MANUAL AL AULA */}
      {showAddAssetModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md p-5 shadow-xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-text text-sm flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-uc-blue">add_box</span>
                Registrar Activo Manual en Aula
              </h3>
              <button onClick={() => setShowAddAssetModal(false)} className="text-text-muted hover:text-text">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveManualAsset} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-text block mb-1">Nombre del Activo</label>
                <input
                  type="text"
                  required
                  placeholder="Ej: Proyector Epson X41 / Laptop Docente"
                  value={newAssetForm.name}
                  onChange={(e) => setNewAssetForm({ ...newAssetForm, name: e.target.value })}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="font-semibold text-text block mb-1">Categoría</label>
                  <select
                    value={newAssetForm.category}
                    onChange={(e) => setNewAssetForm({ ...newAssetForm, category: e.target.value })}
                    className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                  >
                    <option value="IFCFURNISHINGELEMENT">Mobiliario</option>
                    <option value="IFCBUILDINGELEMENTPROXY">Equipamiento TI / Proyección</option>
                    <option value="IFCFLOWMOVINGDEVICE">Climatización / Ventilador</option>
                    <option value="IFCLIGHTFIXTURE">Iluminación</option>
                    <option value="IFCDOOR">Carpintería</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold text-text block mb-1">Estado Inicial</label>
                  <select
                    value={newAssetForm.status}
                    onChange={(e) => setNewAssetForm({ ...newAssetForm, status: e.target.value })}
                    className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                  >
                    <option value="DISPONIBLE">DISPONIBLE</option>
                    <option value="PRESTADO">PRESTADO</option>
                    <option value="EN_MANTENIMIENTO">EN MANTENIMIENTO</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="font-semibold text-text block mb-1">Responsable / Solicitante (opcional)</label>
                <input
                  type="text"
                  placeholder="Nombre de docente o laboratorista"
                  value={newAssetForm.assigned_to}
                  onChange={(e) => setNewAssetForm({ ...newAssetForm, assigned_to: e.target.value })}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                />
              </div>

              <div>
                <label className="font-semibold text-text block mb-1">Notas / Observaciones</label>
                <textarea
                  rows="2"
                  placeholder="Detalles técnicos o patrimoniales..."
                  value={newAssetForm.notes}
                  onChange={(e) => setNewAssetForm({ ...newAssetForm, notes: e.target.value })}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-border/80">
                <button
                  type="button"
                  onClick={() => setShowAddAssetModal(false)}
                  className="px-3 py-1.5 rounded-lg border border-border text-text-secondary hover:bg-surface-alt font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-uc-blue text-white font-semibold hover:bg-uc-blue-dark shadow-2xs"
                >
                  Guardar Activo
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL EDITAR / PRESTAR ACTIVO */}
      {editingAsset && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md p-5 shadow-xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-text text-sm flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-uc-blue">edit_note</span>
                Modificar Estado de Activo BLIR
              </h3>
              <button onClick={() => setEditingAsset(null)} className="text-text-muted hover:text-text">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <form onSubmit={handleUpdateAssetStatus} className="space-y-3 text-xs">
              <div>
                <span className="text-[11px] text-text-muted block">Activo:</span>
                <span className="font-bold text-text text-sm">{editingAsset.name}</span>
              </div>

              <div>
                <label className="font-semibold text-text block mb-1">Estado</label>
                <select
                  value={editingAsset.status}
                  onChange={(e) => setEditingAsset({ ...editingAsset, status: e.target.value })}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                >
                  <option value="DISPONIBLE">DISPONIBLE</option>
                  <option value="PRESTADO">PRESTADO</option>
                  <option value="EN_MANTENIMIENTO">EN MANTENIMIENTO</option>
                  <option value="DE_BAJA">DE BAJA</option>
                </select>
              </div>

              <div>
                <label className="font-semibold text-text block mb-1">Responsable / Prestado a</label>
                <input
                  type="text"
                  placeholder="Docente, alumno o departamento"
                  value={editingAsset.assigned_to || ''}
                  onChange={(e) => setEditingAsset({ ...editingAsset, assigned_to: e.target.value })}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                />
              </div>

              <div>
                <label className="font-semibold text-text block mb-1">Notas / Motivo del cambio</label>
                <textarea
                  rows="2"
                  placeholder="Motivo del préstamo, traslado o reparación..."
                  value={editingAsset.notes || ''}
                  onChange={(e) => setEditingAsset({ ...editingAsset, notes: e.target.value })}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-border/80">
                <button
                  type="button"
                  onClick={() => setEditingAsset(null)}
                  className="px-3 py-1.5 rounded-lg border border-border text-text-secondary hover:bg-surface-alt font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-uc-blue text-white font-semibold hover:bg-uc-blue-dark shadow-2xs"
                >
                  Guardar Cambios
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL VINCULAR SENSOR IOT A ESPACIO */}
      {linkingSensor && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-surface border border-border rounded-2xl w-full max-w-md p-5 shadow-xl space-y-4 animate-scaleUp">
            <div className="flex items-center justify-between border-b border-border/80 pb-3">
              <h3 className="font-bold text-text text-sm flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] text-uc-blue">link</span>
                Vincular Sensor {linkingSensor.sensor_code} a Espacio
              </h3>
              <button onClick={() => setLinkingSensor(null)} className="text-text-muted hover:text-text">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveBinding} className="space-y-3 text-xs">
              <div>
                <label className="font-semibold text-text block mb-1">Seleccionar Aula / Espacio IFC</label>
                <select
                  value={selectedSpaceTarget}
                  onChange={(e) => setSelectedSpaceTarget(e.target.value)}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
                >
                  {spacesData.spaces?.map((sp, idx) => (
                    <option key={sp.guid || idx} value={sp.guid || sp.code}>
                      {sp.label || sp.name} ({sp.storey})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="font-semibold text-text block mb-1">O Ingresar GlobalId / GUID Manual</label>
                <input
                  type="text"
                  placeholder="Pegar GUID IFC del elemento..."
                  value={customGlobalId}
                  onChange={(e) => setCustomGlobalId(e.target.value)}
                  className="w-full p-2 bg-surface-alt border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue font-mono"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-border/80">
                <button
                  type="button"
                  onClick={() => setLinkingSensor(null)}
                  className="px-3 py-1.5 rounded-lg border border-border text-text-secondary hover:bg-surface-alt font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-1.5 rounded-lg bg-uc-blue text-white font-semibold hover:bg-uc-blue-dark shadow-2xs"
                >
                  {isSubmitting ? 'Vinculando...' : 'Guardar Enlace'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
