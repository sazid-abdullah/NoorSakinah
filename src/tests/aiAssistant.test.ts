import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AI_MODELS,
  AI_PREFS_STORAGE_KEY,
  AiAssistantError,
  DEFAULT_AI_PREFS,
  GEMINI_API_BASE,
  askIslamicAssistant,
  buildGeminiGenerateUrl,
  clearAiApiKey,
  hasAiApiKey,
  loadAiPrefs,
  parseAiResponsePayload,
  sanitizeAiPrefs,
  saveAiPrefs,
} from '../services/aiAssistant';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('aiAssistant preferences and URL helpers', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('exposes Gemini constants and default model registry', () => {
    expect(GEMINI_API_BASE).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models',
    );
    expect(AI_PREFS_STORAGE_KEY).toBe('noorsakinah_ai_prefs_v1');
    expect(AI_MODELS).toEqual([
      { id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
      { id: 'gemini-4-hydrogen', label: 'Gemini 4 Hydrogen' },
    ]);
    expect(DEFAULT_AI_PREFS).toEqual({
      apiKey: '',
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('sanitizes untrusted AI preferences defensively', () => {
    expect(sanitizeAiPrefs(null)).toEqual(DEFAULT_AI_PREFS);
    expect(sanitizeAiPrefs('invalid')).toEqual(DEFAULT_AI_PREFS);
    expect(
      sanitizeAiPrefs({
        apiKey: '  AIza-test-key  ',
        model: 'gemini-4-hydrogen',
      }),
    ).toEqual({
      apiKey: 'AIza-test-key',
      model: 'gemini-4-hydrogen',
    });
    expect(
      sanitizeAiPrefs({
        apiKey: 12345,
        model: 'unknown-model',
      }),
    ).toEqual(DEFAULT_AI_PREFS);
  });

  it('saves, loads, checks, and clears only the API key in localStorage', () => {
    expect(hasAiApiKey()).toBe(false);
    expect(hasAiApiKey({ apiKey: '   ', model: 'gemini-3.5-flash-lite' })).toBe(
      false,
    );
    expect(
      hasAiApiKey({ apiKey: ' AIza-inline ', model: 'gemini-3.5-flash-lite' }),
    ).toBe(true);

    saveAiPrefs({
      apiKey: '  AIza-device-secret  ',
      model: 'gemini-4-hydrogen',
    });
    expect(loadAiPrefs()).toEqual({
      apiKey: 'AIza-device-secret',
      model: 'gemini-4-hydrogen',
    });
    expect(hasAiApiKey()).toBe(true);

    clearAiApiKey();
    expect(loadAiPrefs()).toEqual({
      apiKey: '',
      model: 'gemini-4-hydrogen',
    });
    expect(hasAiApiKey()).toBe(false);
  });

  it('handles malformed JSON and throwing localStorage gracefully', () => {
    window.localStorage.setItem(AI_PREFS_STORAGE_KEY, '{broken-json');
    expect(loadAiPrefs()).toEqual(DEFAULT_AI_PREFS);

    const throwingStorage = {
      getItem: () => {
        throw new Error('storage read blocked');
      },
      setItem: () => {
        throw new Error('storage write blocked');
      },
      removeItem: () => {
        throw new Error('storage remove blocked');
      },
      clear: () => {},
      key: () => null,
      length: 0,
    } satisfies Storage;

    vi.stubGlobal('localStorage', throwingStorage);

    expect(() => saveAiPrefs({ apiKey: 'key', model: 'gemini-4-hydrogen' })).not.toThrow();
    expect(loadAiPrefs()).toEqual(DEFAULT_AI_PREFS);
    expect(() => clearAiApiKey()).not.toThrow();
    expect(hasAiApiKey()).toBe(false);
  });

  it('builds Gemini generateContent URLs without ever appending ?key=', () => {
    const flashUrl = buildGeminiGenerateUrl('gemini-3.5-flash-lite');
    const hydrogenUrl = buildGeminiGenerateUrl('gemini-4-hydrogen');

    expect(flashUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent',
    );
    expect(hydrogenUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
    );
    expect(flashUrl).not.toContain('?key=');
    expect(hydrogenUrl).not.toContain('?key=');
    expect(flashUrl).not.toContain('key=');
  });
});

describe('parseAiResponsePayload', () => {
  it('parses valid JSON responses with Quran and Hadith citations', () => {
    const raw = JSON.stringify({
      answer: 'Seek assistance through patience and prayer.\n\nAllah is with the patient.',
      citations: [
        {
          kind: 'quran',
          surah: 2,
          ayah: 153,
          label: 'Al-Baqarah 2:153',
          quote: 'Indeed, Allah is with the patient.',
        },
        {
          kind: 'hadith',
          collectionId: 'muslim',
          sectionNumber: 0,
          hadithNumber: 1,
          label: 'Sahih Muslim Intro #1',
          quote: 'Wondrous is the affair of the believer.',
        },
      ],
    });

    const parsed = parseAiResponsePayload(raw, 'gemini-3.5-flash-lite');
    expect(parsed).toEqual({
      answer:
        'Seek assistance through patience and prayer.\n\nAllah is with the patient.',
      model: 'gemini-3.5-flash-lite',
      citations: [
        {
          kind: 'quran',
          surah: 2,
          ayah: 153,
          label: 'Al-Baqarah 2:153',
          quote: 'Indeed, Allah is with the patient.',
        },
        {
          kind: 'hadith',
          collectionId: 'muslim',
          sectionNumber: 0,
          hadithNumber: 1,
          label: 'Sahih Muslim Intro #1',
          quote: 'Wondrous is the affair of the believer.',
        },
      ],
    });
  });

  it('strips markdown code fences and sanitizes HTML while preserving paragraph breaks', () => {
    const fenced = [
      '```json',
      JSON.stringify({
        answer:
          '<p>First paragraph.</p><script>alert(1)</script>\n\n<p>Second paragraph &amp; reflection.</p>',
        citations: [
          {
            kind: 'quran',
            surah: 1,
            ayah: 1,
            label: '<b></b>',
            quote: '<style>body{}</style>In the name of <em>Allah</em>',
          },
          {
            kind: 'hadith',
            collectionId: 'nawawi',
            hadithNumber: 1,
            label: '<i></i>',
          },
        ],
      }),
      '```',
    ].join('\n');

    const parsed = parseAiResponsePayload(fenced, 'gemini-4-hydrogen');
    expect(parsed).toEqual({
      answer: 'First paragraph.\n\nSecond paragraph & reflection.',
      model: 'gemini-4-hydrogen',
      citations: [
        {
          kind: 'quran',
          surah: 1,
          ayah: 1,
          label: 'Surah 1:1',
          quote: 'In the name of Allah',
        },
        {
          kind: 'hadith',
          collectionId: 'nawawi',
          hadithNumber: 1,
          label: 'nawawi #1',
        },
      ],
    });
  });

  it('filters invalid citations, ignores invalid sectionNumber, and deduplicates valid ones', () => {
    const raw = JSON.stringify({
      answer: 'Verified summary.',
      citations: [
        null,
        'bad-entry',
        { kind: 'quran', surah: 0, ayah: 1, label: 'Invalid surah 0' },
        { kind: 'quran', surah: 115, ayah: 1, label: 'Invalid surah 115' },
        { kind: 'quran', surah: 2.5, ayah: 1, label: 'Float surah' },
        { kind: 'quran', surah: 2, ayah: 0, label: 'Invalid ayah 0' },
        { kind: 'quran', surah: 2, ayah: 1.2, label: 'Float ayah' },
        { kind: 'quran', surah: 2, ayah: 255, label: 'Ayat al-Kursi' },
        { kind: 'quran', surah: 2, ayah: 255, label: 'Duplicate Ayat al-Kursi' },
        { kind: 'hadith', collectionId: 'unknown', hadithNumber: 1, label: 'Bad' },
        { kind: 'hadith', collectionId: 'bukhari', hadithNumber: 0, label: 'Zero' },
        { kind: 'hadith', collectionId: 'bukhari', hadithNumber: -3, label: 'Neg' },
        {
          kind: 'hadith',
          collectionId: 'bukhari',
          sectionNumber: -1,
          hadithNumber: 1,
          label: 'Bukhari 1',
        },
        {
          kind: 'hadith',
          collectionId: 'bukhari',
          sectionNumber: 1,
          hadithNumber: 1,
          label: 'Duplicate Bukhari 1',
        },
        { kind: 'other', surah: 1, ayah: 1 },
      ],
    });

    const parsed = parseAiResponsePayload(raw, 'gemini-3.5-flash-lite');
    expect(parsed.citations).toEqual([
      {
        kind: 'quran',
        surah: 2,
        ayah: 255,
        label: 'Ayat al-Kursi',
      },
      {
        kind: 'hadith',
        collectionId: 'bukhari',
        hadithNumber: 1,
        label: 'Bukhari 1',
      },
    ]);
  });

  it('falls back cleanly on non-empty plain text and rejects empty or invalid payloads', () => {
    expect(
      parseAiResponsePayload(
        '<b>Plain reflection</b>\n\nConsult a scholar for rulings.',
        'gemini-3.5-flash-lite',
      ),
    ).toEqual({
      answer: 'Plain reflection\n\nConsult a scholar for rulings.',
      citations: [],
      model: 'gemini-3.5-flash-lite',
    });

    for (const emptyInput of [
      '',
      '   \n\t  ',
      '<script>alert(1)</script>',
      JSON.stringify({ answer: '   ', citations: [] }),
      JSON.stringify({ citations: [] }),
    ]) {
      expect(() =>
        parseAiResponsePayload(emptyInput, 'gemini-3.5-flash-lite'),
      ).toThrowError(AiAssistantError);

      try {
        parseAiResponsePayload(emptyInput, 'gemini-3.5-flash-lite');
      } catch (err) {
        expect(err).toBeInstanceOf(AiAssistantError);
        expect((err as AiAssistantError).code).toBe('INVALID_RESPONSE');
      }
    }
  });
});

describe('askIslamicAssistant', () => {
  it('sends x-goog-api-key header, language-specific systemInstruction, and caps question at 1000 chars', async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                { thought: true, text: 'internal reasoning' },
                {
                  text: JSON.stringify({
                    answer: 'ধৈর্য ও সালাতের মাধ্যমে সাহায্য চাও।',
                    citations: [
                      {
                        kind: 'quran',
                        surah: 2,
                        ayah: 45,
                        label: 'আল-বাকারা ২:৪৫',
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    );

    const longQuestion = `  ${'q'.repeat(1200)}  `;
    const controller = new AbortController();

    const result = await askIslamicAssistant(longQuestion, {
      lang: 'bn',
      apiKey: '  AIza-secret-bn  ',
      model: 'gemini-4-hydrogen',
      fetchImpl: fetchSpy,
      signal: controller.signal,
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [requestUrl, requestInit] = fetchSpy.mock.calls[0];
    expect(String(requestUrl)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-hydrogen:generateContent',
    );
    expect(String(requestUrl)).not.toContain('?key=');
    expect(String(requestUrl)).not.toContain('AIza-secret-bn');

    expect(requestInit?.method).toBe('POST');
    expect(requestInit?.signal).toBe(controller.signal);
    expect(requestInit?.headers).toEqual({
      'Content-Type': 'application/json',
      'x-goog-api-key': 'AIza-secret-bn',
    });

    const parsedBody = JSON.parse(String(requestInit?.body)) as {
      systemInstruction: { parts: { text: string }[] };
      contents: { role: string; parts: { text: string }[] }[];
      generationConfig: { responseMimeType: string; temperature: number };
    };

    const sysText = parsedBody.systemInstruction.parts[0].text;
    expect(sysText).toContain('Bangla');
    expect(sysText).toContain('Kutub al-Sittah');
    expect(sysText).toContain('40 Hadith Nawawi');
    expect(sysText.toLowerCase()).toContain('fatwa');
    expect(sysText).toContain('"citations"');

    expect(parsedBody.contents[0].parts[0].text).toHaveLength(1000);
    expect(parsedBody.generationConfig).toEqual({
      responseMimeType: 'application/json',
      temperature: 0.3,
    });

    expect(result).toEqual({
      answer: 'ধৈর্য ও সালাতের মাধ্যমে সাহায্য চাও।',
      model: 'gemini-4-hydrogen',
      citations: [
        {
          kind: 'quran',
          surah: 2,
          ayah: 45,
          label: 'আল-বাকারা ২:৪৫',
        },
      ],
    });
  });

  it('sends English systemInstruction when lang is en', async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    answer: 'Actions are judged by intentions.',
                    citations: [
                      {
                        kind: 'hadith',
                        collectionId: 'bukhari',
                        sectionNumber: 1,
                        hadithNumber: 1,
                        label: 'Sahih al-Bukhari 1',
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    );

    const result = await askIslamicAssistant('What is the role of niyyah?', {
      lang: 'en',
      apiKey: 'AIza-en-key',
      fetchImpl: fetchSpy,
    });

    const [, requestInit] = fetchSpy.mock.calls[0];
    const parsedBody = JSON.parse(String(requestInit?.body)) as {
      systemInstruction: { parts: { text: string }[] };
    };
    const sysText = parsedBody.systemInstruction.parts[0].text;
    expect(sysText).toContain('English (en)');
    expect(result.model).toBe('gemini-3.5-flash-lite');
    expect(result.citations).toHaveLength(1);
  });

  it('rejects missing key and empty question before issuing network requests', async () => {
    const fetchSpy = vi.fn<typeof fetch>();

    await expect(
      askIslamicAssistant('   ', {
        lang: 'en',
        apiKey: 'AIza-valid',
        fetchImpl: fetchSpy,
      }),
    ).rejects.toMatchObject({
      name: 'AiAssistantError',
      code: 'EMPTY_QUESTION',
    });

    await expect(
      askIslamicAssistant('What is Sabr?', {
        lang: 'en',
        apiKey: '   ',
        fetchImpl: fetchSpy,
      }),
    ).rejects.toMatchObject({
      name: 'AiAssistantError',
      code: 'MISSING_KEY',
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('maps HTTP 401 and 429 responses to HTTP_ERROR with status without leaking apiKey', async () => {
    const secretKey = 'AIza-super-secret-do-not-leak';

    const unauthorizedFetch = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse(
        { error: { message: 'API key not valid. Please pass a valid key.' } },
        401,
      ),
    );

    await expect(
      askIslamicAssistant('Explain Taqwa', {
        lang: 'en',
        apiKey: secretKey,
        fetchImpl: unauthorizedFetch,
      }),
    ).rejects.toSatisfy((err: unknown) => {
      expect(err).toBeInstanceOf(AiAssistantError);
      const typed = err as AiAssistantError;
      expect(typed.code).toBe('HTTP_ERROR');
      expect(typed.status).toBe(401);
      expect(typed.message).toContain('API key not valid');
      expect(typed.message).not.toContain(secretKey);
      return true;
    });

    const rateLimitFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response('Too Many Requests', { status: 429 }),
    );

    await expect(
      askIslamicAssistant('Explain Taqwa', {
        lang: 'en',
        apiKey: secretKey,
        fetchImpl: rateLimitFetch,
      }),
    ).rejects.toMatchObject({
      name: 'AiAssistantError',
      code: 'HTTP_ERROR',
      status: 429,
    });
  });

  it('maps fetch rejections to NETWORK_ERROR and missing candidates to INVALID_RESPONSE', async () => {
    const failingFetch = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new TypeError('Failed to fetch'));

    await expect(
      askIslamicAssistant('Explain Ihsan', {
        lang: 'en',
        apiKey: 'AIza-key',
        fetchImpl: failingFetch,
      }),
    ).rejects.toMatchObject({
      name: 'AiAssistantError',
      code: 'NETWORK_ERROR',
    });

    const emptyCandidateFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ candidates: [] }));

    await expect(
      askIslamicAssistant('Explain Ihsan', {
        lang: 'en',
        apiKey: 'AIza-key',
        fetchImpl: emptyCandidateFetch,
      }),
    ).rejects.toMatchObject({
      name: 'AiAssistantError',
      code: 'INVALID_RESPONSE',
    });
  });
});
