import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { HADITH_COLLECTIONS } from '../services/hadithRegistry';
import { clearAllPacks, closeOfflineDb } from '../services/offlineDb';
import { BookmarksProvider } from '../store/bookmarks';
import { PreferencesProvider, PREFS_STORAGE_KEY, usePreferences } from '../store/preferences';
import { HadithView, type HadithViewProps } from '../views/HadithView';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderHadithView(props: HadithViewProps = {}) {
  return render(
    <PreferencesProvider>
      <BookmarksProvider>
        <HadithView {...props} />
      </BookmarksProvider>
    </PreferencesProvider>,
  );
}

function HadithWithPrefsControls(props: HadithViewProps) {
  const { setLang } = usePreferences();
  return (
    <div>
      <button type="button" onClick={() => setLang('bn')}>
        Switch Bangla
      </button>
      <HadithView {...props} />
    </div>
  );
}

const INFO_PAYLOAD = {
  bukhari: {
    metadata: {
      sections: {
        '0': '',
        '1': 'Revelation',
        '2': 'Belief',
      },
      section_details: {
        '1': { hadithnumber_first: 1, hadithnumber_last: 7 },
        '2': { hadithnumber_first: 8, hadithnumber_last: 58 },
      },
    },
  },
  abudawud: {
    metadata: {
      sections: {
        '1': 'Purification',
      },
      section_details: {
        '1': { hadithnumber_first: 1, hadithnumber_last: 390 },
      },
    },
  },
};

function createHappyFetch(): typeof fetch {
  return vi.fn<typeof fetch>(async (input) => {
    const url = String(input);
    if (url.endsWith('/info.json')) {
      return jsonResponse(INFO_PAYLOAD);
    }
    if (url.includes('/eng-bukhari/sections/1.min.json')) {
      return jsonResponse({
        metadata: { section: { '1': 'Revelation' } },
        hadiths: [
          {
            hadithnumber: 1,
            arabicnumber: 1,
            text: 'The reward of deeds depends upon the intentions.',
            grades: [{ name: 'Al-Albani', grade: 'Sahih' }],
            reference: { book: 1, hadith: 1 },
          },
          {
            hadithnumber: 2,
            arabicnumber: 2,
            text: 'How is the Divine Inspiration revealed to you?',
            grades: [],
            reference: { book: 1, hadith: 2 },
          },
        ],
      });
    }
    if (url.includes('/ara-bukhari/sections/1.min.json')) {
      return jsonResponse({
        metadata: { section: { '1': 'بدء الوحي' } },
        hadiths: [
          { hadithnumber: 1, arabicnumber: 1, text: 'إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ' },
          { hadithnumber: 2, arabicnumber: 2, text: 'كَيْفَ يَأْتِيكَ الْوَحْيُ' },
        ],
      });
    }
    if (url.includes('/eng-bukhari/sections/2.min.json')) {
      return jsonResponse({
        metadata: { section: { '2': 'Belief' } },
        hadiths: [
          {
            hadithnumber: 8,
            arabicnumber: 8,
            text: 'Islam is based on five pillars.',
            grades: [],
            reference: { book: 2, hadith: 1 },
          },
        ],
      });
    }
    if (url.includes('/ara-bukhari/sections/2.min.json')) {
      return jsonResponse({
        metadata: { section: { '2': 'الإيمان' } },
        hadiths: [
          { hadithnumber: 8, arabicnumber: 8, text: 'بُنِيَ الإِسْلاَمُ عَلَى خَمْسٍ' },
        ],
      });
    }
    return jsonResponse({ error: 'Not found' }, 404);
  });
}

describe('HadithView', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearAllPacks();
  });

  afterEach(() => {
    closeOfflineDb();
  });

  it('renders all 7 collections in EN and displays Bangla + secondary English + Arabic titles in BN', () => {
    renderHadithView({ fetchImpl: createHappyFetch() });

    expect(
      screen.getByRole('heading', { name: 'Hadith Collections' }),
    ).toBeTruthy();
    for (const col of HADITH_COLLECTIONS) {
      expect(screen.getByText(col.nameEn)).toBeTruthy();
      expect(screen.getByText(col.nameAr)).toBeTruthy();
    }

    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'light', lang: 'bn', arabicScript: 'indopak' }),
    );
    renderHadithView({ fetchImpl: createHappyFetch() });

    expect(screen.getByRole('heading', { name: 'হাদিস সংকলন' })).toBeTruthy();
    expect(screen.getByText('সহীহ বুখারী')).toBeTruthy();
    expect(screen.getByText('চল্লিশ হাদীস (নববী)')).toBeTruthy();
  });

  it('loads chapters for a selected collection and filters them by title or number', async () => {
    renderHadithView({ fetchImpl: createHappyFetch() });

    fireEvent.click(screen.getByRole('button', { name: /Sahih al-Bukhari/ }));

    await waitFor(() => {
      expect(screen.getByText('Revelation')).toBeTruthy();
      expect(screen.getByText('Belief')).toBeTruthy();
    });
    expect(screen.getByText('#1–7')).toBeTruthy();

    const searchInput = screen.getByRole('searchbox', {
      name: 'Search hadith chapters',
    });
    fireEvent.change(searchInput, { target: { value: 'belief' } });

    expect(screen.queryByText('Revelation')).toBeNull();
    expect(screen.getByText('Belief')).toBeTruthy();

    fireEvent.change(searchInput, { target: { value: '1' } });
    expect(screen.getByText('Revelation')).toBeTruthy();
    expect(screen.queryByText('Belief')).toBeNull();

    fireEvent.change(searchInput, { target: { value: 'nonexistent' } });
    expect(
      screen.getByText('No matching chapters or hadiths found.'),
    ).toBeTruthy();
  });

  it('opens a chapter to display Arabic, localized text, grades, reference, and Cached offline badge on reopen', async () => {
    const fetchMock = createHappyFetch();
    renderHadithView({ fetchImpl: fetchMock });

    fireEvent.click(screen.getByRole('button', { name: /Sahih al-Bukhari/ }));
    await waitFor(() => {
      expect(screen.getByText('Revelation')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Revelation/ }));

    await waitFor(() => {
      expect(
        screen.getByText('The reward of deeds depends upon the intentions.'),
      ).toBeTruthy();
    });

    const arabicNode = screen.getByText('إِنَّمَا الأَعْمَالُ بِالنِّيَّاتِ');
    expect(arabicNode.getAttribute('dir')).toBe('rtl');
    expect(arabicNode.getAttribute('lang')).toBe('ar');
    expect(screen.getByText('Hadith #1')).toBeTruthy();
    expect(screen.getByText('Reference: Book 1, Hadith 1')).toBeTruthy();
    expect(screen.getByText('Al-Albani: Sahih')).toBeTruthy();
    expect(screen.queryByText('Cached offline')).toBeNull();

    // Filter inside chapter
    const hadithSearch = screen.getByRole('searchbox', { name: 'Search hadiths' });
    fireEvent.change(hadithSearch, { target: { value: 'intentions' } });
    expect(
      screen.getByText('The reward of deeds depends upon the intentions.'),
    ).toBeTruthy();
    expect(
      screen.queryByText('How is the Divine Inspiration revealed to you?'),
    ).toBeNull();
    fireEvent.change(hadithSearch, { target: { value: '' } });

    // Go back to chapters and reopen chapter 1 offline
    fireEvent.click(screen.getByRole('button', { name: 'Back to Chapters' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Revelation/ })).toBeTruthy();
    });

    const callsBeforeReopen = (fetchMock as ReturnType<typeof vi.fn>).mock.calls
      .length;
    fireEvent.click(screen.getByRole('button', { name: /Revelation/ }));

    await waitFor(() => {
      expect(
        screen.getByText('The reward of deeds depends upon the intentions.'),
      ).toBeTruthy();
    });
    expect(screen.getByText('Cached offline')).toBeTruthy();
    expect((fetchMock as ReturnType<typeof vi.fn>).mock.calls.length).toBe(
      callsBeforeReopen,
    );
  });

  it('supports Prev/Next chapter navigation with disabled boundary states', async () => {
    const controlled = renderHadithView({
      selectedCollection: 'bukhari',
      selectedSection: 1,
      fetchImpl: createHappyFetch(),
    });

    await waitFor(() => {
      expect(
        screen.getByText('The reward of deeds depends upon the intentions.'),
      ).toBeTruthy();
    });

    expect(
      (screen.getByRole('button', { name: 'Prev Chapter' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole('button', { name: 'Next Chapter' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    controlled.unmount();

    renderHadithView({ fetchImpl: createHappyFetch() });
    fireEvent.click(screen.getByRole('button', { name: /Sahih al-Bukhari/ }));

    await waitFor(() => {
      expect(screen.getByText('Revelation')).toBeTruthy();
    });
    fireEvent.click(screen.getByRole('button', { name: /Revelation/ }));

    await waitFor(() => {
      expect(
        screen.getByText('The reward of deeds depends upon the intentions.'),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Next Chapter' }));

    await waitFor(() => {
      expect(screen.getByText('Islam is based on five pillars.')).toBeTruthy();
    });

    expect(
      (screen.getByRole('button', { name: 'Prev Chapter' }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
    expect(
      (screen.getByRole('button', { name: 'Next Chapter' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it('renders localized text cleanly when Arabic fails and degrades to empty string', async () => {
    const noArabicFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/info.json')) {
        return jsonResponse(INFO_PAYLOAD);
      }
      if (url.includes('/eng-abudawud/sections/1.min.json')) {
        return jsonResponse({
          metadata: { section: { '1': 'Purification' } },
          hadiths: [
            {
              hadithnumber: 1,
              arabicnumber: 1,
              text: 'Narrated Mughirah: He went to a far-off place.',
              grades: [],
            },
          ],
        });
      }
      return jsonResponse({ error: 'Arabic unavailable' }, 503);
    });

    renderHadithView({
      selectedCollection: 'abudawud',
      selectedSection: 1,
      fetchImpl: noArabicFetch,
    });

    await waitFor(() => {
      expect(
        screen.getByText('Narrated Mughirah: He went to a far-off place.'),
      ).toBeTruthy();
    });
    expect(document.querySelector('.hadith-arabic')).toBeNull();
  });

  it('shows error alerts and recovers cleanly on Retry in both section list and reader', async () => {
    let failInfo = true;
    let failSection = true;

    const flakyFetch = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith('/info.json')) {
        if (failInfo) {
          return jsonResponse({ error: 'Down' }, 500);
        }
        return jsonResponse(INFO_PAYLOAD);
      }
      if (url.includes('/eng-bukhari/sections/1.min.json')) {
        if (failSection) {
          return jsonResponse({ error: 'Down' }, 500);
        }
        return jsonResponse({
          metadata: { section: { '1': 'Revelation' } },
          hadiths: [
            {
              hadithnumber: 1,
              arabicnumber: 1,
              text: 'Recovered hadith narration.',
              grades: [],
            },
          ],
        });
      }
      if (url.includes('/ara-bukhari/sections/1.min.json')) {
        return jsonResponse({
          metadata: { section: { '1': 'بدء الوحي' } },
          hadiths: [{ hadithnumber: 1, arabicnumber: 1, text: 'وحي' }],
        });
      }
      return jsonResponse({}, 404);
    });

    renderHadithView({ fetchImpl: flakyFetch });

    fireEvent.click(screen.getByRole('button', { name: /Sahih al-Bukhari/ }));

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });
    expect(
      screen.getByText('Could not load hadith data. Please try again.'),
    ).toBeTruthy();

    failInfo = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('Revelation')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: /Revelation/ }));
    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });

    failSection = false;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('Recovered hadith narration.')).toBeTruthy();
    });
  });

  it('toggles per-hadith Bookmark button and persists across remount', async () => {
    const first = renderHadithView({
      selectedCollection: 'bukhari',
      selectedSection: 1,
      fetchImpl: createHappyFetch(),
    });

    await waitFor(() => {
      expect(
        screen.getByText('The reward of deeds depends upon the intentions.'),
      ).toBeTruthy();
    });

    const bookmarkButtons = screen.getAllByRole('button', {
      name: 'Add hadith bookmark',
    });
    expect(bookmarkButtons[0]?.getAttribute('aria-pressed')).toBe('false');
    expect(bookmarkButtons[0]?.textContent).toBe('Bookmark');

    fireEvent.click(bookmarkButtons[0]!);

    const bookmarkedBtn = screen.getByRole('button', {
      name: 'Remove hadith bookmark',
    });
    expect(bookmarkedBtn.getAttribute('aria-pressed')).toBe('true');
    expect(bookmarkedBtn.textContent).toBe('Bookmarked');

    first.unmount();

    renderHadithView({
      selectedCollection: 'bukhari',
      selectedSection: 1,
      fetchImpl: createHappyFetch(),
    });

    await waitFor(() => {
      expect(
        screen.getByText('The reward of deeds depends upon the intentions.'),
      ).toBeTruthy();
    });

    const persistedBtn = screen.getByRole('button', {
      name: 'Remove hadith bookmark',
    });
    expect(persistedBtn.getAttribute('aria-pressed')).toBe('true');
    expect(persistedBtn.textContent).toBe('Bookmarked');

    fireEvent.click(persistedBtn);
    expect(
      screen.getAllByRole('button', { name: 'Add hadith bookmark' }),
    ).toHaveLength(2);
  });

  it('localizes chapter titles in chapter list and reader header in bn and filters by Bangla query', async () => {
    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'light', lang: 'bn', arabicScript: 'indopak' }),
    );

    renderHadithView({ fetchImpl: createHappyFetch() });

    fireEvent.click(screen.getByRole('button', { name: /সহীহ বুখারী/ }));

    await waitFor(() => {
      expect(screen.getByText('ওহীর সূচনা')).toBeTruthy();
      expect(screen.getByText('ঈমান')).toBeTruthy();
    });

    const searchInput = screen.getByRole('searchbox', {
      name: 'হাদিসের অধ্যায় অনুসন্ধান',
    });
    fireEvent.change(searchInput, { target: { value: 'ঈমান' } });
    expect(screen.queryByText('ওহীর সূচনা')).toBeNull();
    expect(screen.getByText('ঈমান')).toBeTruthy();

    fireEvent.change(searchInput, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /ওহীর সূচনা/ }));

    await waitFor(() => {
      expect(
        screen.getByRole('heading', { name: 'ওহীর সূচনা' }),
      ).toBeTruthy();
    });
  });

  it('auto-resolves section from hadithFirst..hadithLast when section is null, scrolls/highlights targetHadith, and clears on Back/Next', async () => {
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoViewMock = vi.fn();

    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewMock,
    });

    try {
      const onSelectSection = vi.fn();
      const view = renderHadithView({
        selectedCollection: 'bukhari',
        targetHadith: 2,
        onSelectSection,
        fetchImpl: createHappyFetch(),
      });

      await waitFor(() => {
        expect(
          screen.getByText('How is the Divine Inspiration revealed to you?'),
        ).toBeTruthy();
      });

      expect(onSelectSection).toHaveBeenCalledWith('bukhari', 1, 2, {
        replaceHistory: true,
      });

      const targetItem = document.querySelector('li[data-hadith-number="2"]');
      expect(targetItem).toBeTruthy();
      expect(targetItem?.getAttribute('data-highlighted')).toBe('true');
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);
      expect(scrollIntoViewMock).toHaveBeenCalledWith({
        behavior: 'smooth',
        block: 'center',
      });

      // Clicking Next Chapter clears targetHadith (passes null)
      fireEvent.click(screen.getByRole('button', { name: 'Next Chapter' }));
      expect(onSelectSection).toHaveBeenLastCalledWith('bukhari', 2, null);

      await waitFor(() => {
        expect(screen.getByText('Islam is based on five pillars.')).toBeTruthy();
      });

      // Clicking Prev Chapter clears targetHadith (passes null)
      fireEvent.click(screen.getByRole('button', { name: 'Prev Chapter' }));
      expect(onSelectSection).toHaveBeenLastCalledWith('bukhari', 1, null);

      await waitFor(() => {
        expect(
          screen.getByText('How is the Divine Inspiration revealed to you?'),
        ).toBeTruthy();
      });

      // Clicking Back to Chapters clears targetHadith and does not re-trigger auto-resolve
      fireEvent.click(screen.getByRole('button', { name: 'Back to Chapters' }));
      expect(onSelectSection).toHaveBeenLastCalledWith('bukhari', null, null);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: /Revelation/ })).toBeTruthy();
      });
      // Still on section list (auto-resolve guard prevented jumping back into section 1)
      expect(
        screen.getByRole('searchbox', { name: 'Search hadith chapters' }),
      ).toBeTruthy();

      view.unmount();
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: originalScrollIntoView,
      });
    }
  });

  it('re-scrolls after BN language load (not stale EN DOM), re-scrolls on navigationNonce increment, and clears stale chapter search', async () => {
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView;
    const scrollIntoViewMock = vi.fn();

    Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
      configurable: true,
      writable: true,
      value: scrollIntoViewMock,
    });

    let resolveBn!: (res: Response) => void;
    const bnPromise = new Promise<Response>((resolve) => {
      resolveBn = resolve;
    });

    const baseFetch = createHappyFetch();
    const deferredBnFetch = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url.includes('/ben-bukhari/sections/1.min.json')) {
        return bnPromise;
      }
      return baseFetch(input, init);
    });

    try {
      const view = render(
        <PreferencesProvider>
          <BookmarksProvider>
            <HadithWithPrefsControls
              selectedCollection="bukhari"
              selectedSection={1}
              targetHadith={2}
              navigationNonce={0}
              fetchImpl={deferredBnFetch}
            />
          </BookmarksProvider>
        </PreferencesProvider>,
      );

      await waitFor(() => {
        expect(
          screen.getByText('How is the Divine Inspiration revealed to you?'),
        ).toBeTruthy();
      });
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

      // Switch EN -> BN while BN fetch is still pending: must NOT scroll on stale EN DOM
      fireEvent.click(screen.getByRole('button', { name: 'Switch Bangla' }));
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(1);

      // Resolve BN fetch -> now Bangla DOM mounts and re-scrolls to hadith #2
      resolveBn(
        jsonResponse({
          metadata: { section: { '1': 'ওহীর সূচনা' } },
          hadiths: [
            {
              hadithnumber: 1,
              arabicnumber: 1,
              text: 'সকল আমল নিয়তের উপর নির্ভরশীল।',
              grades: [],
            },
            {
              hadithnumber: 2,
              arabicnumber: 2,
              text: 'আপনার কাছে ওহী কীভাবে আসে?',
              grades: [],
            },
          ],
        }),
      );

      await waitFor(() => {
        expect(screen.getByText('আপনার কাছে ওহী কীভাবে আসে?')).toBeTruthy();
      });
      expect(scrollIntoViewMock).toHaveBeenCalledTimes(2);

      // Increment navigationNonce for the same citation -> re-scrolls
      view.rerender(
        <PreferencesProvider>
          <BookmarksProvider>
            <HadithWithPrefsControls
              selectedCollection="bukhari"
              selectedSection={1}
              targetHadith={2}
              navigationNonce={1}
              fetchImpl={deferredBnFetch}
            />
          </BookmarksProvider>
        </PreferencesProvider>,
      );
      await waitFor(() => {
        expect(scrollIntoViewMock).toHaveBeenCalledTimes(3);
      });

      // Filter hadiths so hadith #1 is hidden, then deep-link to hadith #1 in same chapter
      const hadithSearch = screen.getByRole('searchbox', {
        name: 'হাদিস অনুসন্ধান',
      }) as HTMLInputElement;
      fireEvent.change(hadithSearch, { target: { value: 'ওহী' } });
      expect(screen.queryByText('সকল আমল নিয়তের উপর নির্ভরশীল।')).toBeNull();

      view.rerender(
        <PreferencesProvider>
          <BookmarksProvider>
            <HadithWithPrefsControls
              selectedCollection="bukhari"
              selectedSection={1}
              targetHadith={1}
              navigationNonce={2}
              fetchImpl={deferredBnFetch}
            />
          </BookmarksProvider>
        </PreferencesProvider>,
      );

      await waitFor(() => {
        expect(hadithSearch.value).toBe('');
        expect(screen.getByText('সকল আমল নিয়তের উপর নির্ভরশীল।')).toBeTruthy();
        expect(scrollIntoViewMock).toHaveBeenCalledTimes(4);
      });
      expect(
        document.querySelector('li[data-hadith-number="1"]')?.getAttribute('data-highlighted'),
      ).toBe('true');

      view.unmount();
    } finally {
      Object.defineProperty(HTMLElement.prototype, 'scrollIntoView', {
        configurable: true,
        writable: true,
        value: originalScrollIntoView,
      });
    }
  });
});
