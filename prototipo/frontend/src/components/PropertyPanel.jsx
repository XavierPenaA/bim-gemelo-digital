import React, { useState, useEffect } from 'react';
import { 
  fetchSensors, 
  fetchModels, 
  createBinding, 
  saveAsset, 
  getAsset, 
  returnAsset, 
  reassignAsset, 
  fetchIfcSpaces,
  fetchAssetHistory,
  revertAssetHistory
} from '../services/api';
import QrCodeModal from './QrCodeModal';
import RoomBatchQrModal from './RoomBatchQrModal';

/**
 * ESTADOS OPERATIVOS DEL ACTIVO (Diseño limpio, profesional y sin emojis)
 */
const STATUS_CONFIG = {
  DISPONIBLE: {
    label: 'Disponible',
    badge: 'bg-emerald-50 text-emerald-700 border-emerald-300',
    dot: 'bg-emerald-500',
    icon: 'check_circle',
    desc: 'Ubicado en su espacio oficial asignado, en óptimas condiciones para su uso regular.'
  },
  PRESTADO: {
    label: 'En Préstamo Temporal',
    badge: 'bg-amber-50 text-amber-700 border-amber-300',
    dot: 'bg-amber-500',
    icon: 'swap_horiz',
    desc: 'Trasladado provisionalmente a otra aula o bajo custodia de un docente. Requiere retorno.'
  },
  REASIGNADO: {
    label: 'Nueva Asignación Permanente',
    badge: 'bg-blue-50 text-blue-700 border-blue-300',
    dot: 'bg-blue-600',
    icon: 'home_pin',
    desc: 'Su ubicación oficial permanente fue actualizada a este nuevo espacio de forma definitiva.'
  },
  EN_MANTENIMIENTO: {
    label: 'En Mantenimiento',
    badge: 'bg-rose-50 text-rose-700 border-rose-300',
    dot: 'bg-rose-500',
    icon: 'build',
    desc: 'En revisión técnica, taller o reparación. No disponible para actividades académicas.'
  },
  DE_BAJA: {
    label: 'Fuera de Servicio',
    badge: 'bg-slate-100 text-slate-700 border-slate-300',
    dot: 'bg-slate-500',
    icon: 'block',
    desc: 'Retirado del servicio activo por obsolescencia, daño irreparable o baja patrimonial.'
  }
};

const FALLBACK_ROOMS = [
  { code: 'A101', name: 'Foyer', label: 'A101 - Foyer' },
  { code: 'A102', name: 'Living Room', label: 'A102 - Living Room' },
  { code: 'A103', name: 'Kitchen', label: 'A103 - Kitchen' },
  { code: 'A201', name: 'Hallway', label: 'A201 - Hallway' },
  { code: 'A202', name: 'Bedroom 1', label: 'A202 - Bedroom 1' },
  { code: 'R301', name: 'Roof', label: 'R301 - Roof' }
];

export default function PropertyPanel({ selectedElement, onSensorBound, bimViewerRef, onAssetSaved }) {
  const [panelTab, setPanelTab] = useState('asset'); // 'asset' | 'history' | 'bim'
  
  // Modal de Código QR
  const [showQrModal, setShowQrModal] = useState(false);
  const [showRoomBatchModal, setShowRoomBatchModal] = useState(false);
  const [showHelpInfo, setShowHelpInfo] = useState(false);

  // Estados de Sensor IoT
  const [sensors, setSensors] = useState([]);
  const [models, setModels] = useState([]);
  const [showBindModal, setShowBindModal] = useState(false);
  const [selectedSensorId, setSelectedSensorId] = useState('');
  const [bindingLoading, setBindingLoading] = useState(false);

  // Estados de Gestión de Activo (BLIR)
  const [availableSpaces, setAvailableSpaces] = useState(FALLBACK_ROOMS);
  const [assetName, setAssetName] = useState('');
  const [assetStatus, setAssetStatus] = useState('DISPONIBLE');
  const [originSpace, setOriginSpace] = useState('A101 - Foyer');
  const [currentSpace, setCurrentSpace] = useState('A101 - Foyer');
  const [assignedTo, setAssignedTo] = useState('');
  const [notes, setNotes] = useState('');
  const [posX, setPosX] = useState(0);
  const [posY, setPosY] = useState(0);
  const [posZ, setPosZ] = useState(0);
  const [origX, setOrigX] = useState(0);
  const [origY, setOrigY] = useState(0);
  const [origZ, setOrigZ] = useState(0);
  const [existingAssetId, setExistingAssetId] = useState(null);
  
  // Historial de trazabilidad
  const [historyList, setHistoryList] = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Modo Gizmo 3D interactivo
  const [isGizmoActive, setIsGizmoActive] = useState(false);
  const [gizmoMode, setGizmoMode] = useState('translate');
  const [savingAsset, setSavingAsset] = useState(false);
  const [feedbackMsg, setFeedbackMsg] = useState('');

  const handleSetGizmoMode = (mode) => {
    setGizmoMode(mode);
    if (bimViewerRef?.current?.setGizmoMode) {
      bimViewerRef.current.setGizmoMode(mode);
    }
  };

  // Cargar espacios dinámicos del IFC desde la API
  useEffect(() => {
    fetchIfcSpaces()
      .then(data => {
        if (data?.spaces && data.spaces.length > 0) {
          setAvailableSpaces(data.spaces);
        }
      })
      .catch(err => console.warn('Error cargando espacios IFC:', err));
  }, []);

  // Cargar historial del activo cuando se selecciona la pestaña o cambia de activo
  const loadHistory = async (assetIdentifier) => {
    if (!assetIdentifier) return;
    setLoadingHistory(true);
    try {
      const data = await fetchAssetHistory(assetIdentifier);
      setHistoryList(data || []);
    } catch (e) {
      console.warn('Error cargando historial de activo:', e);
    } finally {
      setLoadingHistory(false);
    }
  };

  // Inicializar o cargar datos cuando cambia el elemento seleccionado
  useEffect(() => {
    if (!selectedElement) {
      if (isGizmoActive && bimViewerRef?.current?.disableGizmo) {
        bimViewerRef.current.disableGizmo();
        setIsGizmoActive(false);
      }
      return;
    }

    const initAssetData = async () => {
      const guid = selectedElement.guid;
      const pt = selectedElement.point || { x: 0, y: 0, z: 0 };
      
      let foundAsset = selectedElement.assetData;
      if (!foundAsset && guid) {
        try {
          foundAsset = await getAsset(guid);
        } catch (e) {}
      }

      const detectedSpace = selectedElement.properties?.["Espacio"] || (availableSpaces[0]?.label || 'A101 - Foyer');

      if (foundAsset) {
        setExistingAssetId(foundAsset.id);
        setAssetName(foundAsset.name || selectedElement.name || 'Activo BIM');
        setAssetStatus(foundAsset.status || 'DISPONIBLE');
        setOriginSpace(foundAsset.origin_space || detectedSpace);
        setCurrentSpace(foundAsset.current_space || detectedSpace);
        setAssignedTo(foundAsset.assigned_to || '');
        setNotes(foundAsset.notes || '');
        setPosX(foundAsset.position_x ?? pt.x);
        setPosY(foundAsset.position_y ?? pt.y);
        setPosZ(foundAsset.position_z ?? pt.z);
        setOrigX(foundAsset.original_position_x ?? foundAsset.position_x ?? pt.x);
        setOrigY(foundAsset.original_position_y ?? foundAsset.position_y ?? pt.y);
        setOrigZ(foundAsset.original_position_z ?? foundAsset.position_z ?? pt.z);
        loadHistory(foundAsset.id || guid);
      } else {
        setExistingAssetId(null);
        setAssetName(selectedElement.name || 'Activo BIM');
        setAssetStatus('DISPONIBLE');
        setOriginSpace(detectedSpace);
        setCurrentSpace(detectedSpace);
        setAssignedTo('');
        setNotes('');
        setPosX(pt.x);
        setPosY(pt.y);
        setPosZ(pt.z);
        setOrigX(pt.x);
        setOrigY(pt.y);
        setOrigZ(pt.z);
        setHistoryList([]);
      }
    };

    initAssetData();

    if (isGizmoActive && bimViewerRef?.current?.disableGizmo) {
      bimViewerRef.current.disableGizmo();
      setIsGizmoActive(false);
    }
  }, [selectedElement?.guid]);

  useEffect(() => {
    if (showBindModal) {
      Promise.all([fetchSensors(), fetchModels()])
        .then(([s, m]) => {
          setSensors(s);
          setModels(m);
          if (s.length > 0) setSelectedSensorId(s[0].id);
        })
        .catch(console.error);
    }
  }, [showBindModal]);

  // Toggle Gizmo 3D
  const toggleGizmo = () => {
    if (!bimViewerRef?.current) return;
    if (isGizmoActive) {
      bimViewerRef.current.disableGizmo();
      setIsGizmoActive(false);
    } else {
      bimViewerRef.current.enableGizmo({ x: posX, y: posY, z: posZ }, (newPos) => {
        setPosX(Number(newPos.x.toFixed(2)));
        setPosY(Number(newPos.y.toFixed(2)));
        setPosZ(Number(newPos.z.toFixed(2)));
      });
      setIsGizmoActive(true);
    }
  };

  const handleCoordChange = (axis, value) => {
    const val = parseFloat(value) || 0;
    let nextX = posX, nextY = posY, nextZ = posZ;
    if (axis === 'x') { nextX = val; setPosX(val); }
    if (axis === 'y') { nextY = val; setPosY(val); }
    if (axis === 'z') { nextZ = val; setPosZ(val); }

    if (bimViewerRef?.current?.updateGizmoPosition) {
      bimViewerRef.current.updateGizmoPosition({ x: nextX, y: nextY, z: nextZ });
    }
  };

  const handleAdjustCoord = (axis, delta) => {
    if (axis === 'x') handleCoordChange('x', (posX + delta).toFixed(2));
    if (axis === 'y') handleCoordChange('y', (posY + delta).toFixed(2));
    if (axis === 'z') handleCoordChange('z', (posZ + delta).toFixed(2));
  };

  // Trasladar a un espacio IFC
  const handleSelectSpace = async (room) => {
    if (!room) return;
    const label = room.label || room.name;
    setCurrentSpace(label);
    
    if (label !== originSpace && assetStatus === 'DISPONIBLE') {
      setAssetStatus('PRESTADO');
    }

    let targetX = room.x != null ? room.x : posX;
    let targetY = room.y != null ? room.y : posY;
    let targetZ = room.z != null ? room.z : posZ;

    if (room.y == null) {
      if (room.storey === 'Level 2' || room.code?.startsWith('A2') || room.code?.startsWith('B2')) {
        targetY = 3.1;
      } else if (room.storey === 'Roof' || room.code?.startsWith('R') || room.code?.toLowerCase().includes('roof')) {
        targetY = 6.0;
      } else {
        targetY = 0.0;
      }
    }

    setPosX(Number(targetX.toFixed(2)));
    setPosY(Number(targetY.toFixed(2)));
    setPosZ(Number(targetZ.toFixed(2)));

    if (bimViewerRef?.current?.moveElementToPosition) {
      await bimViewerRef.current.moveElementToPosition({ x: targetX, y: targetY, z: targetZ });
    } else if (bimViewerRef?.current?.updateGizmoPosition) {
      bimViewerRef.current.updateGizmoPosition({ x: targetX, y: targetY, z: targetZ });
    }

    setFeedbackMsg(`Objeto trasladado a: ${label}`);
    setTimeout(() => setFeedbackMsg(''), 3500);
  };

  // Devolver al Espacio Oficial Asignado
  const handleQuickReturn = async () => {
    const targetId = existingAssetId || selectedElement?.guid;
    if (targetId) {
      try {
        await returnAsset(targetId);
        setPosX(origX);
        setPosY(origY);
        setPosZ(origZ);
        setCurrentSpace(originSpace);
        setAssetStatus('DISPONIBLE');
        setAssignedTo('');
        if (isGizmoActive && bimViewerRef?.current?.disableGizmo) {
          bimViewerRef.current.disableGizmo();
          setIsGizmoActive(false);
        }
        if (bimViewerRef?.current?.moveElementToPosition) {
          await bimViewerRef.current.moveElementToPosition({ x: origX, y: origY, z: origZ });
        }
        if (bimViewerRef?.current?.reloadAssets) {
          bimViewerRef.current.reloadAssets();
        }
        loadHistory(targetId);
        setFeedbackMsg(`Retorno completado al aula asignada: ${originSpace}`);
        setTimeout(() => setFeedbackMsg(''), 4000);
        return;
      } catch (e) {
        console.error(e);
      }
    }
    setPosX(origX);
    setPosY(origY);
    setPosZ(origZ);
    setCurrentSpace(originSpace);
    setAssetStatus('DISPONIBLE');
    if (isGizmoActive && bimViewerRef?.current?.disableGizmo) {
      bimViewerRef.current.disableGizmo();
      setIsGizmoActive(false);
    }
    if (bimViewerRef?.current?.moveElementToPosition) {
      bimViewerRef.current.moveElementToPosition({ x: origX, y: origY, z: origZ });
    }
    if (bimViewerRef?.current?.reloadAssets) {
      bimViewerRef.current.reloadAssets();
    }
    setFeedbackMsg(`Posición restablecida al origen.`);
    setTimeout(() => setFeedbackMsg(''), 3000);
  };

  // Fijar como Nueva Aula Oficial Permanente (Actualiza origen y base)
  const handleConfirmPermanentMove = async () => {
    const targetId = existingAssetId || selectedElement?.guid;
    if (targetId) {
      try {
        await reassignAsset(targetId, currentSpace);
        setOriginSpace(currentSpace);
        setOrigX(posX);
        setOrigY(posY);
        setOrigZ(posZ);
        setAssetStatus('DISPONIBLE');
        if (bimViewerRef?.current?.reloadAssets) {
          bimViewerRef.current.reloadAssets();
        }
        loadHistory(targetId);
        setFeedbackMsg(`Nueva aula oficial registrada: ${currentSpace}`);
        setTimeout(() => setFeedbackMsg(''), 4000);
        return;
      } catch (e) {
        console.error(e);
      }
    }
    setOriginSpace(currentSpace);
    setOrigX(posX);
    setOrigY(posY);
    setOrigZ(posZ);
    setAssetStatus('DISPONIBLE');
    setFeedbackMsg(`Aula oficial actualizada: ${currentSpace}. Guardar cambios.`);
    setTimeout(() => setFeedbackMsg(''), 4000);
  };

  // Revertir a un hito del historial (Útil para trazabilidad BLIR)
  const handleRevertToHistory = async (historyEntry) => {
    const targetId = existingAssetId || selectedElement?.guid;
    if (!targetId || !historyEntry.id) return;
    
    const confirmRevert = confirm(
      `¿Deseas revertir este objeto al estado del ${new Date(historyEntry.created_at).toLocaleString()}?\n` +
      `Ubicación: ${historyEntry.to_space || historyEntry.from_space}\n` +
      `Estado: ${historyEntry.to_status}`
    );
    if (!confirmRevert) return;

    try {
      const reverted = await revertAssetHistory(targetId, historyEntry.id);
      setCurrentSpace(reverted.current_space);
      setAssetStatus(reverted.status);
      setAssignedTo(reverted.assigned_to || '');
      setNotes(reverted.notes || '');
      if (reverted.position_x != null) {
        setPosX(reverted.position_x);
        setPosY(reverted.position_y);
        setPosZ(reverted.position_z);
        if (bimViewerRef?.current?.moveElementToPosition) {
          await bimViewerRef.current.moveElementToPosition({
            x: reverted.position_x,
            y: reverted.position_y,
            z: reverted.position_z
          });
        }
      }
      if (bimViewerRef?.current?.reloadAssets) {
        bimViewerRef.current.reloadAssets();
      }
      loadHistory(targetId);
      setFeedbackMsg(`Activo revertido exitosamente al registro histórico.`);
      setTimeout(() => setFeedbackMsg(''), 4000);
    } catch (e) {
      alert("Error al revertir activo: " + e.message);
    }
  };

  // Guardar Activo en Base de Datos
  const handleSaveAsset = async () => {
    if (!selectedElement?.guid) return alert("El elemento no tiene GUID válido.");
    setSavingAsset(true);
    try {
      const payload = {
        element_guid: selectedElement.guid,
        express_id: selectedElement.expressId || null,
        name: assetName || selectedElement.name || 'Activo BIM',
        category: selectedElement.type || 'IfcBuildingElement',
        origin_space: originSpace,
        current_space: currentSpace,
        status: assetStatus,
        assigned_to: assignedTo || null,
        notes: notes || null,
        position_x: posX,
        position_y: posY,
        position_z: posZ,
        original_position_x: origX,
        original_position_y: origY,
        original_position_z: origZ
      };

      const saved = await saveAsset(payload);
      setExistingAssetId(saved.id);
      loadHistory(saved.id || selectedElement.guid);
      setFeedbackMsg('Cambios guardados correctamente en inventario BLIR');
      setTimeout(() => setFeedbackMsg(''), 3500);

      if (bimViewerRef?.current?.reloadAssets) {
        bimViewerRef.current.reloadAssets();
      }
      if (onAssetSaved) onAssetSaved(saved);
    } catch (e) {
      console.error(e);
      alert("Error al guardar activo en la base de datos: " + e.message);
    } finally {
      setSavingAsset(false);
    }
  };

  const handleConfirmBind = async () => {
    if (!selectedSensorId) return alert("Selecciona un sensor");
    const modelId = models.length > 0 ? models[0].id : null;
    if (!modelId) return alert("No hay modelos registrados en el sistema.");
    
    setBindingLoading(true);
    try {
      await createBinding(
        modelId,
        selectedSensorId,
        selectedElement.guid || 'IFC-ELEMENT',
        selectedElement.point ? { x: selectedElement.point.x, y: selectedElement.point.y, z: selectedElement.point.z } : null
      );
      alert(`Sensor vinculado con éxito a este elemento.`);
      setShowBindModal(false);
      if (onSensorBound) onSensorBound();
    } catch (e) {
      console.error(e);
      alert("Error al vincular el sensor.");
    } finally {
      setBindingLoading(false);
    }
  };

  if (!selectedElement) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-text-muted p-6 bg-surface">
        <div className="w-12 h-12 rounded-xl bg-surface-alt flex items-center justify-center text-uc-blue mb-3 border border-border shadow-xs">
          <span className="material-symbols-outlined text-[26px]">touch_app</span>
        </div>
        <p className="text-xs text-center font-bold text-text">Ningún elemento seleccionado</p>
        <p className="text-[11px] text-center text-text-muted mt-1 max-w-[270px] leading-relaxed">
          Haz clic en cualquier objeto en el modelo 3D para consultar su asignación, emitir su código QR o gestionar traslados.
        </p>
      </div>
    );
  }

  const { guid, name, type, properties, layer, point } = selectedElement;
  const isIoTSensor = layer && layer.includes('Sensor IoT');
  const activeStatusCfg = STATUS_CONFIG[assetStatus] || STATUS_CONFIG.DISPONIBLE;
  const isOutOfPlace = currentSpace !== originSpace;

  return (
    <div className="h-full flex flex-col bg-surface overflow-hidden">
      
      {/* HEADER DEL PANEL */}
      <div className="p-3 border-b border-border bg-surface-alt shrink-0">
        <div className="flex items-start justify-between gap-2 mb-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-uc-blue text-white flex items-center justify-center shrink-0 shadow-xs">
              <span className="material-symbols-outlined text-[18px]">
                {activeStatusCfg.icon}
              </span>
            </div>
            <div className="min-w-0">
              <h3 className="font-bold text-xs text-text leading-tight truncate" title={assetName || name}>
                {assetName || name || 'Activo Arquitectónico'}
              </h3>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10px] font-mono text-uc-blue truncate max-w-[120px]">
                  {type || 'IfcBuildingElement'}
                </span>
                <span className={`inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-semibold rounded-full border ${activeStatusCfg.badge}`}>
                  <span className={`w-1.5 h-1.5 rounded-full ${activeStatusCfg.dot}`} />
                  <span>{activeStatusCfg.label}</span>
                </span>
              </div>
            </div>
          </div>

          {/* Botón Enfocar Cámara */}
          <button
            type="button"
            onClick={() => {
              if (point && bimViewerRef?.current?.focusTarget) {
                bimViewerRef.current.focusTarget(point);
              } else if (bimViewerRef?.current?.focusSelection) {
                bimViewerRef.current.focusSelection();
              }
            }}
            className="p-1.5 rounded-lg bg-white hover:bg-slate-50 border border-border text-text hover:text-uc-blue transition-colors shadow-2xs flex items-center gap-1 text-[11px] font-medium shrink-0"
            title="Centrar y enfocar cámara en este elemento"
          >
            <span className="material-symbols-outlined text-[15px]">filter_center_focus</span>
            <span className="hidden sm:inline">Enfocar</span>
          </button>
        </div>

        {/* Pestañas del Panel */}
        <div className="flex bg-border/40 p-0.5 rounded-lg text-xs mt-2">
          <button
            onClick={() => setPanelTab('asset')}
            className={`flex-1 py-1.5 px-2 font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${
              panelTab === 'asset'
                ? 'bg-white text-uc-blue shadow-xs font-bold'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">inventory_2</span>
            <span>Activo & Traslados</span>
          </button>
          
          <button
            onClick={() => {
              setPanelTab('history');
              loadHistory(existingAssetId || guid);
            }}
            className={`flex-1 py-1.5 px-2 font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${
              panelTab === 'history'
                ? 'bg-white text-uc-blue shadow-xs font-bold'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">history</span>
            <span>Historial ({historyList.length})</span>
          </button>

          <button
            onClick={() => setPanelTab('bim')}
            className={`flex-1 py-1.5 px-2 font-medium rounded-md transition-all flex items-center justify-center gap-1.5 ${
              panelTab === 'bim'
                ? 'bg-white text-uc-blue shadow-xs font-bold'
                : 'text-text-secondary hover:text-text'
            }`}
          >
            <span className="material-symbols-outlined text-[15px]">dataset</span>
            <span>BIM / Sensor</span>
          </button>
        </div>
      </div>

      {/* FEEDBACK BANNER */}
      {feedbackMsg && (
        <div className="bg-emerald-50 border-b border-emerald-200 px-3 py-1.5 text-xs text-emerald-800 flex items-center gap-2 animate-fadeIn shrink-0">
          <span className="material-symbols-outlined text-[16px] text-emerald-600 shrink-0">check_circle</span>
          <span className="font-medium">{feedbackMsg}</span>
        </div>
      )}

      {/* PESTAÑA 1: GESTIÓN DE ACTIVO & TRASLADOS */}
      {panelTab === 'asset' && (
        <div className="flex-1 overflow-y-auto scrollbar-thin p-3 sm:p-3.5 space-y-3 sm:space-y-3.5 text-xs pb-20">
          
          {/* ETIQUETA QR & STICKER FÍSICO */}
          <div className="bg-white border border-border rounded-xl p-3 shadow-2xs space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-surface-alt border border-border text-uc-blue flex items-center justify-center shrink-0">
                  <span className="material-symbols-outlined text-[20px]">qr_code_2</span>
                </div>
                <div>
                  <h4 className="font-semibold text-xs text-text leading-tight">
                    Etiquetas & Códigos QR
                  </h4>
                  <p className="text-[10px] text-text-muted mt-0.5">
                    Fichas físicas imprimibles para identificación en aula.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowQrModal(true)}
                className="px-2 py-1.5 rounded-lg border border-border hover:bg-surface-alt text-text font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
                title="Ver e imprimir etiqueta de código QR para este mueble"
              >
                <span className="material-symbols-outlined text-[15px] text-uc-blue">qr_code</span>
                <span>Sticker Individual</span>
              </button>

              <button
                type="button"
                onClick={() => setShowRoomBatchModal(true)}
                className="px-2 py-1.5 rounded-lg bg-uc-blue hover:bg-blue-800 text-white font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs transition-colors"
                title={`Imprimir pliego completo de QR de todas las mesas del aula ${currentSpace}`}
              >
                <span className="material-symbols-outlined text-[15px]">grid_view</span>
                <span>Pliego del Aula</span>
              </button>
            </div>
          </div>

          {/* ALERTA DE UBICACIÓN */}
          {isOutOfPlace ? (
            <div className="bg-amber-50/80 border border-amber-300 rounded-xl p-3 space-y-2">
              <div className="flex items-start gap-2">
                <span className="material-symbols-outlined text-[18px] text-amber-700 shrink-0 mt-0.5">notification_important</span>
                <div>
                  <h4 className="font-bold text-xs text-amber-950">
                    Objeto fuera de su aula oficial
                  </h4>
                  <p className="text-[11px] text-amber-900 mt-0.5 leading-snug">
                    Aula oficial: <strong>{originSpace}</strong><br />
                    Ubicación actual: <strong>{currentSpace}</strong>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button
                  type="button"
                  onClick={handleQuickReturn}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 text-[11px] transition-colors"
                  title="Devolver inmediatamente a su aula oficial"
                >
                  <span className="material-symbols-outlined text-[14px]">undo</span>
                  <span>Devolver a Origen</span>
                </button>

                <button
                  type="button"
                  onClick={handleConfirmPermanentMove}
                  className="bg-white hover:bg-slate-50 border border-amber-400 text-amber-950 font-semibold py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 text-[11px] transition-colors"
                  title="Establecer esta aula como la nueva ubicación oficial"
                >
                  <span className="material-symbols-outlined text-[14px] text-amber-700">home_pin</span>
                  <span>Fijar como Oficial</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-surface-alt border border-border rounded-xl px-3 py-2 flex items-center gap-2 text-[11px] text-text-secondary">
              <span className="material-symbols-outlined text-[16px] text-emerald-600">verified</span>
              <span>Ubicación conforme en aula asignada: <strong>{originSpace}</strong></span>
            </div>
          )}

          {/* DATOS DEL ACTIVO */}
          <div className="bg-surface-alt border border-border rounded-xl p-3 space-y-2">
            <div>
              <label className="text-[11px] font-semibold text-text block mb-1">Nombre / Identificador:</label>
              <input
                type="text"
                value={assetName}
                onChange={e => setAssetName(e.target.value)}
                className="w-full bg-white border border-border rounded-lg px-2.5 py-1.5 text-xs text-text focus:border-uc-blue outline-none"
                placeholder="Nombre del activo..."
              />
            </div>
            <div className="flex justify-between items-center text-[10px] text-text-muted font-mono pt-1 border-t border-border/50">
              <span>GUID IFC:</span>
              <span className="select-all truncate max-w-[170px]" title={guid}>{guid}</span>
            </div>
          </div>

          {/* ESTADO OPERATIVO */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold text-text uppercase tracking-wider block">
                Estado Operativo:
              </label>
              <button
                type="button"
                onClick={() => setShowHelpInfo(!showHelpInfo)}
                className="text-[10px] text-uc-blue hover:underline flex items-center gap-0.5"
              >
                <span className="material-symbols-outlined text-[13px]">help_outline</span>
                <span>{showHelpInfo ? 'Ocultar' : 'Definición de estados'}</span>
              </button>
            </div>

            {showHelpInfo && (
              <div className="bg-surface-alt border border-border rounded-xl p-2.5 text-[11px] text-text-secondary space-y-1.5">
                <p><strong>Disponible:</strong> En su aula asignada y listo para uso regular.</p>
                <p><strong>En Préstamo Temporal:</strong> Trasladado transitoriamente a otra sala o profesor.</p>
                <p><strong>Nueva Asignación Permanente:</strong> Mudado oficialmente como nueva ubicación definitiva.</p>
                <p><strong>En Mantenimiento:</strong> Averiado o en taller de revisión técnica.</p>
                <p><strong>Fuera de Servicio:</strong> Retirado definitivamente del inventario.</p>
              </div>
            )}

            <div className="grid grid-cols-1 gap-1.5">
              {Object.entries(STATUS_CONFIG).map(([key, cfg]) => {
                const isSelected = assetStatus === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setAssetStatus(key)}
                    className={`flex items-start gap-2.5 p-2 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'bg-white border-uc-blue font-bold shadow-xs ring-1 ring-uc-blue text-text'
                        : 'bg-white border-border text-text-secondary hover:bg-surface-alt hover:text-text'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5 text-text-secondary">
                      {cfg.icon}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs leading-tight">{cfg.label}</span>
                      </div>
                      <p className="text-[10px] text-text-muted mt-0.5 leading-snug">{cfg.desc}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TRASLADO DE AULA */}
          <div className="bg-surface-alt border border-border rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-text uppercase tracking-wider flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-uc-blue">meeting_room</span>
                Trasladar a otro Espacio:
              </span>
              <span className="text-[10px] text-text-muted">Clic para mover</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 max-h-[130px] overflow-y-auto scrollbar-thin p-1 bg-white rounded-xl border border-border">
              {availableSpaces.map((room) => {
                const label = room.label || room.name;
                const isCurrent = currentSpace === label;
                const isOrigin = originSpace === label;
                const displayText = room.code && room.name && room.name !== room.code 
                  ? `${room.code} ${room.name}`
                  : label;
                
                return (
                  <button
                    key={room.guid || room.code || label}
                    type="button"
                    onClick={() => handleSelectSpace(room)}
                    className={`text-[11px] p-2 rounded-lg border transition-all text-left truncate flex flex-col justify-between ${
                      isCurrent
                        ? 'bg-uc-blue text-white border-uc-blue font-semibold shadow-xs'
                        : 'bg-surface-alt border-border text-text hover:border-uc-blue/50 hover:bg-white'
                    }`}
                    title={label}
                  >
                    <span className="truncate">{displayText}</span>
                    <div className="flex items-center gap-1 mt-1 text-[9px]">
                      {isOrigin && (
                        <span className={`px-1 rounded ${isCurrent ? 'bg-white/20 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
                          Oficial
                        </span>
                      )}
                      {isCurrent && !isOrigin && (
                        <span className="px-1 rounded bg-amber-400 text-amber-950 font-bold">
                          Actual
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1 border-t border-border/60">
              <div>
                <label className="text-[10px] text-text-secondary block mb-0.5">Aula Oficial Asignada:</label>
                <input
                  type="text"
                  value={originSpace}
                  onChange={e => setOriginSpace(e.target.value)}
                  className="w-full bg-white border border-border rounded-lg px-2 py-1 text-[11px] text-text outline-none focus:border-uc-blue"
                />
              </div>
              <div>
                <label className="text-[10px] text-text-secondary block mb-0.5">Ubicación Actual:</label>
                <input
                  type="text"
                  value={currentSpace}
                  onChange={e => setCurrentSpace(e.target.value)}
                  className={`w-full bg-white border rounded-lg px-2 py-1 text-[11px] text-text outline-none focus:border-uc-blue ${
                    isOutOfPlace ? 'border-amber-400 bg-amber-50/40' : 'border-border'
                  }`}
                />
              </div>
            </div>
          </div>

          {/* RESPONSABLE Y OBSERVACIONES */}
          <div className="bg-surface-alt border border-border rounded-xl p-3 space-y-2">
            <div>
              <label className="text-[10px] text-text-secondary block mb-1">
                Responsable / Custodio Actual:
              </label>
              <input
                type="text"
                value={assignedTo}
                onChange={e => setAssignedTo(e.target.value)}
                className="w-full bg-white border border-border rounded-lg px-2.5 py-1.5 text-xs text-text outline-none focus:border-uc-blue"
                placeholder="Nombre del docente o departamento..."
              />
            </div>
            <div>
              <label className="text-[10px] text-text-secondary block mb-1">Notas de Trazabilidad:</label>
              <textarea
                rows={2}
                value={notes}
                onChange={e => setNotes(e.target.value)}
                className="w-full bg-white border border-border rounded-lg px-2.5 py-1.5 text-xs text-text outline-none focus:border-uc-blue resize-none"
                placeholder="Motivo del movimiento o novedades..."
              />
            </div>
          </div>

          {/* POSICIÓN 3D Y GIZMO */}
          <div className="bg-surface-alt border border-border rounded-xl p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-text uppercase tracking-wider flex items-center gap-1">
                <span className="material-symbols-outlined text-[15px] text-slate-700">drag_pan</span>
                Manipulación en Visor 3D
              </span>
              <button
                type="button"
                onClick={toggleGizmo}
                className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  isGizmoActive
                    ? 'bg-uc-blue text-white shadow-xs'
                    : 'bg-white border border-border text-text hover:bg-slate-50'
                }`}
              >
                <span className="material-symbols-outlined text-[15px]">
                  {isGizmoActive ? 'videogame_asset' : 'touch_app'}
                </span>
                <span>{isGizmoActive ? 'Gizmo Activo' : 'Activar Gizmo'}</span>
              </button>
            </div>

            {isGizmoActive && (
              <div className="space-y-1.5 p-2 bg-white border border-border rounded-xl text-xs">
                <div className="grid grid-cols-2 gap-1 bg-surface-alt p-1 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => handleSetGizmoMode('translate')}
                    className={`py-1 px-2 rounded-md font-semibold flex items-center justify-center gap-1 transition-all ${
                      gizmoMode === 'translate'
                        ? 'bg-uc-blue text-white shadow-xs'
                        : 'text-text-secondary hover:text-text'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">open_with</span>
                    <span>Trasladar</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSetGizmoMode('rotate')}
                    className={`py-1 px-2 rounded-md font-semibold flex items-center justify-center gap-1 transition-all ${
                      gizmoMode === 'rotate'
                        ? 'bg-uc-blue text-white shadow-xs'
                        : 'text-text-secondary hover:text-text'
                    }`}
                  >
                    <span className="material-symbols-outlined text-[14px]">sync</span>
                    <span>Rotar</span>
                  </button>
                </div>
                <p className="text-[10px] text-text-muted leading-tight">
                  Arrastra los ejes o aros en el visor para ajustar la posición precisa del objeto.
                </p>
              </div>
            )}

            {/* Inputs de coordenadas X, Y, Z */}
            <div className="grid grid-cols-3 gap-1.5 font-mono text-[11px]">
              <div className="bg-white border border-border rounded-lg p-1.5">
                <div className="flex justify-between items-center text-[10px] text-text-secondary font-semibold mb-0.5">
                  <span>X (m)</span>
                  <div className="flex gap-0.5">
                    <button onClick={() => handleAdjustCoord('x', -0.5)} className="px-1 bg-surface-alt hover:bg-border rounded">-</button>
                    <button onClick={() => handleAdjustCoord('x', 0.5)} className="px-1 bg-surface-alt hover:bg-border rounded">+</button>
                  </div>
                </div>
                <input
                  type="number"
                  step="0.1"
                  value={posX}
                  onChange={e => handleCoordChange('x', e.target.value)}
                  className="w-full text-xs font-semibold text-text outline-none"
                />
              </div>

              <div className="bg-white border border-border rounded-lg p-1.5">
                <div className="flex justify-between items-center text-[10px] text-text-secondary font-semibold mb-0.5">
                  <span>Y (m)</span>
                  <div className="flex gap-0.5">
                    <button onClick={() => handleAdjustCoord('y', -0.2)} className="px-1 bg-surface-alt hover:bg-border rounded">-</button>
                    <button onClick={() => handleAdjustCoord('y', 0.2)} className="px-1 bg-surface-alt hover:bg-border rounded">+</button>
                  </div>
                </div>
                <input
                  type="number"
                  step="0.1"
                  value={posY}
                  onChange={e => handleCoordChange('y', e.target.value)}
                  className="w-full text-xs font-semibold text-text outline-none"
                />
              </div>

              <div className="bg-white border border-border rounded-lg p-1.5">
                <div className="flex justify-between items-center text-[10px] text-text-secondary font-semibold mb-0.5">
                  <span>Z (m)</span>
                  <div className="flex gap-0.5">
                    <button onClick={() => handleAdjustCoord('z', -0.5)} className="px-1 bg-surface-alt hover:bg-border rounded">-</button>
                    <button onClick={() => handleAdjustCoord('z', 0.5)} className="px-1 bg-surface-alt hover:bg-border rounded">+</button>
                  </div>
                </div>
                <input
                  type="number"
                  step="0.1"
                  value={posZ}
                  onChange={e => handleCoordChange('z', e.target.value)}
                  className="w-full text-xs font-semibold text-text outline-none"
                />
              </div>
            </div>

            {/* Acciones de resolución rápida */}
            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={handleQuickReturn}
                className="bg-white hover:bg-slate-50 border border-border text-text font-medium py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 text-[11px] transition-colors"
                title="Restablecer posición al aula oficial"
              >
                <span className="material-symbols-outlined text-[14px]">undo</span>
                <span>Restablecer Origen</span>
              </button>

              <button
                type="button"
                onClick={handleConfirmPermanentMove}
                className="bg-white hover:bg-slate-50 border border-border text-uc-blue font-medium py-1.5 px-2 rounded-lg flex items-center justify-center gap-1 text-[11px] transition-colors"
                title="Fijar esta ubicación como permanente definitiva"
              >
                <span className="material-symbols-outlined text-[14px]">home_pin</span>
                <span>Fijar como Permanente</span>
              </button>
            </div>
          </div>

          {/* BOTÓN PRINCIPAL DE GUARDAR */}
          <div className="pt-2">
            <button
              type="button"
              onClick={handleSaveAsset}
              disabled={savingAsset}
              className="w-full bg-uc-blue hover:bg-blue-800 text-white font-bold py-2.5 px-4 rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all active:scale-[0.99] disabled:opacity-50 text-xs"
            >
              <span className="material-symbols-outlined text-[18px]">
                {savingAsset ? 'sync' : 'save'}
              </span>
              <span>{savingAsset ? 'Guardando en BD...' : 'Guardar Estado y Ubicación'}</span>
            </button>
          </div>
        </div>
      )}

      {/* PESTAÑA 2: HISTORIAL DE TRAZABILIDAD (BLIR) */}
      {panelTab === 'history' && (
        <div className="flex-1 overflow-y-auto scrollbar-thin p-3.5 space-y-3 text-xs pb-20">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-text uppercase tracking-wider flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-uc-blue">timeline</span>
              Línea de Tiempo del Activo:
            </span>
            <button
              type="button"
              onClick={() => loadHistory(existingAssetId || guid)}
              className="text-[11px] text-uc-blue hover:underline flex items-center gap-1"
            >
              <span className="material-symbols-outlined text-[13px]">refresh</span>
              <span>Actualizar</span>
            </button>
          </div>

          <p className="text-[11px] text-text-muted leading-relaxed">
            Registro cronológico de movimientos, préstamos y cambios de asignación. Puedes revertir el activo a cualquiera de estos puntos.
          </p>

          {loadingHistory ? (
            <div className="p-6 text-center text-text-muted">
              <div className="w-5 h-5 border-2 border-uc-blue border-t-transparent rounded-full animate-spin mx-auto mb-2" />
              <span>Cargando registros históricos...</span>
            </div>
          ) : historyList.length === 0 ? (
            <div className="p-6 text-center text-text-muted border border-dashed border-border rounded-xl bg-surface-alt space-y-1">
              <span className="material-symbols-outlined text-[24px] text-text-muted">history_toggle_off</span>
              <p className="font-semibold text-xs text-text">Sin eventos registrados aún</p>
              <p className="text-[11px]">Los cambios de aula, préstamos y devoluciones quedarán grabados aquí automáticamente al pulsar Guardar.</p>
            </div>
          ) : (
            <div className="relative pl-4 space-y-3 border-l-2 border-border/80 ml-2">
              {historyList.map((entry) => {
                const dateStr = new Date(entry.created_at).toLocaleString('es-EC', {
                  day: '2-digit', month: '2-digit', year: 'numeric',
                  hour: '2-digit', minute: '2-digit'
                });

                return (
                  <div key={entry.id} className="relative group bg-white border border-border rounded-xl p-3 shadow-2xs hover:border-uc-blue/40 transition-colors">
                    {/* Punto en la línea de tiempo */}
                    <div className="absolute -left-[23px] top-3.5 w-3 h-3 rounded-full bg-white border-2 border-uc-blue" />

                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] font-mono text-text-muted">{dateStr}</span>
                          <span className="px-1.5 py-0.2 text-[9px] font-bold uppercase rounded bg-surface-alt border border-border text-text">
                            {entry.action_type}
                          </span>
                        </div>
                        <h4 className="font-semibold text-xs text-text mt-1">
                          {entry.description}
                        </h4>
                      </div>

                      {/* Botón Funcional de Reversión */}
                      <button
                        type="button"
                        onClick={() => handleRevertToHistory(entry)}
                        className="p-1 px-2 rounded-lg bg-surface-alt hover:bg-blue-50 border border-border hover:border-blue-300 text-text hover:text-uc-blue text-[10px] font-semibold flex items-center gap-1 transition-colors shrink-0"
                        title="Revertir este activo al estado y ubicación registrados en este momento"
                      >
                        <span className="material-symbols-outlined text-[13px]">history</span>
                        <span>Revertir</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 mt-2 pt-2 border-t border-border/50 text-[10px] text-text-secondary">
                      <div>
                        <span className="text-text-muted block">Espacio:</span>
                        <strong className="text-text truncate block">{entry.to_space || entry.from_space || 'N/A'}</strong>
                      </div>
                      <div>
                        <span className="text-text-muted block">Estado:</span>
                        <strong className="text-text truncate block">{entry.to_status || 'N/A'}</strong>
                      </div>
                    </div>

                    {entry.assigned_to && (
                      <p className="text-[10px] text-text-muted mt-1">
                        Responsable: <strong className="text-text">{entry.assigned_to}</strong>
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* PESTAÑA 3: PROPIEDADES BIM & SENSORES */}
      {panelTab === 'bim' && (
        <div className="flex-1 overflow-y-auto scrollbar-thin p-3.5 space-y-3.5 text-xs">
          <div className="bg-white rounded-xl p-3 border border-border space-y-2 shadow-2xs">
            <div className="flex justify-between items-center text-xs">
              <span className="text-text-secondary">GUID IFC:</span>
              <span className="font-mono text-text font-medium select-all">{guid || 'N/A'}</span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-text-secondary">Capa:</span>
              <span className="font-mono text-text font-medium text-[11px] truncate max-w-[150px]" title={layer}>
                {layer || 'Desconocida'}
              </span>
            </div>
            <div className="flex justify-between items-center text-xs">
              <span className="text-text-secondary">Categoría:</span>
              <span className="font-mono text-uc-blue font-semibold">{type || 'IfcBuildingElement'}</span>
            </div>
          </div>

          {!isIoTSensor && point && (
            <div>
              <button
                onClick={() => setShowBindModal(true)}
                className="w-full bg-slate-800 hover:bg-slate-900 text-white text-xs font-semibold py-2 px-3 rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition-all"
              >
                <span className="material-symbols-outlined text-[16px]">sensors</span>
                <span>Vincular Sensor IoT a este Elemento</span>
              </button>
            </div>
          )}

          {showBindModal && (
            <div className="p-3 bg-surface-alt border border-border rounded-xl text-xs space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-bold text-text flex items-center gap-1">
                  <span className="material-symbols-outlined text-[16px] text-uc-blue">sensors</span>
                  Vincular Sensor IoT
                </span>
                <button onClick={() => setShowBindModal(false)} className="text-text-muted hover:text-black">
                  <span className="material-symbols-outlined text-[14px]">close</span>
                </button>
              </div>
              <label className="block text-[11px] text-text-secondary">Selecciona el Sensor IoT:</label>
              <select 
                className="w-full border border-border rounded-lg p-1.5 bg-white text-xs text-text"
                value={selectedSensorId}
                onChange={e => setSelectedSensorId(e.target.value)}
              >
                {sensors.map(s => (
                  <option key={s.id} value={s.id}>{s.sensor_code} ({s.type}) - {s.description}</option>
                ))}
              </select>
              <div className="flex gap-2 pt-1">
                <button
                  onClick={handleConfirmBind}
                  disabled={bindingLoading}
                  className="flex-1 bg-uc-blue hover:bg-blue-800 text-white font-medium py-1.5 px-2 rounded-lg shadow-sm disabled:opacity-50"
                >
                  {bindingLoading ? 'Guardando...' : 'Confirmar'}
                </button>
                <button
                  onClick={() => setShowBindModal(false)}
                  className="px-3 py-1.5 bg-white border border-border rounded-lg hover:bg-surface"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}

          {/* Property Sets */}
          <div>
            <h4 className="text-xs font-bold text-text uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <span className="material-symbols-outlined text-[16px] text-slate-700">dataset</span>
              Propiedades (Property Sets)
            </h4>
            
            {properties && Object.keys(properties).length > 0 ? (
              <div className="space-y-1.5">
                {Object.entries(properties).map(([key, value]) => (
                  <div key={key} className="flex flex-col bg-surface-alt border border-border rounded-lg p-2 hover:bg-border/30 transition-colors">
                    <span className="text-[10px] text-text-secondary font-mono">{key}</span>
                    <span className="text-xs text-text font-medium break-words mt-0.5">{String(value)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="text-center p-4 text-text-muted text-xs border border-dashed border-border rounded-lg bg-surface-alt">
                No se encontraron propiedades PSet adicionales para este elemento.
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL DE CÓDIGO QR Y ETIQUETA ADHESIVA INDIVIDUAL */}
      {showQrModal && (
        <QrCodeModal
          asset={{
            guid,
            name: assetName || name,
            origin_space: originSpace,
            current_space: currentSpace,
            status: assetStatus,
            type: type || 'IfcBuildingElement'
          }}
          onClose={() => setShowQrModal(false)}
        />
      )}

      {/* MODAL DE PLIEGO MASIVO DE QR POR AULA */}
      {showRoomBatchModal && (
        <RoomBatchQrModal
          initialRoom={currentSpace}
          onClose={() => setShowRoomBatchModal(false)}
        />
      )}
    </div>
  );
}
