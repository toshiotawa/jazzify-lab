import React, { useState } from 'react';
import { FaCheckCircle, FaLock } from 'react-icons/fa';
import type { CoachingReadOnly } from '@/platform/coachingReadOnly';
import CoachingMessagesPanel from './CoachingMessagesPanel';

interface Props {
  view: CoachingReadOnly;
  english: boolean;
  tab: 'today' | 'slides' | 'messages';
  onInfo: () => void;
}

const CoachingReadOnlyPanel: React.FC<Props> = ({ view, english, tab, onInfo }) => {
  const [selectedId, setSelectedId] = useState(view.days[0]?.id);
  const day = view.days.find((item) => item.id === selectedId) ?? view.days[0];
  const t = (ja: string, en: string): string => english ? en : ja;
  return (
    <>
      <div className="mx-auto w-full max-w-3xl px-4 py-3 text-sm text-violet-200">
        {view.archive
          ? t('コーチングはお休み中です。過去の記録を閲覧できます。', 'Coaching is paused. Your history is read-only.')
          : t('コーチング体験版 · 架空の受講者の例です。', 'Coaching preview · Example student')}
      </div>
      <div key={tab} className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
        <div className="max-w-3xl mx-auto space-y-3">
          {tab === 'today' && (day ? (
            <>
              <select className="w-full rounded-lg bg-slate-800 border border-slate-600 px-3 py-2"
                aria-label={t('練習日', 'Practice day')} value={day.id}
                onChange={(event) => setSelectedId(event.target.value)}>
                {view.days.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.date ? item.date + ' · ' : ''}{t('ブロック', 'Block ')}{item.cycle} · Day {item.number}
                  </option>
                ))}
              </select>
              <section className="rounded-xl bg-slate-800 p-4 space-y-2">
                {day.goal && <p className="text-sm text-emerald-300">{day.goal}</p>}
                <h2 className="text-lg font-bold">{day.title || 'Day ' + day.number}</h2>
                {day.comment && <p className="text-sm whitespace-pre-wrap">{day.comment}</p>}
                {day.tasks.map((task, i) => (
                  <div key={i} className="flex items-start gap-3 border-t border-slate-700 pt-3">
                    {task.done
                      ? <FaCheckCircle className="mt-1 shrink-0 text-emerald-300" title={t('完了', 'Completed')} />
                      : <FaLock className="mt-1 shrink-0 text-gray-400" title={t('ロック中', 'Locked')} />}
                    <div className="min-w-0 break-words">
                      <p className="font-semibold">{task.title}</p>
                      {task.note && <p className="mt-1 text-slate-300 whitespace-pre-wrap">{task.note}</p>}
                    </div>
                  </div>
                ))}
              </section>
            </>
          ) : <p>{t('練習記録はまだありません。', 'No practice history yet.')}</p>)}
          {tab === 'slides' && (
            <>
              {!view.courses.length && <p>{t('公開中のコースはありません。', 'No courses available.')}</p>}
              {view.courses.map((course) => (
                <details key={course.id} className="rounded-xl bg-slate-800 px-4">
                  <summary className="cursor-pointer py-4 font-bold">{course.title} ({course.lessons.length})</summary>
                  {course.lessons.map((title, i) => (
                    <p key={i} className="flex items-center gap-3 border-t border-slate-700 py-3 text-slate-300">
                      <FaLock className="shrink-0 text-gray-400" title={t('ロック中', 'Locked')} />
                      {title}
                    </p>
                  ))}
                </details>
              ))}
            </>
          )}
          {tab === 'messages' && (view.archive
            ? <CoachingMessagesPanel isEnglishCopy={english} readOnly />
            : view.examples.map((body, i) => (
              <div key={i} className={i % 2 === 0 ? 'ml-auto w-fit max-w-[85%]' : 'w-fit max-w-[85%]'}>
                <p className="mb-1 text-xs text-violet-200">{i % 2 === 0 ? t('受講者', 'Student') : t('AIコーチ', 'AI Coach')}</p>
                <p className={'rounded-xl px-4 py-3 ' + (i % 2 === 0 ? 'bg-emerald-800' : 'bg-slate-700')}>{body}</p>
              </div>
            )))}
        </div>
      </div>
      <div className="border-t border-slate-700 px-4 py-3 text-center">
        <button type="button" onClick={onInfo}
          className="w-full max-w-md rounded-full bg-emerald-700 hover:bg-emerald-600 py-3 font-bold">
          {view.archive ? t('再開方法を見る', 'How to resume coaching') : t('コーチングの詳細を見る', 'Explore coaching')}
        </button>
      </div>
    </>
  );
};

export default CoachingReadOnlyPanel;
