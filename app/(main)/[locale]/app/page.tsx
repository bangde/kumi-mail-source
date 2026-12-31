import type { Metadata } from "next";
import { PhoneInstallPage } from "@/components/kumi/phone-install-page";

// Kumi Mail: what the QR code in Settings > Get the app opens. No sign-in needed.
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function PhoneRoute() {
  return <PhoneInstallPage />;
}
