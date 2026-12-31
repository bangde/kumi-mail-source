"use client";

// Kumi Mail: the folder column's head (Compose and the fold button) and foot
// (storage used). See KUMI_CHANGES.md.

import { useTranslations } from "next-intl";
import { PanelLeftClose, PanelLeftOpen, PenSquare } from "@/components/icons";
import { IconButton } from "@/components/ui/icon-button";
import { formatFileSize } from "@/lib/file-size";
import { quotaLevel, type StorageQuota } from "@/lib/quota";
import { useEmailStore } from "@/stores/email-store";
import { useKumiShellT } from "./strings";

export function KumiSidebarHead({ collapsed, drawer, onCompose, onToggle }: {
  collapsed: boolean;
  /** The folded column's drawer: the button closes it. */
  drawer: boolean;
  onCompose?: () => void;
  onToggle: () => void;
}) {
  const t = useTranslations("sidebar");
  return (
    <div className="kumi-side-head" data-collapsed={collapsed ? "" : undefined} data-sidebar-head="">
      {onCompose && (
        <button type="button" onClick={onCompose} className="kumi-compose" data-tour="compose-button" aria-label={t("compose")} title={t("compose_hint")}>
          <PenSquare className="w-[18px] h-[18px] shrink-0" />
          {!collapsed && <span>{t("compose")}</span>}
        </button>
      )}
      <IconButton label={collapsed && !drawer ? t("expand_tooltip") : t("collapse_tooltip")} data-testid="sidebar-collapse" onClick={onToggle}>
        {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
      </IconButton>
    </div>
  );
}

/** Storage used: in Mail the store's figure, in Files the one given. */
export function KumiStorage({ quota: given }: { quota?: StorageQuota | null }) {
  const t = useTranslations("sidebar");
  const k = useKumiShellT();
  const mailQuota = useEmailStore((s) => s.quota);
  const quota = given ?? mailQuota;
  if (!quota || quota.total <= 0) return null;
  const percent = Math.min(100, (quota.used / quota.total) * 100);
  const text = k("storage", { used: formatFileSize(quota.used), total: formatFileSize(quota.total) });
  return (
    <div className="kumi-storage" data-level={quotaLevel(quota)} data-tour="storage-quota">
      <span>{text}</span>
      <div role="meter" aria-label={t("storage")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-valuetext={text}>
        <div style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
