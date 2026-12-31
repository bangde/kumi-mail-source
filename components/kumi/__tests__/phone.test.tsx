import { render, screen, fireEvent, act } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextIntlClientProvider } from "next-intl";
import QRCode from "qrcode";
import en from "@/kumi/messages/en.json";
import { PhoneSettings } from "../phone-settings";
import { PhoneInstallPage } from "../phone-install-page";
import { installOfferUsed } from "../install-offer";
import { computerBrowser, phoneKind } from "../phone-steps";

vi.unmock("next-intl");
vi.mock("@/i18n/navigation", () => ({ Link: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>, usePathname: () => "/app" }));

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15";
const on = (agent: string) => vi.spyOn(navigator, "userAgent", "get").mockReturnValue(agent);
const show = (page: React.ReactNode) => render(<NextIntlClientProvider locale="en" messages={en}>{page}</NextIntlClientProvider>);
const CHROME = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
afterEach(() => { vi.restoreAllMocks(); act(() => installOfferUsed()); });

describe("Kumi Mail as an app", () => {
  it("knows an iPhone, an iPad that says it is a Mac, Android, and a computer", () => {
    expect([phoneKind(IPHONE, 5), phoneKind(MAC, 5), phoneKind(ANDROID, 5), phoneKind(MAC, 0)]).toEqual(["iphone", "iphone", "android", null]);
  });

  it("settings on a computer: a QR code to /app, without a language, this browser's steps and those of both phones", () => {
    on(MAC);
    const create = vi.spyOn(QRCode, "create");
    show(<PhoneSettings />);
    expect(create.mock.calls[0][0]).toBe(`${window.location.origin}/app`);
    expect(screen.getByRole("img", { name: /QR code that opens .*\/app/ })).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(8);
  });

  it("settings on a phone: its own steps, no QR code", () => {
    on(IPHONE);
    show(<PhoneSettings />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("heading", { name: "iPhone and iPad" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Android" })).toBeNull();
  });

  it("the page: the steps of this phone, and of the other when asked", () => {
    on(IPHONE);
    show(<PhoneInstallPage />);
    fireEvent.click(screen.getByRole("button", { name: "I use Android" }));
    expect(screen.getByRole("heading", { name: "Android" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Install the Kumi Mail App" })).toBeNull();
  });

  it("the page: the install button shows only when the browser offers it, and once", () => {
    on(ANDROID);
    show(<PhoneInstallPage />);
    const prompt = vi.fn(async () => {});
    act(() => { window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt })); });
    fireEvent.click(screen.getByRole("button", { name: "Install the Kumi Mail App" }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.queryByRole("button", { name: "Install the Kumi Mail App" })).toBeNull();
  });

  it("knows the browsers of a computer", () => {
    expect([CHROME, `${CHROME} Edg/143.0.0.0`, `${CHROME} OPR/127.0.0.0`, MAC, "Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0"].map(computerBrowser))
      .toEqual(["chrome", "edge", "other", "safari", "other"]);
  });

  it("settings on a computer: an install button when the browser offers it, steps once that is used, and a note when it is installed", () => {
    on(CHROME);
    show(<PhoneSettings />);
    const prompt = vi.fn(async () => {});
    act(() => { window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt })); });
    expect(screen.queryByText("Cast, save, and share")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Install the Kumi Mail App" }));
    expect(prompt).toHaveBeenCalledOnce();
    expect(screen.getByText("Cast, save, and share")).toBeInTheDocument();
    act(() => { window.dispatchEvent(new Event("appinstalled")); });
    expect(screen.getByRole("status")).toHaveTextContent("already on this computer");
  });

  it("the page on a computer in Opera or Firefox: says where to open it", () => {
    on(`${CHROME} OPR/127.0.0.0`);
    window.dispatchEvent(new Event("beforeinstallprompt"));
    act(() => installOfferUsed());
    show(<PhoneInstallPage />);
    expect(screen.getByText(/in Chrome or Edge, or in Safari on a Mac/)).toBeInTheDocument();
  });
});
