import { photoLimits, type ImageLimits } from "../shared/catalog";

const jpegHeader = "data:image/jpeg;base64,";

export function isManagedImage(
  value: unknown,
  { side: maxImageSide, bytes: maxImageBytes }: ImageLimits = photoLimits,
): boolean {
  if (
    typeof value !== "string" ||
    !value.startsWith(jpegHeader) ||
    value.length > jpegHeader.length + Math.ceil(maxImageBytes / 3) * 4
  )
    return false;
  let bytes: string;
  try {
    bytes = atob(value.slice(jpegHeader.length));
  } catch {
    return false;
  }
  const byte = (position: number) => bytes.charCodeAt(position);
  const word = (position: number) => byte(position) * 256 + byte(position + 1);
  if (bytes.length > maxImageBytes || word(0) !== 0xffd8 || word(bytes.length - 2) !== 0xffd9)
    return false;
  let validFrame = false;
  for (let position = 2; position + 4 < bytes.length;) {
    if (byte(position++) !== 0xff) return false;
    while (byte(position) === 0xff) position++;
    const marker = byte(position++);
    const length = word(position);
    if (!(length >= 2) || position + length > bytes.length) return false;
    if (marker === 0xda) return validFrame;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      if (length < 8 || validFrame) return false;
      const height = word(position + 3);
      const width = word(position + 5);
      if (!height || !width || height > maxImageSide || width > maxImageSide) return false;
      validFrame = true;
    }
    position += length;
  }
  return false;
}
