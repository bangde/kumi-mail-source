"use client";

// Kumi Mail: a QR code with the Kumi mark, drawn in the browser; nothing is sent anywhere.

import { useMemo } from "react";
import QRCode from "qrcode";
import { withBasePath } from "@/lib/browser-navigation";

/** The empty border that a camera needs around the code, in dots. */
const QUIET = 4;
/** The mark's share of the width. Level H still reads with 30% of the code covered. */
const MARK = 0.2;

export function KumiQrCode({ text, label, className }: { text: string; label: string; className?: string }) {
  const { path, width } = useMemo(() => {
    const { modules } = QRCode.create(text, { errorCorrectionLevel: "H" });
    let d = "";
    for (let y = 0; y < modules.size; y++) for (let x = 0; x < modules.size; x++) if (modules.get(y, x)) d += `M${x + QUIET} ${y + QUIET}h1v1h-1z`;
    return { path: d, width: modules.size + 2 * QUIET };
  }, [text]);
  const mark = (width - 2 * QUIET) * MARK, at = (width - mark) / 2;
  // Dark on white in the dark look too: many cameras can't read it the other way round.
  return (
    <svg role="img" aria-label={label} viewBox={`0 0 ${width} ${width}`} className={className}>
      <rect width={width} height={width} fill="#fff" />
      <path d={path} fill="#14141A" shapeRendering="crispEdges" />
      <rect x={at} y={at} width={mark} height={mark} rx="1" fill="#fff" />
      <image href={withBasePath("/branding/kumi/favicon.svg")} x={at + mark * 0.1} y={at + mark * 0.1} width={mark * 0.8} height={mark * 0.8} />
    </svg>
  );
}
