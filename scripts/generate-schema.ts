import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCardJsonSchema, buildDioramaJsonSchema } from '../src/schema/json-schema.ts';

const rootDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const schemaDir = resolve(rootDir, 'schema');

mkdirSync(schemaDir, { recursive: true });

writeFileSync(
  resolve(schemaDir, 'diorama.schema.json'),
  `${JSON.stringify(buildDioramaJsonSchema(), null, 2)}\n`,
  'utf8',
);

writeFileSync(
  resolve(schemaDir, 'hakoniwa-card.schema.json'),
  `${JSON.stringify(buildCardJsonSchema(), null, 2)}\n`,
  'utf8',
);

console.log('Generated schema/diorama.schema.json and schema/hakoniwa-card.schema.json');
