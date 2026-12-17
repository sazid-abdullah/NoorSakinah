import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import { t, type TranslationKey } from '../i18n/translations';
import {
  AiAssistantError,
  askIslamicAssistant,
  formatAiModelLabel,
  hasAiApiKey,
  type AiAssistantErrorCode,
  type AiCitation,
  type AiPrefs,
} from '../services/aiAssistant';
import {
  MAX_AI_CHAT_EXPORT_BYTES,
  clearAllAiChatThreads,
  createChatThreadId,
  deleteAiChatThread,
  deriveChatTitle,
  exportAllAiChatThreads,
  getAiChatExportFilename,
  getAiChatThread,
  importAiChatThreads,
  listAiChatSummaries,
  parseAiChatImportJson,
  saveAiChatThread,
  serializeAiChatExport,
  type AiChatImportErrorCode,
  type AiChatSummary,
  type PersistedAiChatMessage,
} from '../services/aiChatHistory';
import type { HadithCollectionId } from '../services/hadithRegistry';
import { usePreferences } from '../store/preferences';

export type AiChatMessage =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; text: string; citations: AiCitation[] }
  | { id: string; role: 'error'; errorKey: TranslationKey };

export interface AiAssistantDrawerProps {
  open: boolean;
  onClose: () => void;
  onOpenSettings: () => void;
  onOpenSurah: (surah: number, ayah?: number | null) => void;
  onOpenHadith: (
    collection: HadithCollectionId,
    section: number | null,
    hadithNumber?: number | null,
  ) => void;
  aiPrefs: AiPrefs;
  fetchImpl?: typeof fetch;
}

const QUICK_PROMPT_KEYS: readonly TranslationKey[] = [
  'aiQuickPrompt1',
  'aiQuickPrompt2',
  'aiQuickPrompt3',
];

const AI_ERROR_KEYS: Readonly<Record<AiAssistantErrorCode, TranslationKey>> = {
  MISSING_KEY: 'aiErrorMissingKey',
  EMPTY_QUESTION: 'aiErrorEmptyQuestion',
  HTTP_ERROR: 'aiErrorHttp',
  INVALID_RESPONSE: 'aiErrorInvalidResponse',
  NETWORK_ERROR: 'aiErrorNetwork',
};

const AI_IMPORT_ERROR_KEYS: Readonly<Record<AiChatImportErrorCode, TranslationKey>> = {
  too_large: 'aiImportErrorTooLarge',
  invalid_json: 'aiImportErrorInvalidJson',
  invalid_format: 'aiImportErrorInvalidFormat',
  unsupported_version: 'aiImportErrorUnsupportedVersion',
  empty_import: 'aiImportErrorEmpty',
};

function formatByteSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  const kb = bytes / 1024;
  return `${kb < 10 ? kb.toFixed(1) : Math.round(kb)} KB`;
}

async function readFileText(file: File): Promise<string> {
  if (typeof file.text === 'function') {
    return file.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read file.'));
    reader.readAsText(file);
  });
}

function getCitationKey(citation: AiCitation): string {
  if (citation.kind === 'quran') {
    return `quran-${citation.surah}-${citation.ayah}`;
  }
  return `hadith-${citation.collectionId}-${citation.sectionNumber ?? 'x'}-${citation.hadithNumber}`;
}

export function AiAssistantDrawer({
  open,
  onClose,
  onOpenSettings,
  onOpenSurah,
  onOpenHadith,
  aiPrefs,
  fetchImpl,
}: AiAssistantDrawerProps) {
  const { prefs } = usePreferences();
  const [question, setQuestion] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(false);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<'chat' | 'history'>('chat');
  const [summaries, setSummaries] = useState<AiChatSummary[]>([]);
  const [historyLoading, setHistoryLoading] = useState<boolean>(false);
  const [historyNoticeKey, setHistoryNoticeKey] = useState<TranslationKey | null>(null);
  const [historyErrorKey, setHistoryErrorKey] = useState<TranslationKey | null>(null);
  const [showPasteImport, setShowPasteImport] = useState<boolean>(false);
  const [pasteImportText, setPasteImportText] = useState<string>('');
  const [confirmClearAll, setConfirmClearAll] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const msgSeqRef = useRef<number>(0);
  const threadRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const messagesRef = useRef<AiChatMessage[]>([]);
  const activeThreadIdRef = useRef<string | null>(null);
  const activeThreadCreatedAtRef = useRef<number | null>(null);
  const activeThreadTitleRef = useRef<string>('');
  const mountedRef = useRef<boolean>(true);
  const historyReqSeqRef = useRef<number>(0);

  const updateMessages = useCallback((next: AiChatMessage[]) => {
    messagesRef.current = next;
    setMessages(next);
  }, []);

  const resetActiveThread = useCallback(() => {
    activeThreadIdRef.current = null;
    activeThreadCreatedAtRef.current = null;
    activeThreadTitleRef.current = '';
    setActiveThreadId(null);
  }, []);

  const persistThread = useCallback(async (nextMessages: readonly AiChatMessage[]) => {
    const persisted: PersistedAiChatMessage[] = nextMessages.filter(
      (msg): msg is PersistedAiChatMessage =>
        msg.role === 'user' || msg.role === 'assistant',
    );
    if (persisted.length === 0) {
      return;
    }

    const nowMs = Date.now();
    if (!activeThreadIdRef.current) {
      activeThreadIdRef.current = createChatThreadId(nowMs);
      if (mountedRef.current) {
        setActiveThreadId(activeThreadIdRef.current);
      }
    }
    if (activeThreadCreatedAtRef.current === null) {
      activeThreadCreatedAtRef.current = nowMs;
    }
    const title = activeThreadTitleRef.current || deriveChatTitle(persisted);
    activeThreadTitleRef.current = title;

    try {
      await saveAiChatThread({
        id: activeThreadIdRef.current,
        title,
        createdAt: activeThreadCreatedAtRef.current,
        updatedAt: nowMs,
        messages: persisted,
      });
    } catch {
      // Ignore IndexedDB persistence errors so live chat continues unaffected.
    }
  }, []);

  const refreshHistory = useCallback(async () => {
    const reqId = ++historyReqSeqRef.current;
    if (mountedRef.current) {
      setHistoryLoading(true);
    }
    try {
      const next = await listAiChatSummaries();
      if (mountedRef.current && historyReqSeqRef.current === reqId) {
        setSummaries(next);
      }
    } catch {
      if (mountedRef.current && historyReqSeqRef.current === reqId) {
        setSummaries([]);
      }
    } finally {
      if (mountedRef.current && historyReqSeqRef.current === reqId) {
        setHistoryLoading(false);
      }
    }
  }, []);

  const abortInFlight = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  const handleClose = useCallback(() => {
    abortInFlight();
    setLoading(false);
    onClose();
  }, [abortInFlight, onClose]);

  useEffect(() => {
    if (!open) {
      abortInFlight();
      setLoading(false);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, handleClose, abortInFlight]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortInFlight();
    };
  }, [abortInFlight]);

  useEffect(() => {
    if (!open || viewMode !== 'chat' || !threadRef.current) {
      return;
    }
    threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [open, viewMode, messages.length, loading]);

  useEffect(() => {
    if (!open || viewMode !== 'history') {
      return;
    }
    void refreshHistory();
  }, [open, viewMode, refreshHistory]);

  const submitQuestion = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (trimmed.length === 0 || !hasAiApiKey(aiPrefs)) {
        return;
      }

      abortInFlight();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setQuestion('');
      const withUser: AiChatMessage[] = [
        ...messagesRef.current,
        { id: String(++msgSeqRef.current), role: 'user', text: trimmed },
      ];
      updateMessages(withUser);
      setLoading(true);
      void persistThread(withUser);

      try {
        const result = await askIslamicAssistant(trimmed, {
          lang: prefs.lang,
          apiKey: aiPrefs.apiKey,
          model: aiPrefs.model,
          fetchImpl,
          signal: controller.signal,
        });

        if (controller.signal.aborted || abortControllerRef.current !== controller) {
          return;
        }
        const withAssistant: AiChatMessage[] = [
          ...messagesRef.current,
          {
            id: String(++msgSeqRef.current),
            role: 'assistant',
            text: result.answer,
            citations: result.citations,
          },
        ];
        updateMessages(withAssistant);
        void persistThread(withAssistant);
      } catch (err) {
        if (controller.signal.aborted || abortControllerRef.current !== controller) {
          return;
        }
        updateMessages([
          ...messagesRef.current,
          {
            id: String(++msgSeqRef.current),
            role: 'error',
            errorKey:
              err instanceof AiAssistantError
                ? AI_ERROR_KEYS[err.code]
                : 'aiErrorGeneric',
          },
        ]);
      } finally {
        if (!controller.signal.aborted && abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setLoading(false);
        }
      }
    },
    [abortInFlight, aiPrefs, fetchImpl, persistThread, prefs.lang, updateMessages],
  );

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitQuestion(question);
  };

  const handleQuickPrompt = (promptText: string) => {
    void submitQuestion(promptText);
  };

  const handleClearChat = useCallback(() => {
    abortInFlight();
    setLoading(false);
    resetActiveThread();
    updateMessages([]);
    setQuestion('');
    setViewMode('chat');
  }, [abortInFlight, resetActiveThread, updateMessages]);

  const handleToggleHistory = useCallback(() => {
    setHistoryNoticeKey(null);
    setHistoryErrorKey(null);
    setConfirmClearAll(false);
    setShowPasteImport(false);
    setViewMode((prev) => (prev === 'history' ? 'chat' : 'history'));
  }, []);

  const handleOpenHistoryThread = useCallback(
    async (id: string) => {
      setHistoryErrorKey(null);
      setHistoryNoticeKey(null);
      try {
        const thread = await getAiChatThread(id);
        if (!mountedRef.current || !thread) {
          await refreshHistory();
          return;
        }
        abortInFlight();
        setLoading(false);
        activeThreadIdRef.current = thread.id;
        activeThreadCreatedAtRef.current = thread.createdAt;
        activeThreadTitleRef.current = thread.title;
        setActiveThreadId(thread.id);
        for (const msg of thread.messages) {
          const numericId = Number(msg.id);
          if (Number.isInteger(numericId) && numericId > msgSeqRef.current) {
            msgSeqRef.current = numericId;
          }
        }
        updateMessages([...thread.messages]);
        setQuestion('');
        setViewMode('chat');
      } catch {
        if (mountedRef.current) {
          setHistoryErrorKey('aiErrorGeneric');
        }
      }
    },
    [abortInFlight, refreshHistory, updateMessages],
  );

  const handleDeleteHistoryThread = useCallback(
    async (id: string) => {
      setHistoryNoticeKey(null);
      setHistoryErrorKey(null);
      try {
        await deleteAiChatThread(id);
        if (activeThreadIdRef.current === id) {
          abortInFlight();
          setLoading(false);
          resetActiveThread();
          updateMessages([]);
        }
        await refreshHistory();
      } catch {
        if (mountedRef.current) {
          setHistoryErrorKey('aiErrorGeneric');
        }
      }
    },
    [abortInFlight, refreshHistory, resetActiveThread, updateMessages],
  );

  const handleConfirmClearAll = useCallback(async () => {
    setHistoryNoticeKey(null);
    setHistoryErrorKey(null);
    try {
      await clearAllAiChatThreads();
      abortInFlight();
      setLoading(false);
      resetActiveThread();
      updateMessages([]);
      setConfirmClearAll(false);
      await refreshHistory();
    } catch {
      if (mountedRef.current) {
        setHistoryErrorKey('aiErrorGeneric');
      }
    }
  }, [abortInFlight, refreshHistory, resetActiveThread, updateMessages]);

  const handleExportChats = useCallback(async () => {
    setHistoryNoticeKey(null);
    setHistoryErrorKey(null);
    try {
      const threads = await exportAllAiChatThreads();
      const json = serializeAiChatExport(threads);
      try {
        if (
          typeof URL === 'undefined' ||
          typeof URL.createObjectURL !== 'function' ||
          typeof document === 'undefined'
        ) {
          throw new Error('Blob download unavailable.');
        }
        const blob = new Blob([json], { type: 'application/json' });
        const objectUrl = URL.createObjectURL(blob);
        try {
          const link = document.createElement('a');
          link.href = objectUrl;
          link.download = getAiChatExportFilename();
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
        } finally {
          URL.revokeObjectURL(objectUrl);
        }
        if (mountedRef.current) {
          setHistoryNoticeKey('aiExportSuccess');
        }
        return;
      } catch {
        // Fall back to clipboard copy
      }

      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(json);
        if (mountedRef.current) {
          setHistoryNoticeKey('aiExportCopied');
        }
        return;
      }

      if (mountedRef.current) {
        setHistoryErrorKey('aiExportFailed');
      }
    } catch {
      if (mountedRef.current) {
        setHistoryErrorKey('aiExportFailed');
      }
    }
  }, []);

  const applyImportJson = useCallback(
    async (rawText: string): Promise<boolean> => {
      setHistoryNoticeKey(null);
      setHistoryErrorKey(null);
      const parsed = parseAiChatImportJson(rawText);
      if (!parsed.ok) {
        setHistoryErrorKey(AI_IMPORT_ERROR_KEYS[parsed.error]);
        return false;
      }

      try {
        await importAiChatThreads(parsed.threads);
        await refreshHistory();
        if (mountedRef.current) {
          setHistoryNoticeKey('aiImportSuccess');
        }
        return true;
      } catch {
        if (mountedRef.current) {
          setHistoryErrorKey('aiErrorGeneric');
        }
        return false;
      }
    },
    [refreshHistory],
  );

  const handleImportFileChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file) {
        return;
      }
      if (file.size > MAX_AI_CHAT_EXPORT_BYTES) {
        setHistoryNoticeKey(null);
        setHistoryErrorKey('aiImportErrorTooLarge');
        return;
      }
      try {
        const rawText = await readFileText(file);
        await applyImportJson(rawText);
      } catch {
        if (mountedRef.current) {
          setHistoryNoticeKey(null);
          setHistoryErrorKey('aiImportErrorInvalidJson');
        }
      }
    },
    [applyImportJson],
  );

  const handlePasteImportSubmit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const imported = await applyImportJson(pasteImportText);
      if (imported && mountedRef.current) {
        setPasteImportText('');
        setShowPasteImport(false);
      }
    },
    [applyImportJson, pasteImportText],
  );

  const handleOpenCitation = (citation: AiCitation) => {
    handleClose();
    if (citation.kind === 'quran') {
      onOpenSurah(citation.surah, citation.ayah ?? null);
      return;
    }
    onOpenHadith(
      citation.collectionId,
      citation.sectionNumber ?? null,
      citation.hadithNumber ?? null,
    );
  };

  if (!open) {
    return null;
  }

  const keyConfigured = hasAiApiKey(aiPrefs);
  const activeModelLabel = formatAiModelLabel(
    aiPrefs.model,
    aiPrefs.discoveredModels,
  );
  const totalHistoryBytes = summaries.reduce(
    (sum, item) => sum + item.byteSize,
    0,
  );

  return (
    <div
      className="drawer-backdrop"
      data-testid="ai-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          handleClose();
        }
      }}
    >
      <div
        className="tafsir-drawer ai-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ai-drawer-title"
      >
        <div className="tafsir-drawer-header">
          <div className="tafsir-drawer-title-group">
            <h2 id="ai-drawer-title" className="tafsir-drawer-title">
              {t(prefs.lang, 'aiDrawerTitle')}
            </h2>
          </div>

          <div className="tafsir-drawer-header-actions">
            <span className="status-badge">{activeModelLabel}</span>
            <button
              type="button"
              className="btn-ghost"
              onClick={handleToggleHistory}
            >
              {viewMode === 'history'
                ? t(prefs.lang, 'aiBackToChatCta')
                : t(prefs.lang, 'aiHistoryCta')}
            </button>
            {keyConfigured && viewMode === 'chat' && messages.length > 0 && (
              <button
                type="button"
                className="btn-ghost"
                onClick={handleClearChat}
              >
                {t(prefs.lang, 'aiClearChatCta')}
              </button>
            )}
            <button
              type="button"
              className="btn-secondary tafsir-drawer-close"
              aria-label={t(prefs.lang, 'aiDrawerCloseAria')}
              onClick={handleClose}
            >
              {t(prefs.lang, 'tafsirCloseLabel')}
            </button>
          </div>
        </div>

        {viewMode === 'history' ? (
          <div className="ai-history-panel">
            <div className="ai-history-toolbar">
              <span className="ai-history-stats">
                {t(prefs.lang, 'aiHistoryStorageLabel')}: {summaries.length} ·{' '}
                {formatByteSize(totalHistoryBytes)}
              </span>

              <div className="ai-history-actions">
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={summaries.length === 0}
                  onClick={() => void handleExportChats()}
                >
                  {t(prefs.lang, 'aiExportChatsCta')}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {t(prefs.lang, 'aiImportChatsCta')}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  className="ai-file-input-hidden"
                  aria-label={t(prefs.lang, 'aiImportChatsCta')}
                  onChange={(event) => void handleImportFileChange(event)}
                />
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    setHistoryNoticeKey(null);
                    setHistoryErrorKey(null);
                    setShowPasteImport((prev) => !prev);
                  }}
                >
                  {t(prefs.lang, 'aiPasteImportCta')}
                </button>
                {summaries.length > 0 && (
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => {
                      setHistoryNoticeKey(null);
                      setHistoryErrorKey(null);
                      setConfirmClearAll(true);
                    }}
                  >
                    {t(prefs.lang, 'aiClearAllChatsCta')}
                  </button>
                )}
              </div>
            </div>

            {confirmClearAll && (
              <div className="ai-history-confirm">
                <p className="ai-history-item-meta">
                  {t(prefs.lang, 'aiClearAllConfirmPrompt')}
                </p>
                <div className="ai-history-actions">
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => void handleConfirmClearAll()}
                  >
                    {t(prefs.lang, 'aiConfirmDeleteCta')}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => setConfirmClearAll(false)}
                  >
                    {t(prefs.lang, 'aiCancelCta')}
                  </button>
                </div>
              </div>
            )}

            {showPasteImport && (
              <form
                className="ai-history-paste-box"
                onSubmit={(event) => void handlePasteImportSubmit(event)}
              >
                <textarea
                  className="ai-textarea"
                  rows={4}
                  value={pasteImportText}
                  placeholder={t(prefs.lang, 'aiPasteImportPlaceholder')}
                  aria-label={t(prefs.lang, 'aiPasteImportPlaceholder')}
                  onChange={(event) => setPasteImportText(event.target.value)}
                />
                <div className="ai-form-actions">
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={pasteImportText.trim().length === 0}
                  >
                    {t(prefs.lang, 'aiImportApplyCta')}
                  </button>
                </div>
              </form>
            )}

            {historyNoticeKey && (
              <p className="quran-status-message" role="status">
                {t(prefs.lang, historyNoticeKey)}
              </p>
            )}

            {historyErrorKey && (
              <div className="quran-error-box" role="alert">
                <p>{t(prefs.lang, historyErrorKey)}</p>
              </div>
            )}

            {historyLoading ? (
              <p className="quran-status-message" role="status">
                {t(prefs.lang, 'aiThinking')}
              </p>
            ) : summaries.length === 0 ? (
              <p className="quran-empty-message">
                {t(prefs.lang, 'aiHistoryEmpty')}
              </p>
            ) : (
              <ul className="ai-history-list">
                {summaries.map((summary) => (
                  <li
                    key={summary.id}
                    className="ai-history-item"
                    data-active={summary.id === activeThreadId ? 'true' : undefined}
                  >
                    <button
                      type="button"
                      className="ai-history-item-btn"
                      onClick={() => void handleOpenHistoryThread(summary.id)}
                    >
                      <span className="ai-history-item-title">
                        {summary.title}
                      </span>
                      <span className="ai-history-item-meta">
                        {summary.messageCount}{' '}
                        {t(prefs.lang, 'aiMessagesCountLabel')} ·{' '}
                        {formatByteSize(summary.byteSize)}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      aria-label={`${t(prefs.lang, 'aiDeleteChatLabel')} ${summary.title}`}
                      onClick={() => void handleDeleteHistoryThread(summary.id)}
                    >
                      {t(prefs.lang, 'aiDeleteChatLabel')}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <>
            <div ref={threadRef} className="ai-chat-thread">
              <p className="ai-disclaimer">{t(prefs.lang, 'aiDisclaimer')}</p>

              {!keyConfigured ? (
                <div className="ai-missing-key">
                  <p className="quran-status-message">
                    {t(prefs.lang, 'aiMissingKeyPrompt')}
                  </p>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={onOpenSettings}
                  >
                    {t(prefs.lang, 'aiOpenSettingsCta')}
                  </button>
                </div>
              ) : (
                <>
                  {messages.length === 0 && (
                    <div className="ai-quick-prompts">
                      {QUICK_PROMPT_KEYS.map((promptKey) => {
                        const promptText = t(prefs.lang, promptKey);
                        return (
                          <button
                            key={promptKey}
                            type="button"
                            className="ai-prompt-chip"
                            disabled={loading}
                            onClick={() => handleQuickPrompt(promptText)}
                          >
                            {promptText}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {messages.map((msg) => {
                    if (msg.role === 'user') {
                      return (
                        <div key={msg.id} className="ai-msg ai-msg-user">
                          <p className="ai-msg-user-text">{msg.text}</p>
                        </div>
                      );
                    }

                    if (msg.role === 'error') {
                      return (
                        <div key={msg.id} className="quran-error-box" role="alert">
                          <p>{t(prefs.lang, msg.errorKey)}</p>
                        </div>
                      );
                    }

                    return (
                      <div key={msg.id} className="ai-msg ai-msg-assistant">
                        <div className="ai-answer-card">
                          <p className="ai-answer-text">{msg.text}</p>

                          {msg.citations.length > 0 && (
                            <div className="ai-citations-section">
                              <h3 className="ai-citations-heading">
                                {t(prefs.lang, 'aiCitationsHeading')}
                              </h3>
                              <ul className="ai-citations-list">
                                {msg.citations.map((citation) => (
                                  <li
                                    key={getCitationKey(citation)}
                                    className="ai-citation-card"
                                  >
                                    <div className="ai-citation-info">
                                      <span className="ai-citation-label">
                                        {citation.label}
                                      </span>
                                      {citation.quote && (
                                        <p className="ai-citation-quote">
                                          {citation.quote}
                                        </p>
                                      )}
                                    </div>
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      onClick={() => handleOpenCitation(citation)}
                                    >
                                      {t(prefs.lang, 'aiOpenCitation')}
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {loading && (
                    <p className="quran-status-message" role="status">
                      {t(prefs.lang, 'aiThinking')}
                    </p>
                  )}
                </>
              )}
            </div>

            {keyConfigured && (
              <div className="ai-composer">
                <form className="ai-form" onSubmit={handleFormSubmit}>
                  <textarea
                    className="ai-textarea"
                    rows={2}
                    value={question}
                    placeholder={t(prefs.lang, 'aiQuestionPlaceholder')}
                    aria-label={t(prefs.lang, 'aiQuestionAria')}
                    onChange={(event) => setQuestion(event.target.value)}
                  />
                  <div className="ai-form-actions">
                    <button
                      type="submit"
                      className="btn-primary"
                      disabled={loading || question.trim().length === 0}
                    >
                      {t(prefs.lang, 'aiAskCta')}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export default AiAssistantDrawer;
