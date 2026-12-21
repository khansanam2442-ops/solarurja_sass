import { Router, Request, Response } from 'express';
import { authRateLimiter, scrubClientErrorMessage } from '../middleware/security';
import { authService } from '../services/authService';
import { saasService } from '../services/saasService';
import { RequestWithTenant } from '../middleware/tenantContext';
import { getSubscriptionGstRatePercent, paymentGatewayService } from '../services/paymentGatewayService';

export const onboardingRouter = Router();

const ONBOARDING_COOKIE_NAME = 'solarurja_onboarding_session';

function extractOnboardingToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const val = authHeader.slice(7).trim();
    if (val && val !== 'null' && val !== 'undefined') return val;
  }
  const cookieVal = req.cookies?.[ONBOARDING_COOKIE_NAME];
  if (typeof cookieVal === 'string' && cookieVal.trim()) {
    return cookieVal.trim();
  }
  return null;
}

function setOnboardingCookie(res: Response, req: Request, token: string): void {
  const isHttps = authService.isSecureRequest(req);
  res.cookie(ONBOARDING_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/',
    maxAge: 7 * 24 * 3600 * 1000
  });
}

function clearOnboardingCookie(res: Response, req: Request): void {
  const isHttps = authService.isSecureRequest(req);
  res.clearCookie(ONBOARDING_COOKIE_NAME, {
    httpOnly: true,
    secure: isHttps,
    sameSite: 'lax',
    path: '/'
  });
}

function sendOnboardingError(res: Response, err: any, fallback: string): void {
  const errCode = String(err?.code || '').toUpperCase();
  const isDbUnavailable =
    errCode === 'DB_UNAVAILABLE' ||
    err?.name === 'DbConnectionError' ||
    ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'ENOTFOUND', 'PROTOCOL_CONNECTION_LOST'].includes(errCode);

  const status = isDbUnavailable
    ? 503
    : typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
      ? err.statusCode
      : 500;
  const safeMsg = isDbUnavailable
    ? 'Database service is temporarily unavailable. Please retry shortly.'
    : scrubClientErrorMessage(err, fallback, status);
  res.status(status).json({
    success: false,
    code: isDbUnavailable ? 'DB_UNAVAILABLE' : (err?.code || 'ONBOARDING_ERROR'),
    message: safeMsg,
    error: safeMsg
  });
}

// Restrict public onboarding endpoints to the central SaaS portal domain (never tenant workspace paths)
onboardingRouter.use((req: RequestWithTenant, res: Response, next) => {
  if (req.method === 'OPTIONS') return next();
  if (req.portalContext?.portalMode === 'TENANT') {
    res.status(403).json({
      success: false,
      code: 'SAAS_PORTAL_ONLY',
      message: 'Organization registration and onboarding are only available on the central Solar Urja portal.'
    });
    return;
  }
  next();
});

onboardingRouter.get('/plans', async (_req: Request, res: Response) => {
  try {
    const plans = await saasService.listPublicPlans();
    res.json({
      success: true,
      data: plans,
      gstRatePercent: getSubscriptionGstRatePercent(),
      gateway: paymentGatewayService.getPublicGatewayConfig()
    });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Failed to load subscription packages.');
  }
});

onboardingRouter.get('/check-slug', async (req: Request, res: Response) => {
  try {
    const slug = typeof req.query.slug === 'string' ? req.query.slug : undefined;
    const companyName = typeof req.query.name === 'string' ? req.query.name : undefined;
    const result = await saasService.checkSlugAvailability({ slug, companyName });
    res.json({ success: true, data: result });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Failed to check slug availability.');
  }
});

onboardingRouter.post('/register', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const { tenant, onboardingToken } = await saasService.registerOrganization(req.body || {}, {
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
    setOnboardingCookie(res, req, onboardingToken);
    const context = await saasService.getOnboardingContext(tenant.id);
    res.status(201).json({
      success: true,
      token: onboardingToken,
      data: context,
      message: 'Organization registered successfully. Please select a subscription package to continue.'
    });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Organization registration failed.');
  }
});

onboardingRouter.post('/login', authRateLimiter, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
      res.status(400).json({
        success: false,
        code: 'MISSING_CREDENTIALS',
        message: 'Business email and password are required.'
      });
      return;
    }
    const result = await saasService.loginOnboardingApplicant(email, password, {
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });
    if (!result) {
      res.status(401).json({
        success: false,
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid registered business email or password.'
      });
      return;
    }
    setOnboardingCookie(res, req, result.onboardingToken);
    const context = await saasService.getOnboardingContext(result.tenant.id);
    res.json({
      success: true,
      token: result.onboardingToken,
      data: context
    });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Unable to sign in to onboarding portal.');
  }
});

onboardingRouter.post('/logout', async (req: Request, res: Response) => {
  try {
    const token = extractOnboardingToken(req);
    if (token) {
      await saasService.logoutOnboardingSession(token);
    }
    clearOnboardingCookie(res, req);
    res.json({ success: true, message: 'Signed out from onboarding portal.' });
  } catch (err: any) {
    clearOnboardingCookie(res, req);
    sendOnboardingError(res, err, 'Failed to sign out.');
  }
});

async function requireOnboardingSession(req: Request, res: Response, next: () => void): Promise<void> {
  try {
    const token = extractOnboardingToken(req);
    if (!token) {
      res.status(401).json({
        success: false,
        code: 'ONBOARDING_AUTH_REQUIRED',
        message: 'Please register or sign in with your organization email to continue.'
      });
      return;
    }
    const check = await saasService.validateOnboardingSession(token);
    if (!check.valid || !check.tenant) {
      clearOnboardingCookie(res, req);
      res.status(401).json({
        success: false,
        code: 'ONBOARDING_SESSION_INVALID',
        message: 'Your onboarding session has expired. Please sign in again.'
      });
      return;
    }
    (req as any).onboardingTenant = check.tenant;
    (req as any).onboardingEmail = check.email || check.tenant.ownerEmail;
    next();
  } catch (err: any) {
    sendOnboardingError(res, err, 'Failed to verify onboarding session.');
  }
}

onboardingRouter.get('/me', requireOnboardingSession, async (req: Request, res: Response) => {
  try {
    const tenant = (req as any).onboardingTenant;
    const context = await saasService.getOnboardingContext(tenant.id);
    res.json({ success: true, data: context });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Failed to load organization onboarding status.');
  }
});

onboardingRouter.post('/select-package', requireOnboardingSession, async (req: Request, res: Response) => {
  try {
    const tenant = (req as any).onboardingTenant;
    const actorEmail = (req as any).onboardingEmail;
    const planId = String(req.body?.planId || '').trim();
    if (!planId) {
      res.status(400).json({
        success: false,
        code: 'VALIDATION_ERROR',
        message: 'Please choose a subscription package.'
      });
      return;
    }
    const context = await saasService.selectOnboardingPackage(tenant.id, planId, actorEmail);
    res.json({
      success: true,
      data: context,
      message: 'Subscription package selected. Proceed to payment to continue.'
    });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Failed to save selected package.');
  }
});

onboardingRouter.post('/create-payment-order', requireOnboardingSession, async (req: Request, res: Response) => {
  try {
    const tenant = (req as any).onboardingTenant;
    const actorEmail = (req as any).onboardingEmail;
    const idempotencyKey = String(req.body?.idempotencyKey || req.headers['x-idempotency-key'] || '').trim();
    const result = await saasService.createOnboardingPaymentOrder(tenant.id, idempotencyKey, actorEmail);
    res.status(201).json({
      success: true,
      order: result.order,
      gateway: result.gateway,
      freeTrialSubmitted: Boolean(result.freeTrialSubmitted),
      data: result.context,
      message: result.freeTrialSubmitted
        ? 'Free trial application submitted for Super Admin approval.'
        : 'Payment order initialized securely.'
    });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Failed to initialize payment order.');
  }
});

onboardingRouter.post('/verify-payment', requireOnboardingSession, async (req: Request, res: Response) => {
  try {
    const tenant = (req as any).onboardingTenant;
    const actorEmail = (req as any).onboardingEmail;
    const result = await saasService.verifyOnboardingPaymentCallback(
      tenant.id,
      {
        orderRef: req.body?.orderRef,
        gatewayOrderId: req.body?.gatewayOrderId || req.body?.razorpay_order_id,
        gatewayPaymentId: req.body?.gatewayPaymentId || req.body?.razorpay_payment_id,
        gatewaySignature: req.body?.gatewaySignature || req.body?.razorpay_signature
      },
      actorEmail
    );
    res.json({
      success: true,
      verified: result.verified,
      alreadyProcessed: result.alreadyProcessed,
      order: result.order,
      data: result.context,
      message: result.alreadyProcessed
        ? 'Payment was already verified.'
        : 'Payment verified successfully. Your organization is now pending Super Admin approval.'
    });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Payment verification failed.');
  }
});

onboardingRouter.post('/payment-failed', requireOnboardingSession, async (req: Request, res: Response) => {
  try {
    const tenant = (req as any).onboardingTenant;
    const actorEmail = (req as any).onboardingEmail;
    const context = await saasService.markOnboardingPaymentFailed(
      tenant.id,
      String(req.body?.orderRef || req.body?.gatewayOrderId || ''),
      String(req.body?.reason || 'Payment cancelled or failed during checkout'),
      actorEmail
    );
    res.json({
      success: true,
      data: context,
      message: 'Payment failure recorded. You may retry payment whenever ready.'
    });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Failed to record payment status.');
  }
});

export async function handlePaymentWebhook(req: Request, res: Response): Promise<void> {
  try {
    const provider = String(req.params.provider || 'razorpay').trim().toUpperCase();
    const signatureHeader = String(req.headers['x-razorpay-signature'] || '').trim();
    const eventIdHeader = String(req.headers['x-razorpay-event-id'] || '').trim();
    const rawBody: Buffer | string = (req as any).rawBody || JSON.stringify(req.body || {});
    const result = await saasService.processPaymentWebhookEvent({
      provider,
      rawBody,
      signatureHeader,
      eventIdHeader,
      payload: req.body || {}
    });
    res.status(200).json({ success: true, ...result });
  } catch (err: any) {
    sendOnboardingError(res, err, 'Webhook processing failed.');
  }
}
