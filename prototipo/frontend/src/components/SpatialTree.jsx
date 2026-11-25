import React, { useState, useEffect } from 'react';
import { fetchIfcSpaces } from '../services/api';

/**
 * Muestra el árbol jerárquico espacial del modelo IFC cargado dinámicamente:
 * Proyecto -> Edificio -> Pisos -> Aulas/Espacios -> Categorías/Objetos del Aula.
 */
export default function SpatialTree({ modelId, spatialTree: externalTree, selectedNode, onNodeClick }) {
  const [internalTree, setInternalTree] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [collapsed, setCollapsed] = useState({});

  useEffect(() => {
    if (externalTree) {
      setInternalTree(externalTree);
      return;
    }

    setLoading(true);
    fetchIfcSpaces(modelId)
      .then(data => {
        if (!data) return;
        const projectName = data.project?.name || 'Proyecto BIM';
        const buildingName = data.building?.name || 'Edificio Principal';
        const storeys = data.storeys || [];
        const spaces = data.spaces || [];

        // Construir jerarquía 100% dinámica desde el IFC
        const tree = {
          id: data.project?.guid || 'root-project',
          name: projectName,
          type: 'IfcProject',
          children: [
            {
              id: data.building?.guid || 'building-main',
              name: buildingName,
              type: 'IfcBuilding',
              children: storeys.map((st, sIdx) => {
                const floorSpaces = spaces.filter(sp => {
                  if (!sp.storey) return false;
                  return sp.storey.toLowerCase() === st.name.toLowerCase() ||
                         sp.storey.toLowerCase().includes(st.name.toLowerCase()) ||
                         (st.space_ids && (st.space_ids.includes(String(sp.express_id)) || st.space_ids.includes(String(sp.guid))));
                });

                const totalElementsCount = floorSpaces.reduce((acc, sp) => acc + (sp.elements?.length || 0), 0) || (st.elements?.length || 0);

                // Si sólo hay un espacio sintetizado que representa el nivel completo, desplegar sus categorías directamente bajo el nivel
                const hasOnlyLevelSpace = floorSpaces.length === 1 && (
                  floorSpaces[0].name?.includes('Nivel Completo') || 
                  floorSpaces[0].name?.includes('Área General') ||
                  floorSpaces[0].label?.includes('Nivel Completo')
                );

                let storeyChildren = [];
                if (hasOnlyLevelSpace) {
                  const sp = floorSpaces[0];
                  const catCounts = sp.category_counts || st.category_counts || {};
                  storeyChildren = Object.entries(catCounts).map(([catName, count]) => ({
                    id: `cat-storey-${st.guid || sIdx}-${catName}`,
                    name: `${catName} (${count})`,
                    categoryFilter: catName,
                    spaceName: st.name,
                    spaceCode: st.name,
                    spaceGuid: st.guid,
                    storey: st.name,
                    type: 'SpaceCategory',
                    count
                  }));
                } else if (floorSpaces.length > 0) {
                  storeyChildren = floorSpaces.map((sp, spIdx) => {
                    const spaceElementsCount = sp.elements?.length || 0;
                    const catCounts = sp.category_counts || {};
                    const categoryChildren = Object.entries(catCounts).map(([catName, count]) => ({
                      id: `cat-${sp.guid || spIdx}-${catName}`,
                      name: `${catName} (${count})`,
                      categoryFilter: catName,
                      spaceName: sp.label || sp.name,
                      spaceCode: sp.code,
                      spaceGuid: sp.guid,
                      storey: st.name,
                      type: 'SpaceCategory',
                      count
                    }));

                    return {
                      id: sp.guid || `space-${sIdx}-${spIdx}`,
                      name: sp.label || sp.name,
                      code: sp.code,
                      rawName: sp.name,
                      storey: st.name,
                      type: 'IfcSpace',
                      count: spaceElementsCount,
                      elements: sp.elements || [],
                      categoryCounts: catCounts,
                      children: categoryChildren
                    };
                  });
                } else {
                  const catCounts = st.category_counts || {};
                  storeyChildren = Object.entries(catCounts).map(([catName, count]) => ({
                    id: `cat-storey-${st.guid || sIdx}-${catName}`,
                    name: `${catName} (${count})`,
                    categoryFilter: catName,
                    spaceName: st.name,
                    spaceCode: st.name,
                    spaceGuid: st.guid,
                    storey: st.name,
                    type: 'SpaceCategory',
                    count
                  }));
                }

                return {
                  id: st.guid || `storey-${sIdx}`,
                  name: st.label || st.name,
                  rawName: st.name,
                  elevation: st.elevation,
                  type: 'IfcBuildingStorey',
                  count: totalElementsCount > 0 ? totalElementsCount : floorSpaces.length,
                  elements: st.elements || [],
                  categoryCounts: st.category_counts || {},
                  children: storeyChildren
                };
              })
            }
          ]
        };
        setInternalTree(tree);
      })
      .catch(err => console.error("Error cargando jerarquía espacial:", err))
      .finally(() => setLoading(false));
  }, [externalTree, modelId]);

  const tree = externalTree || internalTree;

  const toggleCollapse = (id, e) => {
    e.stopPropagation();
    setCollapsed(prev => ({ ...prev, [id]: !prev[id] }));
  };

  const getNodeIcon = (node) => {
    switch (node.type) {
      case 'IfcProject':
        return 'domain';
      case 'IfcBuilding':
        return 'apartment';
      case 'IfcBuildingStorey':
        return 'layers';
      case 'IfcSpace':
        return 'meeting_room';
      case 'SpaceCategory':
        if (node.name.includes('Mobiliario')) return 'chair';
        if (node.name.includes('Iluminación')) return 'lightbulb';
        if (node.name.includes('Climatización') || node.name.includes('Equipos')) return 'mode_fan';
        if (node.name.includes('Carpintería') || node.name.includes('Puerta')) return 'door_front';
        if (node.name.includes('Sensor')) return 'sensors';
        return 'category';
      default:
        return 'folder';
    }
  };

  const renderTree = (node, depth = 0) => {
    if (!node) return null;

    const nodeId = node.id || node.guid || `${depth}-${node.name}`;
    const hasChildren = node.children && node.children.length > 0;
    const isCollapsed = Boolean(collapsed[nodeId]);
    const isSelected = selectedNode && (
      selectedNode.id === nodeId || 
      selectedNode.name === node.name ||
      (node.type === 'SpaceCategory' && selectedNode.categoryFilter === node.categoryFilter && selectedNode.spaceGuid === node.spaceGuid)
    );

    // Filtrar por término de búsqueda si existe
    if (search.trim()) {
      const s = search.toLowerCase();
      const matchesSelf = node.name?.toLowerCase().includes(s) || node.code?.toLowerCase().includes(s);
      const matchesChild = node.children?.some(c => 
        c.name?.toLowerCase().includes(s) || c.code?.toLowerCase().includes(s)
      );
      if (!matchesSelf && !matchesChild && depth > 1) {
        return null;
      }
    }

    return (
      <div key={nodeId} className="flex flex-col">
        <div 
          className={`group flex items-center gap-1.5 p-1.5 rounded-lg text-xs transition-colors cursor-pointer select-none ${
            isSelected 
              ? 'bg-uc-blue/10 text-uc-blue font-semibold border border-uc-blue/30 shadow-2xs' 
              : 'text-text hover:bg-surface-alt'
          }`}
          style={{ paddingLeft: `${depth * 13 + 6}px` }}
          onClick={() => {
            if (node.type === 'SpaceCategory') {
              onNodeClick && onNodeClick({
                id: node.spaceGuid || node.id,
                name: node.spaceName,
                code: node.spaceCode,
                guid: node.spaceGuid,
                storey: node.storey,
                type: 'IfcSpace',
                categoryFilter: node.categoryFilter
              });
            } else {
              onNodeClick && onNodeClick(node);
            }
          }}
        >
          {hasChildren ? (
            <button 
              type="button"
              onClick={(e) => toggleCollapse(nodeId, e)}
              className="p-0.5 rounded hover:bg-border/60 text-text-muted hover:text-text transition-colors"
            >
              <span className="material-symbols-outlined text-[14px]">
                {isCollapsed ? 'chevron_right' : 'expand_more'}
              </span>
            </button>
          ) : (
            <span className="w-4 inline-block" />
          )}

          <span className={`material-symbols-outlined text-[15px] shrink-0 ${
            node.type === 'IfcBuildingStorey' ? 'text-amber-600' :
            node.type === 'IfcSpace' ? 'text-emerald-600' : 
            node.type === 'SpaceCategory' ? 'text-indigo-600' : 'text-uc-blue'
          }`}>
            {getNodeIcon(node)}
          </span>

          <span className="truncate flex-1 font-medium" title={node.name}>
            {node.name}
          </span>

          {node.count !== undefined && node.count > 0 && node.type !== 'SpaceCategory' && (
            <span className="text-[10px] bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded font-mono shrink-0" title={`${node.count} elementos`}>
              {node.count}
            </span>
          )}

          <span className="text-[9px] font-mono text-text-muted bg-border/40 px-1 py-0.2 rounded shrink-0 hidden group-hover:inline-block">
            {node.type.replace('Ifc', '')}
          </span>
        </div>
        
        {hasChildren && !isCollapsed && (
          <div className="border-l border-border/60 ml-[14px] flex flex-col gap-0.5 mt-0.5">
            {node.children.map(child => renderTree(child, depth + 1))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="w-80 bg-surface border-r border-border flex flex-col shrink-0 overflow-hidden shadow-sm">
      <div className="p-3 border-b border-border bg-surface-alt shrink-0 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs uppercase font-sans text-text font-bold tracking-wider flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[16px] text-uc-blue">account_tree</span>
            Jerarquía Espacial IFC
          </span>
          {selectedNode && (
            <button
              onClick={() => onNodeClick && onNodeClick(null)}
              className="text-[10px] text-uc-blue hover:underline font-medium"
              title="Limpiar filtro de espacio"
            >
              Ver todo
            </button>
          )}
        </div>
        <p className="text-[11px] text-text-secondary leading-tight">
          Navegación ontológica por niveles, aulas y componentes del modelo.
        </p>

        {/* Buscador de espacios */}
        <div className="relative">
          <span className="material-symbols-outlined absolute left-2 top-2 text-[15px] text-text-muted">
            search
          </span>
          <input 
            type="text"
            placeholder="Buscar pisos o aulas..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-7 pr-2 py-1 text-xs bg-surface border border-border rounded-lg text-text focus:outline-none focus:border-uc-blue"
          />
          {search && (
            <button 
              onClick={() => setSearch('')}
              className="absolute right-2 top-1.5 text-text-muted hover:text-text"
            >
              <span className="material-symbols-outlined text-[13px]">close</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2 scrollbar-thin">
        {loading ? (
          <div className="text-center p-6 text-text-muted text-xs">
            <div className="w-5 h-5 border-2 border-uc-blue border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Extrayendo estructura del IFC...
          </div>
        ) : tree ? (
          renderTree(tree)
        ) : (
          <div className="text-center p-6 text-text-muted text-xs">
            <span className="material-symbols-outlined block text-[24px] mb-2 opacity-50">layers_clear</span>
            No se detectaron espacios en el modelo IFC.
          </div>
        )}
      </div>

      {selectedNode && (
        <div className="p-2 border-t border-border bg-cyan-50/50 text-cyan-900 text-[11px] flex items-center justify-between">
          <div className="flex items-center gap-1 truncate max-w-[200px]">
            <span className="material-symbols-outlined text-[13px] text-cyan-700">filter_alt</span>
            <span className="font-semibold truncate">
              {selectedNode.name}
              {selectedNode.categoryFilter ? ` > ${selectedNode.categoryFilter}` : ''}
            </span>
          </div>
          <button
            onClick={() => onNodeClick && onNodeClick(null)}
            className="text-cyan-700 hover:text-cyan-900 font-bold ml-1 text-xs"
            title="Quitar selección"
          >
            <span className="material-symbols-outlined text-[14px]">close</span>
          </button>
        </div>
      )}
    </div>
  );
}
