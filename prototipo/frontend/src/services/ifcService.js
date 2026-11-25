/**
 * Servicio de abstracción sobre web-ifc para consultar propiedades IFC
 * de elementos seleccionados en el modelo 3D.
 */

/**
 * Obtiene las propiedades nativas de un elemento IFC por su expressId.
 * @param {object} ifcLoader - Instancia de IFCLoader
 * @param {number} modelID - ID del modelo cargado
 * @param {number} expressId - Express ID del elemento
 * @returns {object} Propiedades del elemento { guid, name, type, description, properties }
 */
export async function getElementProperties(ifcLoader, modelID, expressId) {
  try {
    const mgr = ifcLoader.ifcManager;

    // Propiedades básicas del elemento
    const props = await mgr.getItemProperties(modelID, expressId);
    if (!props) return null;

    // Extraer GUID, nombre, tipo
    const guid = props.GlobalId?.value || '';
    const name = props.Name?.value || 'Sin nombre';
    const typeName = props.constructor?.name || props.type || 'IfcBuildingElement';
    const description = props.Description?.value || '';

    // Property Sets (Pset_xxx)
    const psets = await mgr.getPropertySets(modelID, expressId);
    const properties = {};

    if (psets && psets.length > 0) {
      for (const pset of psets) {
        if (pset.HasProperties) {
          for (const prop of pset.HasProperties) {
            if (prop.Name?.value && prop.NominalValue?.value !== undefined) {
              properties[prop.Name.value] = prop.NominalValue.value;
            }
          }
        }
      }
    }

    return {
      expressId,
      guid,
      name,
      type: typeName,
      description,
      properties
    };
  } catch (err) {
    console.warn('Error obteniendo propiedades IFC:', err);
    return {
      expressId,
      guid: '',
      name: `Elemento #${expressId}`,
      type: 'IfcBuildingElement',
      description: '',
      properties: {}
    };
  }
}

/**
 * Obtiene la estructura espacial completa del modelo IFC.
 * @param {object} ifcLoader
 * @param {number} modelID
 * @returns {object} Árbol jerárquico { type, name, children: [...] }
 */
export async function getSpatialTree(ifcLoader, modelID) {
  try {
    const tree = await ifcLoader.ifcManager.getSpatialStructure(modelID);
    return flattenSpatialTree(tree);
  } catch (err) {
    console.warn('Error obteniendo estructura espacial:', err);
    return null;
  }
}

/**
 * Recorre recursivamente el árbol espacial y lo simplifica.
 */
function flattenSpatialTree(node) {
  if (!node) return null;
  return {
    expressId: node.expressID,
    type: node.type || 'Unknown',
    name: node.Name?.value || node.type || 'Sin nombre',
    children: (node.children || []).map(flattenSpatialTree).filter(Boolean)
  };
}
