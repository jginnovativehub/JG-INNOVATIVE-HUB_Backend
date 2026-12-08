import crypto from 'crypto';
import Razorpay from 'razorpay';

let cachedClient = null;
let cachedKeyId = null;
let cachedKeySecret = null;

function createConfigError(message) {
  const err = new Error(message);
  err.statusCode = 503;
  return err;
}

/**
 * Return the trimmed public Razorpay key ID or throw 503 when unconfigured.
 */
export function getRazorpayKeyId() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  if (!keyId) {
    throw createConfigError(
      'Razorpay payment gateway is not configured (missing RAZORPAY_KEY_ID).'
    );
  }
  return keyId;
}

/**
 * Lazily instantiate the Razorpay client so server startup does not crash if env vars are absent.
 */
export function getRazorpayClient() {
  const keyId = getRazorpayKeyId();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    throw createConfigError(
      'Razorpay payment gateway is not configured (missing RAZORPAY_KEY_SECRET).'
    );
  }

  if (!cachedClient || cachedKeyId !== keyId || cachedKeySecret !== keySecret) {
    cachedClient = new Razorpay({ key_id: keyId, key_secret: keySecret });
    cachedKeyId = keyId;
    cachedKeySecret = keySecret;
  }

  return cachedClient;
}

/**
 * Verify a Razorpay checkout signature using HMAC-SHA256.
 */
export function verifyRazorpaySignature({ orderId, paymentId, signature }) {
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keySecret) {
    throw createConfigError(
      'Razorpay payment gateway is not configured (missing RAZORPAY_KEY_SECRET).'
    );
  }

  const expectedHex = crypto
    .createHmac('sha256', keySecret)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedHex, 'utf8');
  const actualBuf = Buffer.from(String(signature || ''), 'utf8');
  if (expectedBuf.length !== actualBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}
