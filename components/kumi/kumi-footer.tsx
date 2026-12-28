"use client";

// Kumi Mail: the thin grey line under the mail page, with the links the
// sign-in page has and who runs the service. Desktop only: a phone has the
// links in the account menu (kumi-account-menu.tsx). Kumi-owned file.

import { useKumiLinks, useKumiPolicyT } from "@/components/kumi/strings";
import { useConfig } from "@/hooks/use-config";

export function KumiFooter() {
  const p = useKumiPolicyT();
  const links = useKumiLinks();
  const { loginCompanyName, loginWebsiteUrl } = useConfig();
  if (links.length === 0 && !loginCompanyName) return null;
  return (
    <footer className="kumi-footer" data-testid="kumi-footer">
      <nav aria-label={p("links")}>
        {links.map(({ id, label, href }) => (
          <a key={id} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
        ))}
      </nav>
      <KumiPoweredBy name={loginCompanyName} href={loginWebsiteUrl} />
    </footer>
  );
}

/** "Powered by Kumi Crew": a brand line, the same in every language. */
export function KumiPoweredBy({ name, href }: { name: string; href: string }) {
  if (!name) return null;
  return (
    <p className="kumi-powered" lang="en" dir="ltr">
      Powered by {href ? <a href={href} target="_blank" rel="noopener noreferrer">{name}</a> : name}
    </p>
  );
}
