import ocrWorkerUrl from 'tesseract.js/dist/worker.min.js?url';
import ocrCoreUrl from 'tesseract.js-core/tesseract-core-simd-lstm.wasm.js?url';
import * as pdfjsLib from 'pdfjs-dist';
import pdfjsWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { resolveProductCode, resolveProductName } from './productUtils';

// Configure worker for browser runtime
if (typeof window !== 'undefined' && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorker;
}

/**
 * Clean & normalize text strings extracted from PDF tokens
 */
function cleanText(str) {
  return (str || '')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Auto-detect camera category from text context matching Lookman official taxonomy
 */
function detectCategory(text, model) {
  const t = (text + ' ' + model).toUpperCase();
  if (t.includes('PTZ') || t.includes('PAN TILT') || t.includes('SPEED DOME') || t.includes('VPS')) {
    return 'PTZ Cameras';
  }
  if (t.includes('DOME') || t.includes('EYEBALL') || t.includes('TURRET') || t.includes('VD')) {
    if (t.includes('ANALOG') || t.includes('AHD') || t.includes('TVI') || t.includes('CVI') || t.includes('SHD')) {
      return 'HD Analog Cameras';
    }
    return 'HD IP Camera';
  }
  if (t.includes('BULLET') || t.includes('VB')) {
    if (t.includes('ANALOG') || t.includes('AHD') || t.includes('SHD')) {
      return 'HD Analog Cameras';
    }
    return 'HD IP Camera';
  }
  if (t.includes('NVR') || t.includes('NETWORK VIDEO RECORDER') || t.includes('SNVR')) {
    return 'NVRS';
  }
  if (t.includes('DVR') || t.includes('DIGITAL VIDEO RECORDER') || t.includes('XVR') || t.includes('HYBRID')) {
    return 'Hybrid DVR';
  }
  if (t.includes('ANALOG') || t.includes('AHD') || t.includes('TVI') || t.includes('SHD')) {
    return 'HD Analog Cameras';
  }
  if (t.includes('ACCESS CONTROL') || t.includes('BIOMETRIC') || t.includes('FACE RECOGNITION') || t.includes('ATTENDANCE')) {
    return 'AI Product';
  }
  if (t.includes('SWITCH') || t.includes('POE SWITCH')) {
    return 'Switch';
  }
  return 'HD IP Camera';
}

/**
 * Removes solid white/light background from an image canvas using flood-fill from edges
 * and crops tightly around the product, returning a clean transparent PNG data URI.
 */
function removeImageBackgroundAndCrop(sourceCanvas, tolerance = 38) {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  if (w <= 10 || h <= 10) return null;

  const ctx = sourceCanvas.getContext('2d', { willReadFrequently: true });
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  // 1. Sample border pixels to detect background color
  const samplePoints = [
    [0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1],
    [Math.floor(w / 2), 0], [Math.floor(w / 2), h - 1],
    [0, Math.floor(h / 2)], [w - 1, Math.floor(h / 2)],
    [Math.floor(w * 0.25), 0], [Math.floor(w * 0.75), 0]
  ];

  let totalR = 0, totalG = 0, totalB = 0;
  let opaqueCount = 0;
  let transparentBorderCount = 0;

  for (const [x, y] of samplePoints) {
    const idx = (y * w + x) * 4;
    const a = data[idx + 3];
    if (a < 35) {
      transparentBorderCount++;
    } else {
      totalR += data[idx];
      totalG += data[idx + 1];
      totalB += data[idx + 2];
      opaqueCount++;
    }
  }

  // Helper to crop tightly around non-transparent pixels
  const cropTight = () => {
    let minX = w, maxX = 0, minY = h, maxY = 0;
    let nonBgPixelCount = 0;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 25) {
          nonBgPixelCount++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (nonBgPixelCount > 150 && minX < maxX && minY < maxY && (maxX - minX > 25) && (maxY - minY > 25)) {
      const pad = 6;
      const cropX = Math.max(0, minX - pad);
      const cropY = Math.max(0, minY - pad);
      const cropW = Math.min(w - cropX, (maxX - minX) + pad * 2);
      const cropH = Math.min(h - cropY, (maxY - minY) + pad * 2);

      const cropCanvas = document.createElement('canvas');
      cropCanvas.width = cropW;
      cropCanvas.height = cropH;
      const cropCtx = cropCanvas.getContext('2d');
      cropCtx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
      return cropCanvas.toDataURL('image/webp', 0.9);
    }
    return null;
  };

  // If borders are already transparent (authentic camera PNG cutout), crop directly!
  if (transparentBorderCount >= 4) {
    const directCrop = cropTight();
    if (directCrop) return directCrop;
  }

  const bgR = opaqueCount > 0 ? Math.round(totalR / opaqueCount) : 255;
  const bgG = opaqueCount > 0 ? Math.round(totalG / opaqueCount) : 255;
  const bgB = opaqueCount > 0 ? Math.round(totalB / opaqueCount) : 255;

  // 2. BFS flood-fill from all 4 outer borders to clear background
  const visited = new Uint8Array(w * h);
  const queue = new Int32Array(w * h * 2);
  let qStart = 0;
  let qEnd = 0;

  const isBgPixel = (r, g, b, a) => {
    if (a < 35) return true;
    const brightness = (r + g + b) / 3;
    if (brightness >= 215) return true;
    if (r >= 210 && g >= 210 && b >= 210) return true;
    const d = Math.max(Math.abs(r - bgR), Math.abs(g - bgG), Math.abs(b - bgB));
    return d <= tolerance;
  };

  for (let x = 0; x < w; x++) {
    queue[qEnd++] = x; queue[qEnd++] = 0;
    queue[qEnd++] = x; queue[qEnd++] = h - 1;
  }
  for (let y = 1; y < h - 1; y++) {
    queue[qEnd++] = 0; queue[qEnd++] = y;
    queue[qEnd++] = w - 1; queue[qEnd++] = y;
  }

  while (qStart < qEnd) {
    const x = queue[qStart++];
    const y = queue[qStart++];
    const pos = y * w + x;
    if (visited[pos]) continue;
    visited[pos] = 1;

    const idx = pos * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];

    if (isBgPixel(r, g, b, a)) {
      data[idx + 3] = 0; // Make background transparent

      if (x > 0 && !visited[pos - 1]) { queue[qEnd++] = x - 1; queue[qEnd++] = y; }
      if (x < w - 1 && !visited[pos + 1]) { queue[qEnd++] = x + 1; queue[qEnd++] = y; }
      if (y > 0 && !visited[pos - w]) { queue[qEnd++] = x; queue[qEnd++] = y - 1; }
      if (y < h - 1 && !visited[pos + w]) { queue[qEnd++] = x; queue[qEnd++] = y + 1; }
    }
  }

  // 3. Anti-aliasing pass along border edges
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const pos = y * w + x;
      const idx = pos * 4;
      if (data[idx + 3] > 0) {
        const hasTransparentNeighbor = 
          data[(pos - 1) * 4 + 3] === 0 || 
          data[(pos + 1) * 4 + 3] === 0 || 
          data[(pos - w) * 4 + 3] === 0 || 
          data[(pos + w) * 4 + 3] === 0;

        if (hasTransparentNeighbor) {
          const brightness = (data[idx] + data[idx + 1] + data[idx + 2]) / 3;
          if (brightness >= 205) {
            const factor = Math.max(0, Math.min(1, (255 - brightness) / 50));
            data[idx + 3] = Math.round(255 * factor);
          }
        }
      }
    }
  }

  ctx.putImageData(imgData, 0, 0);

  // 4. Calculate tight bounding box to crop product alone
  return cropTight();
}

/**
 * Resolve an image object asynchronously from PDF.js objects collection using callback
 */
function resolvePdfImage(page, imgName) {
  return new Promise((resolve) => {
    let resolved = false;
    const finish = (obj) => {
      if (!resolved) {
        resolved = true;
        resolve(obj);
      }
    };
    try {
      if (page.objs) {
        page.objs.get(imgName, (obj) => finish(obj));
      }
      if (page.commonObjs && !resolved) {
        page.commonObjs.get(imgName, (obj) => finish(obj));
      }
    } catch {
      finish(null);
    }
    setTimeout(() => finish(null), 1800);
  });
}

/**
 * Converts resolved PDF image object into an HTMLCanvasElement
 */
function imgObjToCanvas(imgObj) {
  if (!imgObj || !imgObj.width || !imgObj.height) return null;
  const canvas = document.createElement('canvas');
  canvas.width = imgObj.width;
  canvas.height = imgObj.height;
  const ctx = canvas.getContext('2d');

  if (imgObj.bitmap || (typeof ImageBitmap !== 'undefined' && imgObj instanceof ImageBitmap)) {
    ctx.drawImage(imgObj.bitmap || imgObj, 0, 0);
    return canvas;
  }
  if (imgObj instanceof HTMLImageElement || imgObj instanceof HTMLCanvasElement) {
    ctx.drawImage(imgObj, 0, 0);
    return canvas;
  }
  if (imgObj.data) {
    let imgData = null;
    const len = imgObj.data.length;
    const totalPixels = imgObj.width * imgObj.height;
    if (len === totalPixels * 4) {
      imgData = new ImageData(new Uint8ClampedArray(imgObj.data), imgObj.width, imgObj.height);
    } else if (len === totalPixels * 3) {
      const rgba = new Uint8ClampedArray(totalPixels * 4);
      let j = 0;
      for (let k = 0; k < len; k += 3) {
        rgba[j++] = imgObj.data[k];
        rgba[j++] = imgObj.data[k + 1];
        rgba[j++] = imgObj.data[k + 2];
        rgba[j++] = 255;
      }
      imgData = new ImageData(rgba, imgObj.width, imgObj.height);
    } else if (len === totalPixels) {
      const rgba = new Uint8ClampedArray(totalPixels * 4);
      let j = 0;
      for (let k = 0; k < len; k++) {
        const v = imgObj.data[k];
        rgba[j++] = v;
        rgba[j++] = v;
        rgba[j++] = v;
        rgba[j++] = 255;
      }
      imgData = new ImageData(rgba, imgObj.width, imgObj.height);
    }
    if (imgData) {
      ctx.putImageData(imgData, 0, 0);
      return canvas;
    }
  }
  return null;
}

/**
 * Auto-detect camera image asset as high-definition fallback
 */
export function autoDetectProductImage(model = '', category = '') {
  const m = (model || '').toUpperCase();
  const c = (category || '').toUpperCase();
  if (m.includes('TURRET') || m.includes('2D') || m.includes('EYEBALL') || m.includes('DOME')) {
    return '/color_on_turret_hd.png';
  }
  if (m.includes('BULLET') || m.includes('2B') || m.includes('CO-H')) {
    return '/color_on_bullet_hd.png';
  }
  if (m.includes('VPS') || m.includes('PTZ') || c.includes('PTZ')) {
    return '/color_on_ptz_dome.png';
  }
  if (m.includes('SNVR') || m.includes('NVR') || c.includes('NVR')) {
    return '/color_on_nvr_chassis.png';
  }
  if (m.includes('XVR') || m.includes('DVR') || c.includes('DVR') || c.includes('HYBRID')) {
    return '/color_on_xvr_chassis.png';
  }
  return '/color_on_bullet_hd.png';
}

// Where the page draws an image, in PDF units; null when it is rotated or mirrored
function imageRect(operatorList, imageName) {
  const { OPS, Util } = pdfjsLib;
  const stack = [];
  let matrix = [1, 0, 0, 1, 0, 0];
  for (let i = 0; i < operatorList.fnArray.length; i++) {
    const fn = operatorList.fnArray[i];
    const args = operatorList.argsArray[i];
    if (fn === OPS.save) stack.push(matrix);
    else if (fn === OPS.restore || fn === OPS.paintFormXObjectEnd) matrix = stack.pop() || matrix;
    else if (fn === OPS.transform) matrix = Util.transform(matrix, args);
    else if (fn === OPS.paintFormXObjectBegin) {
      stack.push(matrix);
      if (args[0]) matrix = Util.transform(matrix, args[0]);
    } else if (args?.[0] === imageName) {
      const [a, b, c, d, e, f] = matrix;
      return a > 0 && d > 0 && Math.abs(b) < 1e-6 && Math.abs(c) < 1e-6 ? [e, f, e + a, f + d] : null;
    }
  }
  return null;
}

// A datasheet can draw on top of the photo (the logo on a camera body), so take what the page
// shows there and keep the photo's own transparency
async function renderAsShown(page, rect, photo) {
  const unit = page.getViewport({ scale: 1 });
  const [x0, y0] = unit.convertToViewportPoint(rect[0], rect[1]);
  const [x1, y1] = unit.convertToViewportPoint(rect[2], rect[3]);
  const scale = photo.width / Math.abs(x1 - x0);
  const canvas = document.createElement('canvas');
  canvas.width = photo.width;
  canvas.height = Math.round(Math.abs(y1 - y0) * scale);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  await page.render({
    canvasContext: ctx,
    viewport: page.getViewport({ scale, offsetX: -Math.min(x0, x1) * scale, offsetY: -Math.min(y0, y1) * scale }),
    background: 'rgba(0,0,0,0)'
  }).promise;
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(photo, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Some datasheets are pictures of text with nothing to select, so their pages have to be read by eye (OCR).
// The library and its language data are fetched only when such a file is uploaded.
async function createTextReader() {
  try {
    const { createWorker } = await import('tesseract.js');
    // Served by this site, not the library's default public CDN. 1 = the LSTM engine the core file holds.
    return await createWorker('eng', 1, {
      workerPath: ocrWorkerUrl,
      corePath: ocrCoreUrl,
      langPath: `${import.meta.env.BASE_URL}tesseract`,
      workerBlobURL: false
    });
  } catch (err) {
    throw new Error(`This PDF is a picture, and the text reader could not be loaded. Check the internet connection and try again. (${err?.message || err})`);
  }
}

async function readPageLines(reader, page) {
  const viewport = page.getViewport({ scale: 3 });
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport }).promise;
  // Product photos beside the text read as stray letters, so blank them. A picture covering most
  // of the page is a scan of the whole sheet and stays.
  const operatorList = await page.getOperatorList();
  ctx.fillStyle = '#fff';
  operatorList.fnArray.forEach((fn, i) => {
    if (fn !== pdfjsLib.OPS.paintImageXObject) return;
    const rect = imageRect(operatorList, operatorList.argsArray[i][0]);
    if (!rect) return;
    const [x0, y0] = viewport.convertToViewportPoint(rect[0], rect[1]);
    const [x1, y1] = viewport.convertToViewportPoint(rect[2], rect[3]);
    const width = Math.abs(x1 - x0), height = Math.abs(y1 - y0);
    if (width * height < canvas.width * canvas.height * 0.5) ctx.fillRect(Math.min(x0, x1), Math.min(y0, y1), width, height);
  });
  const { data } = await reader.recognize(canvas);
  return data.text
    // a bold "4MP" is often read as "AMP"
    .replace(/\bAMP(?=\s*(\(\d{4}|resolution))/gi, '4MP')
    .split('\n')
    // table borders come through as "|" and bullet dots as stray symbols
    .map(line => cleanText(line.replace(/[|\[\]]/g, ' ')).replace(/^[•·*»«+¢°e]\s+(?=[A-Z0-9])/, '• '))
    .filter(Boolean);
}

/**
 * Extract isolated product camera image alone without background from PDF page
 */
async function extractIsolatedProductImage(page) {
  try {
    // 1. Extract embedded raster image XObjects if present in PDF
    const operatorList = await page.getOperatorList();
    const imageNames = [];

    for (let i = 0; i < operatorList.fnArray.length; i++) {
      const fn = operatorList.fnArray[i];
      if (fn === pdfjsLib.OPS.paintImageXObject || 
          fn === pdfjsLib.OPS.paintInlineImageXObject ||
          fn === pdfjsLib.OPS.paintImageMaskXObject) {
        const imgName = operatorList.argsArray[i]?.[0];
        if (imgName && !imageNames.includes(imgName)) {
          imageNames.push(imgName);
        }
      }
    }

    if (imageNames.length > 0) {
      const candidateCanvases = [];
      for (const name of imageNames) {
        const imgObj = await resolvePdfImage(page, name);
        if (imgObj && imgObj.width && imgObj.height) {
          const w = imgObj.width;
          const h = imgObj.height;
          // Filter out full-page backgrounds (e.g. 1125x1500) and tiny icons (< 110x110)
          const isFullPage = w >= 850 && h >= 1100;
          const isTinyIcon = w < 110 && h < 110;
          if (!isFullPage && !isTinyIcon) {
            const c = imgObjToCanvas(imgObj);
            if (c) {
              candidateCanvases.push({ canvas: c, name });
            }
          }
        }
      }

      if (candidateCanvases.length > 0) {
        // Sort descending by area among legitimate camera candidates
        candidateCanvases.sort((a, b) => (b.canvas.width * b.canvas.height) - (a.canvas.width * a.canvas.height));
        for (const { canvas, name } of candidateCanvases) {
          const rect = page.rotate ? null : imageRect(operatorList, name);
          const shown = rect ? await renderAsShown(page, rect, canvas) : canvas;
          const isolated = removeImageBackgroundAndCrop(shown, 38);
          if (isolated) return { image: isolated };
        }
      }
    }

    // 2. High-res page render with visual product region isolation fallback
    const viewport = page.getViewport({ scale: 2.0 });
    const pageCanvas = document.createElement('canvas');
    pageCanvas.width = viewport.width;
    pageCanvas.height = viewport.height;
    const pageCtx = pageCanvas.getContext('2d', { willReadFrequently: true });

    await page.render({
      canvasContext: pageCtx,
      viewport: viewport
    }).promise;

    // In CCTV datasheets, the camera product photo is located in the upper showcase area
    const showcaseY = Math.round(viewport.height * 0.08);
    const showcaseH = Math.round(viewport.height * 0.44);
    const showcaseW = viewport.width;

    const showcaseCanvas = document.createElement('canvas');
    showcaseCanvas.width = showcaseW;
    showcaseCanvas.height = showcaseH;
    const showcaseCtx = showcaseCanvas.getContext('2d');
    showcaseCtx.drawImage(pageCanvas, 0, showcaseY, showcaseW, showcaseH, 0, 0, showcaseW, showcaseH);

    return { image: removeImageBackgroundAndCrop(showcaseCanvas, 38), rendered: true };
  } catch (err) {
    console.warn('Product image extraction notice:', err);
    return {};
  }
}

/**
 * Helper to find field value by searching key patterns in table lines or fallback regex
 */
function findField(lines, fullText, keyPatterns, valueRegexFallback, defaultValue = '') {
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    for (const pat of keyPatterns) {
      // Inline e.g. "Image Sensor: 1/2.8 Progressive Scan CMOS"
      const inlineMatch = line.match(new RegExp(`^(?:${pat})\\s*[:\\-–—]?\\s*(.+)`, 'i'));
      if (inlineMatch && inlineMatch[1]) {
        let val = cleanText(inlineMatch[1].replace(/^[:\-–—]\s*/, ''));
        if (val.length > 1 && !keyPatterns.some(p => new RegExp(`^${p}\\s*[:\\-]?$`, 'i').test(val))) {
          return val;
        }
      }
      // Table cells e.g. line i is "Image Sensor", line i+1 is "1/2.8 Progressive Scan CMOS"
      const keyOnlyMatch = line.match(new RegExp(`^(?:${pat})\\s*[:\\-–—]?$`, 'i'));
      if (keyOnlyMatch && i + 1 < lines.length) {
        const nextVal = cleanText(lines[i + 1]);
        if (nextVal.length > 1 && !nextVal.includes(':')) {
          return nextVal;
        }
      }
    }
  }

  if (valueRegexFallback) {
    const match = fullText.match(valueRegexFallback);
    if (match && (match[1] || match[0])) {
      return cleanText(match[1] || match[0]);
    }
  }

  return defaultValue;
}

/**
 * Extract structured specification details from lines of text - ONLY THESE FIELDS
 */
function extractSpecsFromLines(lines, fallbackModel = '') {
  const fullText = lines.join('\n');
  const lowerFull = fullText.toLowerCase();

  // Fields the PDF did not state, so an update must leave the stored ones alone
  const filledIn = [];
  const filler = (key, value) => { filledIn.push(key); return value; };

  // 1. Resolution
  const resolution = findField(
    lines,
    fullText,
    ['Max\\.?\\s*Resolution', 'Video\\s*Resolution', 'Resolution', 'Effective\\s*Pixels', 'Image\\s*Resolution'],
    /(\d+\s*(?:MP|Megapixel)|4K\s*(?:Ultra\s*HD)?|1080P\s*(?:Full\s*HD)?|720P|2K|3MP|4MP|5MP|6MP|8MP)/i
  ) || filler('resolution',
    lowerFull.includes('4k') ? '4K Ultra HD (8MP)' :
    lowerFull.includes('5mp') ? '5MP Super HD' :
    lowerFull.includes('4mp') ? '4MP Super HD' :
    lowerFull.includes('2mp') || lowerFull.includes('1080p') ? '2MP 1080P Full HD' : '1080P Full HD'
  );

  // 2. Sensor
  const sensor = findField(
    lines,
    fullText,
    ['Image\\s*Sensor', 'Sensor\\s*Type', 'Sensor', 'Pickup\\s*Device', 'Optics'],
    /(1\/\d(?:\.\d+)?["”]?\s*(?:Progressive\s*Scan\s*)?(?:CMOS|CCD|STARVIS|Sony[^\n\r,]*))/i
  ) || filler('sensor',
    lowerFull.includes('starvis') ? '1/2.8" STARVIS Low Light CMOS' : '1/2.8" Progressive Scan CMOS'
  );

  // 3. Night Vision
  const nightVision = findField(
    lines,
    fullText,
    ['IR\\s*Distance', 'Night\\s*Vision', 'Illuminat(?:or|ion)', 'IR\\s*Range', 'Smart\\s*IR', 'White\\s*Light\\s*Distance'],
    /(Smart\s*IR\s*(?:up\s*to\s*)?\d+\s*m|Laser\s*IR\s*\d+\s*m|Color\s*Night\s*Vision[^\n\r,]*|IR\s*(?:up\s*to\s*)?\d+\s*m)/i
  ) || filler('nightVision',
    lowerFull.includes('color night vision') || lowerFull.includes('full-color') ? 'Full Color Night Vision 24/7' : 'Smart IR Night Vision 30m'
  );

  // 4. Audio
  const audio = findField(
    lines,
    fullText,
    ['Audio(?:\s*In\/?Out|\s*Interface|\s*Compression)?', 'Microphone', 'Two-way\s*Audio', 'Audio\\s*Input', 'Built-in\\s*Mic', 'Mic'],
    /(Two-way\s*Audio|Built-in\s*Mic(?:rophone)?|Audio\s*Input|1\s*Audio\s*In)/i
  ) || filler('audio',
    lowerFull.includes('two-way') ? 'Two-Way Audio with Built-in Mic & Speaker' : 'Built-in Mic & Audio Output'
  );

  // 5. Power
  const power = findField(
    lines,
    fullText,
    ['Power\\s*Supply', 'Operating\\s*Power', 'Power\\s*Consumption', 'Power', 'Voltage', 'PoE'],
    /(PoE\+?|12V\s*DC|24V\s*AC|Power\s*over\s*Ethernet)/i
  ) || filler('power',
    'PoE (Power over Ethernet) / 12V DC'
  );

  // 6. Casing
  const casing = findField(
    lines,
    fullText,
    ['Ingress\\s*Protection', 'Protection(?:\s*Level)?', 'IP\\s*Rating', 'Housing', 'Casing', 'Enclosure', 'Material'],
    /(IP6[5-8](?:\s*Weatherproof)?|IK10(?:\s*Vandal-proof)?|Weatherproof\s*Metal\s*Housing)/i
  ) || filler('casing',
    'IP66 Weatherproof Aluminum Housing'
  );

  // 7. Description
  let description = findField(
    lines,
    fullText,
    ['Overview', 'Product\\s*Overview', 'Features', 'Key\\s*Features', 'Description'],
    null,
    ''
  );

  if (!description) {
    const featureLines = lines.filter(l => 
      l.length > 20 && 
      (l.startsWith('•') || l.startsWith('-') || l.startsWith('*') || 
       /^(high|smart|supports|efficient|clear|water|built|advanced|color|panoramic)/i.test(l))
    );
    if (featureLines.length > 0) {
      description = featureLines.slice(0, 3).map(l => l.replace(/^[•\-\*]\s*/, '')).join('. ') + '.';
    } else {
      filledIn.push('description'); // a stray line or template, not a stated description
      const summaryLine = lines.find(l => l.length > 35 && !l.includes(':'));
      if (summaryLine) {
        description = cleanText(summaryLine);
      } else {
        description = `${fallbackModel || 'High performance'} security camera offering ${resolution} video with ${nightVision}.`;
      }
    }
  }

  return {
    resolution,
    sensor,
    nightVision,
    audio,
    power,
    casing,
    description,
    filledIn
  };
}

/**
 * Primary PDF Datasheet Parser for Lookman Admin Panel
 * Fetches:
 * - Product image alone without any background (transparent PNG)
 * - The one line of the image / title
 * - All text extracted from the PDF (model, specs, description, fullText)
 * @param {File} file - Browser File object (.pdf)
 * @returns {Promise<Array<Object>>} Extracted product objects ready for Admin preview & DB persistence
 */
export async function parsePdfDatasheet(file, brand) {
  if (!file) throw new Error('No PDF file provided');

  const arrayBuffer = await file.arrayBuffer();

  // Read base64 data URL for retention & direct viewing
  const pdfBase64 = await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error(`Could not read the PDF file "${file.name}".`));
    reader.readAsDataURL(file);
  });
  if (!pdfBase64) throw new Error(`Could not attach the PDF file "${file.name}".`);

  const loadingTask = pdfjsLib.getDocument({
    data: arrayBuffer,
    useSystemFonts: true,
    isEvalSupported: false
  });

  const pdfDoc = await loadingTask.promise;
  const numPages = pdfDoc.numPages;

  // "XH4TM-60CQ (1).pdf" is a second download of XH4TM-60CQ
  const fileNameBase = file.name.replace(/\.[^/.]+$/, '').replace(/\s+\(\d+\)$/, '').trim();
  const pagesData = [];
  let textReader = null;

  // 1. Extract text and isolate clean product images without background from each page
  for (let pageNum = 1; pageNum <= Math.min(numPages, 20); pageNum++) {
    const page = await pdfDoc.getPage(pageNum);
    const textContent = await page.getTextContent();
    
    // Group text items by Y position to reconstruct natural lines
    const lineMap = new Map();
    for (const item of textContent.items) {
      if (!item.str || !item.str.trim()) continue;
      const y = Math.round((item.transform ? item.transform[5] : 0) / 4) * 4;
      if (!lineMap.has(y)) lineMap.set(y, []);
      lineMap.get(y).push(item.str);
    }

    // Sort descending by Y (top of page down to bottom)
    const sortedY = Array.from(lineMap.keys()).sort((a, b) => b - a);
    let lines = sortedY.map(y => cleanText(lineMap.get(y).join(' '))).filter(Boolean);
    const scanned = !lines.length;
    if (scanned) {
      textReader ||= await createTextReader();
      lines = await readPageLines(textReader, page);
    }

    // Isolate product image alone without any background
    const { image: pageImage, rendered } = await extractIsolatedProductImage(page);

    pagesData.push({
      pageNum,
      lines,
      fullText: lines.join('\n'),
      pageImage,
      rendered,
      scanned
    });
  }
  await textReader?.terminate();
  const scanned = pagesData.every(page => page.scanned);

  // 2. Identify products in the extracted content
  const detectedProducts = [];

  const isModelCode = (str) => {
    if (!str || str.length < 3 || str.length > 35) return false;
    const clean = str.replace(/[^A-Za-z0-9\-_/()]/g, '');
    if (!/[0-9]/.test(clean) || !/[A-Za-z]/.test(clean)) return false;
    return /^(?:CO-|CO_|SIP|SHD|SNVR|SXVR|DS-|CP-|IPC-|NVR-|XVR-|HAC-|DH-|LK-|LM-|CCTV|CAM)/i.test(clean) ||
           /^[A-Z]{2,4}[-_][A-Z0-9\-_()]{3,20}$/i.test(clean) ||
           /^[A-Z]{1,3}\d[A-Z]{0,4}[-_]\d{2}[A-Z0-9]{0,8}$/i.test(clean);
  };

  const findExplicitModel = (lines, defaultName) => {
    // Prefer a labeled model over incidental model-like codes in specifications.
    const labeledModel = findLabeledModel(lines);
    if (labeledModel) return labeledModel;

    // Check for Color On model code pattern anywhere in the lines
    for (const line of lines) {
      const coMatch = line.match(/\b(CO-[A-Za-z0-9\-_]{2,25}(?:\([A-Za-z0-9]{1,4}\))?)/i);
      if (coMatch && coMatch[1]) {
        return cleanText(coMatch[1]);
      }
    }

    for (let i = 0; i < Math.min(lines.length, 8); i++) {
      const words = lines[i].split(/\s+/);
      for (const w of words) {
        if (isModelCode(w)) return w.replace(/[:,\(\)]/g, '').trim();
      }
    }
    if (isModelCode(fileNameBase)) {
      return fileNameBase;
    }
    return defaultName;
  };

  const findLabeledModel = (lines) => {
    for (const line of lines) {
      const match = line.match(/(?:Model(?:\s*No\.?|\s*Number)?|Item(?:\s*Code)?|Part\s*Number|P\/N|Product\s*Code)\s*[:\-–—]?\s*([A-Za-z0-9][A-Za-z0-9\-_/()]{2,34})/i);
      if (match && isModelCode(match[1])) return cleanText(match[1]);
    }
    return '';
  };

  // The Color On category names belong to Color On's catalogue only
  const madeUpTitle = (model, resolution, category) =>
    [model, '-', resolution, (brand || 'Color On') === 'Color On' ? category : '', 'Surveillance Hardware'].filter(Boolean).join(' ');

  // Helper to find the prominent "one line of the image / title"
  const findOneLineTitle = (lines, model, category, resolution) => {
    const isBrandOrHeader = (low) => 
      /^[*•\-]/.test(low) ||
      low.includes('surveillance systems') ||
      low.includes('advanced surveillance') ||
      low.includes('company') ||
      low.includes('corporation') ||
      low.includes('pvt ltd') ||
      low.includes('limited') ||
      low.includes('datasheet') ||
      low.startsWith('model') ||
      low.startsWith('product model') ||
      low.startsWith('category') ||
      low.startsWith('specs') ||
      low.startsWith('specification') ||
      low.startsWith('part no') ||
      low.startsWith('max.') ||
      low.startsWith('effective pixels');

    // 1st pass: Look for lines containing camera/ptz/dome/bullet/nvr/dvr that ALSO contain model or resolution or optical zoom
    for (const l of lines.slice(0, 25)) {
      const low = l.toLowerCase();
      if (l.length >= 15 && l.length <= 110 && !isBrandOrHeader(low)) {
        if ((low.includes('camera') || low.includes('ptz') || low.includes('dome') || low.includes('bullet') || low.includes('speed dome') || low.includes('nvr') || low.includes('dvr')) &&
            (low.includes('4k') || low.includes('mp') || low.includes('hd') || low.includes('zoom') || (model && low.includes(model.toLowerCase())))) {
          return cleanText(l);
        }
      }
    }

    // 2nd pass: Any camera/hardware headline line
    for (const l of lines.slice(0, 25)) {
      const low = l.toLowerCase();
      if (l.length >= 15 && l.length <= 110 && !isBrandOrHeader(low)) {
        if (low.includes('camera') || low.includes('speed dome') || low.includes('ptz') || low.includes('bullet') || low.includes('dome') || low.includes('nvr') || low.includes('dvr')) {
          return cleanText(l);
        }
      }
    }

    return '';
  };

  const pageModels = pagesData.map(p => findLabeledModel(p.lines));
  const uniqueModels = Array.from(new Set(pageModels.filter(Boolean)));
  const labeledPageCount = pageModels.filter(Boolean).length;
  const hasMultipleDistinctModels =
    uniqueModels.length > 1 && labeledPageCount >= pagesData.length * 0.7;

  if (hasMultipleDistinctModels) {
    const modelPages = new Map();
    pagesData.forEach((page, idx) => {
      const model = pageModels[idx];
      if (!model) return;
      const key = model.toLowerCase();
      if (!modelPages.has(key)) modelPages.set(key, { model, pages: [] });
      modelPages.get(key).pages.push(page);
    });

    Array.from(modelPages.values()).forEach(({ model, pages }, idx) => {
      const lines = pages.flatMap(page => page.lines);
      const fullText = lines.join('\n');
      const category = detectCategory(fullText, model);
      const specs = extractSpecsFromLines(lines, model);
      const headline = scanned ? '' : findOneLineTitle(lines, model, category, specs.resolution);
      const oneLineTitle = headline || madeUpTitle(model, specs.resolution, category);
      const imagePage = pages.find(page => page.pageImage);
      const pageImage = imagePage?.pageImage || '';
      const imageToUse = pageImage || autoDetectProductImage(model, category);
      const code = resolveProductCode({ brand, model, title: oneLineTitle, description: specs.description, category });
      const resolvedName = resolveProductName({ model, title: oneLineTitle });

      detectedProducts.push({
        id: `pdf_${Date.now()}_${idx}`,
        model: code,
        productCode: code,
        filledIn: ['category', ...specs.filledIn, ...(headline ? [] : ['name', 'title']), ...(code === model ? [] : ['productCode'])],
        name: resolvedName,
        title: oneLineTitle, // The one line of the image / product
        category,
        image: imageToUse, // Product image alone without background (transparent PNG)
        renderedImage: imagePage?.rendered ? pageImage : undefined, // a page snapshot, not an embedded photo
        resolution: specs.resolution,
        sensor: specs.sensor,
        nightVision: specs.nightVision,
        audio: specs.audio,
        power: specs.power,
        casing: specs.casing,
        description: specs.description,
        fullText,
        rawImageGiven: pageImage ? `Transparent Product PNG (Page ${pages[0].pageNum})` : `Lookman Render (${code})`,
        imageSource: pageImage ? 'pdf_transparent' : 'default_render',
        hasImage: Boolean(imageToUse),
        datasheetPdf: pdfBase64,
        datasheetPdfName: file.name,
        sourceType: 'pdf_datasheet',
        price: 0
      });
    });
  } else {
    const combinedLines = pagesData.flatMap(p => p.lines);
    const combinedText = combinedLines.join('\n');
    // A file named after its model is more reliable than a code read from a picture
    const model = scanned && isModelCode(fileNameBase) ? fileNameBase : findExplicitModel(combinedLines, fileNameBase);
    const category = detectCategory(combinedText, model);
    const specs = extractSpecsFromLines(combinedLines, model);
    const headline = scanned ? '' : findOneLineTitle(combinedLines, model, category, specs.resolution);
    const oneLineTitle = headline || madeUpTitle(model, specs.resolution, category);
    const primaryImage = pagesData[0]?.pageImage || '';
    const imageToUse = primaryImage || autoDetectProductImage(model, category);
    const code = resolveProductCode({ brand, model: model || fileNameBase, title: oneLineTitle, description: specs.description, category });
    const resolvedName = resolveProductName({ model: model || fileNameBase, title: oneLineTitle });

    detectedProducts.push({
      id: `pdf_${Date.now()}_0`,
      model: code,
      productCode: code,
      filledIn: ['category', ...specs.filledIn, ...(headline ? [] : ['name', 'title']), ...(code === (model || fileNameBase) ? [] : ['productCode'])],
      name: resolvedName,
      title: oneLineTitle, // The one line of the image / product
      category,
      image: imageToUse, // Product image alone without background (transparent PNG)
      renderedImage: pagesData[0]?.rendered ? primaryImage : undefined, // a page snapshot, not an embedded photo
      resolution: specs.resolution,
      sensor: specs.sensor,
      nightVision: specs.nightVision,
      audio: specs.audio,
      power: specs.power,
      casing: specs.casing,
      description: specs.description,
      fullText: combinedText, // All the text fetched from the PDF
      rawImageGiven: primaryImage ? `${file.name} (Isolated Transparent Product)` : `Lookman Render (${code})`,
      imageSource: primaryImage ? 'pdf_transparent' : 'default_render',
      hasImage: Boolean(imageToUse),
      datasheetPdf: pdfBase64,
      datasheetPdfName: file.name,
      sourceType: 'pdf_datasheet',
      price: 0
    });
  }

  return detectedProducts;
}
