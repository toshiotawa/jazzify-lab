import React, { useEffect, useRef, useState } from 'react';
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

interface CoachingMessagesPanelProps {
  readonly isEnglishCopy: boolean;
  readonly onboardingReady?: boolean;
}

const CoachingMessagesPanel: React.FC<CoachingMessagesPanelProps> = ({
  isEnglishCopy,
  onboardingReady = true,
}) => {
  const { profile } = useAuthStore();
  const timezone = resolveCoachingUserTimezone(profile ?? undefined);
  const [messages, setMessages] = useState<CoachingMessageRow[]>([]);
  const [draft, setDraft] = useState('');
  const [attachmentUrls, setAttachmentUrls] = useState<Record<string, string>>({});
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const reload = async (): Promise<void> => {
    const rows = await fetchCoachingMessages();
    setMessages(rows);
    const urlMap: Record<string, string> = {};
    for (const row of rows) {
      if (row.attachment_path && !row.deleted_at) {
        try {
          urlMap[row.id] = await createCoachingMessageSignedUrl(row.attachment_path);
        } catch {
          /* ignore */
        }
      }
    }
    setAttachmentUrls(urlMap);
  };

  useEffect(() => {
    if (!onboardingReady) {
      return;
    }
    void reload();
  }, [onboardingReady]);

  useEffect(() => {
    if (!profile?.id) {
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
          void reload();
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [profile?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (): Promise<void> => {
    await sendCoachingMessage(draft);
    setDraft('');
    await reload();
  };

  const handleUnsend = async (messageId: string): Promise<void> => {
    await unsendCoachingMessage(messageId);
    await reload();
  };

  const handleFile = async (
    event: React.ChangeEvent<HTMLInputElement>,
    attachmentType: 'image' | 'audio',
  ): Promise<void> => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    const messageId = crypto.randomUUID();
    await uploadCoachingMessageAttachment(file, messageId, attachmentType);
    await reload();
    event.target.value = '';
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
              {mine ? (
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
      <div className="border-t border-slate-700 p-3 flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            type="file"
            accept="image/*"
            className="text-xs"
            onChange={(event) => void handleFile(event, 'image')}
          />
          <input
            type="file"
            accept="audio/*"
            className="text-xs"
            onChange={(event) => void handleFile(event, 'audio')}
          />
        </div>
        <div className="flex gap-2">
          <input
            type="text"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            className="input input-sm input-bordered flex-1 bg-slate-900"
            placeholder={isEnglishCopy ? 'Type a message…' : 'メッセージを入力…'}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void handleSend();
              }
            }}
          />
          <button type="button" className="btn btn-sm btn-primary" onClick={() => void handleSend()}>
            {isEnglishCopy ? 'Send' : '送信'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CoachingMessagesPanel;