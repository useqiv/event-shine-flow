/**
 * Compresses an image file to a target size while maintaining visual quality.
 * Shrinks large dimensions, but never drops quality below minQuality.
 */

export interface CompressImageOptions {
  targetSizeKB?: number;
  /** Skip compression when file is already under this size (KB) */
  skipIfUnderKB?: number;
  initialQuality?: number;
  /** Floor for WebP quality — never go below this even if over target size */
  minQuality?: number;
  maxDimension?: number;
  minDimension?: number;
}

export const BLOG_IMAGE_COMPRESS_OPTIONS: CompressImageOptions = {
  targetSizeKB: 2048,
  skipIfUnderKB: 4096,
  initialQuality: 0.92,
  minQuality: 0.85,
  maxDimension: 3840,
  minDimension: 800,
};

/**
 * Contestant portraits are shown on voting grids at card size, but the same
 * file is also the detail photo. Cap long-edge at 1400px and about 160KB
 * while keeping a high quality floor so the portrait still looks sharp.
 * Files already under 180KB are stored as uploaded.
 */
export const CONTESTANT_IMAGE_COMPRESS_OPTIONS: CompressImageOptions = {
  targetSizeKB: 160,
  skipIfUnderKB: 180,
  initialQuality: 0.88,
  minQuality: 0.82,
  maxDimension: 1400,
  minDimension: 960,
};

/**
 * Seconds. Upload names are unique and the file at that path is never replaced,
 * so browsers can keep it for a year instead of re-downloading after an hour.
 */
export const PUBLIC_IMAGE_CACHE_CONTROL = '31536000';

const DEFAULT_OPTIONS: Required<CompressImageOptions> = {
  targetSizeKB: 600,
  skipIfUnderKB: 700,
  initialQuality: 0.9,
  minQuality: 0.82,
  maxDimension: 1600,
  minDimension: 600,
};

function resolveOptions(options?: number | CompressImageOptions): Required<CompressImageOptions> {
  if (typeof options === 'number') {
    return { ...DEFAULT_OPTIONS, targetSizeKB: options, skipIfUnderKB: options };
  }
  return { ...DEFAULT_OPTIONS, ...options };
}

export async function compressImage(
  file: File,
  options?: number | CompressImageOptions
): Promise<Blob> {
  const opts = resolveOptions(options);

  if (file.size <= opts.skipIfUnderKB * 1024) {
    return file;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = async () => {
      try {
        const result = await compressToTargetSize(img, file, opts);
        resolve(result);
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(img.src);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(img.src);
      reject(new Error('Failed to load image'));
    };

    img.src = URL.createObjectURL(file);
  });
}

async function compressToTargetSize(
  img: HTMLImageElement,
  originalFile: File,
  opts: Required<CompressImageOptions>
): Promise<Blob> {
  const targetBytes = opts.targetSizeKB * 1024;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    throw new Error('Could not get canvas context');
  }

  let width = img.width;
  let height = img.height;

  // Only downscale when over maxDimension — do not pre-shrink from original
  // file size (phone JPEGs are often large on disk but compress well as WebP).
  const maxDim = opts.maxDimension;
  if (width > maxDim || height > maxDim) {
    if (width >= height) {
      height = Math.round((maxDim / width) * height);
      width = maxDim;
    } else {
      width = Math.round((maxDim / height) * width);
      height = maxDim;
    }
  }

  const minDimension = opts.minDimension;
  const minQuality = opts.minQuality;
  let quality = opts.initialQuality;
  let blob: Blob | null = null;
  let attempts = 0;
  const maxAttempts = 10;

  while (attempts < maxAttempts) {
    canvas.width = width;
    canvas.height = height;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    blob = await canvasToBlob(canvas, 'image/webp', quality);

    if (!blob) {
      throw new Error('Failed to compress image');
    }

    if (blob.size <= targetBytes) {
      break;
    }

    // Mild quality nudge first, then shrink size — never crush below minQuality.
    if (quality > minQuality + 0.02) {
      quality = Math.max(minQuality, quality - 0.03);
    } else if (width > minDimension && height > minDimension) {
      quality = minQuality;
      width = Math.round(width * 0.9);
      height = Math.round(height * 0.9);
    } else {
      // Already at quality + size floor — keep looking good over hitting target.
      quality = minQuality;
      break;
    }

    attempts++;
  }

  return blob || originalFile;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob(resolve, type, quality);
  });
}

export function getCompressedExtension(originalFile: File, compressedBlob: Blob): string {
  if (compressedBlob === originalFile) {
    return originalFile.name.split('.').pop()?.toLowerCase() || 'jpg';
  }
  if (compressedBlob.type === 'image/webp') return 'webp';
  if (compressedBlob.type === 'image/png') return 'png';
  if (compressedBlob.type === 'image/jpeg') return 'jpg';

  return originalFile.name.split('.').pop() || 'jpg';
}
