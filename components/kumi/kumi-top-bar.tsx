"use client";

// Kumi Mail: the dark top bar that replaces Bulwark's left icon rail on a
// desktop. Kumi-owned file: the apps only mount it. See KUMI_CHANGES.md.
// What the rail offered is all here: the apps as tabs, the rest (tasks, plugin
// pages, custom apps, shortcuts, admin) in the ⋮ menu, then notifications,
// settings and the account.

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { useShallow } from "zustand/react/shallow";
import {
  Accessibility, Calendar, Filter, Folder, Keyboard, ListCheck, Mail, MoreVertical, Plus, Puzzle,
  Settings, Shield, Users, iconForName,
} from "@/components/icons";
import { openAccessibilityPanel } from "@/components/accessibility/accessibility-quick-panel";
import { AccountSwitcher } from "@/components/layout/account-switcher";
import { useSidebarAppBadges } from "@/components/layout/sidebar-app-badge";
import { SidebarAppIcon } from "@/components/layout/sidebar-app-icon";
import { NotificationBell } from "@/components/notifications/notification-center";
import { PluginActions } from "@/components/plugins/plugin-actions";
import { SearchBox, type ContactSearchField } from "@/components/search/search-box";
import { ContextMenu, ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { useAllInboxesUnread } from "@/hooks/use-all-inboxes-unread";
import { useConfig } from "@/hooks/use-config";
import { useContextMenu } from "@/hooks/use-context-menu";
import { isPluginPageActive, pluginPageHref, usePluginPages } from "@/hooks/use-plugin-pages";
import { useResolvedSidebarApps } from "@/hooks/use-resolved-sidebar-apps";
import { useStalwartAdmin } from "@/hooks/use-stalwart-admin";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { openKeyboardShortcuts } from "@/lib/app-commands";
import { writePluginPageHints, writeRailHints, type RailHint } from "@/lib/boot-skeleton/hints";
import { getPathPrefix, withBasePath } from "@/lib/browser-navigation";
import { cn } from "@/lib/cn";
import { interceptLeave, leaveWhenAllowed } from "@/lib/leave-guard";
import type { ContactSuggestion } from "@/lib/search-suggestions";
import { useAuthStore } from "@/stores/auth-store";
import { useCalendarStore } from "@/stores/calendar-store";
import { usePolicyStore } from "@/stores/policy-store";
import { useSettingsStore } from "@/stores/settings-store";
import { selectHasUpdate, useUpdateStore } from "@/stores/update-store";
import "./kumi-shell.css";

const TOP_BAR_CONTEXT: Record<string, unknown> = {};

export interface KumiTopBarSearch {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (query: string) => void;
  onClear: () => void;
  onSelectContact: (contact: ContactSuggestion, field: ContactSearchField) => void;
  onToggleFilters: () => void;
  filtersOpen: boolean;
  activeFilterCount: number;
  disabled?: boolean;
  /** Gets the node under the field that the filter panel drops from. */
  onFilterAnchorChange?: (node: HTMLDivElement | null) => void;
}

interface KumiTopBarProps {
  /** Only mail has it; the other apps keep their own search in the page. */
  search?: KumiTopBarSearch;
  onShowShortcuts?: () => void;
  onManageApps?: () => void;
  onInlineApp?: (appId: string, url: string, name: string) => void;
  onCloseInlineApp?: () => void;
  activeAppId?: string | null;
}

export function KumiTopBar({
  search, onShowShortcuts, onManageApps, onInlineApp, onCloseInlineApp, activeAppId,
}: KumiTopBarProps) {
  const t = useTranslations("sidebar");
  const tShell = useTranslations("shell");
  const tSearch = useTranslations("advanced_search");
  const pathname = usePathname();
  const router = useRouter();
  const { appName, appLogoLightUrl, appLogoDarkUrl } = useConfig();
  const client = useAuthStore((s) => s.client);
  const { supportsCalendar } = useCalendarStore(useShallow((s) => ({ supportsCalendar: s.supportsCalendar })));
  const policy = usePolicyStore((s) => s.isFeatureEnabled);
  const calendarShown = supportsCalendar && policy("calendarEnabled");
  const tasksChosen = useSettingsStore((s) => s.enableCalendarTasks && s.showTasksApp);
  const showAccessibilityButton = useSettingsStore((s) => s.showAccessibilityButton);
  const unreadCountStyle = useSettingsStore((s) => s.unreadCountStyle);
  const tasksShown = calendarShown && tasksChosen && policy("calendarTasksEnabled");
  const contactsShown = (client?.supportsContacts() ?? false) && policy("contactsEnabled");
  const filesShown = (client?.supportsFiles() ?? false) && policy("filesEnabled");
  const canAddApps = policy("sidebarAppsEnabled") && !!onManageApps;
  const unread = useAllInboxesUnread();
  const pluginPages = usePluginPages();
  const sidebarApps = useResolvedSidebarApps();
  const appBadge = useSidebarAppBadges();
  const isStalwartAdmin = useStalwartAdmin();
  const hasUpdate = useUpdateStore(selectHasUpdate);
  const updateSeverity = useUpdateStore((s) => s.status?.severity);
  const updateImportant = updateSeverity === "security" || updateSeverity === "deprecated";
  // The rail started the update check, and this bar is there instead of it.
  const startUpdatePolling = useUpdateStore((s) => s.startPolling);
  useEffect(() => { startUpdatePolling(); }, [startUpdatePolling]);
  const menu = useContextMenu<null>();
  const menuOpen = menu.contextMenu.isOpen;

  // What the rail noted for the next load's skeleton.
  const pageCount = pluginPages.length;
  useEffect(() => {
    if (!client) return;
    const hints: RailHint[] = [];
    if (calendarShown) hints.push("calendar");
    if (tasksShown) hints.push("tasks");
    if (contactsShown) hints.push("contacts");
    if (filesShown) hints.push("files");
    if (isStalwartAdmin) hints.push("admin");
    writeRailHints(hints);
    writePluginPageHints(pageCount);
  }, [client, calendarShown, tasksShown, contactsShown, filesShown, isStalwartAdmin, pageCount]);

  const tabs = [
    { id: "mail", icon: Mail, href: "/", shown: true },
    { id: "calendar", icon: Calendar, href: "/calendar", shown: calendarShown },
    { id: "contacts", icon: Users, href: "/contacts", shown: contactsShown },
    { id: "files", icon: Folder, href: "/files", shown: filesShown },
  ].filter((tab) => tab.shown);
  const isActive = (href: string) => !activeAppId
    && (href === "/" ? pathname === "/" || pathname === "" || pathname.startsWith("/mail") : pathname.startsWith(href));

  /** Goes to a page of the app, past the unsaved-changes guard. */
  const follow = (e: React.MouseEvent, href: string) => {
    const leave = () => { if (activeAppId) onCloseInlineApp?.(); };
    if (!interceptLeave(e, () => { leave(); router.push(href as never); })) leave();
  };
  const choose = (run: () => void) => () => { menu.closeContextMenu(); run(); };
  const go = (href: string) => choose(() => {
    leaveWhenAllowed(() => { if (activeAppId) onCloseInlineApp?.(); router.push(href as never); });
  });

  // Always the mark for dark surfaces: the bar is dark in both modes.
  const logoUrl = withBasePath(appLogoDarkUrl || appLogoLightUrl);
  const [brand, ...rest] = appName.split(" ");
  const updateLabel = hasUpdate ? tShell(updateImportant ? "update_important" : "update_available") : null;
  const unreadShown = unread > 0 && unreadCountStyle !== "hidden";

  return (
    <header className="kumi-topbar" data-kumi-topbar="" data-plugin-list-avoid="">
      <Link href="/" onClick={(e) => follow(e, "/")} className="kumi-brand" aria-label={appName}>
        {logoUrl ? <img src={logoUrl} alt="" width={28} height={28} /> : null}
        <span className="kumi-wordmark" aria-hidden="true">{brand}{rest.length > 0 && <span>{rest.join(" ")}</span>}</span>
      </Link>

      <nav className="kumi-tabs" aria-label={t("nav_label")}>
        {tabs.map(({ id, icon: Icon, href }) => {
          const active = isActive(href);
          const label = t(id);
          const counted = id === "mail" && unreadShown;
          return (
            <Link
              key={id}
              href={href}
              onClick={(e) => follow(e, href)}
              className="kumi-tab"
              data-tour={`nav-${id}`}
              aria-current={active ? "page" : undefined}
              aria-label={counted ? tShell("name_unread", { name: label, count: unread }) : label}
              title={label}
            >
              <Icon className="kumi-tab-icon" aria-hidden="true" />
              <span className="kumi-tab-label">{label}</span>
              {counted && !active && <span className="kumi-tab-dot" aria-hidden="true" />}
            </Link>
          );
        })}
      </nav>

      {search ? (
        <div className="kumi-search">
          <SearchBox
            value={search.query}
            onChange={search.onQueryChange}
            onSubmit={search.onSubmit}
            onClear={search.onClear}
            onSelectContact={search.onSelectContact}
            onEscape={() => {
              if (!search.filtersOpen) return false;
              search.onToggleFilters();
              return true;
            }}
            disabled={search.disabled}
            trailing={
              <button
                type="button"
                onClick={search.onToggleFilters}
                disabled={search.disabled}
                className={cn("kumi-filter", (search.filtersOpen || search.activeFilterCount > 0) && "is-on")}
                title={tSearch("toggle_filters")}
                aria-label={tSearch("toggle_filters")}
                aria-pressed={search.filtersOpen}
              >
                <Filter className="w-4 h-4" />
                {!search.filtersOpen && search.activeFilterCount > 0 && <span>{search.activeFilterCount}</span>}
              </button>
            }
          />
          <div ref={search.onFilterAnchorChange} aria-hidden="true" data-mv-filter-anchor="" className="pointer-events-none absolute inset-x-0 top-full h-0" />
        </div>
      ) : <div className="flex-1" />}

      <div className="kumi-tools">
        <PluginActions surface="top-bar-actions" context={TOP_BAR_CONTEXT} compact className="shrink-0 flex-nowrap" />
        <NotificationBell placement="below" className="kumi-tool" />
        <Link
          href="/settings"
          onClick={(e) => follow(e, "/settings")}
          data-tour="nav-settings"
          className="kumi-tool"
          title={t("settings")}
          aria-label={t("settings")}
          aria-current={isActive("/settings") ? "page" : undefined}
        >
          <Settings className="w-5 h-5" />
        </Link>
        <button
          type="button"
          className="kumi-tool"
          data-tour="nav-more"
          onClick={(e) => (menuOpen ? menu.closeContextMenu() : menu.openContextMenuFrom(e.currentTarget, null, "end"))}
          title={t("more_apps")}
          aria-label={updateLabel ? `${t("more_apps")}, ${updateLabel}` : t("more_apps")}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
        >
          <MoreVertical className="w-5 h-5" />
          {isStalwartAdmin && hasUpdate && <span className="kumi-tab-dot" aria-hidden="true" />}
        </button>
        <AccountSwitcher variant="expanded" menuPlacement="below-end" className="kumi-account" />
      </div>

      <ContextMenu
        ref={menu.menuRef}
        isOpen={menuOpen}
        position={menu.contextMenu.position}
        onClose={menu.closeContextMenu}
        label={t("more_apps")}
      >
        {tasksShown && <ContextMenuItem icon={ListCheck} label={t("tasks")} current={isActive("/tasks")} onClick={go("/tasks")} />}
        {pluginPages.map((page) => (
          <ContextMenuItem
            key={`${page.pluginId}/${page.id}`}
            icon={iconForName(page.icon) ?? Puzzle}
            label={page.title}
            current={!activeAppId && isPluginPageActive(pathname, page)}
            onClick={go(pluginPageHref(page))}
          />
        ))}
        {sidebarApps.map((app) => (
          <ContextMenuItem
            key={app.id}
            icon={({ className }: { className?: string }) => <SidebarAppIcon app={app} className={className} />}
            label={appBadge(app).label ?? app.name}
            current={activeAppId === app.id}
            onClick={choose(() => {
              if (activeAppId === app.id) onCloseInlineApp?.();
              else if (app.openMode === "tab") window.open(app.url, "_blank", "noopener,noreferrer");
              else onInlineApp?.(app.id, app.url, app.name);
            })}
          />
        ))}
        {canAddApps && <ContextMenuItem icon={Plus} label={t("add_app")} onClick={choose(() => onManageApps?.())} />}
        <ContextMenuSeparator />
        <ContextMenuItem icon={Keyboard} label={t("keyboard_shortcuts")} onClick={choose(onShowShortcuts ?? openKeyboardShortcuts)} />
        {showAccessibilityButton && <ContextMenuItem icon={Accessibility} label={t("accessibility")} onClick={choose(openAccessibilityPanel)} />}
        {isStalwartAdmin && (
          <ContextMenuItem
            icon={Shield}
            label={updateLabel ? `${t("admin")} (${updateLabel})` : t("admin")}
            // A full page load: /admin is outside the localised routes.
            onClick={choose(() => { window.location.href = `${getPathPrefix()}/admin`; })}
          />
        )}
      </ContextMenu>
    </header>
  );
}
