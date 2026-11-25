"""
Parser IFC 100% dinámico basado en estándar ISO 16739 (IFC2X3 / IFC4).
Extrae la jerarquía espacial completa (Project -> Site -> Building -> Storeys -> Spaces)
y todos los objetos/elementos contenidos dentro de cada aula/espacio
directamente desde el archivo IFC subido por el usuario.
"""
import os
import re

CATEGORY_MAP = {
    'IFCFURNISHINGELEMENT': {'category': 'Mobiliario', 'icon': 'chair', 'color': 'text-blue-700 bg-blue-50 border-blue-200'},
    'IFCBUILDINGELEMENTPROXY': {'category': 'Equipamiento Especial', 'icon': 'inventory_2', 'color': 'text-indigo-800 bg-indigo-50 border-indigo-200'},
    'IFCLIGHTFIXTURE': {'category': 'Iluminación / Luminaria', 'icon': 'lightbulb', 'color': 'text-yellow-800 bg-yellow-50 border-yellow-200'},
    'IFCFLOWMOVINGDEVICE': {'category': 'Equipos & Climatización', 'icon': 'mode_fan', 'color': 'text-amber-800 bg-amber-50 border-amber-200'},
    'IFCFLOWTERMINAL': {'category': 'Terminales / Rejillas / Tomas', 'icon': 'devices', 'color': 'text-purple-800 bg-purple-50 border-purple-200'},
    'IFCENERGYCONVERSIONDEVICE': {'category': 'Energía & Climatización', 'icon': 'bolt', 'color': 'text-orange-800 bg-orange-50 border-orange-200'},
    'IFCDISTRIBUTIONCONTROLELEMENT': {'category': 'Automatización / Sensor', 'icon': 'sensors', 'color': 'text-emerald-800 bg-emerald-50 border-emerald-200'},
    'IFCSENSOR': {'category': 'Sensores Ambientales', 'icon': 'sensors', 'color': 'text-emerald-800 bg-emerald-50 border-emerald-200'},
    'IFCALARM': {'category': 'Alarmas & Seguridad', 'icon': 'emergency', 'color': 'text-rose-800 bg-rose-50 border-rose-200'},
    'IFCFLOWCONTROLLER': {'category': 'Control Hidráulico / Aire', 'icon': 'tune', 'color': 'text-cyan-800 bg-cyan-50 border-cyan-200'},
    'IFCDOOR': {'category': 'Carpintería / Puerta', 'icon': 'door_front', 'color': 'text-slate-800 bg-slate-100 border-slate-200'},
    'IFCWINDOW': {'category': 'Carpintería / Ventana', 'icon': 'window', 'color': 'text-slate-800 bg-slate-100 border-slate-200'},
    'IFCELECTRICALAPPLIANCE': {'category': 'Aparatos Eléctricos', 'icon': 'power', 'color': 'text-amber-800 bg-amber-50 border-amber-200'},
    'IFCAUDIOVISUALAPPLIANCE': {'category': 'Audiovisual & Proyección', 'icon': 'videocam', 'color': 'text-indigo-800 bg-indigo-50 border-indigo-200'},
    'IFCCOMMUNICATIONAPPLIANCE': {'category': 'Telecomunicaciones / Red', 'icon': 'router', 'color': 'text-sky-800 bg-sky-50 border-sky-200'},
    'IFCOUTLET': {'category': 'Tomas de Corriente', 'icon': 'outlet', 'color': 'text-teal-800 bg-teal-50 border-teal-200'},
    'IFCSWITCHINGDEVICE': {'category': 'Interruptores & Control', 'icon': 'toggle_on', 'color': 'text-blue-800 bg-blue-50 border-blue-200'},
    'IFCUNITARYEQUIPMENT': {'category': 'Unidades Climatización / Split', 'icon': 'ac_unit', 'color': 'text-cyan-800 bg-cyan-50 border-cyan-200'},
    'IFCSPACEHEATER': {'category': 'Calefacción', 'icon': 'thermostat', 'color': 'text-red-800 bg-red-50 border-red-200'},
    'IFCSANITARYTERMINAL': {'category': 'Aparatos Sanitarios', 'icon': 'water_damage', 'color': 'text-blue-800 bg-blue-50 border-blue-200'},
    'IFCFIRESUPPRESSIONTERMINAL': {'category': 'Extinción / Incendio', 'icon': 'fire_extinguisher', 'color': 'text-red-800 bg-red-50 border-red-200'},
    'IFCDISCRETEACCESSORY': {'category': 'Accesorios', 'icon': 'build', 'color': 'text-zinc-800 bg-zinc-100 border-zinc-200'},
    'IFCCOVERING': {'category': 'Cielo Raso / Acabados', 'icon': 'layers', 'color': 'text-slate-700 bg-slate-50 border-slate-200'}
}

INVENTORIABLE_TYPES = set(CATEGORY_MAP.keys())

# Caché en memoria indexada por (ruta_archivo, timestamp_modificacion)
_PARSED_IFC_CACHE = {}



def decode_step_string(val: str) -> str:
    """Decodifica cadenas con secuencias de escape del estándar STEP (ISO 10303-21)."""
    if not val:
        return ""
    # Decodificar \X\HH (caracteres Latin-1/ISO-8859-1 en hexadecimal, ej: \X\F3 -> ó)
    def repl_x(m):
        try:
            return bytes.fromhex(m.group(1)).decode('latin-1')
        except Exception:
            return m.group(0)

    # Decodificar \X2\HHHH\X0\ (Unicode UCS-2 / UTF-16BE en hexadecimal)
    def repl_x2(m):
        hexes = m.group(1)
        res = []
        for i in range(0, len(hexes), 4):
            try:
                res.append(chr(int(hexes[i:i+4], 16)))
            except Exception:
                pass
        return "".join(res)

    # Decodificar \X4\HHHHHHHH\X0\ (Unicode UCS-4 / UTF-32BE en hexadecimal)
    def repl_x4(m):
        hexes = m.group(1)
        res = []
        for i in range(0, len(hexes), 8):
            try:
                res.append(chr(int(hexes[i:i+8], 16)))
            except Exception:
                pass
        return "".join(res)

    val = re.sub(r'\\X\\([0-9A-Fa-f]{2})', repl_x, val)
    val = re.sub(r'\\X2\\([0-9A-Fa-f]+?)\\X0\\', repl_x2, val)
    val = re.sub(r'\\X4\\([0-9A-Fa-f]+?)\\X0\\', repl_x4, val)
    return val


def _split_step_arguments(arg_str: str):
    """Parsea una lista de argumentos de una entidad STEP respetando cadenas y tuplas."""
    args = []
    current = []
    in_quote = False
    paren_depth = 0

    for ch in arg_str:
        if ch == "'" and (not current or current[-1] != "\\"):
            in_quote = not in_quote
            current.append(ch)
        elif not in_quote:
            if ch == "(":
                paren_depth += 1
                current.append(ch)
            elif ch == ")":
                paren_depth -= 1
                current.append(ch)
            elif ch == "," and paren_depth == 0:
                args.append("".join(current).strip())
                current = []
            else:
                current.append(ch)
        else:
            current.append(ch)

    if current:
        args.append("".join(current).strip())
    return args


def parse_dynamic_ifc_model(ifc_path: str):
    """
    Parsea completamente un archivo IFC de forma dinámica y tolerante a cualquier origen:
    - Extrae Proyecto (IFCPROJECT)
    - Extrae Edificio (IFCBUILDING)
    - Extrae Pisos (IFCBUILDINGSTOREY)
    - Extrae Aulas/Espacios (IFCSPACE) o genera espacios a nivel de piso si el IFC no contiene IFCSPACE.
    - Extrae Objetos dentro de cada aula o piso (IFCRELCONTAINEDINSPATIALSTRUCTURE)
    """
    if not os.path.exists(ifc_path):
        return {
            "project": {"name": "Modelo IFC", "guid": ""},
            "building": {"name": "Edificio", "guid": ""},
            "storeys": [],
            "spaces": [],
            "elements": []
        }

    mtime = os.path.getmtime(ifc_path)
    cache_key = (ifc_path, mtime)
    if cache_key in _PARSED_IFC_CACHE:
        return _PARSED_IFC_CACHE[cache_key]

    with open(ifc_path, 'r', encoding='utf-8', errors='ignore') as f:
        content = f.read()

    # Mapeo rápido de entidades STEP: #ID -> Contenido
    entities = {}
    for m in re.finditer(r'^#(\d+)\s*=\s*(.*?);$', content, re.MULTILINE):
        entities[m.group(1)] = m.group(2)

    # 1. Proyecto Dinámico (IFCPROJECT)
    project_info = {
        "name": os.path.splitext(os.path.basename(ifc_path))[0],
        "guid": ""
    }
    for eid, ent in entities.items():
        if ent.startswith('IFCPROJECT('):
            m_args = re.match(r'^IFCPROJECT\((.*)\)$', ent, re.DOTALL)
            if m_args:
                parts = _split_step_arguments(m_args.group(1))
                guid = parts[0].strip("'") if len(parts) > 0 else ''
                # Buscar primer nombre no vacío que no sea $ ni referencia
                p_name = None
                for idx in [2, 5, 6, 1]:
                    if len(parts) > idx:
                        val = parts[idx].strip("'").strip()
                        if val and val != '$' and not val.startswith('#'):
                            p_name = decode_step_string(val)
                            break
                project_info = {
                    "name": p_name or project_info["name"],
                    "guid": guid
                }
            break

    # 2. Edificio Dinámico (IFCBUILDING)
    building_info = {
        "name": "Edificio Principal",
        "guid": ""
    }
    for eid, ent in entities.items():
        if ent.startswith('IFCBUILDING('):
            m_args = re.match(r'^IFCBUILDING\((.*)\)$', ent, re.DOTALL)
            if m_args:
                parts = _split_step_arguments(m_args.group(1))
                guid = parts[0].strip("'") if len(parts) > 0 else ''
                b_name = None
                for idx in [2, 4, 3]:
                    if len(parts) > idx:
                        val = parts[idx].strip("'").strip()
                        if val and val != '$' and not val.startswith('#') and not val.startswith('.'):
                            b_name = decode_step_string(val)
                            break
                building_info = {
                    "name": b_name or "Edificio Principal",
                    "guid": guid
                }
            break

    # 3. Pisos Dinámicos (IFCBUILDINGSTOREY)
    storeys_dict = {}
    for eid, ent in entities.items():
        if ent.startswith('IFCBUILDINGSTOREY('):
            m_args = re.match(r'^IFCBUILDINGSTOREY\((.*)\)$', ent, re.DOTALL)
            if m_args:
                parts = _split_step_arguments(m_args.group(1))
                guid = parts[0].strip("'") if len(parts) > 0 else ''
                raw_s_name = parts[2].strip("'") if len(parts) > 2 and parts[2] != '$' else f"Nivel #{eid}"
                s_name = decode_step_string(raw_s_name)
                elev = 0.0
                # Buscar elevación en los argumentos numéricos
                for p in parts[8:]:
                    try:
                        clean_num = p.rstrip(');').strip()
                        elev = float(clean_num)
                        if abs(elev) > 100:  # si está en mm
                            elev = elev / 1000.0
                        break
                    except Exception:
                        pass

                storeys_dict[eid] = {
                    "express_id": int(eid),
                    "guid": guid,
                    "name": s_name,
                    "elevation": round(elev, 2),
                    "label": f"{s_name} ({elev:.1f}m)" if elev != 0.0 else s_name,
                    "space_ids": [],
                    "elements": [],
                    "category_counts": {}
                }

    # 4. Aulas y Espacios Dinámicos (IFCSPACE)
    spaces_dict = {}
    for eid, ent in entities.items():
        if ent.startswith('IFCSPACE('):
            m_args = re.match(r'^IFCSPACE\((.*)\)$', ent, re.DOTALL)
            if m_args:
                parts = _split_step_arguments(m_args.group(1))
                guid = parts[0].strip("'") if len(parts) > 0 else ''
                code = decode_step_string(parts[2].strip("'")) if len(parts) > 2 and parts[2] != '$' else ''
                desc = decode_step_string(parts[3].strip("'")) if len(parts) > 3 and parts[3] != '$' else ''
                long_name = decode_step_string(parts[7].strip("'")) if len(parts) > 7 and parts[7] != '$' else ''
                
                name = long_name or desc or code or f"Espacio {eid}"
                label = f"{code} - {name}" if code and name != code else name

                spaces_dict[eid] = {
                    "express_id": int(eid),
                    "guid": guid,
                    "code": code,
                    "name": name,
                    "label": label,
                    "storey": "General",
                    "storey_guid": "",
                    "elements": [],
                    "category_counts": {}
                }

    # 5. Jerarquía Espacial Real (IFCRELAGGREGATES: Storey -> Spaces)
    for eid, ent in entities.items():
        if ent.startswith('IFCRELAGGREGATES('):
            m_parent = re.search(r'#(\d+)\s*,\s*\((.*?)\)', ent)
            if m_parent:
                parent_id = m_parent.group(1)
                child_ids = [c.strip().lstrip('#') for c in m_parent.group(2).split(',') if c.strip()]
                if parent_id in storeys_dict:
                    st = storeys_dict[parent_id]
                    st_name = st["name"]
                    st_guid = st["guid"]
                    for cid in child_ids:
                        if cid in spaces_dict:
                            spaces_dict[cid]["storey"] = st_name
                            spaces_dict[cid]["storey_guid"] = st_guid
                            if cid not in st["space_ids"]:
                                st["space_ids"].append(cid)

    # Si algunos espacios no quedaron ligados por IFCRELAGGREGATES, asignar al piso más cercano o primero
    default_storey_name = list(storeys_dict.values())[0]["name"] if storeys_dict else "Nivel 1"
    default_storey_guid = list(storeys_dict.values())[0]["guid"] if storeys_dict else ""
    for sp_id, sp in spaces_dict.items():
        if sp["storey"] == "General":
            sp["storey"] = default_storey_name
            sp["storey_guid"] = default_storey_guid

    # 6. Objetos Contenidos en cada Aula / Espacio o directamente en el Piso (IFCRELCONTAINEDINSPATIALSTRUCTURE)
    all_elements = []
    for eid, ent in entities.items():
        if ent.startswith('IFCRELCONTAINEDINSPATIALSTRUCTURE('):
            m_rel = re.search(r'\((.*?)\),\s*#(\d+)', ent)
            if m_rel:
                elem_refs = [x.strip().lstrip('#') for x in m_rel.group(1).split(',') if x.strip()]
                spatial_id = m_rel.group(2)
                
                # Puede pertenecer a un IFCSPACE o directamente a un IFCBUILDINGSTOREY
                space_info = spaces_dict.get(spatial_id)
                storey_info = storeys_dict.get(spatial_id)

                # Si es un espacio, obtener su piso correspondiente
                if space_info and not storey_info:
                    for s_id, s_obj in storeys_dict.items():
                        if s_obj["name"] == space_info.get("storey"):
                            storey_info = s_obj
                            break

                space_label = space_info["label"] if space_info else (storey_info["name"] if storey_info else f"Espacio #{spatial_id}")
                space_code = space_info["code"] if space_info else (storey_info["name"] if storey_info else "")
                space_guid = space_info["guid"] if space_info else (storey_info["guid"] if storey_info else "")
                storey_name = space_info["storey"] if space_info else (storey_info["name"] if storey_info else default_storey_name)

                for eref in elem_refs:
                    e_ent = entities.get(eref)
                    if not e_ent:
                        continue
                    m_type = re.match(r'^([A-Z0-9]+)\((.*)\)$', e_ent, re.DOTALL)
                    if not m_type:
                        continue
                    etype = m_type.group(1)
                    if etype not in INVENTORIABLE_TYPES:
                        continue

                    e_args = _split_step_arguments(m_type.group(2))
                    eguid = e_args[0].strip("'") if len(e_args) > 0 else eref
                    raw_name = decode_step_string(e_args[2].strip("'")) if len(e_args) > 2 and e_args[2] != '$' else etype

                    friendly_name = raw_name
                    if ':' in friendly_name:
                        name_parts = [p for p in friendly_name.split(':') if p]
                        if len(name_parts) >= 2:
                            friendly_name = f"{name_parts[0].replace('M_', '').replace('_', ' ')} ({name_parts[1]})"

                    cat_meta = CATEGORY_MAP.get(etype, {
                        'category': 'Equipamiento General',
                        'icon': 'inventory_2',
                        'color': 'text-slate-800 bg-slate-100 border-slate-200'
                    })

                    elem_data = {
                        'element_guid': eguid,
                        'express_id': int(eref) if eref.isdigit() else 0,
                        'name': friendly_name,
                        'raw_name': raw_name,
                        'category': etype,
                        'category_label': cat_meta['category'],
                        'category_icon': cat_meta['icon'],
                        'category_color': cat_meta['color'],
                        'space': space_label,
                        'space_code': space_code,
                        'space_guid': space_guid,
                        'storey': storey_name,
                        'model_name': os.path.basename(ifc_path)
                    }

                    all_elements.append(elem_data)

                    cat_lbl = cat_meta['category']

                    # 1. Si pertenece directamente al aula, registrarlo en la ficha del aula
                    if space_info:
                        space_info["elements"].append(elem_data)
                        space_info["category_counts"][cat_lbl] = space_info["category_counts"].get(cat_lbl, 0) + 1

                    # 2. Registrarlo siempre también a nivel de Piso para navegación por niveles
                    if storey_info:
                        storey_info["elements"].append(elem_data)
                        storey_info["category_counts"][cat_lbl] = storey_info["category_counts"].get(cat_lbl, 0) + 1

    # 7. ADAPTABILIDAD UNIVERSAL:
    # Si el modelo IFC no contiene entidades IFCSPACE (como ocurre en muchos modelos arquitectónicos
    # exportados de Revit/ArchiCAD donde los elementos se asignan directamente al IFCBUILDINGSTOREY),
    # generamos automáticamente una división espacial representativa por piso para que toda la interfaz,
    # inventario y filtros funcionen transparentemente.
    if not spaces_dict:
        for st_id, st in storeys_dict.items():
            st_name = st["name"]
            synth_id = f"synth_{st_id}"
            synth_space = {
                "express_id": st["express_id"],
                "guid": f"space-{st['guid']}",
                "code": st_name,
                "name": f"{st_name} (Nivel Completo)",
                "label": f"{st_name} - Nivel Completo",
                "storey": st_name,
                "storey_guid": st["guid"],
                "elements": list(st["elements"]),
                "category_counts": dict(st["category_counts"])
            }
            spaces_dict[synth_id] = synth_space
            if synth_id not in st["space_ids"]:
                st["space_ids"].append(synth_id)

    # Formatear lista de pisos ordenados por elevación
    sorted_storeys = sorted(storeys_dict.values(), key=lambda s: s["elevation"])
    sorted_spaces = sorted(spaces_dict.values(), key=lambda s: (s["storey"], s["label"]))

    # Si no se encontraron pisos explícitos (raro), crear uno basado en los espacios
    if not sorted_storeys:
        sorted_storeys = [{
            "express_id": 0,
            "guid": "storey-default",
            "name": "Nivel Principal",
            "elevation": 0.0,
            "label": "Nivel Principal (0.0m)",
            "space_ids": list(spaces_dict.keys()),
            "elements": all_elements,
            "category_counts": {}
        }]

    result = {
        "project": project_info,
        "building": building_info,
        "storeys": sorted_storeys,
        "spaces": sorted_spaces,
        "elements": all_elements
    }

    _PARSED_IFC_CACHE[cache_key] = result
    return result


def get_available_ifc_models(models_dir: str):
    """Lista todos los modelos .ifc disponibles en la carpeta."""
    if not os.path.exists(models_dir):
        return []
    models = []
    for f in os.listdir(models_dir):
        if f.endswith('.ifc'):
            models.append({
                "id": f,
                "filename": f,
                "label": f
            })
    return models


def extract_ifc_spatial_elements(models_dir: str, target_model: str = None, target_space: str = None):
    """Extrae elementos filtrados dinámicamente por modelo y espacio o piso."""
    results = []
    if not os.path.exists(models_dir):
        return results

    ifc_files = [target_model] if target_model and target_model != 'ALL' else [
        f for f in os.listdir(models_dir) if f.endswith('.ifc')
    ]

    for filename in ifc_files:
        filepath = os.path.join(models_dir, filename)
        if not os.path.exists(filepath):
            continue

        model_data = parse_dynamic_ifc_model(filepath)
        elements = model_data.get("elements", [])

        if not target_space or target_space == 'ALL':
            results.extend(elements)
        else:
            norm_target = target_space.replace('+', ' ').strip().lower()
            target_code = norm_target.split('-')[0].strip() if '-' in norm_target else norm_target

            for item in elements:
                sp_label = item.get('space', '').strip().lower()
                sp_code = item.get('space_code', '').strip().lower()
                st_name = item.get('storey', '').strip().lower()
                match = (
                    sp_label == norm_target or
                    (sp_code and sp_code == norm_target) or
                    (sp_code and sp_code == target_code) or
                    st_name == norm_target or
                    norm_target in sp_label or
                    sp_label in norm_target or
                    norm_target in st_name or
                    st_name in norm_target
                )
                if match:
                    results.append(item)

    return results

