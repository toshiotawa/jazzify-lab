import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { appNavigateHash, appNavigatePath } from '@/utils/appNavigation';

/** legacy hash / path 遷移（COEP 境界は document 遷移） */
export const useAppHashNavigate = (): ((hash: string, options?: { replace?: boolean }) => void) => {
  const navigate = useNavigate();
  return useCallback(
    (hash: string, options?: { replace?: boolean }) => {
      appNavigateHash(navigate, hash, options);
    },
    [navigate],
  );
};

export const useAppPathNavigate = (): ((path: string, options?: { replace?: boolean }) => void) => {
  const navigate = useNavigate();
  return useCallback(
    (path: string, options?: { replace?: boolean }) => {
      appNavigatePath(navigate, path, options);
    },
    [navigate],
  );
};