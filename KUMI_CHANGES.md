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
| Help / Privacy / Terms / Program Policies / kumicrew.com links | `HELP_URL`, `LOGIN_PRIVACY_POLICY_URL`, `LOGIN_IMPRINT_URL`, `PROGRAM_POLICIES_URL`, `LOGIN_WEBSITE_URL` |
| Colours light + dark (coral #EF5D4F, coral text #C2410C / #FCA89F, tint #FFF1EE, ink #14141A, secondary #5C5C66, page #F4F4F7; dark #0F172A / #1E293B / #334155) | Admin theme `kumi/theme/manifest.json` (Theme API v2 tokens, radii, typography) |
| Headings in Space Grotesk, coral selection, rounder primary buttons | `kumi/theme/skin.css` (theme skin) |
| Theme installed and set as everyone's default | `dev/install-theme.mjs` (admin API: upload theme, `themePolicy.defaultThemeId = kumi-crew`) |

The theme and the default are stored in Bulwark's admin data (`data/admin/`, not in git). Run `node dev/install-theme.mjs` once per new install, or upload `kumi/theme` as a zip in Admin > Themes.

### Kumi-owned files (new, no upstream conflict)
- `components/kumi/kumi-login.tsx`, `components/kumi/kumi-login.css`: two-step sign-in pieces (heading, address chip, actions, footer, Kumi strings in English, Thai, Chinese, Japanese, Korean, Vietnamese and Hindi).
- `kumi/messages/<locale>.json` (eight languages, see "Languages"): Kumi wording laid over Bulwark's catalogue ("Drive" for Files).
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
- In use against the real Stalwart since 1.1.0, and Claude was tried with a real key. The other AI providers: see "AI providers page". A real Twenty: check before relying on it.

### Clients, their plans and their limits (plugin 1.4.0)

- Kumi wizard sends each client with `PUT /api/kumi-assistant/clients` (`app/api/kumi-assistant/clients/route.ts`; `KUMI_CLIENTS_TOKEN`, own network only): `{ client, name, domains, countries, janet, freeUntil, dailyLimit, agreed }`. It becomes an entry under companies in `kumi-ai.json`. The admin can change only which providers the client may use, and note its yes. `agreed` is the business's own yes to Janet, `{ by, on }`: left out it stays as noted, null takes it back.
- A client gets Janet only when all of this is true (`refusal()` in `router.ts`): "Open to clients" is on, its plan has her, the business said yes, none of its countries is closed to clients (`closedCountries`: Hong Kong and the EU to begin with), a country is known and the provider's rules cover it, and Gemini on Google Cloud has the server sign-in. New clients may use Google Cloud alone, the one provider the Privacy page is written for.
- Requests a day: `limits` (10 free, 30 paying), or the client's own number, never above `KUMI_ASSISTANT_DAILY_LIMIT` (200). `freeUntil` is the last free day in Bangkok; the next day the client counts as paying.
- `free-budget.ts`: what clients in their free months cost together in a month (`kumi-ai-free.json`). A request sets its likely price aside first, so many at once can't pass the cap.
- `google-sign-in.ts`: a service account's key file, saved sealed like the keys. `deploy/google-sign-in.sh` makes one that may only ask the AI. The location is a setting, `eu` to begin with; `global` means any Google location.
- Turning Janet on confirms 18 or over (Google's terms). Everybody who had turned her on before is asked once more.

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
- The companies and clients stand in one table with search, filters, sorting and 25 to 100 rows a page (`company-table.tsx`, rules in `company-list.ts`). A row opens its fields below it and keeps its place while it is edited. Tried with 3,000 companies. The server used to drop every company after the 5,000th without a word; it no longer does.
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

## Passwords and two-step sign-in, as people meet them

Tried on 29 December 2026 with this version and Stalwart 1.3.1. The Help page says the same.

- Everyone can change their own password: Settings > Password & sign-in > Change password.
- With two-step sign-in on, IMAP and SMTP refuse the normal password. Mail apps need an app password.
- **App passwords come first.** Once two-step sign-in is on, Stalwart refuses to make one ("not authorized"), and after the next sign-in the page shows only the button that turns two-step off. The same goes for changing the password. To change something: turn it off, sign in again, make the change, turn it on again.
- Settings > Sharing finds nobody to share with, because the server doesn't let people search for other users. The Help page leaves sharing out for that reason.

## Languages (1.2.4)

Kumi's own words are translated into th, zh, zh-TW, ja, ko and vi. Hindi came after it, see below. Bulwark's 27 other languages show those few sentences, the sign-in page's subtitle and Janet's panel in English.

- `kumi/messages/<locale>.json`: Kumi's words, and settings sentences that Bulwark left in English in zh, zh-TW, ja, ko and vi. On the next merge, drop the ones Bulwark has translated since.
- Core files touched: `components/settings/appearance-settings.tsx` (sample emails, `kumi_sample`), `components/settings/folder-settings.tsx` (drag hint for screen readers, `kumi_drag`), `components/settings/address-book-management-settings.tsx` (the "Trusted Senders" book is shown in the person's language; its name on the server stays English), `components/ui/language-switcher.tsx`, `components/layout/help-links.tsx`.
- `components/kumi/strings.ts`, `components/kumi/kumi-login.tsx`, `components/kumi/janet-settings.tsx`, `kumi/plugins/kumi-assistant/manifest.json`: the same languages. The plugin has to be installed again for its part.
- `components/providers/__tests__/kumi-wording.test.ts` fails when a Kumi word is missing or a sentence is English in one of the six.
- Help page: `../kumi-mail-pages/languages/` (`words.txt`, `python3 build.py`, result in `out/`; it takes the buttons' names from this source, `KUMI_MAIL=/path/to/kumi-mail` when that is not the folder beside it; and an `nginx.conf` that picks the language from `?lang=` or the browser; run `nginx -t` first). Build again whenever `help.html` changes, and check `help.html` whenever a setting moves or gets another name.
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
- Help also has a "?" icon right after the notifications bell in the top bar (`components/kumi/kumi-top-bar.tsx`), and on a phone an entry under Notifications in the ⋮ menu (`components/layout/phone-header-actions.tsx`). Both open `HELP_URL` in the reader's language in a new tab, and are left out when it is not set.
- The sign-in page has the Program Policies link too.
- The footer's words are in all of the app's languages (`strings.ts`, our own translations, not checked by native speakers). "Powered by" stays English.
- New setting `programPoliciesUrl` (`PROGRAM_POLICIES_URL`, only in `.env`, not on the Branding page); empty hides the link. Core files: `lib/admin/types.ts`, `app/api/config/route.ts`, `hooks/use-config.ts`, `lib/lite-config.ts`, `lib/config-validation.ts`.

## "Create account" on the sign-in page
- Under the address step: "New to Kumi Mail? Create account", in all eight languages of the sign-in page (our own translations). It opens the address in `SIGNUP_URL`.
- New setting `signupUrl` (`SIGNUP_URL`, only in `.env`); empty hides the line. Core files: the same as for `programPoliciesUrl` above, and `login-password-form.tsx`.

## Get the app

- Settings > Get the app (tab id `phone`, `components/kumi/phone-settings.tsx`): installing on this computer, a QR code to `/app`, and the steps for iPhone and Android. On a phone it shows that phone's steps and no code.
- `/app` (`app/(main)/[locale]/app/`, `components/kumi/phone-install-page.tsx`) needs no sign-in. The QR code has no language in it, so each phone gets its own.
- `components/kumi/install-offer.ts` keeps the browser's install offer (Chrome, Edge) for the corner card, Settings and `/app`: it comes once and can be used once. Without an offer the steps of the browser show: Chrome, Edge, Safari on a Mac; others are sent to one of these.
- `components/kumi/qr-code.tsx` draws the code in the browser with the `qrcode` package that was there already: level H, 4 dots of white around it, the mark on 20% of the width.
- The words are `kumi_phone`, `pwa_install.title` and `settings.tabs.phone` in `kumi/messages/`. People are asked to install "the Kumi Mail App"; its icon says "Kumi Mail". Computer menu names come from the help pages of Google, Microsoft and Apple in each language (no Hindi ones for Edge and Safari); the phones' button names are our own translations.
- Core files: `components/settings/settings-app.tsx`, `settings-tab-icons.ts`, `lib/settings-search.ts` (no rows listed: its tests know only Bulwark's words), `lib/settings-tabs.ts`, `lib/route-groups.ts`, `lib/tracing/scrub.ts`, `app/boot-skeleton.css`, `components/pwa-install-prompt.tsx` (its card stays away on both pages).

## Calendar and phone fixes (Dec 31, 2026)

- New settings `davPublicUrl` (`DAV_PUBLIC_URL`) and `mailClientHost` (`MAIL_CLIENT_HOST`), only in `.env`. The webmail's host serves neither CalDAV nor a mail autoconfig, so Settings > Calendar and "Use your mail in other apps" showed a dead address and no server names. Empty keeps Bulwark's behaviour. Core files: those of `programPoliciesUrl`, `lib/mail-client-config.ts`, `components/settings/mail-apps-setup.tsx`, `components/settings/calendar-management-settings.tsx`.
- `components/settings/account-security-settings.tsx`, `lib/settings-search.ts`: no "Link the mobile app"; it signs in Bulwark's phone app. `link-device-section.tsx` stays, unused.
- `components/calendar/event-edit-fields.tsx`, `use-event-schedule.ts`: no note under a guest that the server's directory can't be searched. Team view and the scheduling assistant keep it, in our words (`find_time` in `kumi/messages/`; not checked by native speakers).
- `lib/verification-code.ts`: the PIN after a phone number to dial (Google Meet) is no sign-in code.
- `components/calendar/calendar-question.tsx`: guests who declined are not counted among those who get a cancellation; Stalwart sends them none.

## Storage used in Files

- The line at the foot of Mail's folders ("323 KB of 5 GB used") is at the foot of the Files folders too; on a phone in the drawer behind the menu button. `KumiStorage` in `components/kumi/kumi-sidebar.tsx`, the figure from `components/kumi/use-files-storage.ts`.
- One figure for both: Stalwart counts mail and files against one limit per mailbox (checked on 1.3.1: `Quota/get` gives the same numbers for `Email` and `FileNode`, and a filed file raises both).
- Files asks again after every listing, so the line follows an upload or a deletion. Things in the Trash still count.
- Not in Mountain View (its account menu has it) and not in the Tabs layout.
- Core files: `components/files/files-app.tsx`, `file-browser.tsx`, `files-sidebar.tsx`.

## Running locally
- `dev/start.sh` (production build, real Stalwart through the local proxy, http://127.0.0.1:3080); `dev/start.sh --build` after code changes.
- `dev/start-dev.sh` (hot reload, real Stalwart, http://127.0.0.1:3080).
- `dev/start-mock.sh` (hot reload, Bulwark's mock mail server, one-click sign-in, http://127.0.0.1:3000).
- `dev/start-mock.sh --assistant`: the same, with local stand-ins for the AI providers and Twenty (`dev/mock-assistant.mjs`), so every assistant button can be tried without keys.
- `dev/stop.sh` stops whichever is running.
- Secrets (admin password, session secret) live in `dev/.secrets.env` (git-ignored, mode 600). Logs go to `~/.cache/kumi-mail/` (outside the repo, because the dev server watches the repo).
- Layout and assistant screenshots: `node dev/shots-layout.mjs [name ...]`, or `... assistant` after `start-mock.sh --assistant`.
- Screenshots: `node dev/shot.mjs <name> <path> [w] [h] [light|dark] [login|email-next|thai]` (NODE_PATH=node_modules).

## Country codes for phone numbers

- `components/contacts/phone-number-input.tsx` (new): the phone field with a searchable country code picker. Used in the contact form and for phone and mobile under Settings > Your details (the organisation signature).
- `lib/contacts/phone-number.ts` (new): takes a stored number apart and puts it together, with `libphonenumber-js` (MIT; its smallest country list). A number is still stored as one text ("+66 81 234 5678"), so CardDAV, vCard and phones see nothing new.
- A stored number without a code is never given one: the picker says "Code" until someone picks a country. A new number starts with the country of the computer's time zone. A number nobody changed is saved exactly as it was.
- `lib/contacts/phone-search.ts` (new): "081 234 5678" finds "+66 81 234 5678" in the contact list and the global search.
- Core files touched: `components/contacts/contact-form.tsx`, `contact-detail.tsx` (number spaced, country beside it), `components/settings/signature-details-section.tsx`, `lib/contacts/contact-list-order.ts`, `lib/global-search/providers/contacts.ts`. Words: `kumi_country_code` in `kumi/messages/`.

## Two-step sign-in: password and app passwords

- A session signed in with a code holds tokens with no right to the account settings (Bulwark's choice), so Settings could only turn two-step sign-in off. It now also changes the password and lists, creates and removes app passwords. Each time it takes the password and a code.
- `app/api/account/stalwart/with-code/route.ts` (new) signs in once at the mail server with what was typed, makes the change and revokes that sign-in. `typed-code.ts` beside it (new; not in `lib/`, because the Lite build leaves `app/api/` out) is the part it shares with Bulwark's `turn-off-two-step` route, taken from there.
- `lib/stalwart/app-password-grant.ts` (new, from `stores/account-security-store.ts`): an app password made this way reaches mail, contacts, calendars and files, not the account settings. Stalwart names only five refused permissions per answer, so making one takes about ten requests.
- `components/kumi/app-passwords-with-code.tsx` (new), `components/settings/credential-parts.tsx` (taken from `account-security-settings.tsx`). Words: `kumi_two_step` in `kumi/messages/`.

## Password help

- `lib/password-strength.ts` (new): weak, medium or strong, and a made password. It only advises: nothing is refused here that the mail server would take.
- `components/ui/password-input.tsx` (new): a password field with an eye. `components/kumi/new-password-help.tsx` (new): the bar, and "Make a strong password for me" with Copy.
- Core files touched: `components/settings/account-security-settings.tsx` (Password & sign-in) and `app/(main)/admin/change-password/page.tsx` get all three; `components/account-archive-prompt.tsx` and `components/settings/account-archive-settings.tsx` (saved accounts) get the eye only. Words: `kumi_password` in `kumi/messages/`.
