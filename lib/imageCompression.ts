export interface CompressedImageResult {
  file: File;
  dataUrl: string;
  previewUrl: string;
  originalSize: number;
  compressedSize: number;
  width: number;
  height: number;
}

/**
 * Đọc cờ xoay EXIF (Tag 0x0112) từ mảng byte đầu ảnh JPEG (trả về 1..8, mặc định 1).
 */
export function readJpegExifOrientation(bytes: Uint8Array): number {
  if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return 1;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 2;

  while (offset + 4 < bytes.length) {
    if (bytes[offset] !== 0xff) break;
    const marker = bytes[offset + 1];
    offset += 2;

    if (marker === 0xda || marker === 0xd9) break;
    if (offset + 2 > bytes.length) break;
    const segLen = view.getUint16(offset, false);
    if (segLen < 2 || offset + segLen > bytes.length) break;

    // APP1 = 0xE1 ("Exif\0\0")
    if (marker === 0xe1 && segLen >= 16) {
      const header =
        String.fromCharCode(bytes[offset + 2], bytes[offset + 3], bytes[offset + 4], bytes[offset + 5]);
      if (header === 'Exif') {
        const tiffStart = offset + 8;
        if (tiffStart + 8 <= bytes.length) {
          const byteOrder = view.getUint16(tiffStart, false);
          const littleEndian = byteOrder === 0x4949; // 'II'
          if (littleEndian || byteOrder === 0x4d4d) {
            const firstIfdOffset = view.getUint32(tiffStart + 4, littleEndian);
            const ifdStart = tiffStart + firstIfdOffset;
            if (ifdStart + 2 <= bytes.length) {
              const entries = view.getUint16(ifdStart, littleEndian);
              for (let i = 0; i < entries; i += 1) {
                const entryPos = ifdStart + 2 + i * 12;
                if (entryPos + 12 > bytes.length) break;
                const tag = view.getUint16(entryPos, littleEndian);
                if (tag === 0x0112) {
                  const orientation = view.getUint16(entryPos + 8, littleEndian);
                  return orientation >= 1 && orientation <= 8 ? orientation : 1;
                }
              }
            }
          }
        }
      }
    }
    offset += segLen;
  }

  return 1;
}

function loadImageFromBlob(blob: Blob, label = 'image'): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Không thể đọc ảnh ${label}`));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error('Không thể nén ảnh bằng Canvas'));
          return;
        }
        resolve(blob);
      },
      'image/jpeg',
      quality
    );
  });
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Không thể chuyển ảnh nén sang Base64'));
      }
    };
    reader.onerror = () => reject(new Error('Lỗi đọc dữ liệu ảnh nén'));
    reader.readAsDataURL(blob);
  });
}

async function resolveInputAsBlob(
  fileOrBase64: File | string
): Promise<{ blob: Blob; fileName: string; originalSize: number }> {
  if (typeof fileOrBase64 !== 'string') {
    if (!fileOrBase64.type.startsWith('image/')) {
      throw new Error('Vui lòng chỉ chọn tệp hình ảnh (.jpg, .png, .webp)');
    }
    return {
      blob: fileOrBase64,
      fileName: fileOrBase64.name || 'bai-lam.jpg',
      originalSize: fileOrBase64.size,
    };
  }

  const trimmed = fileOrBase64.trim();
  if (!trimmed) {
    throw new Error('Chuỗi ảnh đầu vào rỗng.');
  }

  const response = await fetch(trimmed);
  if (!response.ok) {
    throw new Error(`Không thể tải dữ liệu ảnh (HTTP ${response.status}).`);
  }
  const blob = await response.blob();
  if (blob.type && !blob.type.startsWith('image/')) {
    throw new Error('Dữ liệu đầu vào không phải hình ảnh hợp lệ.');
  }
  return {
    blob,
    fileName: 'bai-lam.jpg',
    originalSize: blob.size,
  };
}

function applyExifCanvasTransform(
  ctx: CanvasRenderingContext2D,
  orientation: number,
  drawW: number,
  drawH: number
) {
  switch (orientation) {
    case 2:
      ctx.transform(-1, 0, 0, 1, drawW, 0);
      break;
    case 3:
      ctx.transform(-1, 0, 0, -1, drawW, drawH);
      break;
    case 4:
      ctx.transform(1, 0, 0, -1, 0, drawH);
      break;
    case 5:
      ctx.transform(0, 1, 1, 0, 0, 0);
      break;
    case 6:
      ctx.transform(0, 1, -1, 0, drawH, 0);
      break;
    case 7:
      ctx.transform(0, -1, -1, 0, drawH, drawW);
      break;
    case 8:
      ctx.transform(0, -1, 1, 0, 0, drawW);
      break;
    default:
      break;
  }
}

/**
 * Tầng 1 chống quá tải: Tự động nén & xoay đúng chiều EXIF ảnh chụp bài làm viết tay trước khi gửi AI.
 * - Hỗ trợ cả File lẫn chuỗi Base64 / URL
 * - Xoay đúng chiều EXIF, thu gọn chiều rộng tối đa về 1280px (giữ nguyên độ sắc nét chữ viết tay)
 * - Xuất JPEG chất lượng 0.82 (giảm ~4MB xuống ~150KB, tránh tràn payload 413 và tiết kiệm token)
 */
export async function compressHandwritingImage(
  fileOrBase64: File | string,
  maxWidth = 1280,
  quality = 0.82
): Promise<CompressedImageResult> {
  const { blob, fileName, originalSize } = await resolveInputAsBlob(fileOrBase64);

  const headSlice = await blob.slice(0, 65536).arrayBuffer();
  const orientation = readJpegExifOrientation(new Uint8Array(headSlice));

  // Sử dụng createImageBitmap với imageOrientation: 'none' (khi hỗ trợ) để tránh xoay đúp 2 lần
  let sourceDrawable: CanvasImageSource;
  let rawW = 0;
  let rawH = 0;
  let applyManualOrientation = orientation > 1;
  let bitmapToClose: ImageBitmap | null = null;

  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(blob, { imageOrientation: 'none' });
      sourceDrawable = bmp;
      bitmapToClose = bmp;
      rawW = bmp.width;
      rawH = bmp.height;
    } catch {
      const img = await loadImageFromBlob(blob, fileName);
      sourceDrawable = img;
      rawW = img.naturalWidth || img.width;
      rawH = img.naturalHeight || img.height;
      // Trình duyệt hiện đại đã tự xoay <img> theo EXIF trước khi drawImage
      applyManualOrientation = false;
    }
  } else {
    const img = await loadImageFromBlob(blob, fileName);
    sourceDrawable = img;
    rawW = img.naturalWidth || img.width;
    rawH = img.naturalHeight || img.height;
    applyManualOrientation = false;
  }

  try {
    const swapsAxes = applyManualOrientation && orientation >= 5 && orientation <= 8;
    const orientedW = swapsAxes ? rawH : rawW;
    const orientedH = swapsAxes ? rawW : rawH;

    let targetW = Math.max(1, orientedW);
    let targetH = Math.max(1, orientedH);

    if (targetW > maxWidth) {
      targetH = Math.max(1, Math.round((targetH * maxWidth) / targetW));
      targetW = maxWidth;
    }

    const maxHeight = 2048;
    if (targetH > maxHeight) {
      targetW = Math.max(1, Math.round((targetW * maxHeight) / targetH));
      targetH = maxHeight;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas 2D');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    if (applyManualOrientation) {
      const drawW = swapsAxes ? targetH : targetW;
      const drawH = swapsAxes ? targetW : targetH;
      applyExifCanvasTransform(ctx, orientation, drawW, drawH);
      ctx.drawImage(sourceDrawable, 0, 0, drawW, drawH);
    } else {
      ctx.drawImage(sourceDrawable, 0, 0, targetW, targetH);
    }
    ctx.restore();

    const outBlob = await canvasToBlob(canvas, quality);
    const dataUrl = await blobToDataUrl(outBlob);

    const baseName = fileName.replace(/\.[^.]+$/, '') || 'bai-lam';
    const compressedFile = new File([outBlob], `${baseName}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
    const previewUrl = URL.createObjectURL(compressedFile);

    return {
      file: compressedFile,
      dataUrl,
      previewUrl,
      originalSize,
      compressedSize: compressedFile.size,
      width: targetW,
      height: targetH,
    };
  } finally {
    if (bitmapToClose) {
      bitmapToClose.close();
    }
  }
}

export async function compressHandwritingToBase64(
  fileOrBase64: File | string,
  maxWidth = 1280,
  quality = 0.82
): Promise<string> {
  const result = await compressHandwritingImage(fileOrBase64, maxWidth, quality);
  URL.revokeObjectURL(result.previewUrl);
  return result.dataUrl;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
