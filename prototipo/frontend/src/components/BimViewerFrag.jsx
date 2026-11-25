import React, { useEffect, useRef, forwardRef, useImperativeHandle, useState } from 'react';
import * as THREE from 'three';
import * as OBC from '@thatopen/components';
import * as OBCF from '@thatopen/components-front';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import { fetchAssets, fetchIfcSpaces } from '../services/api';

const STATUS_COLORS = {
  DISPONIBLE: 0x10B981,     // Verde esmeralda
  PRESTADO: 0xF97316,       // Naranja
  MOVIDO: 0x8B5CF6,         // Púrpura
  REASIGNADO: 0x0284C7,     // Azul
  EN_MANTENIMIENTO: 0xEAB308,// Amarillo
  DE_BAJA: 0xEF4444         // Rojo
};

const STATUS_HEX = {
  DISPONIBLE: '#10B981',
  PRESTADO: '#F97316',
  MOVIDO: '#8B5CF6',
  REASIGNADO: '#0284C7',
  EN_MANTENIMIENTO: '#EAB308',
  DE_BAJA: '#EF4444'
};

function drawRoundRect(ctx, x, y, width, height, radius) {
  if (ctx.roundRect) {
    ctx.roundRect(x, y, width, height, radius);
  } else {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + width - radius, y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
    ctx.lineTo(x + width, y + height - radius);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
    ctx.lineTo(x + radius, y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

function createAssetLabelSprite(title, status, subtitle, hexColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 140;
  const ctx = canvas.getContext('2d');

  // Background rounded rectangle
  ctx.fillStyle = 'rgba(10, 14, 26, 0.92)';
  ctx.strokeStyle = hexColor;
  ctx.lineWidth = 4;
  
  ctx.beginPath();
  drawRoundRect(ctx, 4, 4, 504, 132, 16);
  ctx.fill();
  ctx.stroke();

  // Status badge pill
  ctx.fillStyle = hexColor;
  ctx.beginPath();
  drawRoundRect(ctx, 20, 18, 170, 34, 8);
  ctx.fill();

  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(status, 105, 42);

  // Title
  ctx.fillStyle = '#F3F4F6';
  ctx.font = 'bold 22px sans-serif';
  ctx.textAlign = 'left';
  const cleanTitle = title.length > 22 ? title.substring(0, 22) + '...' : title;
  ctx.fillText(cleanTitle, 205, 43);

  // Subtitle / Location
  ctx.fillStyle = '#D1D5DB';
  ctx.font = '17px sans-serif';
  ctx.fillText(subtitle, 24, 96);

  const texture = new THREE.CanvasTexture(canvas);
  texture.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({ map: texture, depthTest: false, transparent: true });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(4.0, 1.1, 1);
  return sprite;
}

/**
 * Extrae la geometría 3D real de un elemento IFC desde el modelo de fragmentos
 * devolviendo un THREE.Group con las mallas exactas del objeto.
 */
async function extractItemRealGeometry(model, localId, options = {}, allModels = []) {
  if (localId == null) return null;
  const modelsToTry = [];
  if (model) modelsToTry.push(model);
  if (Array.isArray(allModels)) {
    for (const m of allModels) {
      const mod = m.model || m;
      if (mod && !modelsToTry.includes(mod)) modelsToTry.push(mod);
    }
  }

  for (const m of modelsToTry) {
    try {
      if (!m.getItemsGeometry) continue;
      const rawGeoms = await m.getItemsGeometry([localId]);
      if (!rawGeoms || rawGeoms.length === 0) continue;
      const geomsList = (Array.isArray(rawGeoms) && Array.isArray(rawGeoms[0]))
        ? rawGeoms[0]
        : (Array.isArray(rawGeoms) ? rawGeoms : []);

      if (geomsList.length === 0) continue;

      const group = new THREE.Group();
      for (const gd of geomsList) {
        if (!gd.positions || gd.positions.length === 0) continue;
        const geo = new THREE.BufferGeometry();
        const posArray = gd.positions instanceof Float32Array ? gd.positions : new Float32Array(gd.positions);
        geo.setAttribute('position', new THREE.BufferAttribute(posArray, 3));

        if (gd.normals && gd.normals.length > 0) {
          const normArray = gd.normals instanceof Float32Array ? gd.normals : new Float32Array(gd.normals);
          geo.setAttribute('normal', new THREE.BufferAttribute(normArray, 3));
        } else {
          geo.computeVertexNormals();
        }

        if (gd.indices && gd.indices.length > 0) {
          const idxArray = (gd.indices instanceof Uint32Array || gd.indices instanceof Uint16Array)
            ? gd.indices
            : new Uint32Array(gd.indices);
          geo.setIndex(new THREE.BufferAttribute(idxArray, 1));
        }

        // Material fiel con sombreado PBR
        const mat = new THREE.MeshStandardMaterial({
          color: options.color || 0x84cc16,
          roughness: 0.35,
          metalness: 0.1,
          side: THREE.DoubleSide
        });

        const mesh = new THREE.Mesh(geo, mat);
        if (gd.transform) {
          const mat4 = new THREE.Matrix4();
          if (gd.transform.elements) {
            mat4.fromArray(gd.transform.elements);
          } else if (Array.isArray(gd.transform)) {
            mat4.fromArray(gd.transform);
          } else if (gd.transform instanceof THREE.Matrix4) {
            mat4.copy(gd.transform);
          }
          mesh.applyMatrix4(mat4);
        }
        if (m.object?.matrixWorld) {
          mesh.applyMatrix4(m.object.matrixWorld);
        }
        group.add(mesh);
      }

      if (group.children.length > 0) {
        return group;
      }
    } catch (err) {
      // Intentar el siguiente modelo candidato
    }
  }

  return null;
}

/**
 * BimViewer usando el motor de That Open Company (Fragments .frag)
 * Soporta modelos federados completos (.frag), nodos IoT y gestión de activos (préstamos y movimientos 3D).
 */
const BimViewer = forwardRef(function BimViewer(
  {
    selectedElementId,
    onElementSelect,
    activeLayers = { iot: true, assets: true },
    simHour = 12,
    renderMode = 'normal',
    activeProjectId
  },
  ref
) {
  const containerRef = useRef(null);
  const componentsRef = useRef(null);
  const worldRef = useRef(null);
  const fragmentsRef = useRef(null);
  const loadedModelsRef = useRef([]);
  const iotGroupRef = useRef(null);
  const assetsGroupRef = useRef(null);
  const selectionGroupRef = useRef(null);
  const buildingBoundsRef = useRef(null);
  const markerMapRef = useRef(new Map());
  const assetsMapRef = useRef(new Map());
  const reloadDevicesFnRef = useRef(null);
  const reloadAssetsFnRef = useRef(null);
  const transformControlsRef = useRef(null);
  const transformTargetMeshRef = useRef(null);
  const onGizmoMoveRef = useRef(null);
  const [loadStatus, setLoadStatus] = useState('Iniciando motor de fragmentos...');
  const [currentElevation, setCurrentElevation] = useState(0);
  const [ifcSpatialData, setIfcSpatialData] = useState({ storeys: [], spaces: [] });
  const ifcSpatialDataRef = useRef({ storeys: [], spaces: [] });
  const selectedElementInfoRef = useRef(null);
  const elementModelMapRef = useRef(new Map());
  const activeGizmoMeshRef = useRef(null);
  const activeGizmoOrigCenterRef = useRef(new THREE.Vector3());
  const hiddenModelItemsRef = useRef(new Map());
  const dirLightRef = useRef(null);
  const ambientLightRef = useRef(null);

  useImperativeHandle(ref, () => ({
    getFragmentsManager: () => fragmentsRef.current,
    reloadDevices: () => {
      if (reloadDevicesFnRef.current) reloadDevicesFnRef.current();
    },
    reloadAssets: () => {
      if (reloadAssetsFnRef.current) reloadAssetsFnRef.current();
    },
    elevateCamera: (deltaY = 1.5) => {
      const world = worldRef.current;
      if (!world?.camera?.controls) return;
      world.camera.controls.elevate(deltaY, true);
    },
    goToElevation: (targetY) => {
      const world = worldRef.current;
      if (!world?.camera?.controls) return;
      const target = new THREE.Vector3();
      world.camera.controls.getTarget(target);
      const deltaY = targetY - target.y;
      world.camera.controls.elevate(deltaY, true);
    },
    getCurrentElevation: () => currentElevation,
    setGizmoMode: (mode = 'translate') => {
      if (transformControlsRef.current) {
        transformControlsRef.current.setMode(mode);
      }
    },
    moveElementToPosition: async ({ x, y, z }) => {
      const sel = selectedElementInfoRef.current;
      if (sel && sel.model && sel.localId != null) {
        try {
          // 1. Ocultar el elemento en su posición original para no duplicarlo
          await sel.model.setVisible([sel.localId], false);
          hiddenModelItemsRef.current.set(sel.guid || `${sel.model.modelId}_${sel.localId}`, { model: sel.model, localId: sel.localId });
          if (fragmentsRef.current?.core) {
            await fragmentsRef.current.core.update(true);
          }

          // 2. Extraer o reutilizar la malla 3D real
          if (!activeGizmoMeshRef.current) {
            let realGroup = await extractItemRealGeometry(sel.model, sel.localId, { color: 0x84cc16 });
            let origCenter = new THREE.Vector3(x, y, z);
            if (realGroup) {
              const bbox = new THREE.Box3().setFromObject(realGroup);
              bbox.getCenter(origCenter);
            } else {
              let size = new THREE.Vector3(1.5, 0.85, 0.95);
              if (sel.model.getBoxes) {
                try {
                  const boxes = await sel.model.getBoxes([sel.localId]);
                  if (boxes && boxes.length > 0 && boxes[0].min && boxes[0].max) {
                    size.set(
                      Math.max(boxes[0].max.x - boxes[0].min.x, 0.4),
                      Math.max(boxes[0].max.y - boxes[0].min.y, 0.4),
                      Math.max(boxes[0].max.z - boxes[0].min.z, 0.4)
                    );
                  }
                } catch (e) {}
              }
              const bGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
              const bMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.35 });
              realGroup = new THREE.Group();
              const m = new THREE.Mesh(bGeo, bMat);
              m.position.set(x, y + size.y / 2, z);
              realGroup.add(m);
            }
            activeGizmoOrigCenterRef.current.copy(origCenter);
            activeGizmoMeshRef.current = realGroup;
            if (assetsGroupRef.current) {
              assetsGroupRef.current.add(realGroup);
            }
          }

          // 3. Trasladar el clon 3D inmediatamente al espacio destino
          if (activeGizmoMeshRef.current && activeGizmoOrigCenterRef.current) {
            const c = activeGizmoOrigCenterRef.current;
            activeGizmoMeshRef.current.position.set(x - c.x, y - c.y, z - c.z);
            activeGizmoMeshRef.current.visible = true;
          }

          // 4. Mover el halo luminoso y el cursor de impacto 3D
          if (selectionGroupRef.current) {
            selectionGroupRef.current.position.set(x, y + 0.05, z);
            selectionGroupRef.current.visible = true;
          }

          // 5. Si el Gizmo está en pantalla, sincronizar su punto de pivote
          if (transformTargetMeshRef.current) {
            transformTargetMeshRef.current.position.set(x, y, z);
          }

          // 6. Centrar la cámara suavemente sobre el espacio destino para verificar la llegada
          if (worldRef.current?.camera?.controls) {
            worldRef.current.camera.controls.moveTo(x, y + 1.2, z, true);
          }
        } catch (e) {
          console.warn("Error trasladando objeto al espacio seleccionado:", e);
        }
      }
    },
    enableGizmo: async (position, onMove) => {
      if (!transformControlsRef.current || !transformTargetMeshRef.current || !worldRef.current?.renderer) return;
      const tc = transformControlsRef.current;
      const canvas = worldRef.current.renderer.three.domElement;
      
      transformTargetMeshRef.current.position.set(position.x, position.y, position.z);
      tc.attach(transformTargetMeshRef.current);
      if (tc.getHelper) tc.getHelper().visible = true;
      tc.enabled = true;
      try {
        tc.connect(canvas);
      } catch (e) {}

      // Si hay un elemento seleccionado, extraer su geometría real, ocultar el original en el modelo, y mover el clon
      const sel = selectedElementInfoRef.current;
      if (sel && sel.model && sel.localId != null) {
        try {
          await sel.model.setVisible([sel.localId], false);
          hiddenModelItemsRef.current.set(sel.guid || `${sel.model.modelId}_${sel.localId}`, { model: sel.model, localId: sel.localId });
          if (fragmentsRef.current?.core) {
            await fragmentsRef.current.core.update(true);
          }

          if (!activeGizmoMeshRef.current) {
            let realGroup = await extractItemRealGeometry(sel.model, sel.localId, { color: 0x84cc16 });
            let origCenter = new THREE.Vector3(position.x, position.y, position.z);
            if (realGroup) {
              const bbox = new THREE.Box3().setFromObject(realGroup);
              bbox.getCenter(origCenter);
            } else {
              let size = new THREE.Vector3(1.5, 0.85, 0.95);
              if (sel.model.getBoxes) {
                try {
                  const boxes = await sel.model.getBoxes([sel.localId]);
                  if (boxes && boxes.length > 0 && boxes[0].min && boxes[0].max) {
                    size.set(
                      Math.max(boxes[0].max.x - boxes[0].min.x, 0.4),
                      Math.max(boxes[0].max.y - boxes[0].min.y, 0.4),
                      Math.max(boxes[0].max.z - boxes[0].min.z, 0.4)
                    );
                  }
                } catch (e) {}
              }
              const bGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
              const bMat = new THREE.MeshStandardMaterial({ color: 0x84cc16, roughness: 0.35 });
              realGroup = new THREE.Group();
              const m = new THREE.Mesh(bGeo, bMat);
              m.position.set(position.x, position.y + size.y / 2, position.z);
              realGroup.add(m);
            }
            activeGizmoOrigCenterRef.current.copy(origCenter);
            realGroup.position.set(position.x - origCenter.x, position.y - origCenter.y, position.z - origCenter.z);
            activeGizmoMeshRef.current = realGroup;
            if (assetsGroupRef.current) {
              assetsGroupRef.current.add(realGroup);
            }
          }
        } catch (e) {
          console.warn("Error vinculando objeto al Gizmo:", e);
        }
      }

      onGizmoMoveRef.current = onMove;
    },
    disableGizmo: () => {
      if (transformControlsRef.current) {
        const tc = transformControlsRef.current;
        try {
          tc.disconnect();
        } catch (e) {}
        tc.detach();
        if (tc.getHelper) tc.getHelper().visible = false;
        tc.enabled = false;
      }
      onGizmoMoveRef.current = null;
      if (worldRef.current?.camera?.controls) {
        worldRef.current.camera.controls.enabled = true;
      }
    },
    updateGizmoPosition: (pos) => {
      if (transformTargetMeshRef.current) {
        transformTargetMeshRef.current.position.set(pos.x, pos.y, pos.z);
      }
      if (selectionGroupRef.current) {
        selectionGroupRef.current.position.set(pos.x, pos.y + 0.05, pos.z);
      }
      if (activeGizmoMeshRef.current && activeGizmoOrigCenterRef.current) {
        const c = activeGizmoOrigCenterRef.current;
        activeGizmoMeshRef.current.position.set(pos.x - c.x, pos.y - c.y, pos.z - c.z);
      }
    },
    selectRoof: () => {
      const world = worldRef.current;
      const bbox = buildingBoundsRef.current;
      if (!bbox || !world?.camera?.controls) return;
      const center = new THREE.Vector3();
      if (!bbox.isEmpty() && isFinite(bbox.min.x)) {
        bbox.getCenter(center);
      } else {
        center.set(0, 5, 0);
      }
      const maxY = isFinite(bbox.max.y) ? bbox.max.y : 12;
      world.camera.controls.setLookAt(
        center.x + 15,
        maxY + 12,
        center.z + 15,
        center.x,
        maxY,
        center.z,
        true
      );
      if (selectionGroupRef.current) {
        selectionGroupRef.current.position.set(center.x, maxY + 0.1, center.z);
        selectionGroupRef.current.visible = true;
      }

      // Obtener piso superior dinámicamente si existe en la jerarquía espacial
      const storeys = ifcSpatialDataRef.current?.storeys || [];
      const topStorey = storeys.length > 0 ? storeys[storeys.length - 1] : null;

      if (onElementSelect) {
        onElementSelect({
          expressId: topStorey?.express_id || 999999,
          guid: topStorey?.guid || 'ROOF-TOP-LEVEL',
          name: topStorey ? `Cubierta / Nivel Superior (${topStorey.name})` : 'Cubierta Superior (Techo Exterior)',
          type: 'IFCROOF',
          layer: 'Cubierta Exterior',
          point: { x: center.x, y: maxY, z: center.z },
          properties: {
            "Elemento BIM": topStorey ? `Nivel Superior: ${topStorey.name}` : "Cubierta Superior Exterior",
            "Categoría IFC": "IFCROOF",
            "GUID Global": topStorey?.guid || "ROOF-TOP-LEVEL",
            "Elevación (Altura)": `${maxY.toFixed(2)} m`,
            "Coordenadas 3D": `X: ${center.x.toFixed(2)}, Y: ${maxY.toFixed(2)}, Z: ${center.z.toFixed(2)}`,
            "Apto para Sensor": "ÓPTIMO (Techo exterior disponible para estación meteorológica / solar)"
          }
        });
      }
    },
    setCameraView: (viewMode) => {
      const world = worldRef.current;
      if (!world?.camera?.controls) return;
      const bbox = buildingBoundsRef.current;
      const center = new THREE.Vector3();
      let maxDim = 50;
      if (bbox && !bbox.isEmpty() && isFinite(bbox.min.x)) {
        bbox.getCenter(center);
        const size = new THREE.Vector3();
        bbox.getSize(size);
        maxDim = Math.max(size.x, size.y, size.z, 30);
      } else {
        world.camera.controls.getTarget(center);
      }
      if (!isFinite(center.x)) center.set(0, 5, 0);
      if (!isFinite(maxDim)) maxDim = 40;

      if (viewMode === 'top') {
        world.camera.controls.setLookAt(
          center.x, center.y + maxDim * 1.5, center.z,
          center.x, center.y, center.z,
          true
        );
      } else if (viewMode === 'front' || viewMode === 'south') {
        world.camera.controls.setLookAt(
          center.x, center.y + maxDim * 0.35, center.z + maxDim * 1.3,
          center.x, center.y + maxDim * 0.1, center.z,
          true
        );
      } else if (viewMode === 'iso') {
        world.camera.controls.setLookAt(
          center.x + maxDim * 0.85, center.y + maxDim * 0.7, center.z + maxDim * 0.85,
          center.x, center.y, center.z,
          true
        );
      } else if (viewMode === 'reset') {
        world.camera.controls.setLookAt(
          center.x + maxDim * 0.9, center.y + maxDim * 0.6, center.z + maxDim * 0.9,
          center.x, center.y, center.z,
          true
        );
      }
    },
    focusTarget: (point, distance = null) => {
      const world = worldRef.current;
      if (!world?.camera?.controls || !point) return;
      const currentPos = new THREE.Vector3();
      world.camera.controls.getPosition(currentPos);
      let dir = new THREE.Vector3().subVectors(currentPos, point).normalize();
      if (dir.lengthSq() < 0.01) dir.set(0.6, 0.45, 0.6).normalize();
      const dist = distance || Math.min(Math.max(currentPos.distanceTo(point) * 0.45, 3.5), 14);
      world.camera.controls.setLookAt(
        point.x + dir.x * dist,
        point.y + Math.max(dir.y * dist, 1.2),
        point.z + dir.z * dist,
        point.x,
        point.y,
        point.z,
        true
      );
    },
    focusSelection: () => {
      const sel = selectedElementInfoRef.current;
      if (sel?.point) {
        const world = worldRef.current;
        if (!world?.camera?.controls) return;
        const p = sel.point;
        const currentPos = new THREE.Vector3();
        world.camera.controls.getPosition(currentPos);
        let dir = new THREE.Vector3().subVectors(currentPos, p).normalize();
        if (dir.lengthSq() < 0.01) dir.set(0.6, 0.45, 0.6).normalize();
        const dist = 5.0;
        world.camera.controls.setLookAt(
          p.x + dir.x * dist,
          p.y + Math.max(dir.y * dist, 1.2),
          p.z + dir.z * dist,
          p.x,
          p.y,
          p.z,
          true
        );
      }
    },
    resetCamera: () => {
      const world = worldRef.current;
      if (!world?.camera?.controls) return;
      const bbox = buildingBoundsRef.current;
      const center = new THREE.Vector3();
      let maxDim = 50;
      if (bbox && !bbox.isEmpty() && isFinite(bbox.min.x)) {
        bbox.getCenter(center);
        const size = new THREE.Vector3();
        bbox.getSize(size);
        maxDim = Math.max(size.x, size.y, size.z, 30);
      } else {
        world.camera.controls.getTarget(center);
      }
      world.camera.controls.setLookAt(
        center.x + maxDim * 0.9,
        center.y + maxDim * 0.6,
        center.z + maxDim * 0.9,
        center.x,
        center.y,
        center.z,
        true
      );
    },
    flyToDevice: (deviceId) => {
      const marker = markerMapRef.current.get(deviceId);
      const world = worldRef.current;
      if (marker && world?.camera?.controls) {
        const p = marker.position;
        world.camera.controls.setLookAt(
          p.x + 12,
          p.y + 8,
          p.z + 12,
          p.x,
          p.y,
          p.z,
          true
        );
      }
    },
    flyToAsset: (guidOrId) => {
      const marker = assetsMapRef.current.get(guidOrId);
      const world = worldRef.current;
      if (marker && world?.camera?.controls) {
        const p = marker.position;
        world.camera.controls.setLookAt(
          p.x + 10,
          p.y + 7,
          p.z + 10,
          p.x,
          p.y + 0.5,
          p.z,
          true
        );
        if (selectionGroupRef.current) {
          selectionGroupRef.current.position.set(p.x, p.y + 0.1, p.z);
          selectionGroupRef.current.visible = true;
        }
      }
    }
  }));

  // Actualizar visibilidad de capas
  useEffect(() => {
    loadedModelsRef.current.forEach(m => {
        const isVisible = (activeLayers[m.id] !== false) && (!m.name || activeLayers[m.name] !== false);
        m.object.visible = isVisible;
    });
    if (iotGroupRef.current) {
      iotGroupRef.current.visible = activeLayers.iot !== false;
    }
    if (assetsGroupRef.current) {
      assetsGroupRef.current.visible = activeLayers.assets !== false;
    }
  }, [activeLayers]);

  // Función para aplicar modos de renderizado 3D (Normal, Rayos X, Wireframe)
  const applyRenderMode = (mode) => {
    if (!loadedModelsRef.current || loadedModelsRef.current.length === 0) return;

    loadedModelsRef.current.forEach(item => {
      if (!item.object) return;
      item.object.traverse(child => {
        if (child.isMesh && child.material) {
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          mats.forEach(mat => {
            // Guardar configuración original de fábrica del material
            if (!mat.userData.origSettings) {
              mat.userData.origSettings = {
                wireframe: Boolean(mat.wireframe),
                transparent: Boolean(mat.transparent),
                opacity: typeof mat.opacity === 'number' ? mat.opacity : 1.0,
                depthWrite: mat.depthWrite !== undefined ? mat.depthWrite : true
              };
            }

            const orig = mat.userData.origSettings;

            if (mode === 'wireframe') {
              mat.wireframe = true;
              mat.transparent = true;
              mat.opacity = 0.42;
              mat.depthWrite = true;
            } else if (mode === 'xray') {
              mat.wireframe = false;
              mat.transparent = true;
              mat.opacity = 0.22;
              mat.depthWrite = false;
            } else {
              // 'normal'
              mat.wireframe = orig.wireframe;
              mat.transparent = orig.transparent;
              mat.opacity = orig.opacity;
              mat.depthWrite = orig.depthWrite;
            }
            mat.needsUpdate = true;
          });
        }
      });
    });
  };

  // Reaccionar dinámicamente cuando el usuario cambia el modo de visualización
  useEffect(() => {
    applyRenderMode(renderMode);
  }, [renderMode]);

  // Iluminación solar física dinámica sincronizada con simHour
  useEffect(() => {
    const dirLight = dirLightRef.current;
    const ambientLight = ambientLightRef.current;
    if (!dirLight || !ambientLight) return;

    if (simHour >= 6 && simHour <= 18.5) {
      const sunRatio = (simHour - 6) / 12.5; // 0.0 (amanecer) a 1.0 (ocaso)
      const elevation = Math.sin(sunRatio * Math.PI); // cenit al mediodía
      const azimuth = (sunRatio - 0.5) * Math.PI; // -PI/2 a +PI/2
      const radius = 60;

      dirLight.position.set(
        Math.sin(azimuth) * radius,
        Math.max(elevation * radius, 6),
        Math.cos(azimuth) * radius * 0.5
      );

      if (elevation < 0.25) {
        // Amanecer / Atardecer: tono dorado cálido
        dirLight.color.setHex(0xFFA033);
        dirLight.intensity = 0.85 + elevation * 1.6;
        ambientLight.color.setHex(0xA89078);
        ambientLight.intensity = 0.5;
      } else {
        // Mediodía / Tarde: luz natural blanca diurna
        dirLight.color.setHex(0xFFFFFF);
        dirLight.intensity = 1.35;
        ambientLight.color.setHex(0xFFFFFF);
        ambientLight.intensity = 0.75;
      }
    } else {
      // Noche: iluminación nocturna de luna suave
      dirLight.position.set(0, 35, 0);
      dirLight.color.setHex(0x60A5FA);
      dirLight.intensity = 0.25;
      ambientLight.color.setHex(0x1E293B);
      ambientLight.intensity = 0.35;
    }
  }, [simHour]);

  // Cargar estructura espacial IFC dinámica (pisos y espacios)
  useEffect(() => {
    fetchIfcSpaces()
      .then(data => {
        if (data && (data.spaces?.length > 0 || data.storeys?.length > 0)) {
          ifcSpatialDataRef.current = data;
          setIfcSpatialData(data);
        }
      })
      .catch(err => console.warn('Error cargando estructura espacial IFC en visor:', err));
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let isDisposed = false;

    // Limpiar restos previos en el contenedor
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    // 1. Inicializar Components
    const components = new OBC.Components();
    componentsRef.current = components;

    const worlds = components.get(OBC.Worlds);
    const world = worlds.create();
    worldRef.current = world;

    world.scene = new OBC.SimpleScene(components);
    world.renderer = new OBC.SimpleRenderer(components, container);
    world.camera = new OBC.OrthoPerspectiveCamera(components);

    components.init();

    world.scene.setup();
    
    // Mejorar plano de corte de cámara para evitar Z-Fighting (titileo) en modelos grandes
    world.camera.three.near = 0.5;
    world.camera.three.far = 10000;
    world.camera.three.updateProjectionMatrix();

    // Controles de navegación estilo BIM profesional (Revit / CAD)
    const controls = world.camera.controls;
    controls.setLookAt(40, 30, 40, 0, 10, 0);

    // Mapeo robusto de controles de ratón:
    // Botón Izquierdo: ROTATE (Orbitar 360°)
    // Botón Derecho: TRUCK (Pan lateral y vertical)
    // Botón Central (Rueda presionada): TRUCK (Pan lateral y vertical estilo Revit/CAD)
    // Rueda (Scroll): DOLLY (Zoom suave al cursor)
    controls.mouseButtons.left = 1;   // CameraControls.ACTION.ROTATE
    controls.mouseButtons.right = 2;  // CameraControls.ACTION.TRUCK
    controls.mouseButtons.middle = 2; // CameraControls.ACTION.TRUCK
    controls.mouseButtons.wheel = 16; // CameraControls.ACTION.DOLLY

    controls.dollyToCursor = true;
    controls.infinityDolly = false;
    controls.minDistance = 0.8;
    controls.maxDistance = 10000;
    controls.truckSpeed = 2.0;
    controls.dollySpeed = 1.1;
    controls.azimuthRotateSpeed = 0.85;
    controls.polarRotateSpeed = 0.85;
    controls.smoothTime = 0.18;
    controls.draggingSmoothTime = 0.04;

    // Actualizar elevación vertical para el HUD y control de niveles
    const handleCameraElevChange = () => {
      const target = new THREE.Vector3();
      controls.getTarget(target);
      setCurrentElevation(Math.round(target.y * 10) / 10);
    };
    controls.addEventListener('update', handleCameraElevChange);

    // Inicializar Highlighter para que los elementos se iluminen al seleccionarlos o pasar el ratón
    const highlighter = components.get(OBCF.Highlighter);
    highlighter.setup({ world });
    highlighter.zoomToSelection = false;

    // Ajustar iluminación
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.75);
    ambientLightRef.current = ambientLight;
    world.scene.three.add(ambientLight);
    const dirLight = new THREE.DirectionalLight(0xffffff, 1.3);
    dirLight.position.set(25, 45, 25);
    dirLightRef.current = dirLight;
    world.scene.three.add(dirLight);

    // Grupo para sensores IoT
    const iotGroup = new THREE.Group();
    iotGroupRef.current = iotGroup;
    world.scene.three.add(iotGroup);

    // Grupo para activos gestionados (préstamos y movimientos)
    const assetsGroup = new THREE.Group();
    assetsGroupRef.current = assetsGroup;
    world.scene.three.add(assetsGroup);

    // TransformControls para mover objetos en 3D interactivamente (desconectado por defecto para no interferir con la navegación)
    const transformControls = new TransformControls(world.camera.three);
    transformControlsRef.current = transformControls;
    transformControls.size = 0.85;
    transformControls.setMode('translate');
    transformControls.enabled = false;

    const dummyGeo = new THREE.BoxGeometry(0.2, 0.2, 0.2);
    const dummyMat = new THREE.MeshBasicMaterial({ visible: false });
    const dummyMesh = new THREE.Mesh(dummyGeo, dummyMat);
    transformTargetMeshRef.current = dummyMesh;
    world.scene.three.add(dummyMesh);

    const gizmoHelper = transformControls.getHelper ? transformControls.getHelper() : transformControls;
    gizmoHelper.visible = false;
    world.scene.three.add(gizmoHelper);

    transformControls.addEventListener('dragging-changed', (event) => {
      if (world?.camera?.controls) {
        world.camera.controls.enabled = !event.value;
      }
    });

    transformControls.addEventListener('change', () => {
      if (dummyMesh && onGizmoMoveRef.current) {
        onGizmoMoveRef.current({
          x: dummyMesh.position.x,
          y: dummyMesh.position.y,
          z: dummyMesh.position.z
        });
      }
      if (selectionGroupRef.current && dummyMesh) {
        selectionGroupRef.current.position.set(dummyMesh.position.x, dummyMesh.position.y + 0.05, dummyMesh.position.z);
      }
      if (activeGizmoMeshRef.current && activeGizmoOrigCenterRef.current && dummyMesh) {
        const c = activeGizmoOrigCenterRef.current;
        activeGizmoMeshRef.current.position.set(
          dummyMesh.position.x - c.x,
          dummyMesh.position.y - c.y,
          dummyMesh.position.z - c.z
        );
        activeGizmoMeshRef.current.rotation.copy(dummyMesh.rotation);
      }
    });

    // Grupo para indicador visual de selección 3D (Pin y Aro luminoso)
    const selectionGroup = new THREE.Group();
    selectionGroup.visible = false;
    selectionGroupRef.current = selectionGroup;

    // Aro exterior brillante
    const selRingGeo = new THREE.RingGeometry(0.065, 0.09, 32);
    const selRingMat = new THREE.MeshBasicMaterial({
      color: 0x00E5FF,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85
    });
    const selRingMesh = new THREE.Mesh(selRingGeo, selRingMat);
    selRingMesh.rotation.x = -Math.PI / 2;
    selectionGroup.add(selRingMesh);

    // Esfera central brillante de impacto
    const selDotGeo = new THREE.SphereGeometry(0.025, 16, 16);
    const selDotMat = new THREE.MeshStandardMaterial({
      color: 0x00E5FF,
      emissive: 0x00E5FF,
      emissiveIntensity: 1
    });
    const selDotMesh = new THREE.Mesh(selDotGeo, selDotMat);
    selectionGroup.add(selDotMesh);

    // Línea de aguja vertical
    const selPinGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.2, 12);
    const selPinMat = new THREE.MeshBasicMaterial({ color: 0x00E5FF });
    const selPinMesh = new THREE.Mesh(selPinGeo, selPinMat);
    selPinMesh.position.y = 0.1;
    selectionGroup.add(selPinMesh);

    world.scene.three.add(selectionGroup);

    // 2. Inicializar FragmentsManager
    const fragments = components.get(OBC.FragmentsManager);
    fragmentsRef.current = fragments;

    const initEngineAndLoad = async () => {
      try {
        loadedModelsRef.current = [];
        elementModelMapRef.current.clear();
        hiddenModelItemsRef.current.clear();

        setLoadStatus('Iniciando motor de fragmentos...');
        const workerUrl = `${window.location.origin}/worker.mjs`;

        if (isDisposed) return;
        fragments.init(workerUrl);

        // Suscribir actualización de cámara para streaming de fragmentos
        // Guardado para evitar que el listener llame a fragments.core antes de que init() haya terminado
        try {
          if (world?.camera?.controls) {
            world.camera.controls.addEventListener('update', () => {
              if (fragments.initialized) {
                fragments.core.update().catch(() => {});
              }
            });
          }
        } catch (camErr) {
          console.warn("Nota inicializando controles de cámara:", camErr);
        }

        // 3. Cargar Modelos según Proyecto Activo (Fragments .frag de alta velocidad)
        setLoadStatus('Cargando gemelo digital...');
        const loadedModels = [];

        if (activeProjectId === 'demo-school') {
          // Preset: Edificio Escolar Demo
          setLoadStatus('Cargando Edificio Escolar (Demo)...');
          for (const fallbackName of ['school_arq.frag', 'school_str.frag']) {
            try {
              const r = await fetch(`/${fallbackName}`);
              if (r.ok && !isDisposed && fragments.initialized) {
                const buff = await r.arrayBuffer();
                if (isDisposed || !fragments.initialized) break;
                const cam = world?.camera?.three ?? null;
                const fragModel = await fragments.core.load(buff, {
                  modelId: fallbackName,
                  camera: cam
                });
                loadedModels.push(fragModel);
                loadedModelsRef.current.push({ object: fragModel.object, model: fragModel, id: fallbackName, name: fallbackName });
                world.scene.three.add(fragModel.object);
              }
            } catch(e) {
              console.warn("Error cargando preset demo:", fallbackName, e);
            }
          }
        } else {
          // Modelos desde BD (Facultad de Arquitectura u otros proyectos)
          let modelsList = [];
          try {
            const respModels = await fetch('/api/admin/models');
            if (respModels.ok) {
              modelsList = await respModels.json();
            }
          } catch(e) {}

          // Si hay activeProjectId, filtrar por ese modelo; si no, procesar todos los registrados
          const targetModels = activeProjectId 
            ? modelsList.filter(m => m.id === activeProjectId)
            : modelsList;

          const modelsToProcess = targetModels.length > 0 ? targetModels : modelsList;

          for (const m of modelsToProcess) {
            const path = m.frag_file_path || m.ifc_file_path;
            if (!path) continue;
            let filename = path.split(/[\\/]/).pop();

            // Si es un archivo .ifc, buscar su versión .frag compilada correspondiente
            if (filename.endsWith('.ifc')) {
              filename = filename.replace('.ifc', '.frag');
            }

            try {
              setLoadStatus(`Cargando geometría de ${m.name}...`);
              let r = await fetch(`/models/${filename}`);
              
              // Fallback local a facultad_arq.frag si aplica
              if (!r.ok && (filename.includes('b8b3c47f') || m.name?.toLowerCase().includes('arq'))) {
                r = await fetch('/facultad_arq.frag');
              }

              if (r.ok && !isDisposed && fragments.initialized) {
                const buff = await r.arrayBuffer();
                if (isDisposed || !fragments.initialized) break;
                const cam = world?.camera?.three ?? null;
                const fragModel = await fragments.core.load(buff, {
                  modelId: m.id,
                  camera: cam
                });
                loadedModels.push(fragModel);
                loadedModelsRef.current.push({ object: fragModel.object, model: fragModel, id: m.id, name: m.name });
                world.scene.three.add(fragModel.object);
              }
            } catch(e) {
              console.warn("Error cargando modelo .frag:", m.name, e);
            }
          }

          // Si no se pudo cargar ninguno de BD, usar fallback demostrativo
          if (loadedModels.length === 0) {
            for (const fallbackName of ['school_arq.frag', 'school_str.frag']) {
              try {
                const r = await fetch(`/${fallbackName}`);
                if (r.ok && !isDisposed && fragments.initialized) {
                  const buff = await r.arrayBuffer();
                  if (isDisposed || !fragments.initialized) break;
                  const cam = world?.camera?.three ?? null;
                  const fragModel = await fragments.core.load(buff, {
                    modelId: fallbackName,
                    camera: cam
                  });
                  loadedModels.push(fragModel);
                  loadedModelsRef.current.push({ object: fragModel.object, model: fragModel, id: fallbackName });
                  world.scene.three.add(fragModel.object);
                }
              } catch(e) {}
            }
          }
        }

        // 5. Calcular Bounding Box y centrar cámara con seguridad
        let bbox = new THREE.Box3();
        try {
          const bboxer = components.get(OBC.BoundingBoxer);
          if (bboxer) {
            bboxer.addFromModels(loadedModels, /.*/);
            const computedBox = bboxer.get();
            if (computedBox && !computedBox.isEmpty() && isFinite(computedBox.min.x)) {
              bbox.copy(computedBox);
            }
          }
        } catch (e) {
          // Fallback seguro a cálculo nativo Three.js
        }

        if (bbox.isEmpty() || !isFinite(bbox.min.x) || !isFinite(bbox.max.x)) {
          for (const m of loadedModels) {
             if (m.box && !m.box.isEmpty()) {
               bbox.union(m.box);
             } else if (m.object && m.object.children.length > 0) {
               bbox.expandByObject(m.object);
             }
          }
        }

        if (bbox.isEmpty() || !isFinite(bbox.min.x) || !isFinite(bbox.max.x)) {
           console.warn("Bounding box vacío o no numérico en modelos .frag, aplicando límites por defecto.");
           bbox.min.set(-25, 0, -25);
           bbox.max.set(25, 15, 25);
        }
        buildingBoundsRef.current = bbox;

        const center = new THREE.Vector3();
        const size = new THREE.Vector3();
        bbox.getCenter(center);
        bbox.getSize(size);
        let maxDim = Math.max(size.x, size.y, size.z);
        if (!isFinite(maxDim) || maxDim <= 1) maxDim = 40;
        if (!isFinite(center.x) || !isFinite(center.y) || !isFinite(center.z)) center.set(0, 5, 0);

        // Posicionar cámara antes de forzar el update de tiles con el centro exacto como target
        if (world?.camera?.controls) {
          world.camera.controls.setLookAt(
            center.x + maxDim * 0.9,
            center.y + maxDim * 0.6,
            center.z + maxDim * 0.9,
            center.x,
            center.y,
            center.z,
            false
          );
        }

        if (isDisposed) return;
        if (fragments.initialized) {
          await fragments.core.update(true);
        }

        // 6. Función para renderizar dispositivos IoT
        const renderIoTDevices = async () => {
          try {
            const respDevices = await fetch('/api/devices');
            if (!respDevices.ok) return;
            const devices = await respDevices.json();
            
            while (iotGroup.children.length > 0) {
              iotGroup.remove(iotGroup.children[0]);
            }
            markerMapRef.current.clear();

            devices.forEach((d, i) => {
              let posX, posY, posZ;
              if (d.coordinates && typeof d.coordinates.x === 'number') {
                posX = d.coordinates.x;
                posY = d.coordinates.y + 0.35;
                posZ = d.coordinates.z;
              } else {
                const sX = isFinite(size.x) ? size.x : 20;
                const sZ = isFinite(size.z) ? size.z : 20;
                const cX = isFinite(center.x) ? center.x : 0;
                const cZ = isFinite(center.z) ? center.z : 0;
                const mY = isFinite(bbox.max.y) ? bbox.max.y : 8;
                const offsetX = (Math.random() - 0.5) * sX * 0.35;
                const offsetZ = (Math.random() - 0.5) * sZ * 0.35;
                posX = cX + offsetX;
                posY = mY + 0.5 + (i * 0.2);
                posZ = cZ + offsetZ;
              }

              const markerContainer = new THREE.Group();
              markerContainer.position.set(posX, posY, posZ);

              const rawStatus = (d.status || 'ACTIVO').toUpperCase();
              const isDisabled = rawStatus === 'DESHABILITADO' || rawStatus === 'INACTIVO' || rawStatus === 'OFFLINE';
              const isMaint = rawStatus === 'MANTENIMIENTO';

              const color = isDisabled 
                ? 0x64748B 
                : isMaint 
                  ? 0xF59E0B 
                  : (d.category === 'Solar' ? 0xEAB308 : (d.category === 'Red' ? 0x001781 : 0x059669));

              const sphereGeo = new THREE.SphereGeometry(0.45, 20, 20);
              const sphereMat = new THREE.MeshStandardMaterial({
                color: color,
                emissive: color,
                emissiveIntensity: isDisabled ? 0.05 : (isMaint ? 0.4 : 0.8),
                roughness: isDisabled ? 0.85 : 0.2,
                metalness: 0.1
              });
              const sphereMesh = new THREE.Mesh(sphereGeo, sphereMat);
              markerContainer.add(sphereMesh);

              const ringGeo = new THREE.RingGeometry(0.55, 0.75, 24);
              const ringMat = new THREE.MeshBasicMaterial({
                color: color,
                side: THREE.DoubleSide,
                transparent: true,
                opacity: isDisabled ? 0.15 : 0.65
              });
              const ringMesh = new THREE.Mesh(ringGeo, ringMat);
              ringMesh.rotation.x = -Math.PI / 2;
              markerContainer.add(ringMesh);

              const lineGeo = new THREE.BufferGeometry().setFromPoints([
                new THREE.Vector3(0, 0, 0),
                new THREE.Vector3(0, -0.6, 0)
              ]);
              const lineMat = new THREE.LineBasicMaterial({ color: color, transparent: true, opacity: 0.5 });
              const line = new THREE.Line(lineGeo, lineMat);
              markerContainer.add(line);

              markerContainer.isIoTMarker = true;
              markerContainer.deviceData = {
                id: d.device_id,
                name: d.name,
                type: d.category,
                guid: d.ifc_global_id,
                desc: d.name,
                pos: { x: posX, y: posY, z: posZ }
              };
              sphereMesh.isIoTMarker = true;
              sphereMesh.deviceData = markerContainer.deviceData;

              iotGroup.add(markerContainer);
              markerMapRef.current.set(d.device_id, markerContainer);
            });
          } catch (e) {
            console.warn("Error cargando dispositivos IoT:", e);
          }
        };

        // 7. Función para renderizar Activos BIM Gestionados (Préstamos y Movimientos)
        const renderBimAssets = async () => {
          try {
            const assetsList = await fetchAssets();
            while (assetsGroup.children.length > 0) {
              assetsGroup.remove(assetsGroup.children[0]);
            }
            assetsMapRef.current.clear();
            activeGizmoMeshRef.current = null;

            // 1. Restaurar visibilidad de cualquier elemento previamente ocultado
            for (const { model, localId } of hiddenModelItemsRef.current.values()) {
              try {
                if (model && localId != null) {
                  await model.setVisible([localId], true);
                }
              } catch (e) {}
            }
            hiddenModelItemsRef.current.clear();

            for (const asset of assetsList) {
              if (asset.position_x == null || asset.position_y == null || asset.position_z == null) continue;

              const posX = asset.position_x;
              const posY = asset.position_y;
              const posZ = asset.position_z;
              const origX = asset.original_position_x ?? posX;
              const origY = asset.original_position_y ?? posY;
              const origZ = asset.original_position_z ?? posZ;

              // Buscar modelo y localId
              let foundModel = null;
              let foundLocalId = asset.express_id != null ? Number(asset.express_id) : null;

              if (asset.element_guid && elementModelMapRef.current.has(asset.element_guid)) {
                const info = elementModelMapRef.current.get(asset.element_guid);
                foundModel = info.model;
                if (info.localId != null) foundLocalId = info.localId;
              }

              if (!foundModel) {
                for (const m of loadedModelsRef.current) {
                  const model = m.model;
                  if (!model) continue;
                  if (asset.element_guid && model.getLocalIdsByGuids) {
                    try {
                      const idArray = await model.getLocalIdsByGuids([asset.element_guid]);
                      if (Array.isArray(idArray) && idArray[0] != null) {
                        foundModel = model;
                        foundLocalId = idArray[0];
                        elementModelMapRef.current.set(asset.element_guid, { model: foundModel, localId: foundLocalId });
                        break;
                      }
                    } catch (e) {}
                  }
                  if (!foundModel && foundLocalId != null && model.getItemsIds) {
                    try {
                      const ids = await model.getItemsIds();
                      if (ids && Array.isArray(ids) && ids.includes(foundLocalId)) {
                        foundModel = model;
                        elementModelMapRef.current.set(asset.element_guid || `item_${foundLocalId}`, { model: foundModel, localId: foundLocalId });
                        break;
                      }
                    } catch (e) {}
                  }
                }
              }

              // Fallback: si aún no está asignado, usar el modelo arquitectónico principal
              if (!foundModel && loadedModelsRef.current.length > 0) {
                foundModel = loadedModelsRef.current[0].model;
              }

              const isMoved = (asset.status !== 'DISPONIBLE') && 
                (asset.status === 'PRESTADO' || asset.status === 'MOVIDO' || asset.status === 'REASIGNADO' || Math.hypot(posX - origX, posZ - origZ) > 0.1);

              if (isMoved) {
                // Ocultar el objeto original en el modelo federado para no duplicarlo
                if (foundModel && foundLocalId != null) {
                  try {
                    foundModel.setVisible([foundLocalId], false);
                    hiddenModelItemsRef.current.set(asset.element_guid || `${foundModel.modelId}_${foundLocalId}`, { model: foundModel, localId: foundLocalId });
                  } catch (e) {}
                }

                const color = STATUS_COLORS[asset.status] || 0x84cc16;
                const hex = STATUS_HEX[asset.status] || '#84cc16';

                // Extraer la geometría real del objeto probando en los modelos activos
                let realMeshGroup = null;
                let origCenter = new THREE.Vector3(origX, origY, origZ);

                if (foundLocalId != null) {
                  realMeshGroup = await extractItemRealGeometry(foundModel, foundLocalId, { color }, loadedModelsRef.current);
                }

                if (realMeshGroup) {
                  const bbox = new THREE.Box3().setFromObject(realMeshGroup);
                  bbox.getCenter(origCenter);
                } else {
                  // Fallback dimensional acorde a la caja del objeto (no cubo 1x1 genérico)
                  let size = new THREE.Vector3(1.5, 0.85, 0.95);
                  if (foundModel && foundLocalId != null && foundModel.getBoxes) {
                    try {
                      const boxes = await foundModel.getBoxes([foundLocalId]);
                      if (boxes && boxes.length > 0 && boxes[0].min && boxes[0].max) {
                        size.set(
                          Math.max(boxes[0].max.x - boxes[0].min.x, 0.3),
                          Math.max(boxes[0].max.y - boxes[0].min.y, 0.3),
                          Math.max(boxes[0].max.z - boxes[0].min.z, 0.3)
                        );
                      }
                    } catch (e) {}
                  }
                  const bGeo = new THREE.BoxGeometry(size.x, size.y, size.z);
                  const bMat = new THREE.MeshStandardMaterial({ color, roughness: 0.35 });
                  realMeshGroup = new THREE.Group();
                  const m = new THREE.Mesh(bGeo, bMat);
                  m.position.set(origX, origY + size.y / 2, origZ);
                  realMeshGroup.add(m);
                  origCenter.set(origX, origY, origZ);
                }

                // Desplazar el clon exactamente a las nuevas coordenadas
                const dx = posX - origCenter.x;
                const dy = posY - origCenter.y;
                const dz = posZ - origCenter.z;
                realMeshGroup.position.set(dx, dy, dz);

                // Etiqueta flotante con Estado y Destino
                let subtitle = `Ubicación: ${asset.current_space || 'Zona Asignada'}`;
                if (asset.status === 'PRESTADO') {
                  subtitle = `Prestado a: ${asset.current_space || 'Otra Sala'}`;
                } else if (asset.status === 'REASIGNADO') {
                  subtitle = `Reasignado a: ${asset.current_space || 'Nueva Sala'}`;
                }
                const sprite = createAssetLabelSprite(asset.name, asset.status, subtitle, hex);
                sprite.position.set(origCenter.x, origCenter.y + 1.8, origCenter.z);
                realMeshGroup.add(sprite);

                // Aro base en el piso
                const ringGeo = new THREE.RingGeometry(0.7, 0.9, 32);
                const ringMat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.75 });
                const ringMesh = new THREE.Mesh(ringGeo, ringMat);
                ringMesh.rotation.x = -Math.PI / 2;
                ringMesh.position.set(origCenter.x, origCenter.y + 0.03, origCenter.z);
                realMeshGroup.add(ringMesh);

                // Curva de desplazamiento 3D si fue prestado desde otra sala
                if (asset.status === 'PRESTADO' && Math.hypot(posX - origX, posZ - origZ) > 0.4) {
                  const p1 = new THREE.Vector3(origX, origY + 0.1, origZ);
                  const dist = Math.hypot(posX - origX, posZ - origZ);
                  const midY = Math.max(origY, posY) + Math.min(dist * 0.25, 2.5);
                  const pMid = new THREE.Vector3((origX + posX) / 2, midY, (origZ + posZ) / 2);
                  const p2 = new THREE.Vector3(posX, posY + 0.1, posZ);

                  const curve = new THREE.QuadraticBezierCurve3(p1, pMid, p2);
                  const curveGeo = new THREE.BufferGeometry().setFromPoints(curve.getPoints(32));
                  const curveMat = new THREE.LineDashedMaterial({ color, dashSize: 0.5, gapSize: 0.3 });
                  const curveLine = new THREE.Line(curveGeo, curveMat);
                  curveLine.computeLineDistances();
                  assetsGroup.add(curveLine);
                }

                realMeshGroup.isAssetMarker = true;
                realMeshGroup.assetData = asset;
                assetsGroup.add(realMeshGroup);
                assetsMapRef.current.set(asset.element_guid, realMeshGroup);
              } else {
                // Si está DISPONIBLE y en su origen, garantizar que se vea normalmente en el modelo IFC
                if (foundModel && foundLocalId != null) {
                  try {
                    await foundModel.setVisible([foundLocalId], true);
                  } catch (e) {}
                }
              }
            }

            if (fragmentsRef.current?.core) {
              await fragmentsRef.current.core.update(true);
            }
          } catch (e) {
            console.warn("Error cargando activos BIM:", e);
          }
        };

        reloadDevicesFnRef.current = renderIoTDevices;
        reloadAssetsFnRef.current = renderBimAssets;
        
        await renderIoTDevices();
        await renderBimAssets();
        applyRenderMode(renderMode);

        setLoadStatus('');
      } catch (err) {
        console.error('Error cargando gemelo digital en formato Fragments:', err);
        setLoadStatus(`Error: ${err.message}`);
      }
    };

    initEngineAndLoad();

    // 8. Interacción de ratón y selección de elementos BIM / IoT / Activos
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    // Prevenir menú contextual al hacer clic derecho para permitir Pan fluido sin interrupciones
    const handleContextMenu = (e) => {
      e.preventDefault();
    };
    container.addEventListener('contextmenu', handleContextMenu);

    // Separación precisa de Clic (Selección) vs Arrastre (Orbitar / Paneo de cámara)
    const pointerStart = { x: 0, y: 0, time: 0, button: 0 };

    const handlePointerDown = (event) => {
      pointerStart.x = event.clientX;
      pointerStart.y = event.clientY;
      pointerStart.time = performance.now();
      pointerStart.button = event.button;
    };

    const handlePointerUp = async (event) => {
      // Solo seleccionar con clic izquierdo (botón 0)
      if (event.button !== 0 || pointerStart.button !== 0) return;

      const dx = event.clientX - pointerStart.x;
      const dy = event.clientY - pointerStart.y;
      const dist = Math.hypot(dx, dy);
      const elapsed = performance.now() - pointerStart.time;

      // Si el cursor se movió más de 6 píxeles o el usuario mantuvo presionado más de 450ms,
      // fue una operación de rotación/navegación de cámara, NO un clic de selección.
      if (dist > 6 || elapsed > 450) {
        return;
      }

      // Si el gizmo 3D está activo y siendo manipulado, ignorar selección
      if (transformControlsRef.current?.dragging) return;

      const rect = container.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, world.camera.three);
      
      // A. Verificar si se hace clic en un activo BIM gestionado
      const assetIntersects = raycaster.intersectObjects(assetsGroup.children, true);
      if (assetIntersects.length > 0) {
        let hitObj = assetIntersects[0].object;
        while (hitObj && !hitObj.assetData && hitObj.parent) {
          hitObj = hitObj.parent;
        }
        if (hitObj && hitObj.assetData) {
          const a = hitObj.assetData;
          selectionGroup.position.set(a.position_x, a.position_y + 0.05, a.position_z);
          selectionGroup.visible = true;

          // Si el gizmo está activo, actualizar su posición
          if (transformControlsRef.current && transformTargetMeshRef.current) {
            transformTargetMeshRef.current.position.set(a.position_x, a.position_y, a.position_z);
          }
          if (world?.camera?.controls) {
            world.camera.controls.setTarget(a.position_x, a.position_y, a.position_z, true);
          }

          if (onElementSelect) {
            onElementSelect({
              expressId: a.express_id || 0,
              guid: a.element_guid,
              name: a.name,
              type: a.category || 'IfcFurnishingElement',
              layer: `Activo BIM (${a.status})`,
              point: { x: a.position_x, y: a.position_y, z: a.position_z },
              originalPoint: { x: a.original_position_x, y: a.original_position_y, z: a.original_position_z },
              assetData: a,
              properties: {
                "Nombre Activo": a.name,
                "Estado": a.status,
                "Espacio Origen": a.origin_space,
                "Espacio Actual": a.current_space,
                "Responsable": a.assigned_to || "No asignado",
                "Observaciones": a.notes || "Sin notas",
                "GUID IFC": a.element_guid,
                "Coordenadas 3D": `X: ${a.position_x.toFixed(2)}, Y: ${a.position_y.toFixed(2)}, Z: ${a.position_z.toFixed(2)}`
              }
            });
          }
          return;
        }
      }

      // B. Verificar si se hace clic en un sensor IoT existente
      const iotIntersects = raycaster.intersectObjects(iotGroup.children, true);
      if (iotIntersects.length > 0) {
        let hitObj = iotIntersects[0].object;
        while (hitObj && !hitObj.deviceData && hitObj.parent) {
          hitObj = hitObj.parent;
        }
        if (hitObj && hitObj.deviceData) {
          const d = hitObj.deviceData;
          selectionGroup.position.set(d.pos.x, d.pos.y, d.pos.z);
          selectionGroup.visible = true;
          if (world?.camera?.controls) {
            world.camera.controls.setTarget(d.pos.x, d.pos.y, d.pos.z, true);
          }
          if (onElementSelect) {
            onElementSelect({
              expressId: 0,
              guid: d.guid,
              name: d.name,
              type: d.type === 'Solar' ? 'IfcEnergyConversionDevice' : (d.type === 'Red' ? 'IfcFlowController' : 'IfcSensor'),
              layer: `Sensor IoT (${d.type})`,
              point: d.pos,
              properties: {
                "ID Dispositivo": d.id,
                "Tipo de Red": d.type,
                "Descripción": d.desc,
                "Estado Telemetría": "EN LÍNEA",
                "Frecuencia": "1.0 Hz (WebSocket)",
                "Coordenadas BIM": `X: ${d.pos.x.toFixed(2)}, Y: ${d.pos.y.toFixed(2)}, Z: ${d.pos.z.toFixed(2)}`
              }
            });
          }
          return;
        }
      }

      // C. Intersectar con el modelo arquitectónico
      const modelMeshes = [];
      loadedModelsRef.current.forEach(m => {
        if (m.object && m.object.visible) modelMeshes.push(m.object);
      });

      let hitPoint = null;
      let pickedLocalId = null;
      let pickedModel = loadedModelsRef.current[0]?.model || null;

      // Intentar OBC Raycaster
      try {
        const raycasters = components.get(OBC.Raycasters);
        const caster = raycasters.get(world);
        if (caster) {
          const fragResult = await caster.castRay({ position: mouse });
          if (fragResult && fragResult.point) {
            hitPoint = fragResult.point;
            pickedLocalId = fragResult.localId;
            if (fragResult.fragments) pickedModel = fragResult.fragments;
          }
        }
      } catch (e) {}

      // Fallback a Three.js Raycaster sobre los meshes de fragmentos
      if (!hitPoint && modelMeshes.length > 0) {
        const intersects = raycaster.intersectObjects(modelMeshes, true);
        if (intersects.length > 0) {
          hitPoint = intersects[0].point;
        }
      }

      if (hitPoint) {
        selectionGroup.position.set(hitPoint.x, hitPoint.y + 0.05, hitPoint.z);
        selectionGroup.visible = true;
        if (world?.camera?.controls) {
          world.camera.controls.setTarget(hitPoint.x, hitPoint.y, hitPoint.z, true);
        }

        const bbox = buildingBoundsRef.current;
        const isNearRoof = bbox ? (hitPoint.y >= bbox.max.y - 2.8) : (hitPoint.y > 8);

        let categoryName = isNearRoof ? 'IFCROOF' : 'IFCFURNISHINGELEMENT';
        let elementName = isNearRoof ? 'Cubierta básica: Concrete Deck' : 'Mobiliario / Elemento Arquitectónico';
        let elementGuid = isNearRoof ? '1fIVuvFffDJRV_SJESOt8W' : `IFC-${Math.floor(Math.random() * 90000 + 10000)}`;

        if (pickedModel && pickedLocalId) {
          try {
            const highlighter = components.get(OBCF.Highlighter);
            highlighter.highlightByID('select', { [pickedModel.uuid]: new Set([pickedLocalId]) });
          } catch(e) { console.warn("Error en highlighter:", e); }
          try {
            const data = await pickedModel.getItemsData([pickedLocalId]);
            if (data && data.length > 0) {
              const item = data[0];
              if (item._category?.value) categoryName = item._category.value;
              if (item.Name?.value) elementName = item.Name.value;
              if (item._guid?.value) elementGuid = item._guid.value;
            }
          } catch (e) {}
        }

        selectedElementInfoRef.current = {
          model: pickedModel,
          localId: pickedLocalId,
          guid: elementGuid,
          point: hitPoint,
          name: elementName
        };
        if (elementGuid && pickedModel && pickedLocalId) {
          elementModelMapRef.current.set(elementGuid, { model: pickedModel, localId: pickedLocalId });
        }

        // Si ya existe un activo registrado con este GUID, adjuntar sus datos
        const existingAssetMarker = assetsMapRef.current.get(elementGuid);
        const existingAsset = existingAssetMarker?.assetData || null;

        // Determinar piso y espacio dinámicamente según la elevación y datos IFC
        const spatial = ifcSpatialDataRef.current;
        let detectedStoreyName = 'Nivel 1';
        let detectedSpaceName = 'A101 - Foyer';

        if (spatial?.storeys && spatial.storeys.length > 0) {
          let matchedStorey = spatial.storeys[0];
          for (const st of spatial.storeys) {
            if (hitPoint.y >= st.elevation - 0.6) {
              matchedStorey = st;
            }
          }
          detectedStoreyName = matchedStorey.name;
          const storeySpaces = (spatial.spaces || []).filter(s => s.storey === matchedStorey.name);
          if (storeySpaces.length > 0) {
            detectedSpaceName = storeySpaces[0].label;
          } else {
            detectedSpaceName = `${matchedStorey.name} (General)`;
          }
        } else {
          if (isNearRoof) {
            detectedStoreyName = 'Roof';
            detectedSpaceName = 'R301 - Roof';
          } else if (hitPoint.y >= 2.5) {
            detectedStoreyName = 'Level 2';
            detectedSpaceName = 'A201 - Hallway';
          } else {
            detectedStoreyName = 'Level 1';
            detectedSpaceName = 'A101 - Foyer';
          }
        }

        if (onElementSelect) {
          onElementSelect({
            expressId: pickedLocalId || (isNearRoof ? 186559 : 1001),
            guid: elementGuid,
            name: existingAsset ? existingAsset.name : elementName,
            type: existingAsset ? existingAsset.category : categoryName,
            layer: existingAsset ? `Activo BIM (${existingAsset.status})` : (isNearRoof ? 'Arquitectura (Cubiertas)' : 'Arquitectura'),
            point: { x: hitPoint.x, y: hitPoint.y, z: hitPoint.z },
            assetData: existingAsset,
            properties: {
              "Elemento BIM": elementName,
              "Categoría IFC": categoryName,
              "Global ID (IFC)": elementGuid,
              "Piso / Nivel IFC": detectedStoreyName,
              "Estado de Activo": existingAsset ? existingAsset.status : "NO REGISTRADO (Disponible)",
              "Espacio": existingAsset ? existingAsset.current_space : detectedSpaceName,
              "Elevación (Altura)": `${hitPoint.y.toFixed(2)} m`,
              "Coordenadas 3D": `X: ${hitPoint.x.toFixed(2)}, Y: ${hitPoint.y.toFixed(2)}, Z: ${hitPoint.z.toFixed(2)}`,
              "Apto para Sensor": isNearRoof ? 'ÓPTIMO (Techo / Cubierta exterior)' : 'SÍ (Superficie disponible)'
            }
          });
        }
      } else {
        selectionGroup.visible = false;
        try {
          const highlighter = components.get(OBCF.Highlighter);
          highlighter.clear('select');
        } catch(e) {}
        if (onElementSelect) onElementSelect(null);
      }
    };

    container.addEventListener('pointerdown', handlePointerDown);
    container.addEventListener('pointerup', handlePointerUp);

    // Doble clic: Volar de forma suave hacia cualquier elemento o punto del modelo 3D
    const handleDblClick = async (event) => {
      if (transformControlsRef.current?.dragging) return;
      const rect = container.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(mouse, world.camera.three);

      const focusPoint = (pt, dist = null) => {
        if (!world?.camera?.controls || !pt) return;
        const currentPos = new THREE.Vector3();
        world.camera.controls.getPosition(currentPos);
        let dir = new THREE.Vector3().subVectors(currentPos, pt).normalize();
        if (dir.lengthSq() < 0.01) dir.set(0.6, 0.45, 0.6).normalize();
        const d = dist || Math.min(Math.max(currentPos.distanceTo(pt) * 0.45, 3.5), 12);
        world.camera.controls.setLookAt(
          pt.x + dir.x * d,
          pt.y + Math.max(dir.y * d, 1.2),
          pt.z + dir.z * d,
          pt.x,
          pt.y,
          pt.z,
          true
        );
      };

      // 1. Activos BIM gestionados
      const assetHits = raycaster.intersectObjects(assetsGroup.children, true);
      if (assetHits.length > 0) {
        focusPoint(assetHits[0].point, 4.5);
        return;
      }

      // 2. Sensores IoT
      const iotHits = raycaster.intersectObjects(iotGroup.children, true);
      if (iotHits.length > 0) {
        focusPoint(iotHits[0].point, 4.0);
        return;
      }

      // 3. Fragments OBC Raycaster
      try {
        const raycasters = components.get(OBC.Raycasters);
        const caster = raycasters.get(world);
        if (caster) {
          const fragResult = await caster.castRay({ position: mouse });
          if (fragResult && fragResult.point) {
            focusPoint(fragResult.point);
            return;
          }
        }
      } catch (e) {}

      // 4. Model meshes fallback
      const modelMeshes = [];
      loadedModelsRef.current.forEach(m => {
        if (m.object && m.object.visible) modelMeshes.push(m.object);
      });
      if (modelMeshes.length > 0) {
        const hits = raycaster.intersectObjects(modelMeshes, true);
        if (hits.length > 0) {
          focusPoint(hits[0].point);
        }
      }
    };
    container.addEventListener('dblclick', handleDblClick);

    // 9. Navegación fluida con teclado (W, A, S, D, Flechas, Q, E) para desplazarse por el edificio
    const keysDown = new Set();
    let keyboardAnimFrame = null;

    const updateKeyboardMovement = () => {
      if (!world?.camera?.controls || isDisposed) return;
      const ctrl = world.camera.controls;
      const speed = keysDown.has('shift') ? 1.0 : 0.4;

      if (keysDown.has('w') || keysDown.has('arrowup')) ctrl.forward(speed, false);
      if (keysDown.has('s') || keysDown.has('arrowdown')) ctrl.forward(-speed, false);
      if (keysDown.has('a') || keysDown.has('arrowleft')) ctrl.truck(-speed, 0, false);
      if (keysDown.has('d') || keysDown.has('arrowright')) ctrl.truck(speed, 0, false);
      if (keysDown.has('e') || keysDown.has('pageup')) ctrl.elevate(speed, false);
      if (keysDown.has('q') || keysDown.has('pagedown')) ctrl.elevate(-speed, false);

      if (keysDown.size > 0) {
        keyboardAnimFrame = requestAnimationFrame(updateKeyboardMovement);
      } else {
        keyboardAnimFrame = null;
      }
    };

    const handleKeyDown = (e) => {
      const tag = document.activeElement?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'q', 'e', 'pageup', 'pagedown', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'shift'].includes(k)) {
        keysDown.add(k);
        if (!keyboardAnimFrame) {
          keyboardAnimFrame = requestAnimationFrame(updateKeyboardMovement);
        }
      }
    };

    const handleKeyUp = (e) => {
      const k = e.key.toLowerCase();
      keysDown.delete(k);
      if (keysDown.size === 0 && keyboardAnimFrame) {
        cancelAnimationFrame(keyboardAnimFrame);
        keyboardAnimFrame = null;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);

    return () => {
      isDisposed = true;
      container.removeEventListener('pointerdown', handlePointerDown);
      container.removeEventListener('pointerup', handlePointerUp);
      container.removeEventListener('dblclick', handleDblClick);
      container.removeEventListener('contextmenu', handleContextMenu);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      if (keyboardAnimFrame) {
        cancelAnimationFrame(keyboardAnimFrame);
        keyboardAnimFrame = null;
      }
      try {
        if (transformControls) {
          if (transformControls.domElement) {
            try { transformControls.disconnect(); } catch (e) {}
          }
          try { transformControls.detach(); } catch (e) {}
          try { transformControls.dispose(); } catch (e) {}
        }
      } catch (e) {}
      loadedModelsRef.current = [];
      elementModelMapRef.current.clear();
      hiddenModelItemsRef.current.clear();
      try {
        components.dispose();
      } catch (e) {
        console.warn('Dispose components:', e);
      }
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
    };
  }, []);

  return (
    <div className="relative w-full h-full min-h-[500px] bg-[#070e1b] overflow-hidden select-none">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />
      
      {/* Barra inferior integrada: Motor a la izquierda + Guía de navegación a la derecha (sin sobremontarse) */}
      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-3 pointer-events-none z-10">
        {/* Badge del motor */}
        <div className="hidden xl:flex items-center gap-2 bg-surface/90 backdrop-blur-md border border-border px-3 py-1.5 rounded-lg text-[11px] font-mono text-text shadow-sm shrink-0">
          <span className="w-2 h-2 rounded-full bg-success animate-pulse" />
          <span>That Open Engine: <strong>Fragments (.frag)</strong></span>
          <span className="text-text-muted text-[10px]">| Campus UCuenca</span>
        </div>

        {/* Guía rápida de controles de navegación 3D */}
        <div className="ml-auto bg-surface/90 backdrop-blur-md border border-border/80 px-3 py-1.5 rounded-lg text-[11px] font-mono text-text flex items-center gap-2 shadow-md pointer-events-auto select-none overflow-x-auto max-w-full">
          <div className="flex items-center gap-1.5 text-uc-blue hover:text-blue-700 font-semibold transition-colors shrink-0" title="Haz doble clic en cualquier mesa, elemento o sensor para centrar la cámara y volar allí">
            <span className="material-symbols-outlined text-[14px]">my_location</span>
            <span><strong className="font-semibold">Doble Clic:</strong> Volar</span>
          </div>
          <span className="text-border">|</span>
          <div className="flex items-center gap-1.5 text-text-muted hover:text-text transition-colors shrink-0" title="Clic izquierdo sostenido y arrastrar para rotar 360°">
            <span className="material-symbols-outlined text-[14px]">rotate_right</span>
            <span><strong className="text-text font-semibold">Izq:</strong> Rotar</span>
          </div>
          <span className="text-border">|</span>
          <div className="flex items-center gap-1.5 text-text-muted hover:text-text transition-colors shrink-0" title="Clic derecho o rueda presionada para desplazarse (Pan)">
            <span className="material-symbols-outlined text-[14px]">pan_tool</span>
            <span><strong className="text-text font-semibold">Der:</strong> Pan</span>
          </div>
          <span className="text-border">|</span>
          <div className="flex items-center gap-1.5 text-text-muted hover:text-text transition-colors shrink-0" title="Rueda de ratón hacia adelante/atrás para zoom">
            <span className="material-symbols-outlined text-[14px]">zoom_in</span>
            <span><strong className="text-text font-semibold">Scroll:</strong> Zoom</span>
          </div>
          <span className="text-border hidden sm:inline">|</span>
          <div className="hidden sm:flex items-center gap-1.5 text-text-muted hover:text-text transition-colors shrink-0" title="Teclas W, A, S, D o Flechas para caminar por el modelo (Shift acelera)">
            <span className="material-symbols-outlined text-[14px]">keyboard</span>
            <span><strong className="text-text font-semibold">WASD:</strong> Caminar</span>
          </div>
          <span className="text-border hidden sm:inline">|</span>
          <div className="hidden sm:flex items-center gap-1.5 text-text-muted hover:text-text transition-colors shrink-0" title="Teclas Q y E o AvPág/RePág para subir y bajar verticalmente entre pisos">
            <span className="material-symbols-outlined text-[14px]">unfold_more</span>
            <span><strong className="text-text font-semibold">Q/E:</strong> Altura</span>
          </div>
        </div>
      </div>

      {/* Indicador de carga */}
      {loadStatus && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 bg-surface/95 backdrop-blur-md border border-uc-blue/30 px-6 py-4 rounded-xl shadow-xl flex items-center gap-3 font-sans">
          <div className="w-5 h-5 border-2 border-uc-blue border-t-transparent rounded-full animate-spin" />
          <div>
            <span className="text-xs font-bold text-uc-blue block">Gemelo Digital UCuenca</span>
            <span className="text-xs text-text">{loadStatus}</span>
          </div>
        </div>
      )}
    </div>
  );
});

export default BimViewer;
