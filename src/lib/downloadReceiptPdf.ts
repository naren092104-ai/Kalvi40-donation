function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 5 &&
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d // -
  );
}

function decodeBase64ToBytes(base64: string): Uint8Array {
  const binary = window.atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function triggerBlobDownload(bytes: Uint8Array, fileName: string) {
  const safeCopy = new Uint8Array(bytes.byteLength);
  safeCopy.set(bytes);
  const blob = new Blob([safeCopy.buffer], { type: 'application/pdf' });
  const objUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objUrl;
  anchor.download = fileName;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(objUrl);
  }, 30_000);
}

export async function downloadReceiptPdf(params: {
  receiptNumber: string;
  receiptToken?: string | null;
  adminToken?: string | null;
}): Promise<void> {
  const { receiptNumber, receiptToken, adminToken } = params;
  const safeFileName = `KALVI40_Donation_Receipt_${receiptNumber.replace(/[^A-Za-z0-9_-]/g, '')}.pdf`;

  const headers: Record<string, string> = {};
  if (adminToken) {
    headers.Authorization = `Bearer ${adminToken}`;
  }

  const baseQs = new URLSearchParams();
  if (receiptToken) {
    baseQs.set('token', receiptToken);
  }

  const binaryUrl = `/api/receipts/${encodeURIComponent(receiptNumber)}/pdf${
    baseQs.toString() ? `?${baseQs.toString()}` : ''
  }`;

  const binaryRes = await fetch(binaryUrl, {
    headers,
    credentials: 'include',
    cache: 'no-store',
  });

  if (binaryRes.ok) {
    const buf = await binaryRes.arrayBuffer();
    const bytes = new Uint8Array(buf);
    if (hasPdfMagicHeader(bytes)) {
      triggerBlobDownload(bytes, safeFileName);
      return;
    }
  } else if (binaryRes.status === 401 || binaryRes.status === 403 || binaryRes.status === 404) {
    const errText = await binaryRes.text().catch(() => '');
    try {
      const errJson = JSON.parse(errText) as { error?: string };
      if (errJson.error) throw new Error(errJson.error);
    } catch (parseErr) {
      if (parseErr instanceof Error && parseErr.message && !parseErr.message.includes('JSON')) {
        throw parseErr;
      }
    }
  }

  // Fallback: fetch base64-encoded PDF inside JSON in case proxy/compression alters raw PDF bytes
  baseQs.set('encoding', 'base64');
  const b64Url = `/api/receipts/${encodeURIComponent(receiptNumber)}/pdf?${baseQs.toString()}`;
  const b64Res = await fetch(b64Url, {
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  const b64Data = (await b64Res.json().catch(() => ({}))) as {
    contentBase64?: string;
    filename?: string;
    error?: string;
  };

  if (!b64Res.ok || !b64Data.contentBase64) {
    throw new Error(b64Data.error || 'Unable to download receipt PDF. Please try again.');
  }

  const bytes = decodeBase64ToBytes(b64Data.contentBase64);
  if (!hasPdfMagicHeader(bytes)) {
    throw new Error('Downloaded file was not a valid PDF document.');
  }

  triggerBlobDownload(bytes, b64Data.filename || safeFileName);
}
