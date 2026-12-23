"use client";

// Kumi Mail: the folder's name and unread count over the message list, where
// Bulwark has the search field (the top bar holds it here). See KUMI_CHANGES.md.

import { useKumiShellT } from "./strings";

/** Hidden from screen readers: the pane has its own heading and the folder list says the count. */
export function KumiListTitle({ title, unread }: { title: string; unread: number }) {
  const t = useKumiShellT();
  return (
    <div className="kumi-list-title" aria-hidden="true">
      <span className="kumi-list-name" title={title}>{title}</span>
      {unread > 0 && <span className="kumi-list-count">{t("unread", { count: unread })}</span>}
    </div>
  );
}
