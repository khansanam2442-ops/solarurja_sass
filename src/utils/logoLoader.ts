import { SOLAR_URJA_LOGO_ASPECT_RATIO, SOLAR_URJA_LOGO_BASE64 } from './logoData';

export const DEFAULT_LOGO_URL = '/assets/branding/solar-urja-erp-logo.png';

export interface LoadedPdfLogo {
  dataUrl: string;
  format: 'PNG' | 'JPEG';
  aspectRatio: number;
}

const DEFAULT_PDF_LOGO: LoadedPdfLogo = {
  dataUrl: SOLAR_URJA_LOGO_BASE64,
  format: 'PNG',
  aspectRatio: SOLAR_URJA_LOGO_ASPECT_RATIO
};

const pdfLogoCache = new Map<string, LoadedPdfLogo>();

/**
 * Returns a safe, renderable logo URL with fallback to default SOLAR URJA ERP logo.
 * Blocks unsafe schemes such as javascript:, vbscript:, or arbitrary HTML data URLs.
 */
export function resolveTenantLogoUrl(rawUrl?: string | null): string {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return DEFAULT_LOGO_URL;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
    return DEFAULT_LOGO_URL;
  }
  if (lower.startsWith('data:')) {
    if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(trimmed)) {
      return trimmed;
    }
    return DEFAULT_LOGO_URL;
  }
  return trimmed;
}

/**
 * True when the organization has configured a custom logo distinct from the default Solar Urja logo.
 */
export function isCustomLogoUrl(rawUrl?: string | null): boolean {
  const resolved = resolveTenantLogoUrl(rawUrl);
  return resolved !== DEFAULT_LOGO_URL && !resolved.endsWith('/logo-dark.png');
}

function renderBlobToPngDataUrl(blob: Blob): Promise<LoadedPdfLogo> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 1;
        const h = img.naturalHeight || img.height || 1;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          reject(new Error('Canvas context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL('image/png');
        URL.revokeObjectURL(objectUrl);
        resolve({
          dataUrl,
          format: 'PNG',
          aspectRatio: w / h
        });
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Failed to decode logo image'));
    };
    img.src = objectUrl;
  });
}

/**
 * Loads the organization's logo as a PNG data URL with aspect ratio for jsPDF rendering.
 * Falls back cleanly to the embedded default Solar Urja logo when unset or unreachable.
 */
export async function loadLogoForPdf(rawUrl?: string | null): Promise<LoadedPdfLogo> {
  const resolved = resolveTenantLogoUrl(rawUrl);
  if (!isCustomLogoUrl(resolved)) {
    return DEFAULT_PDF_LOGO;
  }

  const cached = pdfLogoCache.get(resolved);
  if (cached) return cached;

  try {
    if (resolved.toLowerCase().startsWith('data:image/')) {
      const res = await fetch(resolved);
      const blob = await res.blob();
      const loaded = await renderBlobToPngDataUrl(blob);
      pdfLogoCache.set(resolved, loaded);
      return loaded;
    }

    const res = await fetch(resolved, {
      credentials: 'include',
      mode: 'cors'
    });
    if (!res.ok) {
      return DEFAULT_PDF_LOGO;
    }
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') || blob.type === 'image/svg+xml') {
      return DEFAULT_PDF_LOGO;
    }
    const loaded = await renderBlobToPngDataUrl(blob);
    // Keep cache bounded
    if (pdfLogoCache.size > 20) {
      const firstKey = pdfLogoCache.keys().next().value;
      if (firstKey) pdfLogoCache.delete(firstKey);
    }
    pdfLogoCache.set(resolved, loaded);
    return loaded;
  } catch {
    return DEFAULT_PDF_LOGO;
  }
}

/**
 * Draws the logo inside the bounding box (maxW x maxH) while preserving its natural aspect ratio.
 */
export function drawBrandLogoInPdf(
  doc: any,
  logo: LoadedPdfLogo | null | undefined,
  x: number,
  y: number,
  maxW: number,
  maxH: number,
  alias = 'company_brand_logo'
): { width: number; height: number } {
  const resolved = logo && logo.dataUrl ? logo : DEFAULT_PDF_LOGO;
  const ratio = resolved.aspectRatio > 0 ? resolved.aspectRatio : DEFAULT_PDF_LOGO.aspectRatio;

  let drawW = maxW;
  let drawH = drawW / ratio;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * ratio;
  }

  const offsetY = y + (maxH - drawH) / 2;
  doc.addImage(resolved.dataUrl, resolved.format, x, offsetY, drawW, drawH, alias, 'FAST');
  return { width: drawW, height: drawH };
}
