import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { TafsirDrawer, type TafsirTarget } from '../components/TafsirDrawer';
import { clearAllPacks } from '../services/offlineDb';
import { PreferencesProvider } from '../store/preferences';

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
});
