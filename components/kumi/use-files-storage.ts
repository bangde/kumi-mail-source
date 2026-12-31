"use client";

// Kumi Mail: the storage line at the foot of the Files folders. Mail and files
// share one limit on Stalwart, so it is the figure Mail shows.
// Kumi-owned file, see KUMI_CHANGES.md.

import { useEffect, useState } from "react";
import { KUMI_SHELL } from "@/components/kumi/flag";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import type { StorageQuota } from "@/lib/quota";
import { useEmailStore } from "@/stores/email-store";
import { useFileStore } from "@/stores/file-store";
import { useSettingsStore } from "@/stores/settings-store";

// An upload of several files lists the folder more than once: one question.
const ASK_DELAY_MS = 300;

/**
 * The signed-in login's storage, asked again after every listing (an upload,
 * a deletion, Refresh). Null where the line is not drawn or nothing is known.
 */
export function useFilesStorage(client: IJMAPClient | null, isEmbedded: boolean): StorageQuota | null {
  const standard = useSettingsStore((s) => s.interfaceLayout !== "mountain-view");
  const on = KUMI_SHELL && standard && !isEmbedded;
  const listing = useFileStore((s) => s.resources);
  // While Mail shows another login's folders, its figure is that login's.
  const mailQuota = useEmailStore((s) => (s.viewingAccountId ? null : s.quota));
  const [answer, setAnswer] = useState<{ client: IJMAPClient; quota: StorageQuota } | null>(null);

  useEffect(() => {
    if (!on || !client) return;
    let current = true;
    const timer = setTimeout(() => {
      void (async () => {
        const quota = await client.getQuota();
        if (!current || !quota) return;
        setAnswer({ client, quota });
        // Mail shows the new figure as well when the user goes back.
        if (!useEmailStore.getState().viewingAccountId) useEmailStore.setState({ quota });
      })().catch(() => { /* The line keeps what it showed. */ });
    }, ASK_DELAY_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [on, client, listing]);

  if (!on) return null;
  return answer?.client === client ? answer.quota : mailQuota;
}
