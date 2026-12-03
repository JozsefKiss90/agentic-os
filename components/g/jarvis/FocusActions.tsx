'use client';
// The focused node's two ways on (the Jarvis spec, "Moving from a star"):
// "Open note" shows its note in the centre, and "Show in framework map" opens
// the published map in a new tab, focused on the same thing. A free note is
// not in the map, so it has no map link. Drawn by the focus panel's `actions`.
import type { GraphNode } from '@/engine/schema/graph';
import { GButton } from '../Controls';
import { frameworkMapHref } from './links';

export type FocusActionsProps = {
  node: GraphNode;
  /** The published framework map's address, a setting. */
  frameworkMapUrl: string;
  /** "Open note" was chosen: open the note whose id is the node's. */
  onOpenNote: (id: string) => void;
};

export function FocusActions({ node, frameworkMapUrl, onOpenNote }: FocusActionsProps) {
  const mapHref = frameworkMapHref(frameworkMapUrl, node);
  return (
    <div className="jv-focus-actions">
      <GButton variant="sm" data-open-note onClick={() => onOpenNote(node.id)}>
        Open note
      </GButton>
      {mapHref !== null && (
        <GButton variant="sm" href={mapHref} external>
          Show in framework map
        </GButton>
      )}
    </div>
  );
}
