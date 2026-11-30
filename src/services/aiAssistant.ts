import type { Lang } from '../i18n/translations';
import { stripHtmlToSafeText } from './contentRegistry';
import {
  type HadithCollectionId,
  isValidHadithCollectionId,
} from './hadithRegistry';

export const GEMINI_API_BASE =
  'https://generativelanguage.googleapis.com/v1beta/models';
export const AI_PREFS_STORAGE_KEY = 'noorsakinah_ai_prefs_v1';

const MAX_QUESTION_LENGTH = 1000;

export type AiModelId = string;

export type AiModelTier = 'best' | 'medium' | 'fast';

export interface TieredAiModel {
  tier: AiModelTier;
  id: AiModelId;
  label: string;
}

const AI_MODEL_ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,80}$/i;
const AI_TIER_ORDER: readonly AiModelTier[] = ['best', 'medium', 'fast'];
const NON_TEXT_MODEL_RE =
  /embedding|imagen|image|veo|aqa|tts|audio|live|vision|robotics|computer-use|deep-research|thinking|omni|argon|carbon|neon|hydrogen|ultra|(?:^|-)pro(?:-|$)/i;

export const DEFAULT_TIERED_MODELS: readonly TieredAiModel[] = [
  { tier: 'best', id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
  { tier: 'medium', id: 'gemini-3.6-flash', label: 'Gemini 3.6 Flash' },
  { tier: 'fast', id: 'gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash-Lite' },
] as const;

export const AI_MODELS: readonly { id: AiModelId; label: string }[] =
  DEFAULT_TIERED_MODELS.map(({ id, label }) => ({ id, label }));

export interface AiPrefs {
  apiKey: string;
  model: AiModelId;
  discoveredModels?: TieredAiModel[];
}

export const DEFAULT_AI_PREFS: AiPrefs = {
  apiKey: '',
  model: DEFAULT_TIERED_MODELS[0].id,
};

export interface QuranCitation {
  kind: 'quran';
  surah: number;
  ayah: number;
  label: string;
  quote?: string;
}

export interface HadithCitation {
  kind: 'hadith';
  collectionId: HadithCollectionId;
  sectionNumber?: number;
  hadithNumber: number;
  label: string;
  quote?: string;
}

export type AiCitation = QuranCitation | HadithCitation;

export interface AiAssistantResponse {
  answer: string;
  citations: AiCitation[];
  model: AiModelId;
}

export interface AskAiOptions {
  lang: Lang;
  apiKey: string;
  model?: AiModelId;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}

export type AiAssistantErrorCode =
  | 'MISSING_KEY'
  | 'EMPTY_QUESTION'
  | 'HTTP_ERROR'
  | 'INVALID_RESPONSE'
  | 'NETWORK_ERROR';

/**
 * Typed error raised by the device-local BYOK Gemini AI Assistant service.
 */
export class AiAssistantError extends Error {
  readonly code: AiAssistantErrorCode;
  readonly status?: number;

  constructor(
    code: AiAssistantErrorCode,
    message?: string,
    status?: number,
  ) {
    super(message ?? code);
    this.name = 'AiAssistantError';
    this.code = code;
    this.status = status;
  }
}

function isValidAiModelId(value: unknown): value is AiModelId {
  return typeof value === 'string' && AI_MODEL_ID_PATTERN.test(value);
}

function isValidAiModelTier(value: unknown): value is AiModelTier {
  return value === 'best' || value === 'medium' || value === 'fast';
}

function sanitizeDiscoveredModels(raw: unknown): TieredAiModel[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }

  const seenTiers = new Set<AiModelTier>();
  const seenIds = new Set<string>();
  const collected: TieredAiModel[] = [];

  for (const item of raw) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const entry = item as Record<string, unknown>;
    if (!isValidAiModelTier(entry.tier) || !isValidAiModelId(entry.id)) {
      continue;
    }
    if (typeof entry.label !== 'string') {
      continue;
    }
    const label = stripHtmlToSafeText(entry.label.trim());
    if (label.length === 0) {
      continue;
    }
    if (seenTiers.has(entry.tier) || seenIds.has(entry.id)) {
      continue;
    }
    seenTiers.add(entry.tier);
    seenIds.add(entry.id);
    collected.push({
      tier: entry.tier,
      id: entry.id,
      label,
    });
    if (collected.length >= 3) {
      break;
    }
  }

  if (collected.length === 0) {
    return undefined;
  }

  return collected.sort(
    (a, b) => AI_TIER_ORDER.indexOf(a.tier) - AI_TIER_ORDER.indexOf(b.tier),
  );
}

/**
 * Formats a Gemini model identifier using discovered/default labels with a readable fallback.
 */
export function formatAiModelLabel(
  modelId: string,
  discoveredModels?: readonly TieredAiModel[],
): string {
  const fromDiscovered = discoveredModels?.find((entry) => entry.id === modelId);
  if (fromDiscovered) {
    return fromDiscovered.label;
  }
  const fromDefault = DEFAULT_TIERED_MODELS.find((entry) => entry.id === modelId);
  if (fromDefault) {
    return fromDefault.label;
  }
  if (typeof modelId !== 'string' || modelId.trim().length === 0) {
    return DEFAULT_TIERED_MODELS[0].label;
  }
  const parts = modelId
    .trim()
    .split('-')
    .filter((part) => part.length > 0);
  if (parts.length === 0) {
    return modelId;
  }
  return parts
    .map((part) => {
      if (/^\d+(?:\.\d+)*$/.test(part)) {
        return part;
      }
      if (part.toLowerCase() === 'exp') {
        return 'Exp';
      }
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join(' ');
}

interface EligibleModelCandidate {
  id: string;
  label: string;
  versionScore: number;
  isPreviewOrExp: boolean;
  isLite: boolean;
  isFlash: boolean;
  familyRank: number;
}

function buildEligibleCandidate(id: string, displayName?: unknown): EligibleModelCandidate {
  const versionMatch = /^gemini-(\d+)(?:\.(\d+))?/i.exec(id);
  const major = versionMatch ? Number(versionMatch[1]) : 0;
  const minor = versionMatch?.[2] ? Number(versionMatch[2]) : 0;
  const versionScore = major * 100 + minor;

  const isPreviewOrExp = /(?:^|-)(?:preview|exp)(?:-|$)/i.test(id);
  const isLite = /flash-lite|(?:^|-)lite(?:$|-)|(?:^|-)8b(?:$|-)/i.test(id);
  const isFlash = !isLite && /flash/i.test(id);
  const isPro = /(?:^|-)pro(?:$|-)/i.test(id);
  const familyRank = isLite ? 0 : isPro ? 3 : isFlash ? 2 : 1;

  const rawDisplay =
    typeof displayName === 'string' ? stripHtmlToSafeText(displayName.trim()) : '';

  return {
    id,
    label: rawDisplay.length > 0 ? rawDisplay : formatAiModelLabel(id),
    versionScore,
    isPreviewOrExp,
    isLite,
    isFlash,
    familyRank,
  };
}

function compareForBest(a: EligibleModelCandidate, b: EligibleModelCandidate): number {
  if (a.isLite !== b.isLite) {
    return Number(a.isLite) - Number(b.isLite);
  }
  if (a.isPreviewOrExp !== b.isPreviewOrExp) {
    return Number(a.isPreviewOrExp) - Number(b.isPreviewOrExp);
  }
  if (b.versionScore !== a.versionScore) {
    return b.versionScore - a.versionScore;
  }
  if (b.familyRank !== a.familyRank) {
    return b.familyRank - a.familyRank;
  }
  return a.id.localeCompare(b.id);
}

function compareForFast(a: EligibleModelCandidate, b: EligibleModelCandidate): number {
  if (a.isLite !== b.isLite) {
    return Number(b.isLite) - Number(a.isLite);
  }
  if (a.isLite && b.isLite) {
    if (a.isPreviewOrExp !== b.isPreviewOrExp) {
      return Number(a.isPreviewOrExp) - Number(b.isPreviewOrExp);
    }
    if (b.versionScore !== a.versionScore) {
      return b.versionScore - a.versionScore;
    }
    return a.id.localeCompare(b.id);
  }
  if (a.isFlash !== b.isFlash) {
    return Number(b.isFlash) - Number(a.isFlash);
  }
  if (a.isPreviewOrExp !== b.isPreviewOrExp) {
    return Number(a.isPreviewOrExp) - Number(b.isPreviewOrExp);
  }
  if (a.versionScore !== b.versionScore) {
    return a.versionScore - b.versionScore;
  }
  return a.id.localeCompare(b.id);
}

/**
 * Filters raw Gemini `/v1beta/models` entries to general text-generation models and groups them into up to 3 tiers (`best`, `medium`, `fast`).
 */
export function categorizeGeminiModels(rawModels: unknown): TieredAiModel[] {
  if (!Array.isArray(rawModels)) {
    return [];
  }

  const seenIds = new Set<string>();
  const eligible: EligibleModelCandidate[] = [];

  for (const item of rawModels) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }
    const entry = item as {
      name?: unknown;
      displayName?: unknown;
      supportedGenerationMethods?: unknown;
    };
    if (typeof entry.name !== 'string' || !entry.name.startsWith('models/gemini-')) {
      continue;
    }
    const id = entry.name.slice('models/'.length);
    if (
      !isValidAiModelId(id) ||
      seenIds.has(id) ||
      NON_TEXT_MODEL_RE.test(id) ||
      !/flash/i.test(id)
    ) {
      continue;
    }
    if (
      !Array.isArray(entry.supportedGenerationMethods) ||
      !entry.supportedGenerationMethods.includes('generateContent')
    ) {
      continue;
    }

    seenIds.add(id);
    eligible.push(buildEligibleCandidate(id, entry.displayName));
  }

  if (eligible.length === 0) {
    return [];
  }

  const bestSorted = [...eligible].sort(compareForBest);
  const best = bestSorted[0];
  if (eligible.length === 1) {
    return [{ tier: 'best', id: best.id, label: best.label }];
  }

  const afterBest = bestSorted.slice(1);
  const fast = [...afterBest].sort(compareForFast)[0];
  const afterBestAndFast = afterBest.filter((item) => item.id !== fast.id);

  if (afterBestAndFast.length === 0) {
    return [
      { tier: 'best', id: best.id, label: best.label },
      { tier: 'fast', id: fast.id, label: fast.label },
    ];
  }

  const medium = [...afterBestAndFast].sort(compareForBest)[0];
  return [
    { tier: 'best', id: best.id, label: best.label },
    { tier: 'medium', id: medium.id, label: medium.label },
    { tier: 'fast', id: fast.id, label: fast.label },
  ];
}

/**
 * Normalizes untrusted AI preference payloads into a safe `AiPrefs` object.
 */
export function sanitizeAiPrefs(raw: unknown): AiPrefs {
  if (typeof raw !== 'object' || raw === null) {
    return { ...DEFAULT_AI_PREFS };
  }

  const candidate = raw as Record<string, unknown>;
  const apiKey =
    typeof candidate.apiKey === 'string'
      ? candidate.apiKey.trim()
      : DEFAULT_AI_PREFS.apiKey;
  const model: AiModelId = isValidAiModelId(candidate.model)
    ? candidate.model
    : DEFAULT_AI_PREFS.model;
  const discoveredModels = sanitizeDiscoveredModels(candidate.discoveredModels);

  return discoveredModels
    ? { apiKey, model, discoveredModels }
    : { apiKey, model };
}

/**
 * Loads device-local BYOK AI preferences from `localStorage`, falling back cleanly on malformed JSON or storage errors.
 */
export function loadAiPrefs(): AiPrefs {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return { ...DEFAULT_AI_PREFS };
    }
    const stored = storage.getItem(AI_PREFS_STORAGE_KEY);
    if (!stored) {
      return { ...DEFAULT_AI_PREFS };
    }
    return sanitizeAiPrefs(JSON.parse(stored));
  } catch {
    return { ...DEFAULT_AI_PREFS };
  }
}

/**
 * Saves sanitized BYOK AI preferences exclusively to device-local `localStorage`.
 */
export function saveAiPrefs(prefs: AiPrefs): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      return;
    }
    storage.setItem(
      AI_PREFS_STORAGE_KEY,
      JSON.stringify(sanitizeAiPrefs(prefs)),
    );
  } catch {
    // Ignore storage quota, privacy mode, or unavailable localStorage errors.
  }
}

/**
 * Clears the stored device-local Gemini API key and discovered models while preserving the selected model preference.
 */
export function clearAiApiKey(): void {
  const current = loadAiPrefs();
  saveAiPrefs({
    apiKey: '',
    model: current.model,
  });
}

/**
 * Returns `true` when a non-empty Gemini API key is configured in `prefs` (or stored locally).
 */
export function hasAiApiKey(prefs?: AiPrefs): boolean {
  const target = prefs !== undefined ? sanitizeAiPrefs(prefs) : loadAiPrefs();
  return target.apiKey.length > 0;
}

/**
 * Builds the Gemini REST `generateContent` endpoint URL without embedding any API key query parameter.
 */
export function buildGeminiGenerateUrl(model: AiModelId): string {
  return `${GEMINI_API_BASE}/${encodeURIComponent(model)}:generateContent`;
}

/**
 * Builds the study-aid system instruction for English (`en`) or Bangla (`bn`) responses.
 */
export function buildSystemInstruction(lang: Lang): string {
  const languageDirective =
    lang === 'bn'
      ? 'Respond in clear, respectful Bangla (bn / বাংলা), including the answer text and citation labels (keep collectionId and numeric identifiers exact).'
      : 'Respond in clear, respectful English (en), including the answer text and citation labels.';

  return [
    'You are the NoorSakinah Islamic Study Assistant, an educational study aid.',
    languageDirective,
    'Ground every answer in authentic Quran verses (surah 1..114, ayah >= 1) and authentic hadiths from Kutub al-Sittah (bukhari, muslim, abudawud, tirmidhi, nasai, ibnmajah) or 40 Hadith Nawawi (nawawi). Never fabricate verse numbers, hadith numbers, or quotes; omit a citation if uncertain.',
    'This tool is a study aid only: NEVER issue binding fatwas or formal legal rulings. For personal fiqh rulings, advise consulting qualified Islamic scholars.',
    'Return strictly valid JSON matching this schema:',
    '{"answer": string, "citations": Array<{"kind":"quran","surah":number,"ayah":number,"label":string,"quote"?:string}|{"kind":"hadith","collectionId":"bukhari"|"muslim"|"abudawud"|"tirmidhi"|"nasai"|"ibnmajah"|"nawawi","sectionNumber"?:number,"hadithNumber":number,"label":string,"quote"?:string}>}',
  ].join('\n');
}

function stripMarkdownCodeFences(raw: string): string {
  const trimmed = raw.trim();
  const fenceMatch = /^```(?:json)?\s*\r?\n?([\s\S]*?)\r?\n?```\s*$/i.exec(
    trimmed,
  );
  if (fenceMatch) {
    return fenceMatch[1].trim();
  }
  return trimmed;
}

function sanitizeOptionalText(value: unknown): string {
  return typeof value === 'string' ? stripHtmlToSafeText(value) : '';
}

function validateAndDeduplicateCitations(rawCitations: unknown): AiCitation[] {
  if (!Array.isArray(rawCitations)) {
    return [];
  }

  const citations: AiCitation[] = [];
  const seenKeys = new Set<string>();

  for (const item of rawCitations) {
    if (typeof item !== 'object' || item === null) {
      continue;
    }

    const candidate = item as Record<string, unknown>;
    if (candidate.kind === 'quran') {
      const surah = candidate.surah;
      const ayah = candidate.ayah;
      if (
        typeof surah !== 'number' ||
        !Number.isInteger(surah) ||
        surah < 1 ||
        surah > 114 ||
        typeof ayah !== 'number' ||
        !Number.isInteger(ayah) ||
        ayah < 1
      ) {
        continue;
      }

      const key = `quran:${surah}:${ayah}`;
      if (seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);

      const safeLabel = sanitizeOptionalText(candidate.label);
      const safeQuote = sanitizeOptionalText(candidate.quote);

      citations.push({
        kind: 'quran',
        surah,
        ayah,
        label: safeLabel.length > 0 ? safeLabel : `Surah ${surah}:${ayah}`,
        ...(safeQuote.length > 0 ? { quote: safeQuote } : {}),
      });
      continue;
    }

    if (candidate.kind === 'hadith') {
      const collectionId = candidate.collectionId;
      const hadithNumber = candidate.hadithNumber;
      if (
        typeof collectionId !== 'string' ||
        !isValidHadithCollectionId(collectionId) ||
        typeof hadithNumber !== 'number' ||
        !Number.isFinite(hadithNumber) ||
        hadithNumber <= 0
      ) {
        continue;
      }

      const key = `hadith:${collectionId}:${hadithNumber}`;
      if (seenKeys.has(key)) {
        continue;
      }
      seenKeys.add(key);

      const sectionNumber =
        typeof candidate.sectionNumber === 'number' &&
        Number.isInteger(candidate.sectionNumber) &&
        candidate.sectionNumber >= 0
          ? candidate.sectionNumber
          : undefined;

      const safeLabel = sanitizeOptionalText(candidate.label);
      const safeQuote = sanitizeOptionalText(candidate.quote);

      citations.push({
        kind: 'hadith',
        collectionId,
        hadithNumber,
        label:
          safeLabel.length > 0
            ? safeLabel
            : `${collectionId} #${hadithNumber}`,
        ...(sectionNumber !== undefined ? { sectionNumber } : {}),
        ...(safeQuote.length > 0 ? { quote: safeQuote } : {}),
      });
    }
  }

  return citations;
}

/**
 * Defensively parses and sanitizes a Gemini response text payload into an `AiAssistantResponse`.
 */
export function parseAiResponsePayload(
  rawText: string,
  model: AiModelId,
): AiAssistantResponse {
  if (typeof rawText !== 'string' || rawText.trim().length === 0) {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini returned an empty response.',
    );
  }

  const unfenced = stripMarkdownCodeFences(rawText);

  try {
    const parsed: unknown = JSON.parse(unfenced);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      !Array.isArray(parsed)
    ) {
      const candidate = parsed as { answer?: unknown; citations?: unknown };
      if (typeof candidate.answer === 'string') {
        const safeAnswer = stripHtmlToSafeText(candidate.answer);
        if (safeAnswer.length > 0) {
          return {
            answer: safeAnswer,
            citations: validateAndDeduplicateCitations(candidate.citations),
            model,
          };
        }
      }
    }

    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini JSON response was missing a non-empty answer.',
    );
  } catch (err) {
    if (err instanceof AiAssistantError) {
      throw err;
    }

    const fallbackAnswer = stripHtmlToSafeText(rawText);
    if (fallbackAnswer.length === 0) {
      throw new AiAssistantError(
        'INVALID_RESPONSE',
        'Gemini response was empty after sanitization.',
      );
    }

    return {
      answer: fallbackAnswer,
      citations: [],
      model,
    };
  }
}

function extractCandidateText(payload: unknown): string {
  if (typeof payload !== 'object' || payload === null) {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini response body was not a JSON object.',
    );
  }

  const candidates = (payload as { candidates?: unknown }).candidates;
  if (!Array.isArray(candidates) || candidates.length === 0) {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini response did not include any candidates.',
    );
  }

  const firstCandidate = candidates[0];
  const parts =
    typeof firstCandidate === 'object' && firstCandidate !== null
      ? (firstCandidate as { content?: { parts?: unknown } }).content?.parts
      : undefined;

  if (!Array.isArray(parts)) {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini candidate did not include content parts.',
    );
  }

  const text = parts
    .filter(
      (part): part is { text: string; thought?: unknown } =>
        typeof part === 'object' &&
        part !== null &&
        typeof (part as { text?: unknown }).text === 'string' &&
        (part as { thought?: unknown }).thought !== true,
    )
    .map((part) => part.text)
    .join('');

  if (text.trim().length === 0) {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini candidate parts did not contain response text.',
    );
  }

  return text;
}

async function readHttpErrorDetail(response: Response): Promise<string> {
  try {
    const errorText = await response.text();
    if (!errorText) {
      return '';
    }
    try {
      const parsed = JSON.parse(errorText) as { error?: { message?: unknown } };
      if (typeof parsed?.error?.message === 'string') {
        return stripHtmlToSafeText(parsed.error.message);
      }
    } catch {
      return stripHtmlToSafeText(errorText).slice(0, 240);
    }
  } catch {
    // Ignore body read failures on error responses.
  }
  return '';
}

/**
 * Sends a device-local BYOK Islamic study question to Gemini and returns a sanitized, citation-validated answer.
 */
export async function askIslamicAssistant(
  question: string,
  options: AskAiOptions,
): Promise<AiAssistantResponse> {
  const normalizedQuestion =
    typeof question === 'string'
      ? question.trim().slice(0, MAX_QUESTION_LENGTH).trim()
      : '';
  if (normalizedQuestion.length === 0) {
    throw new AiAssistantError(
      'EMPTY_QUESTION',
      'Please enter an Islamic study question.',
    );
  }

  const apiKey =
    typeof options?.apiKey === 'string' ? options.apiKey.trim() : '';
  if (apiKey.length === 0) {
    throw new AiAssistantError(
      'MISSING_KEY',
      'A device-local Gemini API key is required.',
    );
  }

  const model: AiModelId = isValidAiModelId(options.model)
    ? options.model
    : DEFAULT_AI_PREFS.model;
  const lang: Lang = options.lang === 'bn' ? 'bn' : 'en';

  const fetcher = options.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') {
    throw new AiAssistantError(
      'NETWORK_ERROR',
      'Fetch API is unavailable in this environment.',
    );
  }

  const url = buildGeminiGenerateUrl(model);
  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: buildSystemInstruction(lang) }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: normalizedQuestion }],
          },
        ],
        generationConfig: {
          responseMimeType: 'application/json',
          temperature: 0.3,
        },
      }),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (err) {
    throw new AiAssistantError(
      'NETWORK_ERROR',
      err instanceof Error && err.message
        ? err.message
        : 'Network error while contacting Gemini.',
    );
  }

  if (!response.ok) {
    const detail = await readHttpErrorDetail(response);
    const message =
      detail.length > 0
        ? `Gemini API error (${response.status}): ${detail}`
        : `Gemini API returned HTTP ${response.status}.`;
    throw new AiAssistantError('HTTP_ERROR', message, response.status);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini API returned a non-JSON response body.',
    );
  }

  const rawCandidateText = extractCandidateText(payload);
  return parseAiResponsePayload(rawCandidateText, model);
}

/**
 * Discovers available Gemini text-generation models for the provided BYOK API key via `GET /v1beta/models`.
 */
export async function discoverAvailableGeminiModels(
  apiKey: string,
  options?: { fetchImpl?: typeof fetch; signal?: AbortSignal },
): Promise<TieredAiModel[]> {
  const trimmedKey = typeof apiKey === 'string' ? apiKey.trim() : '';
  if (trimmedKey.length === 0) {
    throw new AiAssistantError(
      'MISSING_KEY',
      'A device-local Gemini API key is required.',
    );
  }

  const fetcher = options?.fetchImpl ?? globalThis.fetch;
  if (typeof fetcher !== 'function') {
    throw new AiAssistantError(
      'NETWORK_ERROR',
      'Fetch API is unavailable in this environment.',
    );
  }

  let response: Response;
  try {
    response = await fetcher(GEMINI_API_BASE, {
      method: 'GET',
      headers: {
        'x-goog-api-key': trimmedKey,
      },
      ...(options?.signal ? { signal: options.signal } : {}),
    });
  } catch (err) {
    throw new AiAssistantError(
      'NETWORK_ERROR',
      err instanceof Error && err.message
        ? err.message
        : 'Network error while discovering Gemini models.',
    );
  }

  if (!response.ok) {
    const detail = await readHttpErrorDetail(response);
    const message =
      detail.length > 0
        ? `Gemini API error (${response.status}): ${detail}`
        : `Gemini API returned HTTP ${response.status}.`;
    throw new AiAssistantError('HTTP_ERROR', message, response.status);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'Gemini API returned a non-JSON response body.',
    );
  }

  const rawModels =
    typeof payload === 'object' && payload !== null
      ? (payload as { models?: unknown }).models
      : undefined;
  const categorized = categorizeGeminiModels(rawModels);
  if (categorized.length === 0) {
    throw new AiAssistantError(
      'INVALID_RESPONSE',
      'No compatible Gemini text-generation models were returned for this API key.',
    );
  }

  return categorized;
}
