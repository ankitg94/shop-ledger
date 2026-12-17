export interface WhatsAppSendResult {
  provider: 'callmebot' | 'twilio' | 'meta' | 'custom';
}

export type WhatsAppSenderFn = (
  phoneDigits: string,
  message: string,
) => Promise<WhatsAppSendResult>;

export function normalizePhoneDigits(
  raw: string,
  defaultCountryCode = '91',
): string {
  let digits = raw.replace(/\D/g, '');
  if (digits.length === 11 && digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  if (digits.length === 10) {
    digits = `${defaultCountryCode}${digits}`;
  }
  return digits;
}

export function maskPhoneNumber(raw: string): string {
  const digits = normalizePhoneDigits(raw);
  if (digits.length <= 4) return '••••';
  return `${'•'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function isWhatsAppConfigured(): boolean {
  return Boolean(
    process.env.CALLMEBOT_APIKEY?.trim() ||
      (process.env.TWILIO_ACCOUNT_SID?.trim() &&
        process.env.TWILIO_AUTH_TOKEN?.trim() &&
        process.env.TWILIO_WHATSAPP_FROM?.trim()) ||
      (process.env.WHATSAPP_CLOUD_TOKEN?.trim() &&
        process.env.WHATSAPP_PHONE_NUMBER_ID?.trim()),
  );
}

export async function sendWhatsAppMessage(
  phoneRaw: string,
  message: string,
): Promise<WhatsAppSendResult> {
  const digits = normalizePhoneDigits(phoneRaw);
  if (digits.length < 10) {
    throw new Error(
      'Owner WhatsApp number is not configured or invalid (include country code, e.g. 9198XXXXXXXX).',
    );
  }

  // 1. CallMeBot (free personal WhatsApp bot)
  const callMeBotKey = process.env.CALLMEBOT_APIKEY?.trim();
  if (callMeBotKey) {
    const url = `https://api.callmebot.com/whatsapp.php?phone=${encodeURIComponent(`+${digits}`)}&text=${encodeURIComponent(message)}&apikey=${encodeURIComponent(callMeBotKey)}`;
    const res = await fetch(url);
    const body = await res.text();
    if (!res.ok || body.toLowerCase().includes('error')) {
      throw new Error(`CallMeBot WhatsApp error: ${body.slice(0, 160)}`);
    }
    return { provider: 'callmebot' };
  }

  // 2. Twilio WhatsApp API
  const twilioSid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const twilioToken = process.env.TWILIO_AUTH_TOKEN?.trim();
  const twilioFrom = process.env.TWILIO_WHATSAPP_FROM?.trim();
  if (twilioSid && twilioToken && twilioFrom) {
    const fromVal = twilioFrom.startsWith('whatsapp:')
      ? twilioFrom
      : `whatsapp:+${normalizePhoneDigits(twilioFrom)}`;
    const toVal = `whatsapp:+${digits}`;
    const auth = Buffer.from(`${twilioSid}:${twilioToken}`).toString('base64');
    const form = new URLSearchParams({
      From: fromVal,
      To: toVal,
      Body: message,
    });
    const res = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(twilioSid)}/Messages.json`,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: form.toString(),
      },
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Twilio WhatsApp error: ${errText.slice(0, 180)}`);
    }
    return { provider: 'twilio' };
  }

  // 3. Meta WhatsApp Cloud API
  const metaToken = process.env.WHATSAPP_CLOUD_TOKEN?.trim();
  const metaPhoneId = process.env.WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (metaToken && metaPhoneId) {
    const res = await fetch(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(metaPhoneId)}/messages`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${metaToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          to: digits,
          type: 'text',
          text: { body: message },
        }),
      },
    );
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Meta WhatsApp API error: ${errText.slice(0, 180)}`);
    }
    return { provider: 'meta' };
  }

  throw new Error(
    'WhatsApp sender is not configured on the server yet. Set CALLMEBOT_APIKEY (or Twilio / Meta WhatsApp API keys) in Render Environment Variables.',
  );
}
