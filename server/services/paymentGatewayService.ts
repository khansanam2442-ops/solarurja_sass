import crypto from 'crypto';

export type PaymentGatewayProvider = 'RAZORPAY';
export type PaymentGatewayMode = 'LIVE' | 'TEST' | 'UNKNOWN';

export interface PublicGatewayConfig {
  configured: boolean;
  provider: PaymentGatewayProvider;
  mode: PaymentGatewayMode;
  keyId: string | null;
  webhookConfigured: boolean;
  gstRatePercent: number;
  message?: string;
}

export type PaymentGatewayErrorOrigin = 'RAZORPAY' | 'BACKEND';

export interface SanitizedGatewayErrorDetails {
  code?: string;
  description?: string;
  field?: string;
  reason?: string;
  step?: string;
  source?: string;
}

export interface SanitizedGatewayRequestSummary {
  amountSubunits: number;
  currency: string;
  receipt: string;
  noteKeys: string[];
  mode: PaymentGatewayMode;
  keyIdPrefix: string;
}

export interface CreateGatewayOrderInput {
  amountInr: number;
  amountSubunits?: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string | number | boolean | null | undefined>;
  timeoutMs?: number;
}

export interface GatewayOrderResult {
  provider: PaymentGatewayProvider;
  mode: PaymentGatewayMode;
  gatewayOrderId: string;
  amountSubunits: number;
  currency: string;
  status: string;
  receipt: string;
}

export interface GatewayPaymentDetails {
  id: string;
  orderId: string;
  amountSubunits: number;
  currency: string;
  status: string;
  captured: boolean;
  method?: string;
  errorCode?: string;
  errorDescription?: string;
}

export class PaymentGatewayError extends Error {
  public readonly isGatewayError = true;
  public readonly origin: PaymentGatewayErrorOrigin;
  public readonly statusCode: number;
  public readonly code: string;
  public readonly safeMessage: string;
  public readonly gatewayStatus?: number;
  public readonly gatewayErrorCode?: string;
  public readonly gatewayErrorReason?: string;
  public readonly gatewayError?: SanitizedGatewayErrorDetails;
  public readonly gatewayRequest?: SanitizedGatewayRequestSummary;

  constructor(params: {
    origin?: PaymentGatewayErrorOrigin;
    statusCode: number;
    code: string;
    safeMessage: string;
    logMessage?: string;
    gatewayStatus?: number;
    gatewayErrorCode?: string;
    gatewayErrorReason?: string;
    gatewayError?: SanitizedGatewayErrorDetails;
    gatewayRequest?: SanitizedGatewayRequestSummary;
  }) {
    super(params.logMessage || params.safeMessage);
    this.name = 'PaymentGatewayError';
    this.origin = params.origin || (params.gatewayStatus ? 'RAZORPAY' : 'BACKEND');
    this.statusCode = params.statusCode;
    this.code = params.code;
    this.safeMessage = params.safeMessage;
    this.gatewayStatus = params.gatewayStatus;
    this.gatewayErrorCode = params.gatewayErrorCode || params.gatewayError?.code;
    this.gatewayErrorReason = params.gatewayErrorReason || params.gatewayError?.reason || params.gatewayError?.description;
    this.gatewayError = params.gatewayError;
    this.gatewayRequest = params.gatewayRequest;
  }
}

const RAZORPAY_API_BASE = 'https://api.razorpay.com/v1';
const DEFAULT_ORDER_TIMEOUT_MS = 12_000;
const DEFAULT_FETCH_TIMEOUT_MS = 10_000;
const MAX_INR_SUBUNITS = 5_000_000_000; // ₹5,00,00,000 safety ceiling

function cleanEnv(val?: string | null): string {
  if (!val) return '';
  let cleaned = String(val).trim();
  if ((cleaned.startsWith('"') && cleaned.endsWith('"')) || (cleaned.startsWith("'") && cleaned.endsWith("'"))) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (cleaned.startsWith('${') && cleaned.endsWith('}')) {
    cleaned = cleaned.slice(2, -1).trim();
  }
  if (cleaned === 'undefined' || cleaned === 'null') return '';
  return cleaned;
}

function timingSafeHexEqual(expectedHex: string, actualHex: string): boolean {
  try {
    const a = Buffer.from(String(expectedHex || '').trim().toLowerCase(), 'utf8');
    const b = Buffer.from(String(actualHex || '').trim().toLowerCase(), 'utf8');
    if (a.length === 0 || a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function stripControlChars(input: string): string {
  return String(input || '')
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateUtf8Bytes(input: string, maxBytes: number): string {
  if (Buffer.byteLength(input, 'utf8') <= maxBytes) return input;
  let out = '';
  let used = 0;
  for (const ch of input) {
    const size = Buffer.byteLength(ch, 'utf8');
    if (used + size > maxBytes) break;
    out += ch;
    used += size;
  }
  return out.trim();
}

function sanitizeReceipt(rawReceipt: string): string {
  const cleaned = String(rawReceipt || '')
    .trim()
    .replace(/[^A-Za-z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return cleaned || `SU-ORD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`.slice(0, 40);
}

function sanitizeNotes(notes?: Record<string, string | number | boolean | null | undefined>): Record<string, string> {
  if (!notes || typeof notes !== 'object') return {};
  const out: Record<string, string> = {};
  let count = 0;
  for (const [rawKey, rawVal] of Object.entries(notes)) {
    if (count >= 15) break;
    if (rawVal === undefined || rawVal === null) continue;
    const key = String(rawKey)
      .trim()
      .replace(/[^A-Za-z0-9_-]/g, '_')
      .slice(0, 40);
    if (!key) continue;
    const cleanVal = truncateUtf8Bytes(stripControlChars(String(rawVal)), 250);
    if (!cleanVal) continue;
    out[key] = cleanVal;
    count += 1;
  }
  return out;
}

export function getSubscriptionGstRatePercent(): number {
  const raw = cleanEnv(process.env.SUBSCRIPTION_GST_RATE);
  if (!raw) {
    return 18;
  }
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100) {
    return 18;
  }
  return Number(parsed.toFixed(2));
}

export function computeSubscriptionPricing(subtotalInr: number): {
  subtotal: number;
  gstRate: number;
  gstAmount: number;
  totalAmount: number;
  totalAmountSubunits: number;
} {
  const rawNum = Number(subtotalInr ?? 0);
  if (!Number.isFinite(rawNum) || rawNum < 0) {
    throw new PaymentGatewayError({
      origin: 'BACKEND',
      statusCode: 400,
      code: 'INVALID_PACKAGE_PRICE',
      safeMessage: 'Selected subscription package has an invalid price configuration.'
    });
  }
  const subtotal = Number(rawNum.toFixed(2));
  const gstRate = subtotal > 0 ? getSubscriptionGstRatePercent() : 0;
  const gstAmount = subtotal > 0 ? Number(((subtotal * gstRate) / 100).toFixed(2)) : 0;
  const totalAmount = Number((subtotal + gstAmount).toFixed(2));
  const totalAmountSubunits = Math.round(totalAmount * 100);
  return { subtotal, gstRate, gstAmount, totalAmount, totalAmountSubunits };
}

class PaymentGatewayService {
  private getKeyId(): string {
    return cleanEnv(process.env.RAZORPAY_KEY_ID);
  }

  private getKeySecret(): string {
    return cleanEnv(process.env.RAZORPAY_KEY_SECRET);
  }

  private getWebhookSecret(): string {
    return cleanEnv(process.env.RAZORPAY_WEBHOOK_SECRET);
  }

  private getConfiguredProviderRaw(): string {
    return cleanEnv(process.env.PAYMENT_GATEWAY_PROVIDER).toUpperCase() || 'RAZORPAY';
  }

  public getProvider(): PaymentGatewayProvider {
    return 'RAZORPAY';
  }

  public getMode(): PaymentGatewayMode {
    const keyId = this.getKeyId();
    if (keyId.startsWith('rzp_live_')) return 'LIVE';
    if (keyId.startsWith('rzp_test_')) return 'TEST';
    return 'UNKNOWN';
  }

  public isKeyIdValid(): boolean {
    const keyId = this.getKeyId();
    return /^rzp_(live|test)_[A-Za-z0-9]{8,}$/.test(keyId);
  }

  public isConfigured(): boolean {
    return (
      this.getConfiguredProviderRaw() === 'RAZORPAY' &&
      this.isKeyIdValid() &&
      Boolean(this.getKeySecret())
    );
  }

  public isWebhookConfigured(): boolean {
    return Boolean(this.getWebhookSecret());
  }

  private getConfigErrorMessage(): string {
    const providerRaw = this.getConfiguredProviderRaw();
    if (providerRaw !== 'RAZORPAY') {
      return `Unsupported payment gateway provider "${providerRaw}" is configured on the server. Set PAYMENT_GATEWAY_PROVIDER=RAZORPAY.`;
    }
    const keyId = this.getKeyId();
    const keySecret = this.getKeySecret();
    if (!keyId || !keySecret) {
      return 'Online payment gateway credentials are not yet configured on the server. Please configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in server environment variables.';
    }
    if (!this.isKeyIdValid()) {
      return 'Payment gateway key ID format is invalid on the server. RAZORPAY_KEY_ID must start with rzp_live_ or rzp_test_.';
    }
    return 'Payment gateway is not configured properly on the server.';
  }

  public getPublicGatewayConfig(): PublicGatewayConfig {
    const keyId = this.getKeyId();
    const configured = this.isConfigured();
    return {
      configured,
      provider: this.getProvider(),
      mode: this.getMode(),
      keyId: configured ? keyId : null,
      webhookConfigured: this.isWebhookConfigured(),
      gstRatePercent: getSubscriptionGstRatePercent(),
      ...(configured
        ? {}
        : {
            message: this.getConfigErrorMessage()
          })
    };
  }

  private buildAuthHeader(): string {
    const keyId = this.getKeyId();
    const keySecret = this.getKeySecret();
    return `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;
  }

  private sanitizeDiagnosticText(raw: unknown, maxLen = 220): string | undefined {
    if (raw === undefined || raw === null) return undefined;
    let text = stripControlChars(String(raw));
    if (!text) return undefined;
    const secrets = [this.getKeySecret(), this.getWebhookSecret()].filter(Boolean);
    for (const secret of secrets) {
      if (secret && text.includes(secret)) {
        text = text.split(secret).join('[REDACTED]');
      }
    }
    text = text
      .replace(/Basic\s+[A-Za-z0-9+/=]{8,}/gi, 'Basic [REDACTED]')
      .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [REDACTED]');
    return text.slice(0, maxLen) || undefined;
  }

  private extractSanitizedGatewayError(body: any): SanitizedGatewayErrorDetails {
    const errObj = body?.error && typeof body.error === 'object' ? body.error : null;
    if (!errObj) return {};
    return {
      code: this.sanitizeDiagnosticText(errObj.code, 80),
      description: this.sanitizeDiagnosticText(errObj.description, 220),
      field: this.sanitizeDiagnosticText(errObj.field, 80),
      reason: this.sanitizeDiagnosticText(errObj.reason, 120),
      step: this.sanitizeDiagnosticText(errObj.step, 100),
      source: this.sanitizeDiagnosticText(errObj.source, 60)
    };
  }

  private buildRequestSummary(
    amountSubunits: number,
    currency: string,
    receipt: string,
    notes: Record<string, string>
  ): SanitizedGatewayRequestSummary {
    const keyId = this.getKeyId();
    return {
      amountSubunits,
      currency,
      receipt,
      noteKeys: Object.keys(notes),
      mode: this.getMode(),
      keyIdPrefix: keyId ? `${keyId.slice(0, 12)}...` : 'UNSET'
    };
  }

  private classifyGatewayHttpError(
    httpStatus: number,
    body: any,
    operation: 'order' | 'payment_fetch',
    requestSummary?: SanitizedGatewayRequestSummary
  ): PaymentGatewayError {
    const gatewayError = this.extractSanitizedGatewayError(body);
    const parts: string[] = [];
    if (gatewayError.code) parts.push(`code=${gatewayError.code}`);
    if (gatewayError.field) parts.push(`field=${gatewayError.field}`);
    if (gatewayError.reason) parts.push(`reason=${gatewayError.reason}`);
    if (gatewayError.step) parts.push(`step=${gatewayError.step}`);
    if (gatewayError.source) parts.push(`source=${gatewayError.source}`);
    const metaSuffix = parts.length > 0 ? ` [${parts.join(', ')}]` : '';
    const descSuffix = gatewayError.description ? `: ${gatewayError.description}` : '';
    const logMessage = `Razorpay ${operation} failed (HTTP ${httpStatus}${metaSuffix}${descSuffix})`;

    if (httpStatus === 401) {
      return new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 502,
        code: 'PAYMENT_GATEWAY_AUTH_FAILED',
        safeMessage:
          'Payment gateway authentication failed. Please contact the platform administrator to verify matching Razorpay API Key ID and Secret.',
        logMessage,
        gatewayStatus: httpStatus,
        gatewayError,
        gatewayRequest: requestSummary
      });
    }
    if (httpStatus === 403) {
      return new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 502,
        code: 'PAYMENT_GATEWAY_FORBIDDEN',
        safeMessage:
          'Payment gateway rejected this request. Please ensure the Razorpay merchant account is activated for the configured payment mode.',
        logMessage,
        gatewayStatus: httpStatus,
        gatewayError,
        gatewayRequest: requestSummary
      });
    }
    if (httpStatus === 400) {
      const descLower = String(gatewayError.description || gatewayError.reason || '').toLowerCase();
      let safeMessage: string;
      if (gatewayError.description) {
        const fieldHint = gatewayError.field ? ` (field: ${gatewayError.field})` : '';
        safeMessage = `Razorpay rejected the payment order request${fieldHint}: ${gatewayError.description}`;
      } else if (descLower.includes('currency')) {
        safeMessage = 'The selected currency (INR) was rejected by the Razorpay account.';
      } else if (descLower.includes('amount')) {
        safeMessage = 'Payment amount was rejected by Razorpay. Please review the selected package pricing.';
      } else if (gatewayError.field) {
        safeMessage = `Razorpay rejected the payment order request due to invalid field "${gatewayError.field}".`;
      } else {
        safeMessage = 'Razorpay rejected the payment order request. Check the reference ID in server logs for gateway details.';
      }
      return new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 400,
        code: 'PAYMENT_GATEWAY_BAD_REQUEST',
        safeMessage,
        logMessage,
        gatewayStatus: httpStatus,
        gatewayError,
        gatewayRequest: requestSummary
      });
    }
    if (httpStatus === 404) {
      return new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 404,
        code: 'PAYMENT_GATEWAY_NOT_FOUND',
        safeMessage:
          operation === 'payment_fetch'
            ? 'Payment transaction could not be found at the gateway.'
            : 'Payment gateway order endpoint was not found.',
        logMessage,
        gatewayStatus: httpStatus,
        gatewayError,
        gatewayRequest: requestSummary
      });
    }
    if (httpStatus === 429) {
      return new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 503,
        code: 'PAYMENT_GATEWAY_RATE_LIMITED',
        safeMessage: 'Payment gateway is temporarily busy. Please wait a few seconds and retry.',
        logMessage,
        gatewayStatus: httpStatus,
        gatewayError,
        gatewayRequest: requestSummary
      });
    }
    return new PaymentGatewayError({
      origin: 'RAZORPAY',
      statusCode: 502,
      code: operation === 'order' ? 'PAYMENT_GATEWAY_ORDER_FAILED' : 'PAYMENT_GATEWAY_LOOKUP_FAILED',
      safeMessage:
        operation === 'order'
          ? 'Unable to create a payment order with Razorpay right now. Please try again shortly.'
          : 'Unable to verify payment details with Razorpay right now. Please try again shortly.',
      logMessage,
      gatewayStatus: httpStatus,
      gatewayError,
      gatewayRequest: requestSummary
    });
  }

  private classifyGatewayNetworkError(
    err: any,
    operation: 'order' | 'payment_fetch',
    requestSummary?: SanitizedGatewayRequestSummary
  ): PaymentGatewayError {
    const isTimeout = err?.name === 'AbortError' || err?.code === 'ABORT_ERR' || err?.code === 'ETIMEDOUT';
    const causeCode = String(err?.cause?.code || err?.code || '').toUpperCase() || undefined;
    if (isTimeout) {
      return new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 504,
        code: 'PAYMENT_GATEWAY_TIMEOUT',
        safeMessage:
          operation === 'order'
            ? 'Payment gateway timed out while creating the order. Please retry.'
            : 'Payment gateway timed out while verifying payment status. Please retry.',
        logMessage: `Razorpay ${operation} request timed out (${causeCode || 'TIMEOUT'})`,
        gatewayError: { code: causeCode || 'TIMEOUT', reason: 'timeout' },
        gatewayRequest: requestSummary
      });
    }
    return new PaymentGatewayError({
      origin: 'RAZORPAY',
      statusCode: 503,
      code: 'PAYMENT_GATEWAY_UNREACHABLE',
      safeMessage: 'Unable to reach the payment gateway right now. Please try again shortly.',
      logMessage: `Razorpay ${operation} network failure (${causeCode || err?.message || 'NETWORK_ERROR'})`,
      gatewayError: { code: causeCode || 'NETWORK_ERROR', reason: 'network_error' },
      gatewayRequest: requestSummary
    });
  }

  public async createGatewayOrder(input: CreateGatewayOrderInput): Promise<GatewayOrderResult> {
    if (!this.isConfigured()) {
      throw new PaymentGatewayError({
        origin: 'BACKEND',
        statusCode: 503,
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
        safeMessage: this.getConfigErrorMessage()
      });
    }

    const currency = String(input.currency || 'INR').trim().toUpperCase();
    if (currency !== 'INR') {
      throw new PaymentGatewayError({
        origin: 'BACKEND',
        statusCode: 400,
        code: 'INVALID_PAYMENT_CURRENCY',
        safeMessage: 'Subscription payment currency must be INR.'
      });
    }

    let amountSubunits: number;
    if (input.amountSubunits !== undefined) {
      if (!Number.isSafeInteger(input.amountSubunits) || input.amountSubunits < 100 || input.amountSubunits > MAX_INR_SUBUNITS) {
        throw new PaymentGatewayError({
          origin: 'BACKEND',
          statusCode: 400,
          code: 'INVALID_PAYMENT_AMOUNT',
          safeMessage: 'Payable amount in paise is invalid or outside the supported Razorpay range.'
        });
      }
      if (input.amountInr !== undefined && Number.isFinite(Number(input.amountInr))) {
        const expectedFromInr = Math.round(Number(input.amountInr) * 100);
        if (expectedFromInr !== input.amountSubunits) {
          throw new PaymentGatewayError({
            origin: 'BACKEND',
            statusCode: 400,
            code: 'INVALID_PAYMENT_AMOUNT',
            safeMessage: 'Calculated payable amount mismatch detected on server.'
          });
        }
      }
      amountSubunits = input.amountSubunits;
    } else {
      const rawAmountInr = Number(input.amountInr);
      if (!Number.isFinite(rawAmountInr) || rawAmountInr <= 0) {
        throw new PaymentGatewayError({
          origin: 'BACKEND',
          statusCode: 400,
          code: 'INVALID_PAYMENT_AMOUNT',
          safeMessage: 'Invalid payable amount for payment order creation.'
        });
      }
      amountSubunits = Math.round(rawAmountInr * 100);
      if (!Number.isSafeInteger(amountSubunits) || amountSubunits < 100 || amountSubunits > MAX_INR_SUBUNITS) {
        throw new PaymentGatewayError({
          origin: 'BACKEND',
          statusCode: 400,
          code: 'INVALID_PAYMENT_AMOUNT',
          safeMessage: 'Payable amount is outside the supported payment gateway range.'
        });
      }
    }

    const receipt = sanitizeReceipt(input.receipt);
    const notes = sanitizeNotes(input.notes);
    const requestSummary = this.buildRequestSummary(amountSubunits, currency, receipt, notes);
    const timeoutMs = Math.max(1000, Math.min(30_000, Number(input.timeoutMs || DEFAULT_ORDER_TIMEOUT_MS)));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    if (typeof timer.unref === 'function') timer.unref();

    let resp: Response;
    try {
      resp = await fetch(`${RAZORPAY_API_BASE}/orders`, {
        method: 'POST',
        headers: {
          Authorization: this.buildAuthHeader(),
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          amount: amountSubunits,
          currency,
          receipt,
          ...(Object.keys(notes).length > 0 ? { notes } : {})
        }),
        signal: controller.signal
      });
    } catch (err: any) {
      throw this.classifyGatewayNetworkError(err, 'order', requestSummary);
    } finally {
      clearTimeout(timer);
    }

    let body: any = null;
    try {
      body = await resp.json();
    } catch {
      body = null;
    }

    if (!resp.ok) {
      throw this.classifyGatewayHttpError(resp.status, body, 'order', requestSummary);
    }

    const gatewayOrderId = typeof body?.id === 'string' ? body.id.trim() : '';
    const returnedAmount = Number(body?.amount);
    const returnedCurrency = String(body?.currency || '').trim().toUpperCase();

    if (!gatewayOrderId || !/^order_[A-Za-z0-9]+$/.test(gatewayOrderId)) {
      throw new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 502,
        code: 'PAYMENT_GATEWAY_INVALID_RESPONSE',
        safeMessage: 'Payment gateway returned an unexpected order response. Please retry.',
        logMessage: `Razorpay order response missing valid order id (HTTP ${resp.status})`,
        gatewayStatus: resp.status,
        gatewayRequest: requestSummary
      });
    }

    if (
      !Number.isSafeInteger(returnedAmount) ||
      returnedAmount !== amountSubunits ||
      returnedCurrency !== currency
    ) {
      throw new PaymentGatewayError({
        origin: 'RAZORPAY',
        statusCode: 502,
        code: 'PAYMENT_GATEWAY_RESPONSE_MISMATCH',
        safeMessage: 'Payment gateway returned an order that did not match the calculated package total.',
        logMessage: `Razorpay order mismatch (expected ${amountSubunits} ${currency}, got ${returnedAmount} ${returnedCurrency})`,
        gatewayStatus: resp.status,
        gatewayRequest: requestSummary
      });
    }

    return {
      provider: 'RAZORPAY',
      mode: this.getMode(),
      gatewayOrderId,
      amountSubunits: returnedAmount,
      currency: returnedCurrency,
      status: String(body?.status || 'created'),
      receipt: String(body?.receipt || receipt)
    };
  }

  public async fetchGatewayPayment(
    gatewayPaymentId: string,
    timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS
  ): Promise<GatewayPaymentDetails> {
    if (!this.isConfigured()) {
      throw new PaymentGatewayError({
        statusCode: 503,
        code: 'PAYMENT_GATEWAY_NOT_CONFIGURED',
        safeMessage: this.getConfigErrorMessage()
      });
    }

    const paymentId = String(gatewayPaymentId || '').trim();
    if (!/^pay_[A-Za-z0-9]+$/.test(paymentId)) {
      throw new PaymentGatewayError({
        statusCode: 400,
        code: 'INVALID_GATEWAY_PAYMENT_ID',
        safeMessage: 'Invalid payment transaction reference received from checkout.'
      });
    }

    const boundedTimeout = Math.max(1000, Math.min(20_000, Number(timeoutMs || DEFAULT_FETCH_TIMEOUT_MS)));
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), boundedTimeout);
    if (typeof timer.unref === 'function') timer.unref();

    let resp: Response;
    try {
      resp = await fetch(`${RAZORPAY_API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
        method: 'GET',
        headers: {
          Authorization: this.buildAuthHeader(),
          Accept: 'application/json'
        },
        signal: controller.signal
      });
    } catch (err: any) {
      throw this.classifyGatewayNetworkError(err, 'payment_fetch');
    } finally {
      clearTimeout(timer);
    }

    let body: any = null;
    try {
      body = await resp.json();
    } catch {
      body = null;
    }

    if (!resp.ok) {
      throw this.classifyGatewayHttpError(resp.status, body, 'payment_fetch');
    }

    if (!body?.id || typeof body.id !== 'string') {
      throw new PaymentGatewayError({
        statusCode: 502,
        code: 'PAYMENT_GATEWAY_INVALID_RESPONSE',
        safeMessage: 'Payment gateway returned an unexpected payment verification response.'
      });
    }

    return {
      id: String(body.id),
      orderId: String(body.order_id || ''),
      amountSubunits: Number(body.amount || 0),
      currency: String(body.currency || '').trim().toUpperCase(),
      status: String(body.status || '').trim().toLowerCase(),
      captured: Boolean(body.captured),
      method: body.method ? String(body.method) : undefined,
      errorCode: body.error_code ? String(body.error_code) : undefined,
      errorDescription: body.error_description ? String(body.error_description) : undefined
    };
  }

  public verifyPaymentSignature(params: {
    gatewayOrderId: string;
    gatewayPaymentId: string;
    gatewaySignature: string;
  }): boolean {
    const secret = this.getKeySecret();
    if (!secret) return false;
    const orderId = String(params.gatewayOrderId || '').trim();
    const paymentId = String(params.gatewayPaymentId || '').trim();
    const signature = String(params.gatewaySignature || '').trim();
    if (!orderId || !paymentId || !signature) return false;

    const expected = crypto
      .createHmac('sha256', secret)
      .update(`${orderId}|${paymentId}`, 'utf8')
      .digest('hex');

    return timingSafeHexEqual(expected, signature);
  }

  public verifyWebhookSignature(params: {
    rawBody: Buffer | string;
    signatureHeader: string;
  }): boolean {
    const webhookSecret = this.getWebhookSecret();
    if (!webhookSecret) return false;
    const signature = String(params.signatureHeader || '').trim();
    if (!signature) return false;

    const payloadBuffer = Buffer.isBuffer(params.rawBody)
      ? params.rawBody
      : Buffer.from(String(params.rawBody || ''), 'utf8');

    const expected = crypto
      .createHmac('sha256', webhookSecret)
      .update(payloadBuffer)
      .digest('hex');

    return timingSafeHexEqual(expected, signature);
  }
}

export const paymentGatewayService = new PaymentGatewayService();
