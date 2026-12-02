// What the generator writes in a tool note: its ten keys and its block.
import { type Matrix, type MatrixTool, notePath, NOTE_FOLDERS } from '../read';
import type { ToolNoteGeneratorValues } from '../schema/tool-note';
import { type PlaceNames, byId, placeLink } from './place-notes';
import { heading, inlineText, paragraph } from './text';
import { type WantedNote, generatedBlock } from './wanted-note';

/** What the matrix says the generator's keys hold. Values are plain ids. */
export function toolNoteValues(tool: MatrixTool): ToolNoteGeneratorValues {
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

/**
 * The generated block of a tool note: its heading, its capability sentence,
 * wikilinks to its tier, its cluster, its needs and the fellow members of each
 * overlap group it is in, and its repository link.
 */
function toolNoteBlock(tool: MatrixTool, matrix: Matrix, names: PlaceNames): string {
  const blocks = [heading(tool.name.trim() === '' ? tool.id : tool.name)];
  if (tool.capability.trim() !== '') blocks.push(paragraph(tool.capability));
  blocks.push(`Tier: ${placeLink(names.tiers, tool.tier)}`, `Cluster: ${placeLink(names.clusters, tool.cluster)}`);
  if (tool.needs.length > 0) blocks.push(`Needs: ${tool.needs.map((need) => placeLink(names.needs, need)).join(', ')}`);
  const groups = Object.keys(matrix.overlaps)
    .filter((group) => matrix.overlaps[group]?.includes(tool.id))
    .sort();
  for (const group of groups) {
    const fellows = byId((matrix.overlaps[group] ?? []).filter((id) => id !== tool.id).map((id) => ({ id })));
    if (fellows.length === 0) continue;
    const links = fellows.map(({ id }) => placeLink(names.tools, id)).join(', ');
    blocks.push(`Overlap group ${inlineText(group)}: ${links}`);
  }
  if (tool.repository !== null) {
    const url = `https://github.com/${tool.repository}`;
    const target = /^[\w./-]+$/.test(tool.repository) ? url : `<${url.replace(/[<>\s]/g, encodeURIComponent)}>`;
    blocks.push(`Repository: [${inlineText(tool.repository)}](${target})`);
  }
  return generatedBlock(blocks);
}

/** The tool note the matrix asks for. The only partner key it starts with is the status. */
export function wantedToolNote(tool: MatrixTool, matrix: Matrix, names: PlaceNames): WantedNote {
  return {
    path: notePath(NOTE_FOLDERS.tool, tool.id),
    values: toolNoteValues(tool),
    block: toolNoteBlock(tool, matrix, names),
    firstWritten: { status: 'catalogued' },
  };
}
