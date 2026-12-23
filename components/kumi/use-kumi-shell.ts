"use client";

// Kumi Mail: whether a page draws the Kumi frame (dark top bar, panes as white
// cards) in place of Bulwark's left icon rail. Kumi-owned file, see KUMI_CHANGES.md.

import { KUMI_SHELL } from "@/components/kumi/flag";
import { useIsDesktop } from "@/hooks/use-media-query";
import { useSettingsStore } from "@/stores/settings-store";

/**
 * The default interface layout on a desktop-wide window. Phones keep the bottom
 * tab bar, a Pro pane its shell's chrome, and Mountain View its own top bar.
 */
export function useKumiShell(isEmbedded: boolean): boolean {
  const standard = useSettingsStore((s) => s.interfaceLayout !== "mountain-view");
  const isDesktop = useIsDesktop();
  return KUMI_SHELL && standard && isDesktop && !isEmbedded;
}
