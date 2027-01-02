import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, useNavigate } from 'react-router-dom';
import App from './App';
import { useGameStore } from '@/stores/gameStore';

vi.mock('@/app-extra.css', () => ({}));
vi.mock('@/hooks/useGaPageViews', () => ({ useGaPageViews: () => {} }));
vi.mock('@/hooks/useAppStylesheets', () => ({ useAppStylesheets: () => {} }));
vi.mock('@/routes/appAuthBootstrap', () => ({ bootstrapAppAuth: async () => {}, prefetchProtectedAppRoute: () => {} }));
vi.mock('@/components/ui/ToastContainer', () => ({ default: () => null }));
vi.mock('@/components/ui/LoadingScreen', () => ({ default: () => <span>loading</span> }));
vi.mock('@/components/ui/EnvironmentBadge', () => ({ EnvironmentBadge: () => null }));
vi.mock('@/routes/appRouteLoader', async () => {
  const { useNavigate } = await import('react-router-dom');
  const Component = () => {
    const navigate = useNavigate();
    return <button onClick={() => navigate('/main/play/fantasy?lessonId=123#run')}>play</button>;
  };
  return { getPreloadedRouteModule: () => ({ default: Component }), loadRouteModule: async () => ({ default: Component }) };
});

afterEach(async () => {
  // App starts dynamic CSS/auth imports; finish them before the worker closes.
  await act(async () => {
    await vi.dynamicImportSettled();
  });
  vi.unstubAllGlobals();
});
it.each(['/main/dashboard', '/login', '/main/play/training'])('reloads only across the game document boundary from %s', (pathname) => {
  const replace = vi.fn();
  vi.stubGlobal('window', Object.assign(Object.create(window), {
    location: { pathname, replace },
  }));
  render(<MemoryRouter initialEntries={[pathname]}><App /></MemoryRouter>);
  fireEvent.click(screen.getByText('play'));
  if (pathname.startsWith('/main/play/')) {
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByText('play')).toBeInTheDocument();
  } else {
    expect(replace).toHaveBeenCalledOnce();
    expect(replace).toHaveBeenCalledWith('/main/play/fantasy?lessonId=123#run');
    expect(screen.getByText('loading')).toBeInTheDocument();
  }
});

it('defaults speaker echo cancellation on for a mic and speaker route', async () => {
  const mediaDevices = new EventTarget() as EventTarget & {
    enumerateDevices: () => Promise<Array<{ kind: string; deviceId: string; label: string }>>;
  };
  mediaDevices.enumerateDevices = async () => [
    { kind: 'audioinput', deviceId: 'built-in', label: 'iPhone Microphone' },
    { kind: 'audiooutput', deviceId: 'default', label: 'Speaker' },
  ];
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices }));
  useGameStore.getState().resetSettings();
  useGameStore.getState().updateSettings({ inputMethod: 'voice' });
  const view = render(<MemoryRouter initialEntries={['/main/dashboard']}><App /></MemoryRouter>);
  await act(async () => { await Promise.resolve(); });
  expect(useGameStore.getState().voiceEchoCancellation).toBe(true);
  useGameStore.getState().setVoiceEchoCancellation(false);
  await act(async () => {
    mediaDevices.dispatchEvent(new Event('devicechange'));
    await Promise.resolve();
  });
  expect(useGameStore.getState().voiceEchoCancellation).toBe(false);
  view.unmount();
  useGameStore.getState().resetSettings();
});

it('turns speaker echo cancellation off when the output becomes headphones', async () => {
  const mediaDevices = new EventTarget() as EventTarget & {
    enumerateDevices: () => Promise<Array<{ kind: string; deviceId: string; label: string }>>;
  };
  let outputLabel = 'Speaker';
  mediaDevices.enumerateDevices = async () => [
    { kind: 'audioinput', deviceId: 'built-in', label: 'iPhone Microphone' },
    { kind: 'audiooutput', deviceId: 'default', label: outputLabel },
  ];
  vi.stubGlobal('navigator', Object.assign(Object.create(navigator), { mediaDevices }));
  useGameStore.getState().resetSettings();
  useGameStore.getState().updateSettings({ inputMethod: 'voice' });
  const view = render(<MemoryRouter initialEntries={['/main/dashboard']}><App /></MemoryRouter>);
  await act(async () => { await Promise.resolve(); });
  expect(useGameStore.getState().voiceEchoCancellation).toBe(true);
  outputLabel = 'Headphones';
  await act(async () => {
    mediaDevices.dispatchEvent(new Event('devicechange'));
    await Promise.resolve();
  });
  expect(useGameStore.getState().voiceEchoCancellation).toBe(false);
  view.unmount();
  useGameStore.getState().resetSettings();
});

it('reloads on leaving games so public pages receive their own document policy', () => {
  const replace = vi.fn();
  vi.stubGlobal('window', Object.assign(Object.create(window), {
    location: { pathname: '/main/play', replace },
  }));
  const Leave = () => {
    const navigate = useNavigate();
    return <button onClick={() => navigate('/main/lessons/abc')}>leave</button>;
  };
  render(<MemoryRouter initialEntries={['/main/play']}><Leave /><App /></MemoryRouter>);
  fireEvent.click(screen.getByText('leave'));
  expect(replace).toHaveBeenCalledWith('/main/lessons/abc');
});
