// FR-508: the story list + Theographic events → dated, placed passages.

import { describe, expect, it } from 'vitest';

import { missingFromStory, parseUnfoldingStory, type StorySources } from '../src/datasets/unfolding-story';

const range = (first: number, count: number): number[] => Array.from({ length: count }, (_, i) => first + i);
const ids = [...range(9022001, 23), ...range(19142001, 7), ...range(19001001, 6), ...range(40003001, 17), ...range(41001009, 3)];
const rec = (id: number): string => `v${id}`;

const sources: StorySources = {
  verses: ids.map((id) => ({ id: rec(id), fields: { verseID: String(id) } })),
  events: [
    { id: 'e1', fields: { title: 'Reign of Saul', startDate: '-1094', duration: '40Y', verses: range(9022001, 23).map(rec) } },
    { id: 'e2', fields: { title: 'Lifetime of Gad', startDate: '-1100', duration: '70Y', verses: range(9022001, 2).map(rec) } },
    { id: 'e3', fields: { title: 'John Baptizes Jesus', startDate: '26', duration: '1D', verses: [...range(40003013, 5), ...range(41001009, 3)].map(rec) } },
  ],
  books: [],
  entities: [{ entityId: 'place:adullam_31', entityType: 'place', name: 'Adullam', summary: 's', latitude: 31, longitude: 35, verseIds: [9022001] }],
  crossReferences: [{ fromVerseId: 19142001, toStartVerseId: 9022001, toEndVerseId: 9022002, votes: 4 }],
  psalmTitles: new Map([[142, 'A Prayer when he was in the cave.']]),
  verseText: new Map([[9022001, 'David therefore departed thence, and escaped to the cave Adullam:']]),
};
const david = '@ DAVID | Saul and David | David\n1SA 22:1-2 | The cave | Adullam\n';
const problem = (list: string): string => {
  try {
    parseUnfoldingStory(list, sources);
  } catch (error) {
    return (error as { internalDetail?: string }).internalDetail ?? '';
  }
  return '';
};

describe('parseUnfoldingStory', () => {
  it('dates a passage by its event in ordinary BC years, and gives the psalm the place and date above it', () => {
    const [era] = parseUnfoldingStory(`${david}+ PSA 142 | Inside the cave | ! Or En-gedi.\n`, sources);
    expect(era!.items[0]).toMatchObject({ startYear: -1095, endYear: -1055, dateBasis: 'Reign of Saul', placeEntityId: 'place:adullam_31' });
    expect(era!.items[1]).toMatchObject({
      kind: 'PSALM',
      startYear: -1095,
      placeEntityId: 'place:adullam_31',
      placedBy: 'A Prayer when he was in the cave.',
      note: 'Or En-gedi.',
    });
  });

  it('gives a retelling the date above it, and leaves a passage undated when its event covers too little of it', () => {
    const [era] = parseUnfoldingStory('@ J | Jesus | Jesus\nMAT 3:13-17 | Baptised\n& MRK 1:9-11\nMAT 3:1-12 | John\n', sources);
    expect(era!.items[0]).toMatchObject({ startYear: 26 });
    expect(era!.items[1]).toMatchObject({ kind: 'RETELLING', title: 'The same, in Mark', startYear: 26 });
    expect(era!.items[2]!.startYear).toBeUndefined();
  });

  it('finds every verse the story leaves out', () => {
    const eras = parseUnfoldingStory(david, sources);
    expect(missingFromStory(eras, [9022001, 9022002, 9022003, 9022004, 19001001])).toEqual([{ start: 9022003, end: 19001001 }]);
    expect(missingFromStory(eras, [9022001, 9022002])).toEqual([]);
  });

  it('refuses what its sources do not support', () => {
    expect(problem(`${david}+ PSA 1 | Untitled\n`)).toMatch(/no title of its own/);
    expect(problem('@ D | D | D\n1SA 22:6-9 | Doeg\n+ PSA 142 | Cave\n')).toMatch(/no cross-reference ties/);
    expect(problem('@ D | D | D\n1SA 22:6-9 | Doeg | Adullam\n')).toMatch(/does not mention a located place "Adullam"/);
    expect(problem(`${david}& MRK 1:9-11\n`)).toMatch(/nothing ties "MRK 1:9-11"/);
    expect(problem('@ D | D | D\n1SA 22:1-2 | "Escaped to the cave"\n')).toBe('');
    expect(problem('@ D | D | D\n1SA 22:1-2 | "Fled to the cave"\n')).toMatch(/does not have the words Fled/);
    expect(problem(`${david}1SA 22:2-5 | Again\n`)).toMatch(/repeats verses/);
    expect(problem('@ D | D | D\n1SA 22:6-9 | Doeg | = Made up\n')).toMatch(/no event "Made up"/);
  });
});
