import { describe, expect, it } from 'vitest';

import { describePack, formatByteSize } from '../src';

describe('describePack', () => {
  it('returns curated human titles and groups for known packs', () => {
    expect(describePack('core_bsb', 'TRANSLATION')).toEqual({
      title: 'Berean Standard Bible',
      badge: 'BSB',
      description: 'Clear, modern public-domain English translation',
      group: 'Translations',
    });
    expect(describePack('study_signals', 'STUDY_SIGNALS')).toMatchObject({
      title: 'Scripture Signals',
      badge: 'SIGNALS',
      group: 'Study & Signals',
    });
    expect(describePack('exegesis_step', 'EXEGESIS').group).toBe('Study & Signals');
  });

  it('humanizes unknown pack identifiers safely', () => {
    expect(describePack('trans_esv', 'TRANSLATION')).toMatchObject({
      title: 'ESV',
      badge: 'ESV',
      group: 'Translations',
    });
    expect(describePack('commentary_spurgeon', 'COMMENTARY')).toMatchObject({
      title: 'Spurgeon',
      badge: 'COMMENTARY',
      group: 'Study & Signals',
    });
  });
});

describe('formatByteSize', () => {
  it('formats bytes cleanly across units', () => {
    expect(formatByteSize(0)).toBe('0 B');
    expect(formatByteSize(512)).toBe('512 B');
    expect(formatByteSize(42 * 1024)).toBe('42 KB');
    expect(formatByteSize(18.6 * 1024 * 1024)).toBe('18.6 MB');
    expect(formatByteSize(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB');
  });
});
