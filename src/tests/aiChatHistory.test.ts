import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  AI_CHAT_DB_NAME,
  AI_CHAT_DB_VERSION,
  AI_CHAT_EXPORT_APP_ID,
  AI_CHAT_EXPORT_VERSION,
  MAX_AI_CHAT_EXPORT_BYTES,
  clearAllAiChatThreads,
  closeAiChatDb,
  createChatThreadId,
  deleteAiChatThread,
  deriveChatTitle,
  exportAllAiChatThreads,
  getAiChatExportFilename,
  getAiChatStorageBytes,
  getAiChatThread,
  importAiChatThreads,
  listAiChatSummaries,
  parseAiChatImportJson,
  saveAiChatThread,
  serializeAiChatExport,
  type AiChatThread,
  type PersistedAiChatMessage,
} from '../services/aiChatHistory';

function makeSampleThread(
  overrides: Partial<AiChatThread> = {},
): AiChatThread {
  return {
    id: overrides.id ?? 'chat_sample_1',
    title: overrides.title ?? 'Patience in the Quran',
    createdAt: overrides.createdAt ?? 1_700_000_000_000,
    updatedAt: overrides.updatedAt ?? 1_700_000_001_000,
    messages: overrides.messages ?? [
      { id: 'm1', role: 'user', text: 'What does the Quran say about patience?' },
      {
        id: 'm2',
        role: 'assistant',
        text: 'Allah is with those who are patient.',
        citations: [
          {
            kind: 'quran',
            surah: 2,
            ayah: 153,
            label: 'Surah Al-Baqarah (2:153)',
            quote: 'Indeed, Allah is with the patient.',
          },
          {
            kind: 'hadith',
            collectionId: 'bukhari',
            sectionNumber: 1,
            hadithNumber: 1,
            label: 'Sahih al-Bukhari #1',
            quote: 'Actions are judged by intentions.',
          },
        ],
      },
    ],
  };
}

async function writeRawRecordToChatsStore(record: Record<string, unknown>): Promise<void> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(AI_CHAT_DB_NAME, AI_CHAT_DB_VERSION);
    req.onupgradeneeded = () => {
      const database = req.result;
      if (!database.objectStoreNames.contains('chats')) {
        database.createObjectStore('chats', { keyPath: 'id' });
      }
      if (!database.objectStoreNames.contains('chat_meta')) {
        database.createObjectStore('chat_meta', { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });

  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('chats', 'readwrite');
      tx.objectStore('chats').put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

describe('aiChatHistory service', () => {
  beforeEach(async () => {
    await clearAllAiChatThreads();
    closeAiChatDb();
  });

  afterEach(async () => {
    await clearAllAiChatThreads();
    closeAiChatDb();
  });

  it('derives concise chat titles with whitespace normalization, 60-char truncation, and untitled fallback', () => {
    expect(
      deriveChatTitle([
        { id: '1', role: 'assistant', text: 'Welcome', citations: [] },
        { id: '2', role: 'user', text: '  Explain   the   virtues\n\nof   Sabr  ' },
      ]),
    ).toBe('Explain the virtues of Sabr');

    const longPrompt =
      'Please explain the significance and virtues of Surah Al-Kahf on Fridays according to authentic narrations';
    const truncated = deriveChatTitle([
      { id: '1', role: 'user', text: longPrompt },
    ]);
    expect(truncated.length).toBeLessThanOrEqual(60);
    expect(truncated.endsWith('…')).toBe(true);

    expect(deriveChatTitle([])).toBe('Untitled study chat');
    expect(
      deriveChatTitle([
        { id: '1', role: 'assistant', text: 'Only assistant message', citations: [] },
      ]),
    ).toBe('Untitled study chat');

    const id1 = createChatThreadId(1700000000000);
    const id2 = createChatThreadId(1700000000000);
    expect(id1).toMatch(/^chat_1700000000000_/);
    expect(id2).not.toBe(id1);
  });

  it('saves, lists sorted summaries, loads full threads, computes storage bytes, deletes, and clears', async () => {
    const older = makeSampleThread({
      id: 'chat_old',
      title: '',
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        { id: 'u1', role: 'user', text: '  First   question   for   auto title  ' },
        { id: 'a1', role: 'assistant', text: 'First answer', citations: [] },
      ],
    });
    const newer = makeSampleThread({
      id: 'chat_new',
      title: 'Newer Study Chat',
      createdAt: 1500,
      updatedAt: 5000,
    });
    const middle = makeSampleThread({
      id: 'chat_mid',
      title: 'Middle Study Chat',
      createdAt: 1200,
      updatedAt: 3500,
    });

    const olderSummary = await saveAiChatThread(older);
    const newerSummary = await saveAiChatThread(newer);
    const middleSummary = await saveAiChatThread(middle);

    expect(olderSummary.title).toBe('First question for auto title');
    expect(olderSummary.messageCount).toBe(2);
    expect(olderSummary.byteSize).toBeGreaterThan(0);

    const summaries = await listAiChatSummaries();
    expect(summaries.map((s) => s.id)).toEqual(['chat_new', 'chat_mid', 'chat_old']);
    expect(summaries[0]).toEqual(newerSummary);

    const totalBytes = await getAiChatStorageBytes();
    expect(totalBytes).toBe(
      olderSummary.byteSize + newerSummary.byteSize + middleSummary.byteSize,
    );

    const loadedNewer = await getAiChatThread('chat_new');
    expect(loadedNewer).toEqual(newer);
    expect(await getAiChatThread('nonexistent')).toBeNull();
    expect(await getAiChatThread('   ')).toBeNull();

    const exportedAll = await exportAllAiChatThreads();
    expect(exportedAll.map((t) => t.id)).toEqual(['chat_new', 'chat_mid', 'chat_old']);

    await deleteAiChatThread('chat_mid');
    expect((await listAiChatSummaries()).map((s) => s.id)).toEqual([
      'chat_new',
      'chat_old',
    ]);
    expect(await getAiChatThread('chat_mid')).toBeNull();
    expect(await getAiChatStorageBytes()).toBe(
      olderSummary.byteSize + newerSummary.byteSize,
    );

    await clearAllAiChatThreads();
    expect(await listAiChatSummaries()).toEqual([]);
    expect(await getAiChatStorageBytes()).toBe(0);
  });

  it('rejects empty thread id or threads with no valid messages on save', async () => {
    await expect(
      saveAiChatThread(makeSampleThread({ id: '   ' })),
    ).rejects.toThrow();

    await expect(
      saveAiChatThread(
        makeSampleThread({
          messages: [
            { id: 'u1', role: 'user', text: '   ' },
          ] as PersistedAiChatMessage[],
        }),
      ),
    ).rejects.toThrow();
  });

  it('evicts malformed records from chats store when read by getAiChatThread', async () => {
    await writeRawRecordToChatsStore({
      id: 'corrupt_chat_1',
      title: 'Corrupt',
      createdAt: 1000,
      updatedAt: 2000,
      messages: 'not-an-array',
    });
    closeAiChatDb();

    expect(await getAiChatThread('corrupt_chat_1')).toBeNull();

    // Confirm record was evicted and is no longer returned by raw export
    expect(await exportAllAiChatThreads()).toEqual([]);
  });

  it('serializes and parses export JSON cleanly while stripping malformed citations and extra fields', () => {
    const fixedDate = new Date(2026, 11, 17, 9, 30, 0);
    expect(getAiChatExportFilename(fixedDate)).toBe(
      'noor-sakinah-ai-chats-2026-12-17.json',
    );

    const threadWithExtras = {
      ...makeSampleThread({ id: 'chat_export_1' }),
      apiKey: 'secret-should-be-stripped',
      extraProp: 123,
    } as unknown as AiChatThread;

    const json = serializeAiChatExport([threadWithExtras], fixedDate);
    expect(json).not.toContain('secret-should-be-stripped');
    expect(json).not.toContain('extraProp');

    const parsedRaw = JSON.parse(json) as {
      app: string;
      version: number;
      exportedAt: string;
      threads: Array<Record<string, unknown>>;
    };
    expect(parsedRaw.app).toBe(AI_CHAT_EXPORT_APP_ID);
    expect(parsedRaw.version).toBe(AI_CHAT_EXPORT_VERSION);
    expect(parsedRaw.exportedAt).toBe(fixedDate.toISOString());

    const roundTrip = parseAiChatImportJson(json);
    expect(roundTrip.ok).toBe(true);
    if (roundTrip.ok) {
      expect(roundTrip.threads).toHaveLength(1);
      expect(roundTrip.threads[0]).toEqual(makeSampleThread({ id: 'chat_export_1' }));
    }

    // Parse payload containing valid + invalid citations, error role turns, and unknown fields
    const dirtyImport = JSON.stringify({
      app: AI_CHAT_EXPORT_APP_ID,
      version: AI_CHAT_EXPORT_VERSION,
      exportedAt: fixedDate.toISOString(),
      threads: [
        {
          id: 'chat_dirty',
          title: '',
          createdAt: 100,
          updatedAt: 200,
          secretKey: 'do-not-keep',
          messages: [
            { id: 'u1', role: 'user', text: 'Question with extra field', extra: true },
            { id: 'err1', role: 'error', errorKey: 'aiErrorHttp' },
            { id: 'empty1', role: 'user', text: '   ' },
            {
              id: 'a1',
              role: 'assistant',
              text: 'Grounded answer',
              citations: [
                {
                  kind: 'quran',
                  surah: 999,
                  ayah: 1,
                  label: 'Invalid Surah',
                },
                {
                  kind: 'quran',
                  surah: 1,
                  ayah: 1,
                  label: 'Al-Fatihah 1:1',
                  unknownField: 'strip-me',
                },
                {
                  kind: 'hadith',
                  collectionId: 'unknown_col',
                  hadithNumber: 1,
                  label: 'Invalid Hadith',
                },
                {
                  kind: 'hadith',
                  collectionId: 'muslim',
                  sectionNumber: 2,
                  hadithNumber: 10,
                  label: 'Sahih Muslim #10',
                },
              ],
            },
          ],
        },
      ],
    });

    const sanitized = parseAiChatImportJson(dirtyImport);
    expect(sanitized.ok).toBe(true);
    if (sanitized.ok) {
      expect(sanitized.threads).toEqual([
        {
          id: 'chat_dirty',
          title: 'Question with extra field',
          createdAt: 100,
          updatedAt: 200,
          messages: [
            { id: 'u1', role: 'user', text: 'Question with extra field' },
            {
              id: 'a1',
              role: 'assistant',
              text: 'Grounded answer',
              citations: [
                { kind: 'quran', surah: 1, ayah: 1, label: 'Al-Fatihah 1:1' },
                {
                  kind: 'hadith',
                  collectionId: 'muslim',
                  sectionNumber: 2,
                  hadithNumber: 10,
                  label: 'Sahih Muslim #10',
                },
              ],
            },
          ],
        },
      ]);
    }
  });

  it('returns typed error codes for oversized, invalid JSON, wrong format, unsupported version, and empty imports', () => {
    const oversized = 'x'.repeat(MAX_AI_CHAT_EXPORT_BYTES + 1);
    expect(parseAiChatImportJson(oversized)).toEqual({ ok: false, error: 'too_large' });

    expect(parseAiChatImportJson('{bad json')).toEqual({
      ok: false,
      error: 'invalid_json',
    });

    expect(
      parseAiChatImportJson(JSON.stringify({ app: 'other-app', version: 1, threads: [] })),
    ).toEqual({ ok: false, error: 'invalid_format' });

    expect(
      parseAiChatImportJson(
        JSON.stringify({ app: AI_CHAT_EXPORT_APP_ID, version: 1, threads: 'nope' }),
      ),
    ).toEqual({ ok: false, error: 'invalid_format' });

    expect(
      parseAiChatImportJson(
        JSON.stringify({ app: AI_CHAT_EXPORT_APP_ID, version: 99, threads: [] }),
      ),
    ).toEqual({ ok: false, error: 'unsupported_version' });

    expect(
      parseAiChatImportJson(
        JSON.stringify({
          app: AI_CHAT_EXPORT_APP_ID,
          version: AI_CHAT_EXPORT_VERSION,
          threads: [{ id: '', messages: [] }],
        }),
      ),
    ).toEqual({ ok: false, error: 'empty_import' });
  });

  it('merges imported threads by id and updatedAt without deleting existing local chats', async () => {
    const localOnly = makeSampleThread({
      id: 'chat_local_only',
      title: 'Local Unrelated Chat',
      updatedAt: 1000,
    });
    const existingNewerOrEqual = makeSampleThread({
      id: 'chat_same_or_older',
      title: 'Existing Local Version',
      updatedAt: 5000,
    });
    const existingToUpdate = makeSampleThread({
      id: 'chat_update_me',
      title: 'Old Local Title',
      updatedAt: 2000,
    });

    await saveAiChatThread(localOnly);
    await saveAiChatThread(existingNewerOrEqual);
    await saveAiChatThread(existingToUpdate);

    const incomingOlder = makeSampleThread({
      id: 'chat_same_or_older',
      title: 'Older Incoming Version',
      updatedAt: 4000,
    });
    const incomingEqual = makeSampleThread({
      id: 'chat_local_only',
      title: 'Equal Timestamp Should Skip',
      updatedAt: 1000,
    });
    const incomingUpdate = makeSampleThread({
      id: 'chat_update_me',
      title: 'Updated Newer Title',
      updatedAt: 6000,
    });
    const incomingBrandNew = makeSampleThread({
      id: 'chat_brand_new',
      title: 'Brand New Imported Chat',
      updatedAt: 7000,
    });

    const stats = await importAiChatThreads([
      incomingOlder,
      incomingEqual,
      incomingUpdate,
      incomingBrandNew,
    ]);

    expect(stats).toEqual({
      importedCount: 1,
      updatedCount: 1,
      skippedCount: 2,
    });

    const summaries = await listAiChatSummaries();
    expect(summaries.map((s) => s.id)).toEqual([
      'chat_brand_new',
      'chat_update_me',
      'chat_same_or_older',
      'chat_local_only',
    ]);

    expect((await getAiChatThread('chat_update_me'))?.title).toBe(
      'Updated Newer Title',
    );
    expect((await getAiChatThread('chat_same_or_older'))?.title).toBe(
      'Existing Local Version',
    );
    expect((await getAiChatThread('chat_local_only'))?.title).toBe(
      'Local Unrelated Chat',
    );
    expect((await getAiChatThread('chat_brand_new'))?.title).toBe(
      'Brand New Imported Chat',
    );
  });
});
