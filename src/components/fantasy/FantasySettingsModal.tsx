/**
 * ファンタジーモード設定モーダル
 * MIDIデバイス選択とゲーム設定を管理
 */

import { useTranslation } from '@/i18n/useTranslation';
import type { AppLocale } from '@/i18n/locales';
import { resolveFallbackAppLocale } from '@/utils/globalAudience';
import React, { useState, useEffect } from 'react';
import { cn } from '@/utils/cn';
import { InputMethodSelector } from '@/components/ui/InputMethodSelector';
import { devLog } from '@/utils/logger';
import { FantasySoundManager } from '@/utils/FantasySoundManager';
import { useGameStore } from '@/stores/gameStore';
import { NotationInstrumentSection } from '@/components/settings/NotationInstrumentSection';
import { EnharmonicDisplaySection } from '@/components/settings/EnharmonicDisplaySection';
import type { DisplayLang } from '@/utils/display-note';
import type { FantasyPlayMode } from './FantasyGameEngine';

/** 鍵盤上の音名表示スタイル */
type KeyboardNoteNameStyle = 'off' | 'abc' | 'solfege';

interface FantasySettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsChange?: (settings: FantasySettings) => void;
  midiDeviceId?: string | null;
  onMidiDeviceChange?: (deviceId: string | null) => void;
  isMidiConnected?: boolean;
  volume?: number;
  soundEffectVolume?: number;
  rootSoundVolume?: number;
  bgmVolume?: number;
  noteNameLang?: DisplayLang;
  simpleNoteName?: boolean;
  keyboardNoteNameStyle?: KeyboardNoteNameStyle;
  isDailyChallenge?: boolean;
  isPracticeMode?: boolean;
  showKeyboardGuide?: boolean;
  /** 英語UI（プロフィール・ロケール等に連動） */
  isEnglishCopy?: boolean;
  locale?: AppLocale;
  lessonRunMode?: {
    playMode: FantasyPlayMode;
    onApplyPlayModeAndRestart: (next: FantasyPlayMode) => void;
  };
}

interface FantasySettings {
  midiDeviceId: string | null;
  volume: number;
  soundEffectVolume: number;
  rootSoundVolume: number;
  bgmVolume: number;
  noteNameLang: DisplayLang;
  simpleNoteName: boolean;
  keyboardNoteNameStyle: KeyboardNoteNameStyle;
  showKeyboardGuide?: boolean;
}

const FantasySettingsModal: React.FC<FantasySettingsModalProps> = ({
  isOpen,
  onClose,
  onSettingsChange,
  midiDeviceId = null,
  onMidiDeviceChange,
  isMidiConnected = false,
  volume = 0.8,
  soundEffectVolume = 0.8,
  rootSoundVolume = 0.7,
  bgmVolume = 0.7,
  noteNameLang = 'en',
  simpleNoteName = false,
  keyboardNoteNameStyle = 'abc',
  isDailyChallenge = false,
  isPracticeMode = false,
  showKeyboardGuide = false,
  isEnglishCopy = false,
  locale,
  lessonRunMode,
}) => {
  const { settings: gameSettings, updateSettings: updateGameSettings } = useGameStore();
  const en = isEnglishCopy;
  const { t } = useTranslation(resolveFallbackAppLocale(en, locale), 'game');
  
  const [settings, setSettings] = useState<FantasySettings>({
    midiDeviceId: midiDeviceId,
    volume: volume,
    soundEffectVolume: soundEffectVolume,
    rootSoundVolume: rootSoundVolume,
    bgmVolume: bgmVolume,
    noteNameLang: noteNameLang,
    simpleNoteName: simpleNoteName,
    keyboardNoteNameStyle: keyboardNoteNameStyle,
    showKeyboardGuide: showKeyboardGuide
  });
  
  // propsのmidiDeviceIdが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, midiDeviceId: midiDeviceId }));
  }, [midiDeviceId]);
  
  // propsのvolumeが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, volume: volume }));
  }, [volume]);

  // propsのsoundEffectVolumeが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, soundEffectVolume: soundEffectVolume }));
  }, [soundEffectVolume]);

  // propsのrootSoundVolumeが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, rootSoundVolume: rootSoundVolume }));
  }, [rootSoundVolume]);

  // propsのbgmVolumeが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, bgmVolume: bgmVolume }));
  }, [bgmVolume]);

  // propsのnoteNameLangが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, noteNameLang: noteNameLang }));
  }, [noteNameLang]);

  // propsのsimpleNoteNameが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, simpleNoteName: simpleNoteName }));
  }, [simpleNoteName]);

  // propsのkeyboardNoteNameStyleが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, keyboardNoteNameStyle: keyboardNoteNameStyle }));
  }, [keyboardNoteNameStyle]);

  // propsのshowKeyboardGuideが変更されたらsettingsも更新
  useEffect(() => {
    setSettings(prev => ({ ...prev, showKeyboardGuide: showKeyboardGuide }));
  }, [showKeyboardGuide]);

  const [lessonPlayDraft, setLessonPlayDraft] = useState<FantasyPlayMode>('challenge');
  useEffect(() => {
    if (isOpen && lessonRunMode) {
      setLessonPlayDraft(lessonRunMode.playMode);
    }
  }, [isOpen, lessonRunMode]);

  // 設定変更ハンドラー
  const handleSettingChange = (key: keyof FantasySettings, value: any) => {
    const newSettings = { ...settings, [key]: value };
    setSettings(newSettings);
    onSettingsChange?.(newSettings);
    
    // BGM音量即時反映
    if (key === 'bgmVolume') {
      import('@/utils/BGMManager').then(({ bgmManager }) =>
        bgmManager.setVolume(value)
      );
    }
  };

  // MIDIデバイス変更ハンドラー
  const handleMidiDeviceChange = (deviceId: string | null) => {
    handleSettingChange('midiDeviceId', deviceId);
    onMidiDeviceChange?.(deviceId);
  };

  // 効果音音量変更ハンドラー
  const handleSoundEffectVolumeChange = (value: number) => {
    handleSettingChange('soundEffectVolume', value);
    FantasySoundManager.setVolume(value);
  };

  // ルート音量変更ハンドラー
  const handleRootSoundVolumeChange = (value: number) => {
    handleSettingChange('rootSoundVolume', value);
    FantasySoundManager.setRootVolume(value);
  };

  if (!isOpen) return null;

  return (
    <div 
      className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50"
      onClick={onClose} // 画面外クリックで閉じる
    >
      <div 
        className="bg-gray-800 rounded-lg p-6 w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()} // モーダル内のクリックは伝播を止める
      >
        <div className="flex justify-between items-center mb-4 sticky top-0 bg-gray-800 pb-2">
          <h2 className="text-xl font-bold text-white">
            {isDailyChallenge ? t('fantasy.dailySettings') : t('fantasy.settingsTitle')}
          </h2>
          <button
            onClick={onClose}
            className="text-gray-400 hover:text-white transition-colors"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4">
          <InputMethodSelector
            midiDeviceId={settings.midiDeviceId}
            onMidiDeviceChange={handleMidiDeviceChange}
            isMidiConnected={isMidiConnected}
          />

          {/* ピアノ音量設定 */}
          <div>
            <label className="block text-sm font-medium text-white mb-2">
              {t('fantasy.pianoVolume')}: {Math.round(settings.volume * 100)}%
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={settings.volume}
              onChange={(e) => handleSettingChange('volume', parseFloat(e.target.value))}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
            />
            <p className="text-xs text-gray-400 mt-1">
              {t('fantasy.pianoLatencyHint')}
            </p>
          </div>

          {/* 正解時ルート音量設定 */}
          <div>
            <label className="block text-sm font-medium text-white mb-2">
              {t('fantasy.rootVolume')}:{' '}
              {Math.round(settings.rootSoundVolume * 100)}%
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={settings.rootSoundVolume}
              onChange={(e) => handleRootSoundVolumeChange(parseFloat(e.target.value))}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
            />
            <p className="text-xs text-gray-400 mt-1">
              {t('fantasy.rootVolumeHint')}
            </p>
          </div>

          {/* 効果音音量設定 */}
          <div>
            <label className="block text-sm font-medium text-white mb-2">
              {t('fantasy.sfxVolume')}: {Math.round(settings.soundEffectVolume * 100)}%
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={settings.soundEffectVolume}
              onChange={(e) => handleSoundEffectVolumeChange(parseFloat(e.target.value))}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
            />
            <p className="text-xs text-gray-400 mt-1">
              {t('fantasy.sfxVolumeHint')}
            </p>
          </div>

          {/* BGM音量 */}
          <div>
            <label className="block text-sm font-medium text-white mb-2">
              {t('fantasy.bgmVolume')}: {Math.round(settings.bgmVolume * 100)}%
            </label>
            <input
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={settings.bgmVolume}
              onChange={(e) =>
                handleSettingChange('bgmVolume', parseFloat(e.target.value))
              }
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
            />
            <p className="text-xs text-gray-400 mt-1">
              {t('fantasy.bgmVolumeHint')}
            </p>
          </div>

          {/* タイミング調整 */}
          <div>
            <label className="block text-sm font-medium text-white mb-2">
              {t('fantasy.timingLabel')}:{' '}
              {gameSettings.timingAdjustment > 0 ? '+' : ''}
              {gameSettings.timingAdjustment}ms
            </label>
            <div className="text-xs text-gray-400 mb-2">
              {t('fantasy.timingHint')}
            </div>
            {gameSettings.inputMethod === 'voice' && (
              <div className="bg-purple-900 bg-opacity-30 border border-purple-600 border-opacity-40 rounded p-2 mb-2">
                <p className="text-xs text-purple-300">
                  {t('fantasy.micLatencyHint')}
                </p>
              </div>
            )}
            <input
              type="range"
              min="-400"
              max="400"
              step="1"
              value={gameSettings.timingAdjustment}
              onChange={(e) => updateGameSettings({ timingAdjustment: parseInt(e.target.value) })}
              className="w-full h-2 bg-gray-700 rounded-lg appearance-none cursor-pointer"
            />
            <div className="flex justify-between text-xs text-gray-500 mt-1">
              <span>{t('fantasy.earlier')}</span>
              <span>0ms</span>
              <span>{t('fantasy.later')}</span>
            </div>
          </div>

          {/* 鍵盤上にガイドを表示（練習モード時のみ表示・変更可能） */}
          {isPracticeMode && (
            <div>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={settings.showKeyboardGuide}
                  onChange={(e) => handleSettingChange('showKeyboardGuide', e.target.checked)}
                  className="rounded border-gray-600 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-white">
                  {t('fantasy.showGuide')}
                </span>
              </label>
              <p className="text-xs text-gray-400 mt-1">
                {t('fantasy.showGuideHint')}
              </p>
            </div>
          )}

          {/* 鍵盤上の音名表示設定 */}
          <div>
            <label className="block text-sm font-medium text-white mb-2">
              {t('fantasy.noteNamesKeyboard')}
            </label>
            <div className="flex space-x-4">
              <label className="flex items-center">
                <input
                  type="radio"
                  name="keyboardNoteNameStyle"
                  value="abc"
                  checked={settings.keyboardNoteNameStyle === 'abc'}
                  onChange={(e) => handleSettingChange('keyboardNoteNameStyle', e.target.value)}
                  className="mr-2 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm text-white">
                  {t('fantasy.letters')}
                </span>
              </label>
              <label className="flex items-center">
                <input
                  type="radio"
                  name="keyboardNoteNameStyle"
                  value="solfege"
                  checked={settings.keyboardNoteNameStyle === 'solfege'}
                  onChange={(e) => handleSettingChange('keyboardNoteNameStyle', e.target.value)}
                  className="mr-2 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm text-white">{t('fantasy.solfege')}</span>
              </label>
              <label className="flex items-center">
                <input
                  type="radio"
                  name="keyboardNoteNameStyle"
                  value="off"
                  checked={settings.keyboardNoteNameStyle === 'off'}
                  onChange={(e) => handleSettingChange('keyboardNoteNameStyle', e.target.value)}
                  className="mr-2 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm text-white">{t('fantasy.offLabel')}</span>
              </label>
            </div>
            <p className="text-xs text-gray-400 mt-1">
              {t('fantasy.noteNamesKeyboardHint')}
            </p>
          </div>

          <NotationInstrumentSection isEnglishCopy={en} />

          <EnharmonicDisplaySection isEnglishCopy={en} />

          {/* 音名表示設定（デイリーチャレンジ以外で表示） */}
          {!isDailyChallenge && (
            <div>
              <label className="block text-sm font-medium text-white mb-2">
                {t('fantasy.hintLanguage')}
              </label>
              <div className="flex space-x-4">
                <label className="flex items-center">
                  <input
                    type="radio"
                    name="noteNameLang"
                    value="en"
                    checked={settings.noteNameLang === 'en'}
                    onChange={(e) => handleSettingChange('noteNameLang', e.target.value)}
                    className="mr-2 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-sm text-white">
                    {t('fantasy.letters')}
                  </span>
                </label>
                <label className="flex items-center">
                  <input
                    type="radio"
                    name="noteNameLang"
                    value="solfege"
                    checked={settings.noteNameLang === 'solfege'}
                    onChange={(e) => handleSettingChange('noteNameLang', e.target.value)}
                    className="mr-2 text-blue-600 focus:ring-blue-500"
                  />
                  <span className="text-sm text-white">{t('fantasy.solfege')}</span>
                </label>
              </div>
              <p className="text-xs text-gray-400 mt-1">
                {t('fantasy.hintLanguageHint')}
              </p>
            </div>
          )}

          {/* 簡易表記設定（デイリーチャレンジ以外で表示） */}
          {!isDailyChallenge && (
            <div>
              <label className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  checked={settings.simpleNoteName}
                  onChange={(e) => handleSettingChange('simpleNoteName', e.target.checked)}
                  className="rounded border-gray-600 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-white">
                  {t('fantasy.simplifiedHints')}
                </span>
              </label>
              <p className="text-xs text-gray-400 mt-1">
                {t('fantasy.simplifiedHintsHint')}
              </p>
            </div>
          )}
        </div>

        {lessonRunMode && !isDailyChallenge ? (
          <div className="mb-5 rounded-xl border border-purple-600/40 bg-purple-950/30 p-4">
            <h3 className="mb-2 text-sm font-semibold text-purple-100">
              {t('earTraining.modeToggle')}
            </h3>
            <div className="mb-3 flex flex-col gap-2">
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
                <input
                  type="radio"
                  name="fantasy-settings-lesson-run-mode"
                  checked={lessonPlayDraft === 'challenge'}
                  onChange={() => setLessonPlayDraft('challenge')}
                  className="radio radio-xs radio-secondary"
                />
                {t('fantasy.challengeMode')}
              </label>
              <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-200">
                <input
                  type="radio"
                  name="fantasy-settings-lesson-run-mode"
                  checked={lessonPlayDraft === 'practice'}
                  onChange={() => setLessonPlayDraft('practice')}
                  className="radio radio-xs radio-secondary"
                />
                {t('controls.practice')}
              </label>
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm w-full font-sans"
              onClick={() => {
                lessonRunMode.onApplyPlayModeAndRestart(lessonPlayDraft);
                onClose();
              }}
            >
              {t('fantasy.applyAndRestart')}
            </button>
          </div>
        ) : null}

        <div className="flex justify-end space-x-3 mt-6">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-600 hover:bg-gray-500 text-white rounded transition-colors"
          >
            {t('controls.close')}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FantasySettingsModal; 