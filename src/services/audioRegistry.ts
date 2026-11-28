import { assertValidSurahNumber } from './quranApi';

export const EVERYAYAH_BASE_URL = 'https://everyayah.com/data';

export interface ReciterEntry {
  readonly id: string;
  readonly folder: string;
  readonly nameEn: string;
  readonly nameBn: string;
  readonly style: string;
  readonly bitrateKbps: number;
}

export const AUDIO_RECITERS: readonly ReciterEntry[] = [
  {
    id: 'alafasy',
    folder: 'Alafasy_128kbps',
    nameEn: 'Mishary Rashid Alafasy',
    nameBn: 'মিশারি রাশিদ আল-আফাসি',
    style: 'Murattal',
    bitrateKbps: 128,
  },
  {
    id: 'abdulbasit',
    folder: 'Abdul_Basit_Murattal_192kbps',
    nameEn: 'Abdul Basit (Murattal)',
    nameBn: 'আব্দুল বাসিত (মুরাত্তাল)',
    style: 'Murattal',
    bitrateKbps: 192,
  },
  {
    id: 'husary',
    folder: 'Husary_128kbps',
    nameEn: 'Mahmoud Khalil Al-Husary',
    nameBn: 'মাহমুদ খলিল আল-হুসারি',
    style: 'Murattal',
    bitrateKbps: 128,
  },
  {
    id: 'minshawy',
    folder: 'Minshawy_Murattal_128kbps',
    nameEn: 'Mohamed Siddiq Al-Minshawy',
    nameBn: 'মুহাম্মদ সিদ্দিক আল-মিনশাভি',
    style: 'Murattal',
    bitrateKbps: 128,
  },
] as const;

export const DEFAULT_RECITER_ID = 'alafasy';

export function isValidReciterId(id: string): boolean {
  return AUDIO_RECITERS.some((reciter) => reciter.id === id);
}

export function getReciterById(id: string): ReciterEntry {
  return (
    AUDIO_RECITERS.find((reciter) => reciter.id === id) ??
    AUDIO_RECITERS.find((reciter) => reciter.id === DEFAULT_RECITER_ID) ??
    AUDIO_RECITERS[0]
  );
}

/**
 * Builds an EveryAyah MP3 URL for a given reciter, surah (1..114), and ayah (>= 1).
 */
export function buildEveryAyahUrl(
  reciterId: string,
  surah: number,
  ayah: number,
): string {
  assertValidSurahNumber(surah);
  if (!Number.isInteger(ayah) || ayah < 1) {
    throw new RangeError(
      `Invalid ayah number: ${ayah}. Expected an integer >= 1.`,
    );
  }

  const reciter = getReciterById(reciterId);
  const surahPart = String(surah).padStart(3, '0');
  const ayahPart = String(ayah).padStart(3, '0');
  return `${EVERYAYAH_BASE_URL}/${reciter.folder}/${surahPart}${ayahPart}.mp3`;
}
