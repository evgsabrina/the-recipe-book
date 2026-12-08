import { photoLimits, type ImageLimits } from "../../shared/catalog";

export async function compressImage(
  file: Blob,
  { side: maxImageSide, bytes: maxImageBytes }: ImageLimits = photoLimits,
): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("Escolha um arquivo de imagem.");
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode().catch(() => {
      throw new Error("Não foi possível abrir esta imagem. Tente exportá-la como JPEG ou PNG.");
    });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d", { alpha: false });
    if (!context) throw new Error("Não foi possível processar a imagem.");
    let scale = Math.min(1, maxImageSide / Math.max(image.naturalWidth, image.naturalHeight));
    for (let attempt = 0; attempt < 9; attempt++, scale *= 0.78) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      context.fillStyle = "#fff";
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.88, 0.76, 0.64, 0.52, 0.4]) {
        const blob = await new Promise<Blob | null>((resolve) =>
          canvas.toBlob(resolve, "image/jpeg", quality),
        );
        if (!blob || blob.type !== "image/jpeg" || blob.size > maxImageBytes) continue;
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Não foi possível preparar a imagem."));
          reader.readAsDataURL(blob);
        });
      }
    }
    throw new Error(`Não foi possível comprimir a imagem para ${maxImageBytes / 1024} KB.`);
  } finally {
    URL.revokeObjectURL(url);
  }
}
