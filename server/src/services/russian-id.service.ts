import crypto from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '../db/prisma.js';
import { isGuestAccount } from '../lib/guest-account.js';
import { onboardingService } from './onboarding.service.js';
import { creditsToMilli, currentAiCreditsPeriod } from './ai-credit-wallet.service.js';
import { normalizeEmail } from './account-email.service.js';
import { PERSONAL_DATA_CONSENT_VERSION } from './account-registration.service.js';

export type Provider = 'yandex' | 'vk';
export const isProvider = (value: string): value is Provider => value === 'yandex' || value === 'vk';
const config = (provider: Provider) => {
  const clientId = (provider === 'yandex' ? process.env.YANDEX_CLIENT_ID : process.env.VK_CLIENT_ID)?.trim();
  const secret = process.env.YANDEX_CLIENT_SECRET?.trim();
  if (!clientId || (provider === 'yandex' && !secret)) throw new Error('provider_disabled');
  return { clientId, secret, redirect: 'https://planirovych.ru/api/auth/' + provider + '/callback' };
};
export const providerEnabled = (provider: Provider) => { try { config(provider); return true; } catch { return false; } };
export type Flow = { provider: Provider; state: string; verifier: string; expires: number; userId: string | null; version: number | null; link: boolean };
const secret = () => { const s = process.env.JWT_SECRET; if (!s) throw new Error('missing_secret'); return s; };
const signature = (value: string) => crypto.createHmac('sha256', secret()).update('btm:russian-id:' + value).digest('base64url');
export const sealFlow = (flow: Flow) => { const payload = Buffer.from(JSON.stringify(flow)).toString('base64url'); return payload + '.' + signature(payload); };
export const readFlow = (raw: unknown, provider: Provider, state: unknown): Flow => {
  if (typeof raw !== 'string' || raw.length > 2000 || typeof state !== 'string') throw new Error('invalid_state');
  const parts = raw.split('.');
  if (parts.length !== 2) throw new Error('invalid_state');
  const [payload, sig] = parts;
  const expected = Buffer.from(signature(payload));
  const supplied = Buffer.from(sig);
  if (expected.length !== supplied.length || !crypto.timingSafeEqual(expected, supplied)) throw new Error('invalid_state');
  const flow = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as Flow;
  if (flow.provider !== provider || flow.state !== state || flow.expires < Date.now()) throw new Error('invalid_state');
  return flow;
};
export const makeFlow = (provider: Provider, userId: string | null, version: number | null, link: boolean): Flow => ({
  provider, userId, version, link, state: crypto.randomBytes(32).toString('base64url'), verifier: crypto.randomBytes(48).toString('base64url'), expires: Date.now() + 600_000
});
export const authorizationUrl = (flow: Flow) => {
  const c = config(flow.provider);
  const url = new URL(flow.provider === 'yandex' ? 'https://oauth.yandex.ru/authorize' : 'https://id.vk.ru/authorize');
  url.search = new URLSearchParams({ response_type: 'code', client_id: c.clientId, redirect_uri: c.redirect, state: flow.state,
    code_challenge: crypto.createHash('sha256').update(flow.verifier).digest('base64url'), code_challenge_method: flow.provider === 'vk' ? 's256' : 'S256',
    scope: flow.provider === 'yandex' ? 'login:info login:email' : 'email' }).toString();
  return url.toString();
};
const requestJson = async (url: string, init: RequestInit) => {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error('provider_unavailable');
  const data = await response.json();
  if (!data || typeof data !== 'object' || data.error) throw new Error('provider_unavailable');
  return data;
};
const form = (fields: Record<string, string>): RequestInit => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(fields) });
export const fetchIdentity = async (flow: Flow, code: unknown, device: unknown) => {
  if (typeof code !== 'string' || !code || code.length > 4096) throw new Error('invalid_code');
  const c = config(flow.provider);
  const fields = { grant_type: 'authorization_code', client_id: c.clientId, code, code_verifier: flow.verifier, redirect_uri: c.redirect };
  let identity: any;
  if (flow.provider === 'yandex') {
    const token = await requestJson('https://oauth.yandex.ru/token', form({ ...fields, client_secret: c.secret! }));
    if (typeof token.access_token !== 'string' || !token.access_token) throw new Error('provider_unavailable');
    const profile = await requestJson('https://login.yandex.ru/info?format=json', { headers: { Authorization: 'OAuth ' + token.access_token } });
    identity = { id: profile.id, name: profile.display_name || profile.real_name || profile.first_name, email: profile.default_email };
  } else {
    if (typeof device !== 'string' || !device || device.length > 512) throw new Error('invalid_code');
    const token = await requestJson('https://id.vk.ru/oauth2/auth', form({ ...fields, device_id: device, state: flow.state }));
    if (typeof token.access_token !== 'string' || !token.access_token || (token.state !== undefined && token.state !== flow.state)) throw new Error('provider_unavailable');
    const profile = await requestJson('https://id.vk.ru/oauth2/user_info', form({ client_id: c.clientId, access_token: token.access_token }));
    const u = profile.user;
    if (!u || (token.user_id != null && String(token.user_id) !== String(u.user_id))) throw new Error('provider_unavailable');
    identity = { id: u.user_id, name: [u.first_name, u.last_name].filter(x => typeof x === 'string').join(' '), email: u.email };
  }
  if (!['string','number'].includes(typeof identity.id) || !/^[0-9]{1,64}$/.test(String(identity.id))) throw new Error('provider_unavailable');
  return { subject: String(identity.id), name: typeof identity.name === 'string' ? identity.name.trim().slice(0,100) : '', email: normalizeEmail(typeof identity.email === 'string' ? identity.email : '') };
};
export const finishIdentity = async (flow: Flow, identity: Awaited<ReturnType<typeof fetchIdentity>>, sessionId: string | null, verifiedDevice: string | null, ip?: string) => {
  if (flow.userId !== sessionId) throw new Error('session_changed');
  const field = flow.provider === 'yandex' ? 'yandexSub' : 'vkSub';
  const where: Prisma.UserWhereUniqueInput = flow.provider === 'yandex' ? { yandexSub: identity.subject } : { vkSub: identity.subject };
  const attached = flow.provider === 'yandex' ? { yandexSub: identity.subject } : { vkSub: identity.subject };
  return prisma.$transaction(async tx => {
    if (sessionId) await tx.$queryRaw`SELECT id FROM "User" WHERE id = ${sessionId} FOR UPDATE`;
    const current = sessionId ? await tx.user.findUnique({ where: { id: sessionId } }) : null;
    if (sessionId && (!current || current.authVersion !== flow.version || current.workManagedOrganizationId)) throw new Error('session_changed');
    const existing = await tx.user.findUnique({ where });
    if (existing?.workManagedOrganizationId) throw new Error('account_conflict');
    if (flow.link) {
      if (!current || isGuestAccount(current)) throw new Error('session_changed');
      if ((existing && existing.id !== current.id) || (current[field] && current[field] !== identity.subject)) throw new Error('account_conflict');
    } else if (existing) {
      if (current && !isGuestAccount(current) && current.id !== existing.id) throw new Error('account_conflict');
      return existing;
    } else if (current && !isGuestAccount(current)) {
      throw new Error('use_link');
    }
    // Never use the provider's email as a credential or silently merge accounts.
    if (!flow.link && identity.email) {
      const owner = await tx.user.findFirst({ where: { OR: [{ email: identity.email }, { pendingEmail: identity.email }] }, select: { id: true } });
      if (owner && owner.id !== current?.id) throw new Error('email_conflict');
    }
    const now = new Date();
    const grant = { aiTrialGrantedAt: now, trialCreditsPendingEmailVerification: false, aiCreditsPeriod: currentAiCreditsPeriod(now), aiBonusCreditsMilli: { increment: creditsToMilli(300) }, aiCredits: { increment: 300 } };
    let user;
    if (flow.link && current) {
      user = await tx.user.update({ where: { id: current.id }, data: { ...attached, ...(current.trialCreditsPendingEmailVerification && !current.aiTrialGrantedAt ? grant : { trialCreditsPendingEmailVerification: false }) } });
    } else if (current) {
      if (!isGuestAccount(current) || !verifiedDevice || current.deviceId !== verifiedDevice) throw new Error('session_changed');
      user = await tx.user.update({ where: { id: current.id }, data: { ...attached, deviceId: null, authVersion: { increment: 1 }, name: identity.name || 'Пользователь Планировыча', ...(current.aiTrialGrantedAt ? {} : grant) } });
    } else {
      user = await tx.user.create({ data: { ...attached, name: identity.name || 'Пользователь Планировыча', aiCredits: 300, aiIncludedCreditsMilli: 0, aiBonusCreditsMilli: creditsToMilli(300), aiCreditsPeriod: currentAiCreditsPeriod(now), aiTrialGrantedAt: now } });
      await onboardingService.ensureDefaultsForNewUser(user.id, user.createdAt, tx);
    }
    await tx.userConsent.createMany({ data: [{ userId: user.id, type: 'PERSONAL_DATA_PROCESSING', version: PERSONAL_DATA_CONSENT_VERSION, ipAddress: ip }], skipDuplicates: true });
    return user;
  });
};
