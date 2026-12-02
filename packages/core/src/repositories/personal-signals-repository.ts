// FR-506 Personal Signals (B4 §4.3 `personal_signals`) — the reader's own Promise / Command /
// Warning / Wisdom marks, or marks they name themselves, each with an optional note.
//
// A synced table: UUID v4 ids and soft deletes only (AGENTS.md rule 2). The mark's own name and its
// note are E2EE under `e2ee:v1` while the Private Vault is enabled (rule 5). Curated signals live in
// the read-only `study_signals` pack and are never written here.

import type { CryptoPrimitivesAdapter, UserDbAdapter } from '../adapters';
import { isEncryptedEnvelope } from '../crypto/envelope';
import type { FieldCipher } from '../crypto/field-cipher';
import { uuidV4 } from '../crypto/uuid';
import { formatCanonicalRange } from '../domain/bbcccvvv';
import type { PersonalSignal, PersonalSignalCategory } from '../domain/types';
import { AppError } from '../errors/AppError';
import { PERSONAL_MARK_NAME_MAX, PERSONAL_MARK_NOTE_MAX } from '../signals/personal-marks';

const TABLE = 'personal_signals';
const COLUMNS = 'id, start_verse_id, end_verse_id, category, label_payload, note_payload, created_at';
const CATEGORIES: readonly PersonalSignalCategory[] = ['PROMISE', 'COMMAND', 'WARNING', 'WISDOM', 'CUSTOM'];

type PayloadColumn = 'label_payload' | 'note_payload';

interface PersonalSignalRow {
  id: string;
  start_verse_id: number;
  end_verse_id: number;
  category: string;
  label_payload: string | null;
  note_payload: string | null;
  created_at: string;
}

export interface PersonalSignalInput {
  readonly startVerseId: number;
  readonly endVerseId: number;
  readonly category: PersonalSignalCategory;
  /** The reader's own name; required for `CUSTOM` and ignored otherwise. */
  readonly label?: string;
  readonly note?: string;
}

export interface PersonalSignalsRepositoryOptions {
  readonly userDb: UserDbAdapter;
  readonly crypto: Pick<CryptoPrimitivesAdapter, 'randomBytes'>;
  readonly cipher?: FieldCipher;
  readonly now?: () => number;
}

export class PersonalSignalsRepository {
  private readonly userDb: UserDbAdapter;
  private readonly crypto: Pick<CryptoPrimitivesAdapter, 'randomBytes'>;
  private readonly cipher: FieldCipher | undefined;
  private readonly now: () => number;

  constructor(options: PersonalSignalsRepositoryOptions) {
    this.userDb = options.userDb;
    this.crypto = options.crypto;
    this.cipher = options.cipher;
    this.now = options.now ?? Date.now;
  }

  /** Every mark of the user, in Bible order. */
  async list(userId: string): Promise<PersonalSignal[]> {
    const { rows } = await this.userDb.query<PersonalSignalRow>(
      `SELECT ${COLUMNS} FROM personal_signals
        WHERE user_id = ? AND deleted_at IS NULL
        ORDER BY start_verse_id, end_verse_id, created_at`,
      [userId],
    );
    const marks = await Promise.all(rows.map((row) => this.hydrate(row)));
    return marks.filter((mark): mark is PersonalSignal => mark !== null);
  }

  async create(userId: string, input: PersonalSignalInput): Promise<void> {
    const id = uuidV4(this.crypto.randomBytes);
    const values = await this.seal(id, input);
    const ts = this.timestamp();
    await this.userDb.execute(
      `INSERT INTO personal_signals
         (id, user_id, start_verse_id, end_verse_id, category, label_payload, note_payload,
          is_encrypted, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        userId,
        Math.min(input.startVerseId, input.endVerseId),
        Math.max(input.startVerseId, input.endVerseId),
        input.category,
        values.label,
        values.note,
        values.isEncrypted ? 1 : 0,
        ts,
        ts,
      ],
    );
  }

  /** Replace a mark's kind, name and note. A mark that cannot be read now is left untouched. */
  async update(id: string, userId: string, input: Pick<PersonalSignalInput, 'category' | 'label' | 'note'>): Promise<void> {
    const { rows } = await this.userDb.query<PersonalSignalRow>(
      `SELECT ${COLUMNS} FROM personal_signals WHERE id = ? AND user_id = ? AND deleted_at IS NULL LIMIT 1`,
      [id, userId],
    );
    const row = rows[0];
    if (row === undefined) return;
    if ((await this.hydrate(row))?.locked === true) {
      throw new AppError({
        code: 'CRYPTO_VAULT_LOCKED',
        domain: 'CRYPTO',
        retryPolicy: 'USER_ACTION',
        userMessage: 'Unlock your Private Vault to change this mark.',
        internalDetail: `Refused to overwrite an unreadable ${TABLE} row.`,
      });
    }
    const values = await this.seal(id, input);
    await this.userDb.execute(
      `UPDATE personal_signals
          SET category = ?, label_payload = ?, note_payload = ?, is_encrypted = ?, updated_at = ?
        WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      [input.category, values.label, values.note, values.isEncrypted ? 1 : 0, this.timestamp(), id, userId],
    );
  }

  /** Soft-delete only (AGENTS.md rule 2). */
  async remove(id: string, userId: string): Promise<void> {
    const ts = this.timestamp();
    await this.userDb.execute(
      `UPDATE personal_signals SET deleted_at = ?, updated_at = ?
        WHERE id = ? AND user_id = ? AND deleted_at IS NULL`,
      [ts, ts, id, userId],
    );
  }

  private async seal(
    id: string,
    input: Pick<PersonalSignalInput, 'category' | 'label' | 'note'>,
  ): Promise<{ label: string | null; note: string | null; isEncrypted: boolean }> {
    const label = input.category === 'CUSTOM' ? (input.label ?? '').trim().slice(0, PERSONAL_MARK_NAME_MAX) : '';
    const note = (input.note ?? '').trim().slice(0, PERSONAL_MARK_NOTE_MAX);
    if (input.category === 'CUSTOM' && label === '') {
      throw new AppError({
        code: 'DB_OPERATION_FAILED',
        domain: 'DB',
        retryPolicy: 'USER_ACTION',
        userMessage: 'Give your mark a name.',
        internalDetail: `${TABLE}: a CUSTOM mark needs a label.`,
      });
    }
    const cipher = this.cipher;
    const key = cipher !== undefined && (label !== '' || note !== '') && (await cipher.isEnabled()) ? cipher : null;
    const write = async (column: PayloadColumn, text: string): Promise<string | null> => {
      if (text === '') return null;
      return key === null ? text : key.encrypt(TABLE, id, column, text);
    };
    return {
      label: await write('label_payload', label),
      note: await write('note_payload', note),
      isEncrypted: key !== null,
    };
  }

  /** `undefined` = something is stored but it cannot be read now. */
  private async open(id: string, column: PayloadColumn, stored: string | null): Promise<string | null | undefined> {
    if (stored === null || !isEncryptedEnvelope(stored)) return stored;
    try {
      return await this.cipher?.decrypt(TABLE, id, column, stored);
    } catch {
      return undefined;
    }
  }

  private async hydrate(row: PersonalSignalRow): Promise<PersonalSignal | null> {
    const category = CATEGORIES.find((known) => known === row.category);
    if (category === undefined) return null; // written by a newer app version
    const label = await this.open(row.id, 'label_payload', row.label_payload);
    const note = await this.open(row.id, 'note_payload', row.note_payload);
    return {
      id: row.id,
      startVerseId: row.start_verse_id,
      endVerseId: row.end_verse_id,
      passageReference: formatCanonicalRange(row.start_verse_id, row.end_verse_id),
      category,
      label: label ?? null,
      note: note ?? null,
      locked: label === undefined || note === undefined,
      createdAt: row.created_at,
    };
  }

  private timestamp(): string {
    return new Date(this.now()).toISOString();
  }
}
