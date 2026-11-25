import os
import re
import json

with open('models/sample_duplex.ifc', 'r', encoding='utf-8', errors='ignore') as fp:
    text = fp.read()

entities = {}
for m in re.finditer(r'^#(\d+)\s*=\s*(.*?);$', text, re.MULTILINE):
    entities[m.group(1)] = m.group(2)

def get_point(pt_id):
    raw = entities.get(str(pt_id))
    if not raw: return None
    m = re.search(r'IFCCARTESIANPOINT\(\((.*?)\)\)', raw)
    if m:
        return [float(x.strip().rstrip('.')) for x in m.group(1).split(',')]
    return None

space_ids = [k for k, v in entities.items() if v.startswith('IFCSPACE(')]
spaces = []

for sid in space_ids:
    raw = entities[sid]
    m = re.search(r'IFCSPACE\((.*?)\)', raw)
    if not m: continue
    args = [x.strip().strip("'") for x in m.group(1).split(',')]
    guid = args[0]
    code = args[2]
    long_name = args[7] if len(args) > 7 and args[7] != '$' else ''
    label = f"{code} - {long_name}" if long_name and long_name != code else code

    # Solid placement
    prod_shape_id = args[6].lstrip('#') if len(args) > 6 else None
    solid_pos = None
    poly_center = None

    if prod_shape_id and prod_shape_id in entities:
        m_reps = re.search(r'IFCPRODUCTDEFINITIONSHAPE\(.*?\(#(.*?)\)\)', entities[prod_shape_id])
        if m_reps:
            rep_id = m_reps.group(1)
            rep_def = entities.get(rep_id, '')
            m_solid = re.search(r'IFCSHAPEREPRESENTATION\(.*?\(#(.*?)\)\)', rep_def)
            if m_solid:
                solid_id = m_solid.group(1)
                solid_def = entities.get(solid_id, '')
                m_extr = re.search(r'IFCEXTRUDEDAREASOLID\(#(.*?),#(.*?),', solid_def)
                if m_extr:
                    prof_id, axis_id = m_extr.group(1), m_extr.group(2)
                    axis_def = entities.get(axis_id, '')
                    m_pt = re.search(r'IFCAXIS2PLACEMENT3D\(#(.*?),', axis_def)
                    if m_pt:
                        solid_pos = get_point(m_pt.group(1))
                    
                    # Polyline points
                    prof_def = entities.get(prof_id, '')
                    m_poly = re.search(r'#(.*)\)', prof_def)
                    if m_poly:
                        poly_id = m_poly.group(1).lstrip('#').strip()
                        poly_def = entities.get(poly_id, '')
                        m_pts = re.search(r'IFCPOLYLINE\(\((.*?)\)\)', poly_def)
                        if m_pts:
                            pt_ids = [p.strip().lstrip('#') for p in m_pts.group(1).split(',')]
                            coords = [get_point(pid) for pid in pt_ids if get_point(pid)]
                            if coords:
                                avg_x = sum(c[0] for c in coords) / len(coords)
                                avg_y = sum(c[1] for c in coords) / len(coords)
                                poly_center = [avg_x, avg_y]

    # Calculate final 3D world center
    # In IFC, solid_pos is [X, Y, Z] where Z is elevation above storey
    # poly_center is local [dx, dy] relative to solid_pos
    # Note: in IFC world space, storeys have elevation: Level 1 = 0, Level 2 = 3.1, Roof = 6.0
    # Also in Three.js ThatOpen coordinate system:
    # Three.js X = IFC X, Three.js Y = IFC Z (elevation), Three.js Z = -IFC Y (or similar)
    x = 0.0
    y = 0.0
    z = 0.0
    if solid_pos:
        x = solid_pos[0] + (poly_center[0] if poly_center else 0)
        # In IFC: Y is North/South. In Three.js: -Y becomes Z or Y becomes -Z
        z = -(solid_pos[1] + (poly_center[1] if poly_center else 0))
        y = solid_pos[2] if len(solid_pos) > 2 else 0.0
    
    # Storey elevation adjustment
    storey = 'Level 1'
    if code.startswith('A2') or code.startswith('B2'):
        storey = 'Level 2'
        y = 3.1
    elif code.startswith('R') or 'roof' in label.lower():
        storey = 'Roof'
        y = 6.0
    else:
        storey = 'Level 1'
        y = 0.0

    spaces.append({
        "guid": guid,
        "code": code,
        "name": long_name or code,
        "label": label,
        "storey": storey,
        "x": round(x, 2),
        "y": round(y, 2),
        "z": round(z, 2)
    })

print(json.dumps(spaces, indent=2))
