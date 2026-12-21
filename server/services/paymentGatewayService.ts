import crypto from 'crypto';

export type PaymentGatewayProvider = 'RAZORPAY';

export interface PublicGatewayConfig {
  configured: boolean;
  provider: PaymentGatewayProvider;
  keyId: string | null;
  gstRatePercent: number;
  message?: string;
}

export interface CreateGatewayOrderInput {
  amountInr: number;
  currency?: string;
  receipt: string;
  notes?: Record<string, string>;
}

export interface GatewayOrderResult {
  provider: PaymentGatewayProvider;
  gatewayOrderId: string;
  amountSubunits: number;
  currency: string;
  status: string;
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

export function getSubscriptionGstRatePercent(): number {
  const raw = process.env.SUBSCRIPTION_GST_RATE;
  if (raw === undefined || raw === null || String(raw).trim() === '') {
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
} {
  const subtotal = Math.max(0, Number(Number(subtotalInr || 0).toFixed(2)));
  const gstRate = subtotal > 0 ? getSubscriptionGstRatePercent() : 0;
  const gstAmount = subtotal > 0 ? Number(((subtotal * gstRate) / 100).toFixed(2)) : 0;
  const totalAmount = Number((subtotal + gstAmount).toFixed(2));
  return { subtotal, gstRate, gstAmount, totalAmount };
}

class PaymentGatewayService {
  private getKeyId(): string {
    return String(process.env.RAZORPAY_KEY_ID || '').trim();
  }

  private getKeySecret(): string {
    return String(process.env.RAZORPAY_KEY_SECRET || '').trim();
  }

  private getWebhookSecret(): string {
    return String(process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || '').trim();
  }

  public getProvider(): PaymentGatewayProvider {
    return 'RAZORPAY';
  }

  public isConfigured(): boolean {
    return Boolean(this.getKeyId() && this.getKeySecret());
  }

  public getPublicGatewayConfig(): PublicGatewayConfig {
    const keyId = this.getKeyId();
    const configured = this.isConfigured();
    return {
      configured,
      provider: this.getProvider(),
      keyId: configured ? keyId : null,
      gstRatePercent: getSubscriptionGstRatePercent(),
      ...(configured
        ? {}
        : {
            message:
              'Online payment gateway credentials are not yet configured on the server. Please configure RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET in server environment variables.'
          })
    };
  }

  public async createGatewayOrder(input: CreateGatewayOrderInput): Promise<GatewayOrderResult> {
    if (!this.isConfigured()) {
      throw Object.assign(
        new Error(
          'Payment gateway is not configured on this server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment variables to accept live subscription payments.'
        ),
        { statusCode: 503, code: 'PAYMENT_GATEWAY_NOT_CONFIGURED' }
      );
    }

    const currency = String(input.currency || 'INR').trim().toUpperCase();
    const amountSubunits = Math.round(Math.max(0, Number(input.amountInr || 0)) * 100);
    if (!Number.isFinite(amountSubunits) || amountSubunits < 100) {
      throw Object.assign(new Error('Invalid payable amount for payment order creation.'), {
        statusCode: 400,
        code: 'INVALID_PAYMENT_AMOUNT'
      });
    }

    const keyId = this.getKeyId();
    const keySecret = this.getKeySecret();
    const authHeader = `Basic ${Buffer.from(`${keyId}:${keySecret}`, 'utf8').toString('base64')}`;

    const resp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: amountSubunits,
        currency,
        receipt: String(input.receipt).slice(0, 40),
        notes: input.notes || {}
      })
    });

    let body: any = null;
    try {
      body = await resp.json();
    } catch {
      body = null;
    }

    if (!resp.ok || !body?.id) {
      const gatewayDesc = String(body?.error?.description || body?.error?.reason || `HTTP ${resp.status}`);
      throw Object.assign(
        new Error(`Unable to initialize payment order with gateway: ${gatewayDesc}`),
        { statusCode: 502, code: 'PAYMENT_GATEWAY_ORDER_FAILED' }
      );
    }

    return {
      provider: 'RAZORPAY',
      gatewayOrderId: String(body.id),
      amountSubunits: Number(body.amount || amountSubunits),
      currency: String(body.currency || currency),
      status: String(body.status || 'created')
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
