import * as FRAGS from '@thatopen/fragments';
import fs from 'fs';
import path from 'path';

async function run() {
  const importer = new FRAGS.IfcImporter();
  const wasmDir = path.resolve('node_modules/web-ifc') + '/';
  importer.wasm = { path: wasmDir, absolute: true };
  const ifcPath = 'c:/Users/xavit/Desktop/Sebas/Investigación/BIM/prototipo/backend/models/b8b3c47f-f543-4da3-83ba-26859d6a45fc.ifc';
  console.log('Reading 107 MB IFC file...');
  const buffer = fs.readFileSync(ifcPath);
  console.log('File read! Size in bytes:', buffer.length);
  console.log('Starting conversion to .frag...');
  const t0 = Date.now();
  const fragBytes = await importer.process({ bytes: new Uint8Array(buffer), id: 'facultad_arq' });
  const elapsed = (Date.now() - t0) / 1000;
  console.log('Conversion finished in ' + elapsed + 's! Frag size: ' + fragBytes.length + ' bytes');
  
  const dest1 = 'c:/Users/xavit/Desktop/Sebas/Investigación/BIM/prototipo/backend/models/b8b3c47f-f543-4da3-83ba-26859d6a45fc.frag';
  const dest2 = 'c:/Users/xavit/Desktop/Sebas/Investigación/BIM/prototipo/frontend/public/facultad_arq.frag';
  fs.writeFileSync(dest1, Buffer.from(fragBytes));
  fs.writeFileSync(dest2, Buffer.from(fragBytes));
  console.log('Saved frag to backend/models and frontend/public!');
}

run().catch(e => console.error(e));
