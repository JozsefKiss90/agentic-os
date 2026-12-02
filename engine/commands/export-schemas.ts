// export-schemas: write the JSON Schema export of the note schemas and the tool
// state file's shape. Only files whose bytes differ are written, so a second
// run changes no byte. A test fails when the committed export is stale.
import path from 'node:path';
import { type CommandResult, type Env, count } from '../core/command-result';
import { readFileToReplace } from '../read/tool-state';
import { JSON_SCHEMA_DIR, jsonSchemaFiles } from '../schema/json-schema';
import { writeFiles } from '../core/write-files';

export const EXPORT_SCHEMAS_USAGE = 'Usage: export-schemas';

const JSON_SCHEMA_DIR_ENV = 'AGENTIC_OS_JSON_SCHEMA_DIR';

/** Where the export goes: the committed folder, unless the environment names another. */
function exportDir(env: Env): string {
  const override = env[JSON_SCHEMA_DIR_ENV];
  return path.resolve(override && override.length > 0 ? override : JSON_SCHEMA_DIR);
}

export function exportSchemas(args: string[], env: Env = process.env): CommandResult {
  if (args.length > 0) return { exitCode: 2, stdout: '', stderr: `export-schemas: it does not know "${args[0]}".\n${EXPORT_SCHEMAS_USAGE}\n` };
  const dir = exportDir(env);
  const files = jsonSchemaFiles();
  const writes = files.filter((file) => readFileToReplace(path.join(dir, file.path)) !== file.content);
  if (writes.length === 0) return { exitCode: 0, stdout: `The ${count(files.length, 'JSON Schema')} in ${dir} are up to date. Nothing changed.\n`, stderr: '' };
  try {
    writeFiles(dir, writes, 'export-schemas');
  } catch (error) {
    return { exitCode: 1, stdout: '', stderr: `export-schemas failed: ${(error as Error).message}\nNothing was written.\n` };
  }
  return {
    exitCode: 0,
    stdout: `Wrote ${writes.map((file) => file.path).join(', ')} in ${dir}.\nNothing is committed for you: review the change and commit it.\n`,
    stderr: '',
  };
}
