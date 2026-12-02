// FR-506 — the reader's own marks: kept apart from the curated signals, soft-deleted, and with the
// name and note sealed whenever the Private Vault is on (also right after an app restart).

import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { isEncryptedEnvelope } from '../src/crypto/envelope';
import type { PersonalSignal, VerseSignal } from '../src/domain/types';
import { InductiveStudyRepository } from '../src/repositories/inductive-study-repository';
import { PersonalSignalsRepository, type PersonalSignalInput } from '../src/repositories/personal-signals-repository';
import { PrayerEngineRepository } from '../src/repositories/prayer-engine-repository';
import { VaultRepository } from '../src/repositories/vault-repository';
import { computeVerseMarks } from '../src/signals/marks';
import { filterPersonalMarks, personalMarkName, personalMarkNames, personalMarksByVerse } from '../src/signals/personal-marks';
import { createPersonalSignalsStore } from '../src/stores/personal-signals-store';

import { NodeLocalDeviceAdapter } from './helpers/node-local-device';
import { NodeUserDbAdapter } from './helpers/node-user-db';
import { webCryptoAdapter } from './helpers/webcrypto-adapter';

const USER = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const PASSPHRASE = 'correct horse battery staple';
const ROM_8_28 = 45008028;

const PROMISE: PersonalSignalInput = {
  startVerseId: ROM_8_28,
  endVerseId: ROM_8_28,
  category: 'PROMISE',
  note: 'For the hospital weeks',
};
const CUSTOM: PersonalSignalInput = { startVerseId: ROM_8_28, endVerseId: ROM_8_28, category: 'CUSTOM', label: ' For Mum ' };

let userDb: NodeUserDbAdapter;
let vault: VaultRepository;
let repo: PersonalSignalsRepository;

const open = (): void => {
  vault = new VaultRepository({ userDb, crypto: webCryptoAdapter });
  repo = new PersonalSignalsRepository({ userDb, crypto: webCryptoAdapter, cipher: vault.cipher() });
};

const stored = async () => {
  const { rows } = await userDb.query<{ label_payload: string | null; note_payload: string | null; is_encrypted: number; deleted_at: string | null }>(
    'SELECT label_payload, note_payload, is_encrypted, deleted_at FROM personal_signals ORDER BY created_at, id',
  );
  return rows;
};

beforeEach(() => {
  userDb = new NodeUserDbAdapter();
  open();
});

afterEach(() => userDb.close());

describe('PersonalSignalsRepository (FR-506)', () => {
  it('creates, changes and soft-deletes a mark for its own user only', async () => {
    await repo.create(USER, PROMISE);
    const [mark] = await repo.list(USER);
    expect(mark).toMatchObject({ category: 'PROMISE', note: 'For the hospital weeks', passageReference: 'Romans 8:28', locked: false });
    expect(await repo.list(OTHER)).toEqual([]);

    await repo.update(mark!.id, USER, { category: 'CUSTOM', label: ' For Mum ', note: '' });
    expect((await repo.list(USER))[0]).toMatchObject({ category: 'CUSTOM', label: 'For Mum', note: null });

    await repo.remove(mark!.id, OTHER);
    expect(await repo.list(USER)).toHaveLength(1);
    await repo.remove(mark!.id, USER);
    expect(await repo.list(USER)).toEqual([]);
    expect((await stored())[0]?.deleted_at).not.toBeNull();
  });

  it('asks for a name on a mark of your own', async () => {
    await expect(repo.create(USER, { ...CUSTOM, label: '  ' })).rejects.toMatchObject({ userMessage: 'Give your mark a name.' });
    expect(await stored()).toEqual([]);
  });

  it('stores only ciphertext for the name and note while the vault is on', async () => {
    await vault.initVault(USER, PASSPHRASE);
    await repo.create(USER, { ...CUSTOM, note: 'She is healing' });
    const [row] = await stored();
    expect(isEncryptedEnvelope(row!.label_payload ?? '')).toBe(true);
    expect(isEncryptedEnvelope(row!.note_payload ?? '')).toBe(true);
    expect(row!.is_encrypted).toBe(1);
    expect((await repo.list(USER))[0]).toMatchObject({ label: 'For Mum', note: 'She is healing', locked: false });
  });

  it('shows a locked mark without its words and refuses to overwrite them', async () => {
    await vault.initVault(USER, PASSPHRASE);
    await repo.create(USER, PROMISE);
    vault.lock();
    const [mark] = await repo.list(USER);
    expect(mark).toMatchObject({ category: 'PROMISE', note: null, locked: true });
    await expect(repo.update(mark!.id, USER, { category: 'WISDOM' })).rejects.toMatchObject({ code: 'CRYPTO_VAULT_LOCKED' });
    // A mark with nothing private in it can still be made.
    await repo.create(USER, { startVerseId: ROM_8_28, endVerseId: ROM_8_28, category: 'WISDOM' });
    expect(await repo.list(USER)).toHaveLength(2);
  });

  it('encrypts earlier marks when the vault is turned on', async () => {
    await repo.create(USER, { ...CUSTOM, note: 'Plain at first' });
    await vault.initVault(USER, PASSPHRASE);
    const [row] = await stored();
    expect(isEncryptedEnvelope(row!.label_payload ?? '')).toBe(true);
    expect(isEncryptedEnvelope(row!.note_payload ?? '')).toBe(true);
    expect((await repo.list(USER))[0]).toMatchObject({ label: 'For Mum', note: 'Plain at first' });
  });
});

describe('private writes after an app restart (B6 §4.2)', () => {
  it('never falls back to plain text because no screen has loaded the vault yet', async () => {
    await vault.initVault(USER, PASSPHRASE);
    open(); // a new process: nothing has called `load()`
    await expect(repo.create(USER, PROMISE)).rejects.toMatchObject({ code: 'CRYPTO_VAULT_LOCKED' });

    const localDevice = new NodeLocalDeviceAdapter();
    const notes = new InductiveStudyRepository({ userDb, localDevice, crypto: webCryptoAdapter, cipher: vault.cipher() });
    await expect(
      notes.createNote({ userId: USER, startVerseId: ROM_8_28, endVerseId: ROM_8_28, noteType: 'GENERAL', body: 'private' }),
    ).rejects.toMatchObject({ code: 'CRYPTO_VAULT_LOCKED' });
    const journal = new PrayerEngineRepository({ userDb, crypto: webCryptoAdapter, cipher: vault.cipher() });
    await expect(
      journal.logSession({ userId: USER, framework: 'ACTS', durationSeconds: 60, journal: 'private' }),
    ).rejects.toMatchObject({ code: 'CRYPTO_VAULT_LOCKED' });
    localDevice.close();
    expect(await stored()).toEqual([]);
  });

  it('marks a journal as plain only when it is plain', async () => {
    const journal = new PrayerEngineRepository({ userDb, crypto: webCryptoAdapter, cipher: vault.cipher() });
    await journal.logSession({ userId: USER, framework: 'ACTS', durationSeconds: 60, journal: 'before the vault' });
    const { rows } = await userDb.query<{ is_encrypted: number }>('SELECT is_encrypted FROM prayer_session_logs');
    expect(rows).toEqual([{ is_encrypted: 0 }]);
  });

  it('seals private text an earlier version left in plain text, on the next unlock', async () => {
    await vault.initVault(USER, PASSPHRASE);
    vault.lock();
    const careless = new PersonalSignalsRepository({ userDb, crypto: webCryptoAdapter });
    await careless.create(USER, PROMISE);
    expect((await stored())[0]?.note_payload).toBe('For the hospital weeks');

    await vault.unlockWithPassphrase(USER, PASSPHRASE);
    expect(isEncryptedEnvelope((await stored())[0]?.note_payload ?? '')).toBe(true);
    expect((await repo.list(USER))[0]?.note).toBe('For the hospital weeks');
  });
});

describe('personal marks on the page', () => {
  const mark = (over: Partial<PersonalSignal>): PersonalSignal => ({
    id: 'a',
    startVerseId: ROM_8_28,
    endVerseId: ROM_8_28,
    passageReference: 'Romans 8:28',
    category: 'PROMISE',
    label: null,
    note: null,
    locked: false,
    createdAt: '2026-12-02T09:00:00.000Z',
    ...over,
  });

  it('stays when the curated layer is hidden', () => {
    const curated = { signalId: 1, category: 'COMMAND', startVerseId: ROM_8_28, endVerseId: ROM_8_28 } as VerseSignal;
    const verses = [ROM_8_28 - 1, ROM_8_28, ROM_8_28 + 1];
    expect(computeVerseMarks([curated], verses, 'off').size).toBe(0);
    const mine = personalMarksByVerse([mark({}), mark({ id: 'b', endVerseId: ROM_8_28 + 1 })], verses);
    expect([...mine].map(([verse, marks]) => [verse, marks.map((m) => m.id)])).toEqual([
      [ROM_8_28, ['a', 'b']],
      [ROM_8_28 + 1, ['b']],
    ]);
  });

  it('names marks and offers the names used before, newest first', () => {
    expect(personalMarkName(mark({}))).toBe('Promise');
    expect(personalMarkName(mark({ category: 'CUSTOM', label: 'For Mum' }))).toBe('For Mum');
    expect(personalMarkName(mark({ category: 'CUSTOM', locked: true }))).toBe('My mark');
    const names = personalMarkNames([
      mark({ category: 'CUSTOM', label: 'for mum' }),
      mark({ category: 'CUSTOM', label: 'Courage', createdAt: '2026-12-04T09:00:00.000Z' }),
      mark({ category: 'CUSTOM', label: 'For Mum', createdAt: '2026-12-03T09:00:00.000Z' }),
      mark({}),
    ]);
    expect(names).toEqual(['Courage', 'For Mum']);
  });

  it('finds a mark by its name, note, reference or words', () => {
    const marks = [mark({}), mark({ id: 'b', category: 'CUSTOM', label: 'Courage', note: 'the interview' })];
    const texts = new Map([['a', 'all things work together for good']]);
    const ids = (query: string) => filterPersonalMarks(marks, texts, query).map((m) => m.id);
    expect(ids('')).toEqual(['a', 'b']);
    expect(ids('work GOOD')).toEqual(['a']);
    expect(ids('interview courage')).toEqual(['b']);
    expect(ids('romans 8')).toEqual(['a', 'b']);
  });
});

describe('personal signals store', () => {
  it('saves, changes and removes through one list, and reports why a save failed', async () => {
    const store = createPersonalSignalsStore(repo, async () => USER);
    await store.getState().reload();
    expect(store.getState().status).toBe('idle'); // not in use yet

    expect(await store.getState().save(PROMISE)).toBe(true);
    const id = store.getState().marks[0]!.id;
    expect(await store.getState().save({ ...PROMISE, category: 'CUSTOM', label: '' }, id)).toBe(false);
    expect(store.getState().error?.userMessage).toBe('Give your mark a name.');
    expect(store.getState().marks[0]?.category).toBe('PROMISE');

    expect(await store.getState().save({ ...PROMISE, category: 'WISDOM' }, id)).toBe(true);
    expect(store.getState().marks[0]?.category).toBe('WISDOM');
    expect(store.getState().error).toBeNull();
    expect(await store.getState().remove(id)).toBe(true);
    expect(store.getState().marks).toEqual([]);
  });
});
