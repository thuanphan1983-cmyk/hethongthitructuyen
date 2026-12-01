export interface CompressedImageResult {
  file: File;
  previewUrl: string;
  originalSize: number;
  compressedSize: number;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error(`Không thể đọc ảnh ${file.name}`));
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

/**
 * Nén ảnh bài làm tự luận viết tay phía client:
 * - Thu nhỏ chiều rộng tối đa 1280px (giữ nguyên tỷ lệ) và giới hạn chiều cao 1920px
 * - Nén JPEG chất lượng 0.78 (giảm nhẹ về 0.68 nếu vượt 350KB) để tải lên & chấm AI cực nhanh (~180KB)
 */
export async function compressHandwritingImage(
  file: File,
  maxWidth = 1280
): Promise<CompressedImageResult> {
  const originalSize = file.size;

  if (!file.type.startsWith('image/')) {
    throw new Error('Vui lòng chỉ chọn tệp hình ảnh (.jpg, .png, .webp)');
  }

  const img = await loadImageElement(file);
  let targetWidth = img.naturalWidth || img.width;
  let targetHeight = img.naturalHeight || img.height;

  if (targetWidth > maxWidth) {
    targetHeight = Math.round((targetHeight * maxWidth) / targetWidth);
    targetWidth = maxWidth;
  }

  const maxPortraitHeight = 1920;
  if (targetHeight > maxPortraitHeight) {
    targetWidth = Math.round((targetWidth * maxPortraitHeight) / targetHeight);
    targetHeight = maxPortraitHeight;
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetWidth);
  canvas.height = Math.max(1, targetHeight);

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Trình duyệt không hỗ trợ xử lý ảnh Canvas 2D');
  }

  // Nền trắng để tránh ảnh PNG trong suốt bị đen khi xuất JPEG
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  let blob = await canvasToBlob(canvas, 0.78);
  if (blob.size > 350 * 1024) {
    blob = await canvasToBlob(canvas, 0.68);
  }

  const baseName = file.name.replace(/\.[^.]+$/, '') || 'bai-lam';
  const compressedFile = new File([blob], `${baseName}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  });

  const previewUrl = URL.createObjectURL(compressedFile);

  return {
    file: compressedFile,
    previewUrl,
    originalSize,
    compressedSize: compressedFile.size,
  };
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
