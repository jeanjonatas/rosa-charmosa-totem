import QRCode from 'qrcode';
import { asset } from '~/utils/asset';
import type { FrameId } from '~/utils/frames';

export interface QrDeliveryResult {
  qrDataUrl: string;
  pickupUrl: string;
  mode: 'cloud' | 'preview';
}

/**
 * Uploads the framed photo if PUBLIC_PHOTO_API_URL (Cloudflare Pages + R2) is configured,
 * or generates a scannable preview QR pointing to /foto/ on GitHub Pages so the full
 * Totem -> Scan QR -> Phone flow can be tested immediately.
 */
export async function createQrDelivery(params: {
  framedDataUrl: string;
  frame: FrameId;
  occasion: string;
}): Promise<QrDeliveryResult> {
  const apiUrl = (import.meta.env.PUBLIC_PHOTO_API_URL || '').trim().replace(/\/$/, '');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pickupBase = `${origin}${asset('/foto/')}`;

  let pickupUrl = `${pickupBase}?demo=1&frame=${encodeURIComponent(params.frame)}&occasion=${encodeURIComponent(params.occasion)}`;
  let mode: 'cloud' | 'preview' = 'preview';

  if (apiUrl) {
    try {
      const blobRes = await fetch(params.framedDataUrl);
      const blob = await blobRes.blob();
      const uploadRes = await fetch(`${apiUrl}/photos`, {
        method: 'POST',
        headers: { 'Content-Type': 'image/png' },
        body: blob,
      });
      if (uploadRes.ok) {
        const data = (await uploadRes.json()) as { id?: string };
        if (data.id) {
          pickupUrl = `${pickupBase}?id=${encodeURIComponent(data.id)}`;
          mode = 'cloud';
        }
      }
    } catch {
      // Gracefully fall back to preview QR if offline or API unavailable
    }
  }

  const qrDataUrl = await QRCode.toDataURL(pickupUrl, {
    width: 420,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#3F1A20',
      light: '#FBF7F4',
    },
  });

  return { qrDataUrl, pickupUrl, mode };
}
