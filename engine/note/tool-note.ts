// The text the generator owns in a tool note: the frontmatter entry of each of
// its keys and the generated block. Everything here is in normal form: lists in
// block style with two-space indentation (what Obsidian's Properties editor
// writes), one entry per key, one blank line between the blocks of the body.
import { parse } from 'yaml';
import type { MatrixTool } from '../read';
import {
  GENERATED_END,
  GENERATED_START,
  TOOL_NOTE_GENERATOR_KEYS,
  type ToolNoteGeneratorKey,
  type ToolNoteGeneratorValues,
} from '../schema/tool-note';

/** What the matrix says the generator's keys hold. Values are plain ids. */
export function generatorValues(tool: MatrixTool): ToolNoteGeneratorValues {
  return {
    type: 'tool',
    id: tool.id,
    name: tool.name,
    // The current name only: an old name is never kept as an alias.
    aliases: [tool.name],
    kind: tool.kind,
    tier: tool.tier,
    cluster: tool.cluster,
    needs: tool.needs,
    used_by: tool.usedBy,
    decision_class: tool.decisionClass,
  };
}

function readsBackAs(text: string, value: string): boolean {
  // YAML 1.1 readers take yes, no, on and off for booleans, so both versions must agree.
  return (['1.1', '1.2'] as const).every((version) => {
    try {
      return parse(`key: ${text}\n`, { version }).key === value;
    } catch {
      return false;
    }
  });
}

/** A string as a YAML scalar: plain when every YAML reader takes it for that string, else quoted. */
export function yamlScalar(value: string): string {
  const plain = /^[\p{L}\p{N}](?:[\p{L}\p{N} _.\/()+-]*[\p{L}\p{N}_.\/()+-])?$/u.test(value) && readsBackAs(value, value);
  return plain ? value : JSON.stringify(value);
}

/** One frontmatter entry, `key: value` or a block list, without a final line break. */
export function frontmatterEntry(key: string, value: string | readonly string[]): string {
  if (typeof value === 'string') return `${key}: ${yamlScalar(value)}`;
  if (value.length === 0) return `${key}: []`;
  return [`${key}:`, ...value.map((item) => `  - ${yamlScalar(item)}`)].join('\n');
}

/** The generator's entries for a tool, in normal-form order. */
export function generatorEntries(tool: MatrixTool): { key: ToolNoteGeneratorKey; text: string }[] {
  const values = generatorValues(tool);
  return TOOL_NOTE_GENERATOR_KEYS.map((key) => ({ key, text: frontmatterEntry(key, values[key]) }));
}

/**
 * Matrix text as markdown that reads as that text: on one line, with every
 * character escaped that would start a construct, including the ones the closed
 * feature list rejects (a tag, a highlight, math, raw HTML).
 */
function inlineText(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[\\`*[\]<$]/g, '\\$&')
    .replace(/(?<![\p{L}\p{N}])_|_(?![\p{L}\p{N}])/gu, '\\_')
    .replace(/&(?=#?[A-Za-z0-9]+;)/g, '\\&')
    .replace(/(?<=^|\s)#(?=[^\s#])/g, '\\#')
    .replace(/(?<=^|\s)\^/g, '\\^')
    .replace(/([~=%])(?=\1)|(?<=([~=%]))\2/g, (char) => `\\${char}`);
}

/** Inline text as a paragraph: also safe from the markers that only count at the start of a line. */
function paragraph(text: string): string {
  return inlineText(text)
    .replace(/^([-+>#])/, '\\$1')
    .replace(/^(\d+)([.)])(?=\s|$)/, '$1\\$2');
}

/** Inline text as a heading: a closing run of # would be dropped. */
function heading(text: string): string {
  return `# ${inlineText(text).replace(/(?<=\s)(#+)$/, '\\$1')}`;
}

/** The generated block of a tool note, from the start fence comment to the end one. */
export function toolNoteBlock(tool: MatrixTool): string {
  const blocks = [GENERATED_START, heading(tool.name.trim() === '' ? tool.id : tool.name)];
  if (tool.capability.trim() !== '') blocks.push(paragraph(tool.capability));
  if (tool.repository !== null) {
    const url = `https://github.com/${tool.repository}`;
    const target = /^[\w./-]+$/.test(tool.repository) ? url : `<${url.replace(/[<>\s]/g, encodeURIComponent)}>`;
    blocks.push(`Repository: [${inlineText(tool.repository)}](${target})`);
  }
  blocks.push(GENERATED_END);
  return blocks.join('\n\n');
}

/** A new tool note. The only partner key it starts with is the status. */
export function newToolNote(tool: MatrixTool): string {
  const frontmatter = [...generatorEntries(tool).map((entry) => entry.text), frontmatterEntry('status', 'catalogued')];
  return `---\n${frontmatter.join('\n')}\n---\n\n${toolNoteBlock(tool)}\n`;
}
