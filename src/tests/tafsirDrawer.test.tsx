import 'fake-indexeddb/auto';
import { useState } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TafsirDrawer, type TafsirTarget } from '../components/TafsirDrawer';
import { clearAllPacks } from '../services/offlineDb';
import { PREFS_STORAGE_KEY, PreferencesProvider } from '../store/preferences';

function renderDrawer(
  target: TafsirTarget | null,
  onClose: () => void,
  fetchImpl: typeof fetch,
) {
  return render(
    <PreferencesProvider>
      <TafsirDrawer target={target} onClose={onClose} fetchImpl={fetchImpl} />
    </PreferencesProvider>,
  );
}

function ControlledDrawer({
  initialTarget,
  fetchImpl,
}: {
  initialTarget: TafsirTarget;
  fetchImpl: typeof fetch;
}) {
  const [target, setTarget] = useState<TafsirTarget | null>(initialTarget);
  return (
    <PreferencesProvider>
      <TafsirDrawer
        target={target}
        onClose={() => setTarget(null)}
        onChangeAyah={(ayah) => setTarget((prev) => (prev ? { ...prev, ayah } : prev))}
        fetchImpl={fetchImpl}
      />
    </PreferencesProvider>
  );
}

describe('TafsirDrawer', () => {
  beforeEach(async () => {
    window.localStorage.clear();
    await clearAllPacks();
  });

  it('renders nothing when target is null', () => {
    const fetchMock = vi.fn() as unknown as typeof fetch;
    const { container } = renderDrawer(null, vi.fn(), fetchMock);
    expect(container.firstChild).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('loads tafsir, sanitizes HTML, switches editions, and shows Cached offline on reopen', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('en-al-jalalayn')) {
        return new Response(
          JSON.stringify({
            ayahs: [
              {
                surah: 1,
                ayah: 1,
                text: '<p>Al-Jalalayn <strong>explanation</strong><script>alert(1)</script></p>',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('en-tafisr-ibn-kathir')) {
        return new Response(
          JSON.stringify({
            ayahs: [
              {
                surah: 1,
                ayah: 1,
                text: 'Ibn Kathir commentary for 1:1.',
              },
            ],
          }),
          { status: 200 },
        );
      }
      if (url.includes('en-tafsir-maarif-ul-quran')) {
        return new Response(
          JSON.stringify({
            ayahs: [
              {
                surah: 1,
                ayah: 1,
                text: 'Maarif-ul-Quran commentary for 1:1.',
              },
            ],
          }),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const target: TafsirTarget = { surah: 1, ayah: 1, surahName: 'Al-Fatihah' };
    const { unmount } = renderDrawer(target, vi.fn(), fetchMock as unknown as typeof fetch);

    await waitFor(() => {
      expect(screen.getByText('Al-Jalalayn explanation')).toBeTruthy();
    });
    expect(screen.getByRole('dialog')).toBeTruthy();
    expect(screen.queryByText(/alert\(1\)/)).toBeNull();

    // Switch edition to Tafsir Ibn Kathir
    fireEvent.click(screen.getByRole('button', { name: 'Tafsir Ibn Kathir' }));
    await waitFor(() => {
      expect(screen.getByText('Ibn Kathir commentary for 1:1.')).toBeTruthy();
    });

    // Switch edition to Maarif-ul-Quran
    fireEvent.click(screen.getByRole('button', { name: 'Maarif-ul-Quran' }));
    await waitFor(() => {
      expect(screen.getByText('Maarif-ul-Quran commentary for 1:1.')).toBeTruthy();
    });

    unmount();

    // Reopen and verify default edition loads from IndexedDB cache without another network call
    const callsBeforeReopen = fetchMock.mock.calls.length;
    renderDrawer(target, vi.fn(), fetchMock as unknown as typeof fetch);

    await waitFor(() => {
      expect(screen.getByText('Al-Jalalayn explanation')).toBeTruthy();
    });
    expect(screen.getByText('Cached offline')).toBeTruthy();
    expect(fetchMock.mock.calls.length).toBe(callsBeforeReopen);
  });

  it('shows localized missing-ayah message when target ayah is absent', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ayahs: [{ surah: 1, ayah: 1, text: 'Only ayah 1 is present.' }],
        }),
        { status: 200 },
      );
    });

    renderDrawer(
      { surah: 1, ayah: 5, surahName: 'Al-Fatihah' },
      vi.fn(),
      fetchMock as unknown as typeof fetch,
    );

    await waitFor(() => {
      expect(
        screen.getByText('Tafsir is not available for this ayah in the selected edition.'),
      ).toBeTruthy();
    });
  });

  it('shows error state and recovers on Retry', async () => {
    let attempt = 0;
    const fetchMock = vi.fn(async () => {
      attempt += 1;
      if (attempt === 1) {
        throw new Error('Network down');
      }
      return new Response(
        JSON.stringify({
          ayahs: [{ surah: 1, ayah: 2, text: 'Recovered tafsir text.' }],
        }),
        { status: 200 },
      );
    });

    renderDrawer(
      { surah: 1, ayah: 2, surahName: 'Al-Fatihah' },
      vi.fn(),
      fetchMock as unknown as typeof fetch,
    );

    await waitFor(() => {
      expect(screen.getByRole('alert')).toBeTruthy();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));

    await waitFor(() => {
      expect(screen.getByText('Recovered tafsir text.')).toBeTruthy();
    });
  });

  it('closes on Escape key press and backdrop click', async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ayahs: [{ surah: 1, ayah: 1, text: 'Tafsir text.' }],
        }),
        { status: 200 },
      );
    });

    const onClose = vi.fn();
    renderDrawer(
      { surah: 1, ayah: 1, surahName: 'Al-Fatihah' },
      onClose,
      fetchMock as unknown as typeof fetch,
    );

    await waitFor(() => {
      expect(screen.getByText('Tafsir text.')).toBeTruthy();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId('tafsir-backdrop'));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('renders Surah mode overview and sequential entries, and remains resilient if fetchSurahInfo fails', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/chapters/1/info')) {
        return new Response(
          JSON.stringify({
            chapter_info: {
              short_text: '<p>The opening chapter of the Quran.</p>',
              text: 'Detailed overview.',
              source: 'Sayyid Abul Ala Maududi',
            },
          }),
          { status: 200 },
        );
      }
      if (url.includes('en-al-jalalayn/1.json')) {
        return new Response(
          JSON.stringify([
            { surah: 1, ayah: 1, text: 'Commentary 1\n\nSecond paragraph.' },
            { surah: 1, ayah: 2, text: '   ' },
            { surah: 1, ayah: 3, text: 'Commentary 3.' },
          ]),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    const { unmount } = renderDrawer(
      { surah: 1, ayah: null, surahName: 'Al-Fatihah', totalAyahs: 7 },
      vi.fn(),
      fetchMock as unknown as typeof fetch,
    );

    await waitFor(() => {
      expect(screen.getByText('Surah Overview')).toBeTruthy();
    });
    expect(screen.getByText('Al-Fatihah — Full Surah')).toBeTruthy();
    expect(screen.getByText('The opening chapter of the Quran.')).toBeTruthy();
    expect(screen.getByText('Source: Sayyid Abul Ala Maududi')).toBeTruthy();
    expect(screen.getByText('1:1')).toBeTruthy();
    expect(screen.getByText('1:3')).toBeTruthy();
    expect(screen.queryByText('1:2')).toBeNull();
    expect(screen.getByText(/Commentary 1/)).toBeTruthy();
    expect(screen.getByText('Commentary 3.')).toBeTruthy();
    unmount();

    await clearAllPacks();
    const failingInfoFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/chapters/1/info')) {
        return new Response('Upstream error', { status: 500 });
      }
      if (url.includes('en-al-jalalayn/1.json')) {
        return new Response(
          JSON.stringify([{ surah: 1, ayah: 1, text: 'Resilient full surah tafsir.' }]),
          { status: 200 },
        );
      }
      return new Response('Not Found', { status: 404 });
    });

    renderDrawer(
      { surah: 1, ayah: null, surahName: 'Al-Fatihah', totalAyahs: 7 },
      vi.fn(),
      failingInfoFetch as unknown as typeof fetch,
    );

    await waitFor(() => {
      expect(screen.getByText('Resilient full surah tafsir.')).toBeTruthy();
    });
    expect(screen.queryByText('Surah Overview')).toBeNull();
  });

  it('supports Prev/Next Ayah navigation without extra network fetches and grouped-ayah fallback jump', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('en-al-jalalayn/1.json')) {
        return new Response(
          JSON.stringify([
            { surah: 1, ayah: 1, text: 'Ayah 1 commentary.' },
            { surah: 1, ayah: 3, text: 'Ayah 3 commentary.' },
          ]),
          { status: 200 },
        );
      }
      throw new Error(`Unexpected URL: ${url}`);
    });

    render(
      <ControlledDrawer
        initialTarget={{ surah: 1, ayah: 1, surahName: 'Al-Fatihah', totalAyahs: 3 }}
        fetchImpl={fetchMock as unknown as typeof fetch}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('Ayah 1 commentary.')).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const prevBtn = screen.getByRole('button', { name: 'Prev Ayah' }) as HTMLButtonElement;
    const nextBtn = screen.getByRole('button', { name: 'Next Ayah' }) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    // Step to Ayah 2 (missing entry -> shows grouped-ayah fallback to 1:1)
    fireEvent.click(nextBtn);
    expect(screen.getByText('Al-Fatihah (1:2)')).toBeTruthy();
    expect(
      screen.getByText('Tafsir is not available for this ayah in the selected edition.'),
    ).toBeTruthy();
    const jumpBtn = screen.getByRole('button', { name: 'See commentary on (1:1)' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Step to Ayah 3 -> Next button disables at totalAyahs
    fireEvent.click(nextBtn);
    expect(screen.getByText('Al-Fatihah (1:3)')).toBeTruthy();
    expect(screen.getByText('Ayah 3 commentary.')).toBeTruthy();
    expect(nextBtn.disabled).toBe(true);
    expect(prevBtn.disabled).toBe(false);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    // Step back to Ayah 2 and click grouped fallback button to jump to 1:1
    fireEvent.click(prevBtn);
    fireEvent.click(screen.getByRole('button', { name: 'See commentary on (1:1)' }));
    expect(screen.getByText('Al-Fatihah (1:1)')).toBeTruthy();
    expect(screen.getByText('Ayah 1 commentary.')).toBeTruthy();
    expect(jumpBtn).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('renders localized Bangla tafsir edition labels when language is bn', async () => {
    window.localStorage.setItem(
      PREFS_STORAGE_KEY,
      JSON.stringify({ theme: 'light', lang: 'bn', arabicScript: 'indopak' }),
    );

    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          ayahs: [{ surah: 1, ayah: 1, text: 'বাংলা তাফসির পাঠ্য।' }],
        }),
        { status: 200 },
      );
    });

    renderDrawer(
      { surah: 1, ayah: 1, surahName: 'আল-ফাতিহা' },
      vi.fn(),
      fetchMock as unknown as typeof fetch,
    );

    await waitFor(() => {
      expect(screen.getByText('বাংলা তাফসির পাঠ্য।')).toBeTruthy();
    });

    expect(
      screen.getByRole('button', { name: 'তাফসির আহসানুল বায়ান' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'তাফসির আবু বকর জাকারিয়া' }),
    ).toBeTruthy();
    expect(
      screen.getByRole('button', { name: 'তাফসির ইবনে কাসীর (বাংলা)' }),
    ).toBeTruthy();
  });
});
