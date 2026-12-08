import { useState } from "react";
import { webUrl } from "../shared/catalog";

function imageSource(value: string | undefined) {
  if (!value) return undefined;
  if (/^(?:data:image\/(?:jpeg|png|webp|gif|avif);base64,|\/(?!\/))/i.test(value)) return value;
  return webUrl(value);
}

export function Photo({ src, alt, className }: { src?: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState<string>();
  const source = imageSource(src);
  return source && failed !== source ? (
    <img src={source} alt={alt} className={className} onError={() => setFailed(source)} />
  ) : (
    <div className={`photo-placeholder ${className || ""}`} aria-hidden="true" />
  );
}
