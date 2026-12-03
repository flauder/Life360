/* Compression d'image côté client en JPEG (base64 ou dataUrl). */

export function imageToJpeg(file: File, max = 1400, quality = 0.85): Promise<{ base64: string; dataUrl: string; size: number }> {
  return new Promise((res, rej) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width || 1, img.height || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * k));
      c.height = Math.max(1, Math.round(img.height * k));
      const ctx = c.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        rej(new Error('canvas indisponible'));
        return;
      }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      const dataUrl = c.toDataURL('image/jpeg', quality);
      const base64 = dataUrl.split(',')[1] || '';
      res({ base64, dataUrl, size: Math.round((base64.length * 3) / 4) });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      rej(new Error('Image illisible.'));
    };
    img.src = url;
  });
}
