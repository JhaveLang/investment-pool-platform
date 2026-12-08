"use client";

import Image from "next/image";
import QRCode from "qrcode";
import { useEffect, useState } from "react";

type QrCodeProps = {
  value: string;
  /** Accessible description of what the code contains. */
  label: string;
  /** Offers the code as an image file, e.g. for importing it into a banking app on the same phone. */
  download?: { fileName: string; label: string };
  size?: number;
};

/**
 * Saves the code as an image. On a phone the share sheet opens ("Bild sichern" puts it in the photos, where banking
 * apps import it from); elsewhere, or if sharing isn't possible, the file downloads.
 */
async function saveImage(src: string, fileName: string) {
  if (window.matchMedia("(pointer: coarse)").matches && typeof navigator.canShare === "function") {
    try {
      const blob = await (await fetch(src)).blob();
      const file = new File([blob], fileName, { type: "image/png" });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return; // closed the share sheet
    }
  }
  const link = document.createElement("a");
  link.href = src;
  link.download = fileName;
  link.click();
}

/** A QR code drawn in the browser (error correction level M, as the EPC GiroCode standard asks for). */
export function QrCode({ value, label, download, size = 168 }: QrCodeProps) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    QRCode.toDataURL(value, { errorCorrectionLevel: "M", margin: 2, width: size * 2 })
      .then((url) => { if (current) setSrc(url); }, () => { if (current) setSrc(null); });
    return () => { current = false; };
  }, [value, size]);
  if (!src) return <div className="rounded-lg bg-white" style={{ width: size, height: size }} aria-hidden />;
  return (
    <div className="flex flex-col items-start gap-2">
      <Image src={src} alt={label} width={size} height={size} unoptimized className="rounded-lg bg-white ring-1 ring-line" />
      {download ? (
        <button type="button" onClick={() => void saveImage(src, download.fileName)} className="text-sm text-accent-400 underline">{download.label}</button>
      ) : null}
    </div>
  );
}
