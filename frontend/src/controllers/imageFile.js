function drawn(bitmap, scale, background) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (background) {
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Shrinks any picture to a slider-sized JPEG, so large photos can be uploaded as they are
export async function toBannerJpeg(file) {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / bitmap.width, 1920 / bitmap.height);
  return drawn(bitmap, scale, '#fff').toDataURL('image/jpeg', 0.85); // JPEG has no transparency
}

// Shrinks a small picture such as a logo, keeping its transparent parts, until the server will take it
export async function toAssetImage(file) {
  const bitmap = await createImageBitmap(file);
  let scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
  for (;;) {
    const canvas = drawn(bitmap, scale);
    const webp = canvas.toDataURL('image/webp', 0.9);
    // A browser that cannot make WebP quietly makes a PNG, which is fine too
    const url = webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/png');
    if (url.length <= 2700000 || scale < 0.2) return url;
    scale *= 0.7;
  }
}
