import QRCode from 'qrcode';
import { asset } from '~/utils/asset';
import type { FrameId } from '~/utils/frames';

export interface QrDeliveryResult {
  qrDataUrl: string;
  pickupUrl: string;
  mode: 'cloud' | 'preview';
}

export async function createQrDelivery(params: {
  framedDataUrl: string;
  frame: FrameId;
  poseCount: 1 | 3;
}): Promise<QrDeliveryResult> {
  const apiUrl = (import.meta.env.PUBLIC_PHOTO_API_URL || '').trim().replace(/\/$/, '');
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const pickupBase = `${origin}${asset('/foto/')}`;

  let pickupUrl = `${pickupBase}?demo=1&frame=${encodeURIComponent(params.frame)}&poses=${params.poseCount}`;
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
          pickupUrl = `${pickupBase}?id=${encodeURIComponent(data.id)}&poses=${params.poseCount}`;
          mode = 'cloud';
        }
      }
    } catch {
      // Fall back to preview QR if offline or API unavailable
    }
  }

  const qrDataUrl = await QRCode.toDataURL(pickupUrl, {
    width: 480,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#3F1A20',
      light: '#FBF7F4',
    },
  });

  return { qrDataUrl, pickupUrl, mode };
}
