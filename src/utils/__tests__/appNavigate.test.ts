import { describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/iosbridge', () => ({
  isIOSWebView: () => false,
}));
import type { NavigateFunction } from 'react-router-dom';
import {
  appNavigateHash,
  appNavigatePath,
  crossesPestoIsolationBoundary,
} from '@/utils/appNavigation';

describe('crossesPestoIsolationBoundary', () => {
  it('detects dashboard -> play boundary', () => {
    expect(crossesPestoIsolationBoundary('/main/dashboard', '/main/play/fantasy')).toBe(true);
  });

  it('does not cross within app shell', () => {
    expect(crossesPestoIsolationBoundary('/main/dashboard', '/main/courses')).toBe(false);
  });
});

describe('appNavigateHash', () => {
  it('uses SPA navigate for dashboard hash from lessons path', () => {
    const navigate = vi.fn() as NavigateFunction;
    vi.stubGlobal('location', {
      pathname: '/main/lessons/abc',
      assign: vi.fn(),
      replace: vi.fn(),
    });
    appNavigateHash(navigate, '#courses');
    expect(navigate).toHaveBeenCalledWith('/main/courses', { replace: false });
    vi.unstubAllGlobals();
  });

  it('uses document assign when entering play from dashboard', () => {
    const navigate = vi.fn() as NavigateFunction;
    const assign = vi.fn();
    vi.stubGlobal('location', {
      pathname: '/main/dashboard',
      assign,
      replace: vi.fn(),
    });
    appNavigateHash(navigate, '#fantasy?stageId=s1');
    expect(navigate).not.toHaveBeenCalled();
    expect(assign).toHaveBeenCalledWith(expect.stringContaining('/main/play/fantasy'));
    vi.unstubAllGlobals();
  });
});

describe('appNavigatePath', () => {
  it('navigates to dashboard without reload', () => {
    const navigate = vi.fn() as NavigateFunction;
    vi.stubGlobal('location', {
      pathname: '/main/courses',
      assign: vi.fn(),
      replace: vi.fn(),
    });
    appNavigatePath(navigate, '/main/dashboard', { replace: true });
    expect(navigate).toHaveBeenCalledWith('/main/dashboard', { replace: true });
    vi.unstubAllGlobals();
  });
});