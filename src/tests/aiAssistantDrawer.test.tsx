import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AiAssistantDrawer } from '../components/AiAssistantDrawer';
import { t } from '../i18n/translations';
import {
  AI_PREFS_STORAGE_KEY,
  type AiPrefs,
} from '../services/aiAssistant';
import {
  clearAllAiChatThreads,
  closeAiChatDb,
  saveAiChatThread,
  serializeAiChatExport,
} from '../services/aiChatHistory';
import { clearAllPacks } from '../services/offlineDb';
import {
  AudioPlayerProvider,
  type AudioElementLike,
} from '../store/audioPlayer';
import { BookmarksProvider } from '../store/bookmarks';
import {
  PREFS_STORAGE_KEY,
  PreferencesProvider,
  usePreferences,
} from '../store/preferences';
import { WorshipTrackerProvider } from '../store/worshipTracker';
import App from '../App';

function createFakeAudio(): AudioElementLike {
  return {
    src: '',
    paused: true,
    play: () => Promise.resolve(),
    pause: () => {},
    load: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
  };
}

function renderDrawer({
  open = true,
  onClose = vi.fn(),
  onOpenSettings = vi.fn(),
  onOpenSurah = vi.fn(),
  onOpenHadith = vi.fn(),
  aiPrefs = { apiKey: 'test-gemini-key', model: 'gemini-2.5-flash' },
  fetchImpl,
}: {
  open?: boolean;
  onClose?: () => void;
  onOpenSettings?: () => void;
  onOpenSurah?: (surah: number, ayah?: number | null) => void;
  onOpenHadith?: (
    collection:
      | 'bukhari'
      | 'muslim'
      | 'abudawud'
      | 'tirmidhi'
      | 'nasai'
      | 'ibnmajah'
      | 'nawawi',
    section: number | null,
    hadithNumber?: number | null,
  ) => void;
  aiPrefs?: AiPrefs;
  fetchImpl?: typeof fetch;
} = {}) {
  return render(
    <PreferencesProvider>
      <AiAssistantDrawer
        open={open}
        onClose={onClose}
        onOpenSettings={onOpenSettings}
        onOpenSurah={onOpenSurah}
        onOpenHadith={onOpenHadith}
        aiPrefs={aiPrefs}
        fetchImpl={fetchImpl}
      />
    </PreferencesProvider>,
  );
}

describe('AiAssistantDrawer', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    window.location.hash = '';
    await clearAllPacks();
    await clearAllAiChatThreads();
    closeAiChatDb();
  });

  afterEach(async () => {
    await clearAllAiChatThreads();
    closeAiChatDb();
  });

  it('renders nothing when open is false', () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;
    const { container } = renderDrawer({ open: false, fetchImpl: fetchMock });
    expect(container.firstChild).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('shows disclaimer, missing-key prompt, and Open Settings CTA when API key is missing', () => {
    const onOpenSettings = vi.fn();
    renderDrawer({
      aiPrefs: { apiKey: '', model: 'gemini-2.5-flash' },
      onOpenSettings,
    });

    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(
      screen.getByText(
        'Study aid grounded in Quran & Hadith — not a fatwa. Consult a qualified scholar for rulings.',
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        'Add your free Google AI Studio Gemini API key in Settings to use the AI assistant.',
      ),
    ).toBeTruthy();
    expect(screen.queryByRole('textbox', { name: 'Ask Islamic study question' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }));
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
  });

  it('submits question, renders sanitized answer and clickable Quran & Hadith citations', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      answer:
                        '<p>Patience is praised.<script>alert("xss")</script></p>\nSeek help through patience and prayer.',
                      citations: [
                        {
                          kind: 'quran',
                          surah: 2,
                          ayah: 153,
                          label: 'Surah Al-Baqarah (2:153)',
                          quote: '<b>Indeed, Allah is with the patient.</b>',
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
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    const onClose = vi.fn();
    const onOpenSurah = vi.fn();
    const onOpenHadith = vi.fn();

    renderDrawer({
      onClose,
      onOpenSurah,
      onOpenHadith,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const askBtn = screen.getByRole('button', { name: 'Ask' }) as HTMLButtonElement;
    expect(askBtn.disabled).toBe(true);

    const textarea = screen.getByRole('textbox', { name: 'Ask Islamic study question' }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'Tell me about patience' } });
    expect(askBtn.disabled).toBe(false);

    fireEvent.click(askBtn);

    // Input clears immediately and user bubble + composer placement are preserved
    expect(textarea.value).toBe('');
    const thread = document.querySelector('.ai-chat-thread') as HTMLElement | null;
    const composer = document.querySelector('.ai-composer') as HTMLElement | null;
    expect(thread).toBeTruthy();
    expect(composer).toBeTruthy();
    expect(thread!.contains(composer!)).toBe(false);
    expect(within(thread!).getByText('Tell me about patience')).toBeTruthy();
    expect(thread!.querySelector('.ai-msg-user')).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByText(/Patience is praised\./)).toBeTruthy();
    });
    expect(thread!.querySelector('.ai-msg-assistant')).toBeTruthy();
    expect(screen.queryByText(/alert\("xss"\)/)).toBeNull();
    expect(screen.getByText('Cited Sources')).toBeTruthy();
    expect(screen.getByText('Surah Al-Baqarah (2:153)')).toBeTruthy();
    expect(screen.getByText('Indeed, Allah is with the patient.')).toBeTruthy();
    expect(screen.getByText('Sahih al-Bukhari #1')).toBeTruthy();

    const citationsList = screen.getByRole('list');
    const items = within(citationsList).getAllByRole('listitem');
    expect(items).toHaveLength(2);

    fireEvent.click(within(items[0]).getByRole('button', { name: 'Open' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onOpenSurah).toHaveBeenCalledWith(2, 153);

    fireEvent.click(within(items[1]).getByRole('button', { name: 'Open' }));
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(onOpenHadith).toHaveBeenCalledWith('bukhari', 1, 1);
  });

  it('submits a quick prompt chip into the thread, keeps textarea empty, and hides starter chips', async () => {
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const parsedBody = JSON.parse(String(init?.body ?? '{}')) as {
        contents?: Array<{ parts?: Array<{ text?: string }> }>;
      };
      const sentPrompt = parsedBody.contents?.[0]?.parts?.[0]?.text ?? '';
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      answer: `Answer for: ${sentPrompt}`,
                      citations: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    renderDrawer({ fetchImpl: fetchMock as unknown as typeof fetch });

    const quickPromptText = 'What does the Quran say about patience (Sabr)?';
    fireEvent.click(screen.getByRole('button', { name: quickPromptText }));

    const thread = document.querySelector('.ai-chat-thread') as HTMLElement;
    expect(within(thread).getByText(quickPromptText)).toBeTruthy();
    expect(
      (screen.getByRole('textbox', { name: 'Ask Islamic study question' }) as HTMLTextAreaElement)
        .value,
    ).toBe('');

    await waitFor(() => {
      expect(screen.getByText(`Answer for: ${quickPromptText}`)).toBeTruthy();
    });
    expect(document.querySelector('.ai-quick-prompts')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('persists Q&A thread across drawer close/reopen, supports follow-up turns, and clears on New chat', async () => {
    let turn = 0;
    const fetchMock = vi.fn(async () => {
      turn += 1;
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      answer: `Assistant reply #${turn}`,
                      citations: [],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    const aiPrefs: AiPrefs = { apiKey: 'test-gemini-key', model: 'gemini-2.5-flash' };
    const { rerender } = render(
      <PreferencesProvider>
        <AiAssistantDrawer
          open
          onClose={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenSurah={vi.fn()}
          onOpenHadith={vi.fn()}
          aiPrefs={aiPrefs}
          fetchImpl={fetchMock as unknown as typeof fetch}
        />
      </PreferencesProvider>,
    );

    expect(screen.queryByRole('button', { name: 'New chat' })).toBeNull();

    const textarea = screen.getByRole('textbox', {
      name: 'Ask Islamic study question',
    }) as HTMLTextAreaElement;
    fireEvent.change(textarea, { target: { value: 'First question' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => {
      expect(screen.getByText('Assistant reply #1')).toBeTruthy();
    });
    expect(textarea.value).toBe('');
    expect(screen.getByRole('button', { name: 'New chat' })).toBeTruthy();

    // Close the drawer (open=false) while keeping AiAssistantDrawer mounted
    rerender(
      <PreferencesProvider>
        <AiAssistantDrawer
          open={false}
          onClose={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenSurah={vi.fn()}
          onOpenHadith={vi.fn()}
          aiPrefs={aiPrefs}
          fetchImpl={fetchMock as unknown as typeof fetch}
        />
      </PreferencesProvider>,
    );
    expect(screen.queryByRole('dialog')).toBeNull();

    // Reopen the drawer -> turn 1 remains visible and textarea is empty & ready
    rerender(
      <PreferencesProvider>
        <AiAssistantDrawer
          open
          onClose={vi.fn()}
          onOpenSettings={vi.fn()}
          onOpenSurah={vi.fn()}
          onOpenHadith={vi.fn()}
          aiPrefs={aiPrefs}
          fetchImpl={fetchMock as unknown as typeof fetch}
        />
      </PreferencesProvider>,
    );

    const reopenedTextarea = screen.getByRole('textbox', {
      name: 'Ask Islamic study question',
    }) as HTMLTextAreaElement;
    expect(reopenedTextarea.value).toBe('');
    expect(screen.getByText('First question')).toBeTruthy();
    expect(screen.getByText('Assistant reply #1')).toBeTruthy();

    // Submit follow-up turn 2 -> appended after turn 1
    fireEvent.change(reopenedTextarea, { target: { value: 'Second question' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => {
      expect(screen.getByText('Assistant reply #2')).toBeTruthy();
    });
    const thread = document.querySelector('.ai-chat-thread') as HTMLElement;
    const allMsgs = Array.from(thread.querySelectorAll('.ai-msg')).map((el) => el.textContent);
    expect(allMsgs).toEqual([
      'First question',
      'Assistant reply #1',
      'Second question',
      'Assistant reply #2',
    ]);

    // Click "New chat" -> clears thread, hides button, restores quick prompts
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('First question')).toBeNull();
    expect(screen.queryByText('Assistant reply #2')).toBeNull();
    expect(screen.queryByRole('button', { name: 'New chat' })).toBeNull();
    expect(document.querySelector('.ai-quick-prompts')).toBeTruthy();
  });

  it('renders an alert box when Gemini returns an HTTP error', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: { message: 'API key not valid.' },
        }),
        { status: 400 },
      );
    });

    renderDrawer({ fetchImpl: fetchMock as unknown as typeof fetch });

    fireEvent.change(
      screen.getByRole('textbox', { name: 'Ask Islamic study question' }),
      { target: { value: 'Virtues of Sabr' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        t('en', 'aiErrorHttp'),
      );
    });
  });

  it('renders localized Bangla AI error below prior answer in the thread and dynamically re-translates on EN <-> BN switch', async () => {
    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'light', lang: 'bn', arabicScript: 'indopak' }),
    );

    let callCount = 0;
    const fetchMock = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        answer: 'প্রথম উত্তরটি এখানে আছে।',
                        citations: [],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response(
        JSON.stringify({ error: { message: 'Quota exceeded' } }),
        { status: 429 },
      );
    });

    function DrawerWithLangToggle() {
      const { toggleLang } = usePreferences();
      return (
        <>
          <button type="button" onClick={toggleLang}>
            Toggle Lang
          </button>
          <AiAssistantDrawer
            open
            onClose={vi.fn()}
            onOpenSettings={vi.fn()}
            onOpenSurah={vi.fn()}
            onOpenHadith={vi.fn()}
            aiPrefs={{ apiKey: 'test-key', model: 'gemini-3.8-flash' }}
            fetchImpl={fetchMock as unknown as typeof fetch}
          />
        </>
      );
    }

    render(
      <PreferencesProvider>
        <DrawerWithLangToggle />
      </PreferencesProvider>,
    );

    const textarea = screen.getByRole('textbox', {
      name: t('bn', 'aiQuestionAria'),
    });
    fireEvent.change(textarea, { target: { value: 'সবর সম্পর্কে বলুন' } });
    fireEvent.click(screen.getByRole('button', { name: t('bn', 'aiAskCta') }));

    await waitFor(() => {
      expect(screen.getByText('প্রথম উত্তরটি এখানে আছে।')).toBeTruthy();
    });

    // Second request fails -> must keep turn 1 answer above and show Bangla error below
    fireEvent.change(textarea, { target: { value: 'আরেকটি প্রশ্ন' } });
    fireEvent.click(screen.getByRole('button', { name: t('bn', 'aiAskCta') }));

    await waitFor(() => {
      expect(screen.getByRole('alert').textContent).toContain(
        t('bn', 'aiErrorHttp'),
      );
    });
    expect(screen.getByText('প্রথম উত্তরটি এখানে আছে।')).toBeTruthy();
    expect(screen.getByText('আরেকটি প্রশ্ন')).toBeTruthy();

    // Switch BN -> EN -> active error alert re-translates dynamically
    fireEvent.click(screen.getByRole('button', { name: 'Toggle Lang' }));
    expect(screen.getByRole('alert').textContent).toContain(
      t('en', 'aiErrorHttp'),
    );
  });

  it('closes on Escape key and backdrop click while aborting any in-flight request', async () => {
    let capturedSignal: AbortSignal | null | undefined;
    const fetchMock = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          capturedSignal = init?.signal;
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('Aborted', 'AbortError'));
          });
        }),
    );

    const onClose = vi.fn();
    renderDrawer({
      onClose,
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    fireEvent.change(
      screen.getByRole('textbox', { name: 'Ask Islamic study question' }),
      { target: { value: 'In-flight question' } },
    );
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    expect(screen.getByRole('status').textContent).toContain(
      'Searching Quran & Hadith references...',
    );

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(capturedSignal?.aborted).toBe(true);

    // Wait a microtask to confirm aborted fetch rejection does not render an error alert
    await Promise.resolve();
    expect(screen.queryByRole('alert')).toBeNull();

    fireEvent.click(screen.getByTestId('ai-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('wires header Ask AI trigger, discovers 3-tier models on key save, auto-selects Best, and switches to Fast', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === 'https://generativelanguage.googleapis.com/v1beta/models') {
        expect(init?.method).toBe('GET');
        return new Response(
          JSON.stringify({
            models: [
              {
                name: 'models/embedding-001',
                supportedGenerationMethods: ['embedContent'],
              },
              {
                name: 'models/gemini-4-argon',
                displayName: 'Gemini 4 Argon',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-pro',
                displayName: 'Gemini 2.5 Pro',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash-image-preview',
                displayName: 'Gemini 2.5 Flash Image Preview',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.8-flash',
                displayName: 'Gemini 3.8 Flash',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.6-flash',
                displayName: 'Gemini 3.6 Flash',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-3.5-flash-lite',
                displayName: 'Gemini 3.5 Flash-Lite',
                supportedGenerationMethods: ['generateContent'],
              },
              {
                name: 'models/gemini-2.5-flash-tts',
                displayName: 'Gemini 2.5 Flash TTS',
                supportedGenerationMethods: ['generateContent'],
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('generativelanguage.googleapis.com') && url.includes(':generateContent')) {
        return new Response(
          JSON.stringify({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: JSON.stringify({
                        answer: 'Al-Fatihah is the opening chapter.',
                        citations: [
                          {
                            kind: 'quran',
                            surah: 1,
                            ayah: 1,
                            label: 'Surah Al-Fatihah (1:1)',
                          },
                        ],
                      }),
                    },
                  ],
                },
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/chapters')) {
        return new Response(
          JSON.stringify({
            chapters: [
              {
                id: 1,
                name_arabic: 'الفاتحة',
                name_simple: 'Al-Fatihah',
                translated_name: { name: 'The Opener' },
                revelation_place: 'makkah',
                verses_count: 7,
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/quran/verses/')) {
        return new Response(
          JSON.stringify({
            verses: [
              {
                id: 1,
                verse_key: '1:1',
                text_indopak: 'بِسْمِ اللّٰهِ الرَّحْمٰنِ الرَّحِيْمِ',
                text_uthmani: 'بِسْمِ ٱللَّهِ ٱلرَّحْمَـٰنِ ٱلرَّحِيمِ',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('/editions/')) {
        return new Response(
          JSON.stringify({
            chapter: [{ verse: 1, text: 'In the name of Allah.' }],
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    render(
      <PreferencesProvider>
        <BookmarksProvider>
          <WorshipTrackerProvider>
            <AudioPlayerProvider createAudio={createFakeAudio}>
              <App fetchImpl={fetchMock as unknown as typeof fetch} />
            </AudioPlayerProvider>
          </WorshipTrackerProvider>
        </BookmarksProvider>
      </PreferencesProvider>,
    );

    // Open AI drawer from header before key is configured -> click Open Settings
    fireEvent.click(screen.getByRole('button', { name: 'Open AI study assistant' }));
    expect(screen.getByRole('dialog')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open Settings' }));

    expect(window.location.hash).toBe('#/settings');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText('AI Study Assistant (BYOK)')).toBeTruthy();

    // Save BYOK Gemini key -> triggers GET /v1beta/models and auto-selects Best
    const keyInput = screen.getByLabelText('Gemini API Key') as HTMLInputElement;
    expect(keyInput.type).toBe('password');
    fireEvent.change(keyInput, { target: { value: 'AIza-local-device-key' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Key' }));

    expect(screen.getByText('Key saved')).toBeTruthy();
    await waitFor(() => {
      expect(
        screen.getByText('Auto-selected best model for your key'),
      ).toBeTruthy();
    });

    // Switching EN -> BN -> EN dynamically re-translates aiModelsNotice without re-fetching /v1beta/models
    const modelFetchCountBeforeLangSwitch = fetchMock.mock.calls.filter(
      ([callUrl]) =>
        String(callUrl) ===
        'https://generativelanguage.googleapis.com/v1beta/models',
    ).length;
    fireEvent.click(screen.getByRole('button', { name: 'Switch language' }));
    expect(
      screen.getByText(t('bn', 'aiModelsDetectedNote')),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('bn', 'langToggleAria') }));
    expect(
      screen.getByText(t('en', 'aiModelsDetectedNote')),
    ).toBeTruthy();
    expect(
      fetchMock.mock.calls.filter(
        ([callUrl]) =>
          String(callUrl) ===
          'https://generativelanguage.googleapis.com/v1beta/models',
      ).length,
    ).toBe(modelFetchCountBeforeLangSwitch);

    expect(
      fetchMock.mock.calls.some(
        ([callUrl, callInit]) =>
          String(callUrl) ===
            'https://generativelanguage.googleapis.com/v1beta/models' &&
          callInit?.method === 'GET',
      ),
    ).toBe(true);

    const modelGroup = screen.getByRole('group', { name: 'AI Model' });
    const bestBtn = within(modelGroup).getByRole('button', {
      name: /Best.*Gemini 3\.8 Flash/i,
    });
    const mediumBtn = within(modelGroup).getByRole('button', {
      name: /Medium.*Gemini 3\.6 Flash/i,
    });
    const fastBtn = within(modelGroup).getByRole('button', {
      name: /Fast.*Gemini 3\.5 Flash-Lite/i,
    });
    expect(bestBtn.getAttribute('aria-pressed')).toBe('true');
    expect(mediumBtn.getAttribute('aria-pressed')).toBe('false');
    expect(fastBtn.getAttribute('aria-pressed')).toBe('false');

    // Switch to Fast tier
    fireEvent.click(fastBtn);
    expect(fastBtn.getAttribute('aria-pressed')).toBe('true');
    expect(
      JSON.parse(window.localStorage.getItem(AI_PREFS_STORAGE_KEY) ?? '{}'),
    ).toEqual({
      apiKey: 'AIza-local-device-key',
      model: 'gemini-3.5-flash-lite',
      discoveredModels: [
        { tier: 'best', id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
        { tier: 'medium', id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash' },
        {
          tier: 'fast',
          id: 'gemini-3.5-flash-lite',
          label: 'Gemini 3.5 Flash-Lite',
        },
      ],
    });

    // Reopen AI drawer, ask question, verify selected model label & generateContent call, and jump to Surah 1
    fireEvent.click(screen.getByRole('button', { name: 'Open AI study assistant' }));
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByText('Gemini 3.5 Flash-Lite')).toBeTruthy();

    fireEvent.change(
      within(dialog).getByRole('textbox', { name: 'Ask Islamic study question' }),
      { target: { value: 'Tell me about Al-Fatihah' } },
    );
    fireEvent.click(within(dialog).getByRole('button', { name: 'Ask' }));

    await waitFor(() => {
      expect(within(dialog).getByText('Al-Fatihah is the opening chapter.')).toBeTruthy();
    });
    expect(
      fetchMock.mock.calls.some(([callUrl]) =>
        String(callUrl).includes(
          '/models/gemini-3.5-flash-lite:generateContent',
        ),
      ),
    ).toBe(true);

    fireEvent.click(within(dialog).getByRole('button', { name: 'Open' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(window.location.hash).toBe('#/quran/1/1');
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'Al-Fatihah' })).toBeTruthy();
    });

    // Return to Settings and clear key -> clears key and discoveredModels
    const primaryNav = screen.getByRole('navigation', { name: 'Primary navigation' });
    fireEvent.click(within(primaryNav).getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('button', { name: 'Refresh Models' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear Key' }));
    expect(screen.queryByText('Key saved')).toBeNull();
    expect(JSON.parse(window.localStorage.getItem(AI_PREFS_STORAGE_KEY) ?? '{}')).toEqual({
      apiKey: '',
      model: 'gemini-3.5-flash-lite',
    });
  });

  it('auto-saves conversations to IndexedDB, starts a New chat, and restores saved threads from History', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      answer: 'Surah Al-Asr reminds us of faith and patience.',
                      citations: [
                        {
                          kind: 'quran',
                          surah: 103,
                          ayah: 1,
                          label: 'Surah Al-Asr (103:1)',
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      );
    });

    renderDrawer({ fetchImpl: fetchMock as unknown as typeof fetch });

    const textarea = screen.getByRole('textbox', {
      name: 'Ask Islamic study question',
    });
    fireEvent.change(textarea, { target: { value: 'Explain Surah Al-Asr briefly' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));

    await waitFor(() => {
      expect(
        screen.getByText('Surah Al-Asr reminds us of faith and patience.'),
      ).toBeTruthy();
    });

    // Click New chat -> clears active view while keeping saved thread in IndexedDB
    fireEvent.click(screen.getByRole('button', { name: 'New chat' }));
    expect(screen.queryByText('Explain Surah Al-Asr briefly')).toBeNull();
    expect(document.querySelector('.ai-quick-prompts')).toBeTruthy();

    // Open History -> saved chat appears; clicking it restores the full conversation
    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    expect(screen.queryByRole('textbox', { name: 'Ask Islamic study question' })).toBeNull();

    await waitFor(() => {
      expect(screen.getByText('Explain Surah Al-Asr briefly')).toBeTruthy();
    });
    expect(screen.getByText(/Saved chats: 1/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^Explain Surah Al-Asr briefly/ }));

    await waitFor(() => {
      expect(
        screen.getByText('Surah Al-Asr reminds us of faith and patience.'),
      ).toBeTruthy();
    });
    expect(screen.getByText('Surah Al-Asr (103:1)')).toBeTruthy();
    expect(screen.getByRole('textbox', { name: 'Ask Islamic study question' })).toBeTruthy();
  });

  it('deletes a single thread and requires inline confirmation for Clear all', async () => {
    await saveAiChatThread({
      id: 'chat_hist_1',
      title: 'Thread One',
      createdAt: 1000,
      updatedAt: 2000,
      messages: [
        { id: '1', role: 'user', text: 'Question one' },
        { id: '2', role: 'assistant', text: 'Answer one', citations: [] },
      ],
    });
    await saveAiChatThread({
      id: 'chat_hist_2',
      title: 'Thread Two',
      createdAt: 3000,
      updatedAt: 4000,
      messages: [
        { id: '1', role: 'user', text: 'Question two' },
        { id: '2', role: 'assistant', text: 'Answer two', citations: [] },
      ],
    });

    renderDrawer();

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    await waitFor(() => {
      expect(screen.getByText('Thread One')).toBeTruthy();
      expect(screen.getByText('Thread Two')).toBeTruthy();
    });

    // Delete Thread One
    fireEvent.click(screen.getByRole('button', { name: 'Delete Thread One' }));
    await waitFor(() => {
      expect(screen.queryByText('Thread One')).toBeNull();
    });
    expect(screen.getByText('Thread Two')).toBeTruthy();

    // Clear all -> Cancel preserves Thread Two, Confirm deletes all
    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    expect(
      screen.getByText('Delete all saved AI chats from this device?'),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      screen.queryByText('Delete all saved AI chats from this device?'),
    ).toBeNull();
    expect(screen.getByText('Thread Two')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Clear all' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => {
      expect(
        screen.getByText(
          'No saved chats yet. Your conversations will appear here automatically.',
        ),
      ).toBeTruthy();
    });
  });

  it('validates Paste JSON import, imports valid chats, and exports JSON without leaking API key', async () => {
    const secretKey = 'AIza-secret-test-key-never-export';
    renderDrawer({ aiPrefs: { apiKey: secretKey, model: 'gemini-2.5-flash' } });

    fireEvent.click(screen.getByRole('button', { name: 'History' }));
    await waitFor(() => {
      expect(screen.getByText(/Saved chats: 0/)).toBeTruthy();
    });

    // Open Paste JSON and submit invalid JSON -> shows localized error alert
    fireEvent.click(screen.getByRole('button', { name: 'Paste JSON' }));
    const pasteBox = screen.getByRole('textbox', {
      name: 'Paste exported AI chat JSON here...',
    });
    fireEvent.change(pasteBox, { target: { value: '{not valid json' } });
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    expect(screen.getByRole('alert').textContent).toContain('Invalid JSON format.');

    // Submit valid exported payload -> imports into History
    const validExport = serializeAiChatExport([
      {
        id: 'chat_imported_1',
        title: 'Imported Tawakkul Study',
        createdAt: 1000,
        updatedAt: 5000,
        messages: [
          { id: '1', role: 'user', text: 'What is Tawakkul?' },
          {
            id: '2',
            role: 'assistant',
            text: 'Trusting in Allah while taking lawful means.',
            citations: [],
          },
        ],
      },
    ]);
    fireEvent.change(pasteBox, { target: { value: validExport } });
    fireEvent.click(screen.getByRole('button', { name: 'Import' }));

    await waitFor(() => {
      expect(screen.getByText('Imported Tawakkul Study')).toBeTruthy();
    });
    expect(screen.getByRole('status').textContent).toContain('Chat history imported.');

    // Export JSON -> captures Blob payload and confirms API key is absent
    let capturedBlob: Blob | null = null;
    const origCreateObjectURL = Object.getOwnPropertyDescriptor(URL, 'createObjectURL');
    const origRevokeObjectURL = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(() => {});

    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn((blob: Blob) => {
        capturedBlob = blob;
        return 'blob:mock-ai-export';
      }),
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });

    try {
      fireEvent.click(screen.getByRole('button', { name: 'Export JSON' }));
      await waitFor(() => {
        expect(screen.getByRole('status').textContent).toContain(
          'Chat history exported.',
        );
      });
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(capturedBlob).toBeTruthy();
      const exportedText = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsText(capturedBlob!);
      });
      expect(exportedText).toContain('Imported Tawakkul Study');
      expect(exportedText).not.toContain(secretKey);
    } finally {
      clickSpy.mockRestore();
      if (origCreateObjectURL) {
        Object.defineProperty(URL, 'createObjectURL', origCreateObjectURL);
      } else {
        Reflect.deleteProperty(URL, 'createObjectURL');
      }
      if (origRevokeObjectURL) {
        Object.defineProperty(URL, 'revokeObjectURL', origRevokeObjectURL);
      } else {
        Reflect.deleteProperty(URL, 'revokeObjectURL');
      }
    }
  });
});
