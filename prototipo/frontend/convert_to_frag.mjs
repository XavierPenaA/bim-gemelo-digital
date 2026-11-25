import * as FRAGS from '@thatopen/fragments';
import fs from 'fs';
import path from 'path';

import { fileURLToPath } from 'url';

async function convert(inputPath, outputPath) {
  if (!fs.existsSync(inputPath)) {
    console.error('Input file does not exist:', inputPath);
    process.exit(1);
  }

  const importer = new FRAGS.IfcImporter();
  const scriptDir = path.dirname(fileURLToPath(import.meta.url));
  const wasmDir = path.resolve(scriptDir, 'node_modules/web-ifc') + '/';
  importer.wasm = { path: wasmDir, absolute: true };

  console.log(`[CONVERTER] Reading IFC: ${inputPath}`);
  const buffer = fs.readFileSync(inputPath);
  console.log(`[CONVERTER] IFC file size: ${(buffer.length / 1024 / 1024).toFixed(2)} MB`);

  const t0 = Date.now();
  const fragBytes = await importer.process({
    bytes: new Uint8Array(buffer),
    id: path.basename(inputPath, path.extname(inputPath))
  });
  const elapsed = ((Date.now() - t0) / 1000).toFixed(2);
  console.log(`[CONVERTER] Compiled to fragments in ${elapsed}s! Output size: ${(fragBytes.length / 1024 / 1024).toFixed(2)} MB`);

  fs.writeFileSync(outputPath, Buffer.from(fragBytes));
  console.log(`[CONVERTER] Successfully saved .frag to: ${outputPath}`);
}

const args = process.argv.slice(2);
if (args.length < 2) {
  console.log('Usage: node convert_to_frag.mjs <input.ifc> <output.frag>');
  process.exit(1);
}

convert(args[0], args[1]).catch(err => {
  console.error('[CONVERTER] Error:', err);
  process.exit(1);
});
