import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { AudioPlayerBar } from '../components/AudioPlayerBar';
import {
  AudioPlayerProvider,
  useAudioPlayer,
  type AudioElementLike,
} from '../store/audioPlayer';
import { PreferencesProvider, usePreferences } from '../store/preferences';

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

function AudioBarHarness() {
  const { playAyah } = useAudioPlayer();
  const { setLang } = usePreferences();

  return (
    <div>
      <button
        type="button"
        onClick={() =>
          playAyah({
            surah: 1,
            ayah: 1,
            totalAyahs: 3,
            surahName: 'Al-Fatihah',
          })
        }
      >
        Start Fatiha
      </button>
      <button type="button" onClick={() => setLang('bn')}>
        Switch BN
      </button>
      <AudioPlayerBar />
    </div>
  );
}

describe('AudioPlayerBar', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('renders when playing, steps Next/Prev, pauses/resumes, and hides on Stop', async () => {
    render(
      <PreferencesProvider>
        <AudioPlayerProvider createAudio={createFakeAudio}>
          <AudioBarHarness />
        </AudioPlayerProvider>
      </PreferencesProvider>,
    );

    expect(screen.queryByRole('region', { name: 'Audio player' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Start Fatiha' }));

    const region = await screen.findByRole('region', { name: 'Audio player' });
    expect(region).toBeTruthy();
    expect(screen.getByText('Al-Fatihah (1:1)')).toBeTruthy();
    expect(screen.getByText('Mishary Rashid Alafasy')).toBeTruthy();

    const prevBtn = screen.getByRole('button', { name: 'Previous Ayah' }) as HTMLButtonElement;
    const nextBtn = screen.getByRole('button', { name: 'Next Ayah' }) as HTMLButtonElement;
    expect(prevBtn.disabled).toBe(true);
    expect(nextBtn.disabled).toBe(false);

    // Pause and resume
    fireEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    expect(await screen.findByRole('button', { name: 'Play' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Play' }));
    expect(await screen.findByRole('button', { name: 'Pause' })).toBeTruthy();

    // Next Ayah -> 1:2
    fireEvent.click(nextBtn);
    await waitFor(() => {
      expect(screen.getByText('Al-Fatihah (1:2)')).toBeTruthy();
    });
    expect((screen.getByRole('button', { name: 'Previous Ayah' }) as HTMLButtonElement).disabled).toBe(
      false,
    );

    // Previous Ayah -> 1:1
    fireEvent.click(screen.getByRole('button', { name: 'Previous Ayah' }));
    await waitFor(() => {
      expect(screen.getByText('Al-Fatihah (1:1)')).toBeTruthy();
    });

    // Stop hides the bar
    fireEvent.click(screen.getByRole('button', { name: 'Stop' }));
    expect(screen.queryByRole('region', { name: 'Audio player' })).toBeNull();
  });

  it('displays localized Bangla labels when lang === "bn"', async () => {
    render(
      <PreferencesProvider>
        <AudioPlayerProvider createAudio={createFakeAudio}>
          <AudioBarHarness />
        </AudioPlayerProvider>
      </PreferencesProvider>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Switch BN' }));
    fireEvent.click(screen.getByRole('button', { name: 'Start Fatiha' }));

    expect(await screen.findByRole('region', { name: 'অডিও প্লেয়ার' })).toBeTruthy();
    expect(screen.getByText('মিশারি রাশিদ আল-আফাসি')).toBeTruthy();
    expect(await screen.findByRole('button', { name: 'বিরতি' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'বন্ধ করুন' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'পূর্ববর্তী আয়াত' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'পরবর্তী আয়াত' })).toBeTruthy();
  });
});
