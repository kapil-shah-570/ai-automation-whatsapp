/** Makes any picture the browser can open into a small PNG (at most 420 x 270, sharp on good screens) and returns it as base64. */
export const logoToPng = async (file: File) => {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode().catch(() => { throw new Error('This file is not a picture. Choose a PNG or JPG.'); });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('This picture has no size. Choose a PNG or JPG.');
    const scale = Math.min(1, 420 / img.naturalWidth, 270 / img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1]!;
  } finally {
    URL.revokeObjectURL(url);
  }
};
