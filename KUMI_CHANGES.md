# Kumi Mail changes on top of Bulwark

Base: Bulwark Webmail **1.26.1** (`upstream` = github.com/bulwarkmail/webmail). Branch `kumi`.
Rule: prefer configuration, theme and plugin over core edits. Every core file touched is listed below, so upstream upgrades can be merged with a short checklist.

Bulwark is AGPL-3.0. When this runs for other people, set `SOURCE_CODE_URL` to this repository at the deployed commit (Settings > About links to it).

## Phase 1: the Kumi look

### Configuration only (no core code)
| What | Where |
|---|---|
| App name "Kumi Mail", description, PWA colours | `dev/kumi.env` (`APP_NAME`, `APP_SHORT_NAME`, `PWA_*`) |
| Favicon, PWA icon, sidebar logo, login logo (light + dark mark) | `public/branding/kumi/*.svg` + `FAVICON_URL`, `PWA_ICON_URL`, `APP_LOGO_*`, `LOGIN_LOGO_*` |
| Fonts: Space Grotesk, Inter, JetBrains Mono, Noto Sans Thai (self-hosted, SIL OFL) | `public/branding/kumi/fonts/` + `THEME_FONTS` |
| Help / Privacy / Terms / kumicrew.com links (placeholders) | `HELP_URL`, `LOGIN_PRIVACY_POLICY_URL`, `LOGIN_IMPRINT_URL`, `LOGIN_WEBSITE_URL` |
| Colours light + dark (coral #EF5D4F, coral text #C2410C / #FCA89F, tint #FFF1EE, ink #14141A, secondary #5C5C66, page #F4F4F7; dark #0F172A / #1E293B / #334155) | Admin theme `kumi/theme/manifest.json` (Theme API v2 tokens, radii, typography) |
| Headings in Space Grotesk, coral selection, rounder primary buttons | `kumi/theme/skin.css` (theme skin) |
| Theme installed and set as everyone's default | `dev/install-theme.mjs` (admin API: upload theme, `themePolicy.defaultThemeId = kumi-crew`) |

The theme and the default are stored in Bulwark's admin data (`data/admin/`, not in git). Run `node dev/install-theme.mjs` once per new install, or upload `kumi/theme` as a zip in Admin > Themes.

### Kumi-owned files (new, no upstream conflict)
- `components/kumi/kumi-login.tsx`, `components/kumi/kumi-login.css`: two-step sign-in pieces (heading, address chip, actions, footer, Kumi strings in English and Thai).
- `kumi/messages/en.json`, `kumi/messages/th.json`: Kumi wording laid over Bulwark's catalogue ("Drive" for Files).
- `dev/`: start/stop scripts, same-origin proxy, theme installer, screenshot script.

### Core files touched (re-check these on every upstream merge)
1. `app/(main)/[locale]/login/page.tsx`: the main sign-in card uses the Kumi layout (left: mark, heading, subtitle or address chip; right: form) and the Kumi footer; the centred logo header is gone. Other states (config error, demo, web-app code) are unchanged.
2. `app/(main)/[locale]/login/_page/login-password-form.tsx`: optional `kumiStep` / `onKumiNext` props. Step "email" shows only the address (Next button, form not validated yet); step "password" hides the address and shows password, 2FA code, remember me and Sign in. Without the props it is upstream's one-step form.
3. `app/(main)/[locale]/login/_page/login-chrome.tsx`: `LoginCornerControls` takes `hideLanguage` (the language picker moves to the footer).
4. `lib/tab-title.ts`: `formatTabTitle` gives "Inbox (4) · Kumi Mail" (no account address, " · " separator). Upstream: "Inbox (4) - you@example.com - App".
5. `i18n/catalog.ts`: `withKumi()` (now in `i18n/kumi-wording.ts`) lays `kumi/messages/<locale>.json` over the catalogue; locales without a Kumi file get the English Kumi words.
6. `.gitignore`: local dev secrets and logs.

Upstream unit tests that check the old title format or the one-step login markup may fail; they were not changed.

## Phase 2, step A: the mockup's layout

Desktop only, in Bulwark's default interface layout. Phones keep the bottom tab bar; Mountain View and Pro keep their own frames. Build with `NEXT_PUBLIC_KUMI_SHELL=off` to get Bulwark's left rail back (upstream's unit tests run that way, see `vitest.config.ts`).

**Kumi-owned files** in `components/kumi/`: `kumi-top-bar.tsx` (brand, app tabs, search, notifications, settings, the menu with everything else the rail had, account), `kumi-sidebar.tsx` (Compose, fold button, storage), `kumi-list-title.tsx`, `kumi-skeleton.tsx` (loading state), `use-kumi-shell.ts` + `flag.ts` (when it is on), `strings.ts` (English, Thai), `kumi-shell.css` (all styling, keyed on `data-kumi-*` attributes), `__tests__/`.

**Core files touched** (besides the list above):
1. `components/mail/mail-app.tsx`, `mail-top-bars.tsx`, `mail-folder-column.tsx`, `mail-search-bar.tsx`: `kumiShell` flag: no rail, the top bar holds the search, the list is headed by the folder's name, list and reader are marked as cards.
2. `components/{calendar/calendar-app,contacts/contacts-app,files/files-app,settings/settings-app,plugins/plugin-page-app}.tsx`: the top bar in place of the rail, the page as one card. `components/files/file-browser.tsx`: its drawer stays inside the card.
3. `components/layout/sidebar.tsx`: `kumiShell` prop (Kumi head and storage).
4. `components/layout/account-switcher.tsx`: `menuPlacement` prop.
5. `components/boot-skeleton/shell.tsx`: the loading frame.

Screenshots: `dev/start-mock.sh`, then `node dev/shots-layout.mjs` (writes `screenshots/kumi/`).

### What doesn't match the mockups yet
- The signed-in user's avatar is coral in the top bar; in the account menu and the reply box it keeps Bulwark's per-name colour.
- Compose is on the mail page only; the old rail had it on every page.
- Mock mail content is Bulwark's demo data (German welcome mail etc.), only for screenshots.
- Kumi login strings exist in English and Thai only; other languages show the English Kumi lines (the rest of Bulwark's UI is translated).
- "Forgot your email?" link from the mockup is left out (no target yet). Bulwark's own "Forgot your password?" link shows under the password on step 2 when `LOGIN_FORGOT_PASSWORD_URL` is set (not set yet).
- "Keep me signed in on this device" is Bulwark's "Remember me" box (same function, Bulwark's wording).
- Default signature, branded system email and the authenticator-app flow were not in this phase.

## Kumi Assistant (plugin, panel beside the open message)

- People see her as **Janet** since plugin 1.2.0, with the same face as in KCC (`src/janet.tsx`; `src/janet-looks.ts` is a copy of KCC's, change it there first). Her look follows the person's time zone. The id stays `kumi-assistant`.
- `kumi/plugins/kumi-assistant/`: the plugin (slot `email-detail-sidebar`, sandboxed, the eight languages of `kumi/messages`). `node dev/build-plugin.mjs` packs the ZIP for Admin > Plugins. Plugins must be switched on in the admin policy (`pluginsEnabled`).
- AI card: summarise, draft a reply (opens the composer, never sends), spot a meeting (creates the event only after "Add to calendar", no invitations). Nothing goes to the AI before a button is pressed.
- Twenty card: who the sender is, open opportunities, latest notes; adds a person (and company) only on "Save to Twenty".
- `app/api/kumi-assistant/route.ts` is the only door: same origin, signed-in users of the configured mail server, daily limit per user (24 hours from the first use, in memory). Keys stay on the server and no email text is logged.
- `lib/kumi/assistant/`: `provider.ts` (the `AiProvider` interface), one file per request format (`claude-provider.ts`, `openai-provider.ts` for OpenAI, Grok, DeepSeek and local models, `gemini-provider.ts`), `router.ts` (who may use what, and the backup), `settings.ts`, `usage.ts`, `catalog.ts` (models, prices and country lists, read 23 Dec 2026), `twenty.ts`, `config.ts`.
- The panel names the provider that answered, since that is who got the email.
- Claude streams to our server; the plugin bridge hands the panel the finished text in one piece.
- Env: `ANTHROPIC_API_KEY` (or an `ant auth login` profile), `TWENTY_API_URL`, `TWENTY_API_KEY`, `TWENTY_APP_URL`, `TWENTY_CLOSED_STAGES`, `KUMI_ASSISTANT_AI=off`, `KUMI_ASSISTANT_TWENTY=off`, `KUMI_ASSISTANT_TWENTY_USERS`, `KUMI_ASSISTANT_DAILY_LIMIT` (200). A card without its keys says "not set up". The Twenty card is closed unless `KUMI_ASSISTANT_TWENTY_USERS` lists the mailbox (`*@domain` works); AI requests count against the daily limit when they start, and a cancelled one stops the Claude request. Kumi also adds Thai words to the attachment reminder and puts the signature above the quote by default (a user can still pick below). The AI draft offers Everyone / Sender only when others were on the message.
- Not yet tried against the real Claude API, a real Twenty or the real Stalwart.

### Who sees Janet, and turning her on (plugin 1.3.0)

The admin allows a mailbox on the AI providers page; the person in it then turns Janet on. Nothing goes to an AI before both.

- **No access, or turned off by the person:** no panel, no panel button and, without access, no Janet on Add-ons. With Twenty open for the mailbox, the panel has Twenty's card alone.
- **Allowed, not turned on:** a welcome that names the company the email goes to, with "Turn on Janet".
- **An admin, where Janet is off:** "Janet is off for this mailbox" with "Open AI settings". An admin is someone signed in to the admin page in this browser, or a mail account that is an admin.
- **Settings > Privacy & security > Janet:** the person's own switch, only where the admin allows her.
- The choice is kept per mailbox on the server (`kumi-ai-consent.json` in the admin state folder: address, on or off, companies, time) and `app/api/kumi-assistant` enforces it. When another company may get the email (a new main provider or backup), the person is asked again.
- Files: `lib/kumi/assistant/consent.ts`, `hooks/use-janet-status.ts`, `components/kumi/janet-settings.tsx`. Core files touched: `hooks/use-plugin-slot-offers.ts` (leaves her panel out), `components/settings/{privacy-settings,plugins-settings,settings-app}.tsx`.
- **Release the image and the plugin together**, the image first: the old plugin shows an empty panel where the new one has the welcome. Everyone who used Janet before turns her on once.

## AI providers page (Admin > AI providers, full admins only)

- `components/kumi/ai/`, `app/api/admin/kumi-ai/route.ts`. Keys, models, order (main, then backups), daily limit per provider, side-by-side compare, rules per company, location check, and "Check a mailbox".
- Until something is saved it works as before: Claude alone, with the key from the environment. A key saved on the page is used instead of that one. `KUMI_ASSISTANT_AI=off` is stronger than the page.
- Keys are encrypted with `SESSION_SECRET` in `kumi-ai.json` in the admin config folder, and are never sent back to the browser. If the secret changes, enter them again. Usage by day is in `kumi-ai-usage.json` in the admin state folder: numbers only.
- A backup means that an email can go to a second provider: when the first is down, refuses the key or is at its limit. A declined email is not passed on.
- The country rules only take providers away. A company's countries and, with the location check on, the user's country (Cloudflare's `cf-ipcountry`) must all be on the provider's list. The location can be trusted only when the app is reachable through Cloudflare alone.
- Local model: any server that speaks OpenAI's Chat Completions (Ollama, LM Studio, vLLM).
- Only Claude has been tried with a real key (before this page). The others were tested against stand-ins. The request format for Gemini on Google Cloud comes from a third-party source.

## Scam warning (1.2.4)

A yellow notice above a risky email, with the reasons, "Move to Spam" and "It's real" (remembered on the device). Fixed rules in the browser: no AI, nothing leaves Kumi Mail. Switch: Settings > Privacy & security > Scam protection. It can't catch everything.

- Kumi-owned: `lib/kumi/scam/` (rules, known companies, tests), `components/kumi/scam-warning.tsx`, `i18n/kumi-wording.ts` (`withKumi()`, moved out of `i18n/catalog.ts`), words in `kumi/messages` under `kumi_scam`.
- Core files touched: `components/email/email-viewer.tsx`, `components/email/thread-conversation-view.tsx`, `components/settings/privacy-settings.tsx`, `stores/settings-state.ts`, `stores/settings-blob.ts`, `lib/settings-schema.ts` (`scamWarnings` is in `DENIED_SETTINGS`: no add-on may turn it off), `lib/settings-metadata-sync.ts`, `i18n/first-screen.ts`.
- `components/providers/intl-provider.tsx`: the browser's own catalogs now get Kumi's wording too. Before, a Kumi-only text drew its raw key, and "Drive" and five other wordings went back to Bulwark's after a language switch. `components/providers/__tests__/kumi-wording.test.ts` keeps both sides equal.
- To try it: `KUMI_SCAM_SAMPLES=1 dev/start-mock.sh` puts six made-up emails in the practice inbox. In a test browser block the hot-reload messages `reloadPage` and `serverComponentChanges`, or the page may keep reloading.

## Languages (1.2.4)

Kumi's own words are translated into th, zh, zh-TW, ja, ko and vi. Hindi came after it, see below. Bulwark's 27 other languages show those few sentences, the sign-in page's subtitle and Janet's panel in English.

- `kumi/messages/<locale>.json`: Kumi's words, and settings sentences that Bulwark left in English in zh, zh-TW, ja, ko and vi. On the next merge, drop the ones Bulwark has translated since.
- Core files touched: `components/settings/appearance-settings.tsx` (sample emails, `kumi_sample`), `components/settings/folder-settings.tsx` (drag hint for screen readers, `kumi_drag`), `components/settings/address-book-management-settings.tsx` (the "Trusted Senders" book is shown in the person's language; its name on the server stays English), `components/ui/language-switcher.tsx`, `components/layout/help-links.tsx`.
- `components/kumi/strings.ts`, `components/kumi/kumi-login.tsx`, `components/kumi/janet-settings.tsx`, `kumi/plugins/kumi-assistant/manifest.json`: the same languages. The plugin has to be installed again for its part.
- `components/providers/__tests__/kumi-wording.test.ts` fails when a Kumi word is missing or a sentence is English in one of the six.
- Help page: `../kumi-mail-pages/languages/` (`words.txt`, `python3 build.py`, result in `out/`, and an `nginx.conf` that picks the language from `?lang=` or the browser; run `nginx -t` first). Build again whenever `help.html` changes.
- Still English: privacy, terms and program policies (they wait for the lawyer), and the admin pages Kumi added.
- The scam warning is shown in all eight, but its word rules read English, Thai and Chinese only. Links, senders and files are checked in every language.

### Hindi

Bulwark has no Hindi, so the whole catalogue is ours. It is our own translation, **not yet checked by a native speaker**.

- `locales/hi/common.json` (about 6,900 texts) and `kumi/messages/hi.json`. Polite form (आप), everyday words, buttons as requests ("मिटाएँ", "भेजें"). Janet is female.
- Left out on purpose, so they show in English: the admin pages, first-time setup, the mail proxy, the desktop app, folder sync, and the company-rule pages (`HINDI_LEFT_OUT` in `lib/__tests__/translations.test.ts`). English fills every missing text.
- Core files touched: `i18n/routing.ts`, `i18n/request.ts`, `components/providers/intl-provider.tsx`, `components/ui/language-switcher.tsx`, `components/ui/flag-icons.tsx`, `lib/plugin-sandbox/ui-kit/kit-strings.ts` and `kit-strings-extra.ts`.
- `stores/settings-state.ts` and `stores/settings-migrations.ts`: the "you forgot the attachment" reminder knows three Hindi words; people who never changed the list get them once.
- `components/kumi/kumi-shell.css`, `components/kumi/kumi-login.css`: no letter-spacing in Hindi (it cuts the line that joins the letters) and higher title lines.
- On a merge, `locales/hi` gets nothing from Bulwark: translate new texts here. `lib/__tests__/translations.test.ts` names the missing ones.

## Merge of Bulwark 1.26.1 (from 1.23.0)

What needed more than keeping both sides, to look at again on the next merge:
- `lib/plugin-sandbox/host-api-network.ts`: since 1.26.0 a plugin may post to none of the webmail's own routes but the translation one. `kumi-assistant` is on the list of open routes, or the Janet panel gets no answer. The route checks origin, user, company rules and daily limit itself.
- `components/kumi/kumi-top-bar.tsx`: `lib/leave-guard.ts` is gone (forms ask by themselves), so the links simply go. Icons by name come from `components/icons/use-named-icon`.
- `components/auth/login-frame.tsx`: Bulwark dropped `className`; Kumi's sign-in card needs it back.
- `lib/admin/outgoing-hosts-registry.ts`: entries have no `lite` field any more.
- `kumi/messages/en.json`: the admin log takes its words from the catalogue, so the three `kumi-ai.*` actions have theirs under `admin.logs`.
- `components/kumi/kumi-shell.css`: the "wide" mail layout is a grid now; the message card's margins there have their own rule.
- Known, not from the merge: `/dav/` is not passed on to Stalwart by our proxy, so `/api/webdav` answers 404. It only marks new calendars as "events only" for phone apps; the calendar itself uses JMAP.
- `lib/__tests__/sw-offline-shell.test.ts` (#1626) also fails on Bulwark's untouched 1.26.1 here; `csv-import.test.ts` needs a newer Node than 24.11 (passes on the image's Node 26).
- Bulwark's setting `interfaceLayout` has a third choice, "Tabs" (`/pro`). It brings its own frame, not Kumi's.
- Translating in plugins needs an own LibreTranslate since 1.24.0; we have none, so it stays off.

## Language in the account menu, and the footer

- Account menu (the picture or name): "Language" unfolds the list of languages in the menu. Same setting as Settings > General. `components/kumi/kumi-account-menu.tsx`; `components/layout/account-switcher.tsx` only mounts it, and its menu now scrolls when it is taller than the window.
- Under the mail page on a desktop: Help, Privacy, Terms, Program Policies, and "Powered by" with `LOGIN_COMPANY_NAME`, linked to `LOGIN_WEBSITE_URL`. `components/kumi/kumi-footer.tsx`, mounted in `components/mail/mail-app.tsx` below the row of panes. Not in Mountain View, where the language stays in Settings.
- On a phone there is no footer: the links are in the account menu.
- The sign-in page has the Program Policies link too.
- The footer's words are in all of the app's languages (`strings.ts`, our own translations, not checked by native speakers). "Powered by" stays English.
- New setting `programPoliciesUrl` (`PROGRAM_POLICIES_URL`, only in `.env`, not on the Branding page); empty hides the link. Core files: `lib/admin/types.ts`, `app/api/config/route.ts`, `hooks/use-config.ts`, `lib/lite-config.ts`, `lib/config-validation.ts`.

## Running locally
- `dev/start.sh` (production build, real Stalwart through the local proxy, http://127.0.0.1:3080); `dev/start.sh --build` after code changes.
- `dev/start-dev.sh` (hot reload, real Stalwart, http://127.0.0.1:3080).
- `dev/start-mock.sh` (hot reload, Bulwark's mock mail server, one-click sign-in, http://127.0.0.1:3000).
- `dev/start-mock.sh --assistant`: the same, with local stand-ins for the AI providers and Twenty (`dev/mock-assistant.mjs`), so every assistant button can be tried without keys.
- `dev/stop.sh` stops whichever is running.
- Secrets (admin password, session secret) live in `dev/.secrets.env` (git-ignored, mode 600). Logs go to `~/.cache/kumi-mail/` (outside the repo, because the dev server watches the repo).
- Layout and assistant screenshots: `node dev/shots-layout.mjs [name ...]`, or `... assistant` after `start-mock.sh --assistant`.
- Screenshots: `node dev/shot.mjs <name> <path> [w] [h] [light|dark] [login|email-next|thai]` (NODE_PATH=node_modules).
