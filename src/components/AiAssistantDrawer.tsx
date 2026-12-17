import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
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
  const abortControllerRef = useRef<AbortController | null>(null);
  const msgSeqRef = useRef<number>(0);
  const threadRef = useRef<HTMLDivElement | null>(null);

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
    return () => {
      abortInFlight();
    };
  }, [abortInFlight]);

  useEffect(() => {
    if (!open || !threadRef.current) {
      return;
    }
    threadRef.current.scrollTop = threadRef.current.scrollHeight;
  }, [open, messages.length, loading]);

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
      setMessages((prev) => [
        ...prev,
        { id: String(++msgSeqRef.current), role: 'user', text: trimmed },
      ]);
      setLoading(true);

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
        setMessages((prev) => [
          ...prev,
          {
            id: String(++msgSeqRef.current),
            role: 'assistant',
            text: result.answer,
            citations: result.citations,
          },
        ]);
      } catch (err) {
        if (controller.signal.aborted || abortControllerRef.current !== controller) {
          return;
        }
        setMessages((prev) => [
          ...prev,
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
    [abortInFlight, aiPrefs, fetchImpl, prefs.lang],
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
    setMessages([]);
    setQuestion('');
  }, [abortInFlight]);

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
            {keyConfigured && messages.length > 0 && (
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
      </div>
    </div>
  );
}

export default AiAssistantDrawer;
