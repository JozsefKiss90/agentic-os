// The read module. Every read of the matrix snapshot or the vault goes through
// what this file exports, so a derived index can replace the in-memory parse
// later without a change to the generator, lint, the commands or the routes.
export * from './matrix-snapshot';
export * from './matrix';
export * from './note';
export * from './vault';
export * from './kind-families';
export * from './move-log';
export * from './partners';
export * from './vault-notes';
export * from './cache';
