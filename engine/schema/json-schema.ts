// The note schemas, the tool state file's shape and the knowledge graph's shape as JSON Schema, for tools
// outside TypeScript. The zod schemas stay the single declaration; this only
// turns them into files. The export is committed, and a test fails when it is
// not what the schemas produce: run `npm run export-schemas` after changing one.
import { z } from 'zod';
import { freeNoteSchema } from './free-note';
import { knowledgeGraphSchema } from './graph';
import { clusterNoteSchema, needNoteSchema, tierNoteSchema } from './place-notes';
import { toolNoteSchema } from './tool-note';
import { toolStateSchema } from './tool-state';

/** Where the export is committed, from the repo root. */
export const JSON_SCHEMA_DIR = 'engine/schema/json';

/** Each exported file, by name, with its schema and title. */
const EXPORTED: readonly { path: string; title: string; schema: z.ZodType }[] = [
  { path: 'tool-note.schema.json', title: 'Tool note frontmatter', schema: toolNoteSchema },
  { path: 'cluster-note.schema.json', title: 'Cluster note frontmatter', schema: clusterNoteSchema },
  { path: 'tier-note.schema.json', title: 'Tier note frontmatter', schema: tierNoteSchema },
  { path: 'need-note.schema.json', title: 'Need note frontmatter', schema: needNoteSchema },
  { path: 'free-note.schema.json', title: 'Free note frontmatter', schema: freeNoteSchema },
  { path: 'tool-state.schema.json', title: 'Tool state file', schema: toolStateSchema },
  { path: 'knowledge-graph.schema.json', title: 'Knowledge graph', schema: knowledgeGraphSchema },
];

/** The text of every exported file: JSON Schema draft 2020-12, two-space JSON and a final line break. */
export function jsonSchemaFiles(): { path: string; content: string }[] {
  return EXPORTED.map(({ path, title, schema }) => {
    // Metadata is dropped, so the export depends on the schemas alone; the title is added after.
    const generated = z.toJSONSchema(schema, { target: 'draft-2020-12', metadata: z.registry() });
    const { $schema, ...rest } = generated;
    return { path, content: `${JSON.stringify({ $schema, title, ...rest }, null, 2)}\n` };
  });
}
