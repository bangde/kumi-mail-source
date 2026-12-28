import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { KumiFooter } from "@/components/kumi/kumi-footer";
import { KumiLanguageMenu, KumiPolicyMenuItems } from "@/components/kumi/kumi-account-menu";
import { languages } from "@/components/ui/language-switcher";
import { useLocaleStore } from "@/stores/locale-store";

const config = {
  helpUrl: "https://m.example/help",
  loginPrivacyPolicyUrl: "https://m.example/privacy",
  loginImprintUrl: "https://m.example/terms",
  programPoliciesUrl: "https://m.example/program-policies",
  loginCompanyName: "Kumi Crew",
  loginWebsiteUrl: "https://kumicrew.com",
};
let current: Partial<typeof config> = config;
let desktop = true;
let shownLocale = "en";
vi.mock("next-intl", () => ({ useLocale: () => shownLocale, useTranslations: () => (key: string) => key }));
vi.mock("@/hooks/use-config", () => ({ useConfig: () => current }));
vi.mock("@/hooks/use-media-query", () => ({ useIsDesktop: () => desktop }));

const show = (ui: React.ReactNode, locale = "en") => {
  shownLocale = locale;
  return render(ui);
};

beforeEach(() => { current = config; desktop = true; useLocaleStore.setState({ locale: "en" }); });

describe("KumiFooter", () => {
  it("links the four pages in order and names Kumi Crew", () => {
    show(<KumiFooter />);
    const links = within(screen.getByRole("navigation")).getAllByRole("link");
    expect(links.map((a) => a.textContent)).toEqual(["Help", "Privacy", "Terms", "Program Policies"]);
    expect(links[3]).toHaveAttribute("href", config.programPoliciesUrl);
    expect(screen.getByText(/Powered by/)).toHaveTextContent("Powered by Kumi Crew");
  });

  it("leaves out a page without an address, and script addresses", () => {
    current = { ...config, programPoliciesUrl: "", helpUrl: "javascript:alert(1)" };
    show(<KumiFooter />);
    expect(within(screen.getByRole("navigation")).getAllByRole("link").map((a) => a.textContent)).toEqual(["Privacy", "Terms"]);
  });

  it("has its own words in every language the app offers", () => {
    for (const { value } of languages) {
      if (value === "auto" || value === "en") continue;
      const { unmount } = show(<KumiFooter />, value);
      expect(screen.queryByText("Program Policies"), value).toBeNull();
      unmount();
    }
  });
});

describe("the account menu", () => {
  it("changes the language", () => {
    show(<KumiLanguageMenu />);
    fireEvent.click(screen.getByTestId("account-language"));
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(languages.length);
    expect(screen.getByRole("menuitemradio", { name: "English" })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("menuitemradio", { name: "ไทย" }));
    expect(useLocaleStore.getState().locale).toBe("th");
    expect(screen.queryByRole("menuitemradio")).toBeNull();
  });

  it("has the footer's links on a phone only", () => {
    const { unmount } = show(<KumiPolicyMenuItems onSelect={() => {}} />);
    expect(screen.queryByRole("menuitem")).toBeNull();
    unmount();
    desktop = false;
    show(<KumiPolicyMenuItems onSelect={() => {}} />);
    expect(screen.getAllByRole("menuitem").map((a) => a.textContent)).toEqual(["Privacy", "Terms", "Program Policies"]);
  });
});
