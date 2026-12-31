import { act, render, renderHook, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import { useEmailStore } from '@/stores/email-store';
import { useFileStore } from '@/stores/file-store';
import { useSettingsStore } from '@/stores/settings-store';
import { FilesSidebar, type FilesSidebarProps } from '@/components/files/files-sidebar';
import { useFilesStorage } from '../use-files-storage';

// The test setup runs Bulwark's frame; the line belongs to Kumi's.
vi.mock('@/components/kumi/flag', () => ({ KUMI_SHELL: true }));

const GB = 1024 ** 3;
const MAIL = { used: 1024, total: 5 * GB };
const AFTER = { used: 3 * 1024 ** 2, total: 5 * GB };
const clientOf = (getQuota: () => Promise<unknown>) => ({ getQuota: vi.fn(getQuota) }) as unknown as IJMAPClient;
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(400); });

beforeEach(() => {
  vi.useFakeTimers();
  useEmailStore.setState({ quota: MAIL, viewingAccountId: null });
  useSettingsStore.setState({ interfaceLayout: 'default' });
});
afterEach(() => vi.useRealTimers());

describe('storage used in Files', () => {
  it("starts with Mail's figure, asks the server, and tells Mail the answer", async () => {
    const { result } = renderHook(() => useFilesStorage(clientOnce, false));
    expect(result.current).toEqual(MAIL);
    await settle();
    expect(result.current).toEqual(AFTER);
    expect(useEmailStore.getState().quota).toEqual(AFTER);
  });

  it('asks again after a listing', async () => {
    const client = clientOf(async () => AFTER);
    renderHook(() => useFilesStorage(client, false));
    await settle();
    act(() => useFileStore.setState({ resources: [] }));
    await settle();
    expect(client.getQuota).toHaveBeenCalledTimes(2);
  });

  it('keeps the figure when the question fails', async () => {
    const client = clientOf(async () => { throw new Error('offline'); });
    const { result } = renderHook(() => useFilesStorage(client, false));
    await settle();
    expect(result.current).toEqual(MAIL);
  });

  it("does not mix in the figure of another login Mail is showing", async () => {
    useEmailStore.setState({ viewingAccountId: 'other' });
    const client = clientOf(async () => AFTER);
    const { result } = renderHook(() => useFilesStorage(client, false));
    expect(result.current).toBeNull();
    await settle();
    expect(result.current).toEqual(AFTER);
    expect(useEmailStore.getState().quota).toEqual(MAIL);
  });

  it('asks nothing in the Tabs layout and in Mountain View', async () => {
    const client = clientOf(async () => AFTER);
    expect(renderHook(() => useFilesStorage(client, true)).result.current).toBeNull();
    act(() => useSettingsStore.setState({ interfaceLayout: 'mountain-view' }));
    expect(renderHook(() => useFilesStorage(client, false)).result.current).toBeNull();
    await settle();
    expect(client.getQuota).not.toHaveBeenCalled();
  });

  it('is drawn at the foot of the folders, and left out without a limit', () => {
    const props = { currentParentId: null, currentPath: '/', allFolders: [], sharedRoots: [], favorites: [], recentFiles: [] } as unknown as FilesSidebarProps;
    const { rerender } = render(<FilesSidebar {...props} storage={AFTER} />);
    expect(screen.getByRole('meter')).toHaveAttribute('aria-valuetext', '3 MB of 5 GB used');
    rerender(<FilesSidebar {...props} storage={{ used: 1, total: 0 }} />);
    expect(screen.queryByRole('meter')).toBeNull();
    rerender(<FilesSidebar {...props} storage={null} />);
    expect(screen.queryByRole('meter')).toBeNull();
  });
});

const clientOnce = clientOf(async () => AFTER);
