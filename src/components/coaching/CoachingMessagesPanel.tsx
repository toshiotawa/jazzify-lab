import React, { useCallback, useEffect, useRef, useState } from 'react';
import { getSupabaseClient } from '@/platform/supabaseClient';
import {
  createCoachingMessageSignedUrl,
  fetchCoachingMessages,
  sendCoachingMessage,
  unsendCoachingMessage,
  uploadCoachingMessageAttachment,
  type CoachingMessageRow,
} from '@/platform/supabaseCoachingHub';
import { useAuthStore } from '@/stores/authStore';
import { LinkedText } from '@/components/ui/LinkedText';
import { formatCoachingMessageTimestamp } from '@/utils/coachingMessageTime';
import { resolveCoachingUserTimezone } from '@/utils/coachingProgression';

const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_AUDIO_MIME = new Set(['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-m4a']);

interface CoachingMessagesPanelProps {
  readonly isEnglishCopy: boolean;
  readonly onboardingReady?: boolean;
  readonly readOnly?: boolean;
}

const CoachingMessagesPanel: React.FC<CoachingMessagesPanelProps> = ({
  isEnglishCopy,
  onboardingReady = true,
  readOnly = false,
}) => {
  const { profile } = useAuthStore();
  const timezone = resolveCoachingUserTimezone(profile ?? undefined);
  const [messages, setMessages] = useState<CoachingMessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const [sending, setSending] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const signedUrlCacheRef = useRef<Map<string, string>>(new Map());
  const reloadSeqRef = useRef(0);
  const realtimeTimerRef = useRef<number | null>(null);

  const reload = useCallback(async (): Promise<void> => {
    const seq = reloadSeqRef.current + 1;
    reloadSeqRef.current = seq;
    try {
      const rows = await fetchCoachingMessages();
      if (seq !== reloadSeqRef.current) {
        return;
      }
      setMessages(rows);
      const missing = rows.filter(
        (row) =>
          row.attachment_path &&
          !row.deleted_at &&
          !signedUrlCacheRef.current.has(row.attachment_path),
      );
      if (missing.length > 0) {
        const fetched = await Promise.all(
          missing.map(async (row) => {
            if (!row.attachment_path) return null;
            try {
              const url = await createCoachingMessageSignedUrl(row.attachment_path);
              return { path: row.attachment_path, url };
            } catch {
              return null;
            }
          }),
        );
        if (seq !== reloadSeqRef.current) {
          return;
        }
        for (const item of fetched) {
          if (item) {
            signedUrlCacheRef.current.set(item.path, item.url);
          }
        }
      }
      const nextMap: Record<string, string> = {};
      for (const row of rows) {
        if (row.attachment_path && !row.deleted_at) {
          const cached = signedUrlCacheRef.current.get(row.attachment_path);
          if (cached) {
            nextMap[row.id] = cached;
          }
        }
      }
      setAttachmentUrls(nextMap);
    } catch {
      if (seq === reloadSeqRef.current) {
        setErrorMessage(
          isEnglishCopy ? 'Failed to load messages.' : 'メッセージの読み込みに失敗しました。',
        );
      }
    }
  }, [isEnglishCopy]);

  useEffect(() => {
    if (!onboardingReady) {
      return;
    }
    void reload();
  }, [onboardingReady, reload]);

  useEffect(() => {
    if (readOnly || !profile?.id) {
      return;
    }
    const supabase = getSupabaseClient();
    const channel = supabase
      .channel(`coaching-messages-${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'coaching_messages',
          filter: `user_id=eq.${profile.id}`,
        },
        () => {
          if (realtimeTimerRef.current !== null) {
            window.clearTimeout(realtimeTimerRef.current);
          }
          realtimeTimerRef.current = window.setTimeout(() => {
            realtimeTimerRef.current = null;
            void reload();
          }, 150);
        },
      )
      .subscribe();
    return () => {
      if (realtimeTimerRef.current !== null) {
        window.clearTimeout(realtimeTimerRef.current);
        realtimeTimerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [profile?.id, readOnly, reload]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const handleSend = async (): Promise<void> => {
    if (sending || !draft.trim()) {
      return;
    }
    setSending(true);
    setErrorMessage(null);
    try {
      await sendCoachingMessage(draft);
      setDraft('');
      await reload();
    } catch {
      setErrorMessage(
        isEnglishCopy ? 'Could not send message.' : 'メッセージの送信に失敗しました。',
      );
    } finally {
      setSending(false);
    }
  };

  const handleUnsend = async (messageId: string): Promise<void> => {
    setErrorMessage(null);
    try {
      await unsendCoachingMessage(messageId);
      await reload();
    } catch {
      setErrorMessage(
        isEnglishCopy ? 'Could not remove message.' : 'メッセージの取り消しに失敗しました。',
      );
    }
  };

  const handleFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
    attachmentType: 'image' | 'audio',
  ): Promise<void> => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file || uploading) {
      input.value = '';
      return;
    }
    setErrorMessage(null);
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setErrorMessage(
        isEnglishCopy
          ? 'File must be 20 MB or smaller.'
          : 'ファイルサイズは 20MB 以下にしてください。',
      );
      input.value = '';
      return;
    }
    const allowed = attachmentType === 'image' ? ALLOWED_IMAGE_MIME : ALLOWED_AUDIO_MIME;
    if (file.type && !allowed.has(file.type)) {
      setErrorMessage(
        isEnglishCopy
          ? 'Unsupported file format.'
          : '対応していないファイル形式です（JPEG/PNG/WEBP/GIF または MP3/M4A/WAV）。',
      );
      input.value = '';
      return;
    }
    setUploading(true);
    try {
      const messageId = crypto.randomUUID();
      await uploadCoachingMessageAttachment(file, messageId, attachmentType);
      await reload();
    } catch {
      setErrorMessage(
        isEnglishCopy ? 'Failed to upload attachment.' : '添付ファイルの送信に失敗しました。',
      );
    } finally {
      setUploading(false);
      input.value = '';
    }
  };

  return (
    <div className="max-w-3xl mx-auto flex flex-col h-[min(70vh,640px)] rounded-xl border border-slate-700 bg-slate-800/80">
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((message) => {
          if (message.deleted_at) {
            return (
              <p key={message.id} className="text-xs text-gray-500 italic">
                {isEnglishCopy ? 'Message removed' : 'メッセージが取り消されました'}
              </p>
            );
          }
          const mine = message.sender_role === 'student';
          const sentAt = formatCoachingMessageTimestamp(message.created_at, timezone);
          const senderLabel =
            message.sender_role === 'ai'
              ? isEnglishCopy
                ? 'AI Coach'
                : 'AIコーチ'
              : isEnglishCopy
                ? 'Coach'
                : 'コーチ';
          return (
            <div
              key={message.id}
              className={mine ? 'ml-auto max-w-[85%] text-right' : 'mr-auto max-w-[85%]'}
            >
              {!mine ? (
                <p className="text-[11px] font-semibold text-violet-300 mb-1">{senderLabel}</p>
              ) : null}
              <div
                className={
                  mine
                    ? 'inline-block rounded-2xl rounded-br-md bg-emerald-700/80 px-3 py-2 text-sm text-left whitespace-pre-line'
                    : 'inline-block rounded-2xl rounded-bl-md bg-slate-700 px-3 py-2 text-sm text-left whitespace-pre-line'
                }
              >
                {message.body ? <LinkedText text={message.body} /> : null}
                {message.attachment_type === 'image' && attachmentUrls[message.id] ? (
                  <img
                    src={attachmentUrls[message.id]}
                    alt=""
                    className="mt-2 max-w-full rounded-lg"
                  />
                ) : null}
                {message.attachment_type === 'audio' && attachmentUrls[message.id] ? (
                  <audio controls className="mt-2 w-full" src={attachmentUrls[message.id]} />
                ) : null}
              </div>
              {sentAt ? (
                <p className={mine ? 'text-[11px] text-gray-400 mt-1 text-right' : 'text-[11px] text-gray-400 mt-1'}>
                  {sentAt}
                </p>
              ) : null}
              {mine && !readOnly ? (
                <button
                  type="button"
                  className="text-[11px] text-gray-400 mt-1"
                  onClick={() => void handleUnsend(message.id)}
                >
                  {isEnglishCopy ? 'Unsend' : '送信取り消し'}
                </button>
              ) : null}
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>
      {readOnly ? (
        errorMessage && <p role="alert" className="p-3 text-sm text-rose-300">{errorMessage}</p>
      ) : (
        <div className="border-t border-slate-700 p-3 flex flex-col gap-2">
          {errorMessage ? (
            <p className="text-xs text-rose-300" role="alert">
              {errorMessage}
            </p>
          ) : null}
          <div className="flex gap-2">
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={uploading}
              className="text-xs"
              onChange={(event) => void handleFile(event, 'image')}
            />
            <input
              type="file"
              accept="audio/mpeg,audio/mp4,audio/wav,audio/x-m4a"
              disabled={uploading}
              className="text-xs"
              onChange={(event) => void handleFile(event, 'audio')}
            />
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={draft}
              disabled={sending}
              onChange={(event) => setDraft(event.target.value)}
              className="input input-sm input-bordered flex-1 bg-slate-900"
              placeholder={isEnglishCopy ? 'Type a message…' : 'メッセージを入力…'}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  void handleSend();
                }
              }}
            />
            <button
              type="button"
              disabled={sending || !draft.trim()}
              className="btn btn-sm btn-primary"
              onClick={() => void handleSend()}
            >
              {isEnglishCopy ? 'Send' : '送信'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CoachingMessagesPanel;