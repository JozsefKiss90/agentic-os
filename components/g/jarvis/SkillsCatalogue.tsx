'use client';

// Adapted from FounderOS (https://github.com/Bennettxai/FounderOS), commit e26392c,
// components/skills/SkillsG.tsx. MIT licence, Copyright (c) 2026 FounderOS: see THIRD-PARTY-NOTICES.md.
//
// The lower row's skills catalogue (the Jarvis spec, stories 56, 57 and 59):
// the skills installed on this machine, by group, each with its description,
// and a reader that opens one skill's full SKILL.md read-only. What changed:
// only the read half is kept; the New skill button, the intake sheet, the
// search, the hierarchy, the domain tabs and the seeded fallback are left
// behind. The reader is the same kit drawer and the same on-demand fetch, but
// it shows the text as it is, as plain text with its lines kept, instead of FounderOS's markdown
// pass, and an opened skill is local state, not a `?skill=` parameter. The
// group counts are the kit's bar list, as the design direction decided
// (docs/design/jarvis-direction.md, item 7), and the catalogue scrolls inside
// the lower row in a box the keyboard can reach, as Usage and the brain
// observatory do (PolledScroller.tsx). A missing folder is said in the panel,
// with the folder's path.
import { useEffect, useState } from 'react';
import { GDriverBars } from '../GDriverBars';
import { GList, GRow } from '../Lists';
import { GDrawer } from '../Overlays';
import { GEmpty, GErrorLine, GProgress } from '../States';
import type { CatalogSkill, SkillText, SkillsListing } from '@/engine/routes/skills';
import { polledRoute } from './polled-route';
import { PolledScroller } from './PolledScroller';
import { plural } from './words';

// Polled like every route, so a skill installed while the page is open shows without anything watching files.
const SKILLS = polledRoute<SkillsListing>('/api/skills', 'skills');

/** The skills of the listing in groups, in the listing's order (Ungrouped last). */
function byGroup(skills: readonly CatalogSkill[]): [string, CatalogSkill[]][] {
  const groups = new Map<string, CatalogSkill[]>();
  for (const skill of skills) groups.set(skill.group, [...(groups.get(skill.group) ?? []), skill]);
  return [...groups.entries()];
}

export function SkillsCatalogue() {
  const [reading, setReading] = useState<CatalogSkill | null>(null);
  return (
    <>
      <PolledScroller
        route={SKILLS}
        subject="The skills"
        loading="Reading the skills…"
        last="listing read"
        label="Installed skills"
        className="jv-skills"
        attributes={(listing) => ({ 'data-source': 'skills', 'data-skills': listing.state })}
      >
        {(listing) => <Listing listing={listing} reading={reading} onOpen={setReading} />}
      </PolledScroller>
      <Reader skill={reading} onClose={() => setReading(null)} />
    </>
  );
}

function Listing({ listing, reading, onOpen }: { listing: SkillsListing; reading: CatalogSkill | null; onOpen: (skill: CatalogSkill) => void }) {
  if (listing.state === 'missing') {
    return (
      <div data-skills-missing="">
        <GEmpty inline title="No skills folder" body={listing.reason} />
      </div>
    );
  }
  const groups = byGroup(listing.skills);
  return (
    <>
      <p className="jv-skills-quiet">
        {`${plural(listing.skills.length, 'skill')} in ${plural(groups.length, 'group')}, read from `}
        <span className="jv-skills-folder">{listing.folder}</span>
      </p>
      {listing.skills.length === 0 ? (
        <GEmpty inline title="No skills installed" body={`The folder ${listing.folder} holds no skill: no folder in it has a SKILL.md.`} />
      ) : (
        <>
          <GDriverBars
            label="Skills per group"
            labelWidth={132}
            rows={groups.map(([group, skills]) => ({ id: group, label: group, value: skills.length, title: `${group}: ${plural(skills.length, 'skill')}` }))}
          />
          <div className="jv-skills-groups">
            {groups.map(([group, skills]) => (
              <section key={group} className="jv-skills-group" aria-label={`${group}, ${plural(skills.length, 'skill')}`} data-skill-group={group}>
                <h3 className="jv-skills-group-name">{group}</h3>
                <GList divided label={`Skills in ${group}`}>
                  {skills.map((skill) => (
                    <GRow
                      key={skill.id}
                      className="jv-skills-row"
                      title={skill.name}
                      meta={skill.description === '' ? 'No description.' : skill.description}
                      selected={reading?.id === skill.id}
                      hint={`${skill.name}: open its SKILL.md`}
                      onClick={() => onOpen(skill)}
                    />
                  ))}
                </GList>
              </section>
            ))}
          </div>
        </>
      )}
    </>
  );
}

type Read = { id: string; text: string | null; error: string | null };

/** One skill's full SKILL.md, fetched when it opens, shown as it is: read-only, as plain text. */
function Reader({ skill, onClose }: { skill: CatalogSkill | null; onClose: () => void }) {
  const [read, setRead] = useState<Read | null>(null);
  useEffect(() => {
    if (skill === null) return;
    const controller = new AbortController();
    setRead({ id: skill.id, text: null, error: null });
    fetch(`/api/skills/${encodeURIComponent(skill.id)}`, { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const body = (await response.json()) as Partial<SkillText> & { error?: string };
        if (!response.ok || typeof body.text !== 'string') throw new Error(body.error ?? `the skills route answered ${response.status}`);
        return body.text;
      })
      .then(
        (text) => !controller.signal.aborted && setRead({ id: skill.id, text, error: null }),
        (e: Error) => !controller.signal.aborted && setRead({ id: skill.id, text: null, error: e.message }),
      );
    return () => controller.abort();
  }, [skill]);

  const current = skill !== null && read?.id === skill.id ? read : null;
  return (
    <GDrawer open={skill !== null} onClose={onClose} title={skill?.name ?? ''} width={640} className="jv-skill-reader">
      {skill !== null && (
        <div data-skill-reader={skill.id}>
          <p className="jv-skills-quiet">{`${skill.group} · ${skill.id}/SKILL.md · read-only`}</p>
          {current?.error != null ? (
            <GErrorLine align="left">{`The skill could not be read: ${current.error}`}</GErrorLine>
          ) : current?.text != null ? (
            // A labelled region the keyboard can reach and scroll; the text keeps its lines as on disk (pre-wrap).
            <div role="region" className="jv-skill-text" data-skill-text="" tabIndex={0} aria-label={`${skill.name}: SKILL.md`}>
              {current.text}
            </div>
          ) : (
            <GProgress text="Reading the SKILL.md" />
          )}
        </div>
      )}
    </GDrawer>
  );
}
