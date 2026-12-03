import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@': root,
    },
  },
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    // Hermetic paths: a test run must never read or write the committed matrix
    // snapshot or the vault by accident. Tests that exercise a command pass their
    // own temp folder.
    env: {
      AGENTIC_OS_MATRIX_SNAPSHOT_DIR: path.resolve(root, 'tests', '.matrix-snapshot.does-not-exist'),
      AGENTIC_OS_VAULT_DIR: path.resolve(root, 'tests', '.vault.does-not-exist'),
      AGENTIC_OS_TOKENS_FILE: path.resolve(root, 'tests', '.obelisk-tokens.does-not-exist.json'),
    },
  },
});
