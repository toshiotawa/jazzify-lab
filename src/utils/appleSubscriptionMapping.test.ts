import { describe, expect, it } from 'vitest';
import {
  APPLE_COACHING_PRODUCT_ID,
  APPLE_DEFAULT_BUNDLE_ID,
  APPLE_MONTHLY_PRODUCT_ID,
  APPLE_YEARLY_PRODUCT_ID,
  appleTrialBecameUsed,
  decideAppleClientSync,
  effectiveApplePeriodEndMs,
  isAppleActiveEntitlementState,
  isAppleCoachingProduct,
  isAppleFreeTrialOffer,
  isBlockingEntitlementState,
  mapAppleNotification,
  nextAppleTrialUsed,
  planCodeForAppleProduct,
  rankForAppleSubscription,
  resolveAllowedAppleEnvironments,
  shouldExpireAppleCoachingOnNotification,
  shouldSkipAppleMirrorForExistingProvider,
  validateVerifiedAppleTransaction,
} from '../../supabase/functions/_shared/appleBilling.ts';
import {
  APPLE_INTERMEDIATE_EXTENSION_OID,
  APPLE_LEAF_EXTENSION_OID,
  AppleJwsVerificationError,
  verifyAppleJws,
} from '../../supabase/functions/_shared/appleJwsVerifier.ts';

// ---------------------------------------------------------------------------
// Minimal DER / X.509 + ES256 JWS builder using Web Crypto for real crypto tests
// ---------------------------------------------------------------------------

function concatBytes(...chunks: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function derLength(len: number): Uint8Array {
  if (len < 0x80) return new Uint8Array([len]);
  const octets: number[] = [];
  let n = len;
  while (n > 0) {
    octets.unshift(n & 0xff);
    n >>= 8;
  }
  return new Uint8Array([0x80 | octets.length, ...octets]);
}

function derTag(tag: number, content: Uint8Array): Uint8Array<ArrayBuffer> {
  return concatBytes(new Uint8Array([tag]), derLength(content.byteLength), content);
}

function derSequence(...items: Uint8Array[]): Uint8Array<ArrayBuffer> {
  return derTag(0x30, concatBytes(...items));
}

function derSet(...items: Uint8Array[]): Uint8Array<ArrayBuffer> {
  return derTag(0x31, concatBytes(...items));
}

function derInteger(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  let start = 0;
  while (start < bytes.length - 1 && bytes[start] === 0x00) start += 1;
  const trimmed = bytes.subarray(start);
  const needsZero = (trimmed[0] & 0x80) !== 0;
  return derTag(0x02, needsZero ? concatBytes(new Uint8Array([0x00]), trimmed) : trimmed);
}

function derBitString(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return derTag(0x03, concatBytes(new Uint8Array([0x00]), bytes));
}

function derOctetString(bytes: Uint8Array): Uint8Array<ArrayBuffer> {
  return derTag(0x04, bytes);
}

function derOid(oid: string): Uint8Array<ArrayBuffer> {
  const parts = oid.split('.').map((p) => Number.parseInt(p, 10));
  const out: number[] = [parts[0] * 40 + parts[1]];
  for (let i = 2; i < parts.length; i += 1) {
    let val = parts[i];
    const encoded: number[] = [val & 0x7f];
    val = Math.floor(val / 128);
    while (val > 0) {
      encoded.unshift((val & 0x7f) | 0x80);
      val = Math.floor(val / 128);
    }
    out.push(...encoded);
  }
  return derTag(0x06, new Uint8Array(out));
}

function derUtf8String(value: string): Uint8Array<ArrayBuffer> {
  return derTag(0x0c, new TextEncoder().encode(value));
}

function derUtcTime(date: Date): Uint8Array<ArrayBuffer> {
  const pad = (n: number) => String(n).padStart(2, '0');
  const yy = pad(date.getUTCFullYear() % 100);
  const str = `${yy}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
  return derTag(0x17, new TextEncoder().encode(str));
}

function derName(cn: string): Uint8Array<ArrayBuffer> {
  // SEQUENCE { SET { SEQUENCE { OID 2.5.4.3 (CN), UTF8String } } }
  return derSequence(derSet(derSequence(derOid('2.5.4.3'), derUtf8String(cn))));
}

function p1363ToDerEcdsaSignature(sig: Uint8Array): Uint8Array<ArrayBuffer> {
  const half = sig.byteLength / 2;
  const r = sig.subarray(0, half);
  const s = sig.subarray(half);
  return derSequence(derInteger(r), derInteger(s));
}

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}

function toBase64Url(bytes: Uint8Array): string {
  return toBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

async function buildSignedTestCert(params: {
  subjectCn: string;
  issuerCn: string;
  subjectPublicKey: CryptoKey;
  issuerPrivateKey: CryptoKey;
  issuerHash: 'SHA-256' | 'SHA-384';
  notBefore: Date;
  notAfter: Date;
  isCa?: boolean;
  extraOids?: string[];
  serial?: number;
}): Promise<Uint8Array<ArrayBuffer>> {
  const sigAlgOid =
    params.issuerHash === 'SHA-384' ? '1.2.840.10045.4.3.3' : '1.2.840.10045.4.3.2';
  const sigAlg = derSequence(derOid(sigAlgOid));
  const spki = new Uint8Array(await crypto.subtle.exportKey('spki', params.subjectPublicKey));

  const extEntries: Uint8Array[] = [];
  if (params.isCa !== undefined) {
    const bcValue = params.isCa
      ? derSequence(derTag(0x01, new Uint8Array([0xff])))
      : derSequence();
    extEntries.push(
      derSequence(
        derOid('2.5.29.19'),
        derTag(0x01, new Uint8Array([0xff])),
        derOctetString(bcValue),
      ),
    );
  }
  for (const oid of params.extraOids ?? []) {
    extEntries.push(derSequence(derOid(oid), derOctetString(new Uint8Array([0x05, 0x00]))));
  }

  const tbsFields: Uint8Array[] = [
    derTag(0xa0, derInteger(new Uint8Array([0x02]))), // v3
    derInteger(new Uint8Array([params.serial ?? 1])),
    sigAlg,
    derName(params.issuerCn),
    derSequence(derUtcTime(params.notBefore), derUtcTime(params.notAfter)),
    derName(params.subjectCn),
    spki,
  ];
  if (extEntries.length > 0) {
    tbsFields.push(derTag(0xa3, derSequence(...extEntries)));
  }

  const tbs = derSequence(...tbsFields);
  const rawSig = new Uint8Array(
    await crypto.subtle.sign(
      { name: 'ECDSA', hash: params.issuerHash },
      params.issuerPrivateKey,
      tbs,
    ),
  );
  const derSig = p1363ToDerEcdsaSignature(rawSig);
  return derSequence(tbs, sigAlg, derBitString(derSig));
}

async function createTestAppleChainAndJws(options?: {
  payload?: Record<string, unknown>;
  includeLeafOid?: boolean;
  includeIntermediateOid?: boolean;
  intermediateIsCa?: boolean;
  leafNotAfter?: Date;
  alg?: string;
  wrongLeafSigner?: boolean;
}): Promise<{ jws: string; rootFingerprint: string }> {
  const rootKey = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-384' },
    true,
    ['sign', 'verify'],
  );
  const interKey = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-384' },
    true,
    ['sign', 'verify'],
  );
  const leafKey = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify'],
  );
  const rogueKey = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-384' },
    true,
    ['sign', 'verify'],
  );

  const notBefore = new Date('2025-01-01T00:00:00Z');
  const defaultNotAfter = new Date('2028-01-01T00:00:00Z');

  const rootCert = await buildSignedTestCert({
    subjectCn: 'Test Apple Root CA - G3',
    issuerCn: 'Test Apple Root CA - G3',
    subjectPublicKey: rootKey.publicKey,
    issuerPrivateKey: rootKey.privateKey,
    issuerHash: 'SHA-384',
    notBefore,
    notAfter: defaultNotAfter,
    isCa: true,
    serial: 1,
  });

  const interCert = await buildSignedTestCert({
    subjectCn: 'Test Apple WWDR Intermediate',
    issuerCn: 'Test Apple Root CA - G3',
    subjectPublicKey: interKey.publicKey,
    issuerPrivateKey: rootKey.privateKey,
    issuerHash: 'SHA-384',
    notBefore,
    notAfter: defaultNotAfter,
    isCa: options?.intermediateIsCa ?? true,
    extraOids: options?.includeIntermediateOid === false ? [] : [APPLE_INTERMEDIATE_EXTENSION_OID],
    serial: 2,
  });

  const leafCert = await buildSignedTestCert({
    subjectCn: 'Test App Store Signing Leaf',
    issuerCn: 'Test Apple WWDR Intermediate',
    subjectPublicKey: leafKey.publicKey,
    issuerPrivateKey: options?.wrongLeafSigner ? rogueKey.privateKey : interKey.privateKey,
    issuerHash: 'SHA-384',
    notBefore,
    notAfter: options?.leafNotAfter ?? defaultNotAfter,
    isCa: false,
    extraOids: options?.includeLeafOid === false ? [] : [APPLE_LEAF_EXTENSION_OID],
    serial: 3,
  });

  const rootFingerprint = toHex(new Uint8Array(await crypto.subtle.digest('SHA-256', rootCert)));

  const header = {
    alg: options?.alg ?? 'ES256',
    x5c: [toBase64(leafCert), toBase64(interCert), toBase64(rootCert)],
  };
  const payload = options?.payload ?? {
    notificationType: 'DID_RENEW',
    signedDate: Date.parse('2026-12-20T00:00:00Z'),
  };

  const headerB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(header)));
  const payloadB64 = toBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`);
  const jwsSig = new Uint8Array(
    await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, leafKey.privateKey, signingInput),
  );
  const sigB64 = toBase64Url(jwsSig);

  return { jws: `${headerB64}.${payloadB64}.${sigB64}`, rootFingerprint };
}

// ---------------------------------------------------------------------------
// 1. Cryptographic JWS & X.509 Chain Verification Tests (Production Verifier)
// ---------------------------------------------------------------------------

describe('verifyAppleJws (production cryptographic verifier)', () => {
  const fixedNowMs = Date.parse('2026-12-20T06:00:00Z');

  it('verifies a valid 3-cert ECDSA chain (P-384 root -> P-384 intermediate -> P-256 leaf) and ES256 JWS', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws({
      payload: {
        bundleId: APPLE_DEFAULT_BUNDLE_ID,
        productId: APPLE_COACHING_PRODUCT_ID,
        originalTransactionId: '1000000123456',
        signedDate: Date.parse('2026-12-20T05:00:00Z'),
      },
    });

    const verified = await verifyAppleJws(jws, {
      nowMs: fixedNowMs,
      trustedRootFingerprints: [rootFingerprint],
    });

    expect(verified.rootFingerprint).toBe(rootFingerprint);
    expect(verified.payload.productId).toBe(APPLE_COACHING_PRODUCT_ID);
    expect(verified.payload.originalTransactionId).toBe('1000000123456');
  });

  it('rejects JWS signed by an untrusted root CA (default pinned Apple Root CA rejects self-signed root)', async () => {
    const { jws } = await createTestAppleChainAndJws();
    await expect(verifyAppleJws(jws, { nowMs: fixedNowMs })).rejects.toMatchObject({
      name: 'AppleJwsVerificationError',
      code: 'untrusted_root_certificate',
    });
  });

  it('rejects tampered JWS payload', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws();
    const [h, , s] = jws.split('.');
    const tamperedPayload = toBase64Url(
      new TextEncoder().encode(
        JSON.stringify({
          productId: APPLE_COACHING_PRODUCT_ID,
          signedDate: Date.parse('2026-12-20T05:00:00Z'),
        }),
      ),
    );
    await expect(
      verifyAppleJws(`${h}.${tamperedPayload}.${s}`, {
        nowMs: fixedNowMs,
        trustedRootFingerprints: [rootFingerprint],
      }),
    ).rejects.toMatchObject({
      code: 'jws_signature_invalid',
    });
  });

  it('rejects leaf certificate missing Apple App Store OID 1.2.840.113635.100.6.11.1', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws({ includeLeafOid: false });
    await expect(
      verifyAppleJws(jws, { nowMs: fixedNowMs, trustedRootFingerprints: [rootFingerprint] }),
    ).rejects.toMatchObject({ code: 'missing_apple_oid' });
  });

  it('rejects intermediate certificate missing Apple WWDR OID 1.2.840.113635.100.6.2.1', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws({
      includeIntermediateOid: false,
    });
    await expect(
      verifyAppleJws(jws, { nowMs: fixedNowMs, trustedRootFingerprints: [rootFingerprint] }),
    ).rejects.toMatchObject({ code: 'missing_apple_oid' });
  });

  it('rejects intermediate certificate without BasicConstraints CA=true', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws({
      intermediateIsCa: false,
    });
    await expect(
      verifyAppleJws(jws, { nowMs: fixedNowMs, trustedRootFingerprints: [rootFingerprint] }),
    ).rejects.toMatchObject({ code: 'invalid_ca_constraints' });
  });

  it('rejects broken certificate chain signature (leaf not signed by intermediate)', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws({ wrongLeafSigner: true });
    await expect(
      verifyAppleJws(jws, { nowMs: fixedNowMs, trustedRootFingerprints: [rootFingerprint] }),
    ).rejects.toMatchObject({ code: 'certificate_signature_invalid' });
  });

  it('rejects expired leaf certificate at signedDate', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws({
      leafNotAfter: new Date('2026-01-01T00:00:00Z'),
      payload: { signedDate: Date.parse('2026-12-20T05:00:00Z') },
    });
    await expect(
      verifyAppleJws(jws, { nowMs: fixedNowMs, trustedRootFingerprints: [rootFingerprint] }),
    ).rejects.toMatchObject({ code: 'certificate_expired_or_not_yet_valid' });
  });

  it('rejects unsupported alg such as none or RS256', async () => {
    const { jws, rootFingerprint } = await createTestAppleChainAndJws({ alg: 'none' });
    await expect(
      verifyAppleJws(jws, { nowMs: fixedNowMs, trustedRootFingerprints: [rootFingerprint] }),
    ).rejects.toBeInstanceOf(AppleJwsVerificationError);
    await expect(
      verifyAppleJws(jws, { nowMs: fixedNowMs, trustedRootFingerprints: [rootFingerprint] }),
    ).rejects.toMatchObject({ code: 'unsupported_alg' });
  });
});

// ---------------------------------------------------------------------------
// 2. Production Apple Notification Mapping & Grace Period Fix Tests
// ---------------------------------------------------------------------------

describe('mapAppleNotification (production ASSN v2 mapping)', () => {
  const nowMs = Date.parse('2026-12-20T00:00:00Z');
  const futureMs = nowMs + 7 * 24 * 60 * 60 * 1000;
  const pastMs = nowMs - 60 * 1000;

  it('grants access during billing grace period (DID_FAIL_TO_RENEW + GRACE_PERIOD)', () => {
    const mapped = mapAppleNotification('DID_FAIL_TO_RENEW', 'GRACE_PERIOD', pastMs, false, nowMs);
    expect(mapped).toEqual({
      status: 'grace',
      entitlementState: 'payment_issue_with_access',
    });
    expect(rankForAppleSubscription(mapped!.entitlementState)).toBe('standard');
    expect(isAppleActiveEntitlementState(mapped!.entitlementState)).toBe(true);
  });

  it('revokes access when DID_FAIL_TO_RENEW has no GRACE_PERIOD subtype', () => {
    const mapped = mapAppleNotification('DID_FAIL_TO_RENEW', undefined, pastMs, false, nowMs);
    expect(mapped).toEqual({
      status: 'billing_retry',
      entitlementState: 'payment_issue_no_access',
    });
    expect(rankForAppleSubscription(mapped!.entitlementState)).toBe('free');
    expect(isAppleActiveEntitlementState(mapped!.entitlementState)).toBe(false);
    expect(isBlockingEntitlementState(mapped!.entitlementState)).toBe(true);
  });

  it('revokes access on GRACE_PERIOD_EXPIRED instead of reactivating', () => {
    const mapped = mapAppleNotification('GRACE_PERIOD_EXPIRED', undefined, pastMs, false, nowMs);
    expect(mapped).toEqual({
      status: 'billing_retry',
      entitlementState: 'payment_issue_no_access',
    });
    expect(rankForAppleSubscription(mapped!.entitlementState)).toBe('free');
    expect(isAppleActiveEntitlementState(mapped!.entitlementState)).toBe(false);
  });

  it('restores access on DID_RENEW:BILLING_RECOVERY', () => {
    expect(mapAppleNotification('DID_RENEW', 'BILLING_RECOVERY', futureMs, false, nowMs)).toEqual({
      status: 'active',
      entitlementState: 'active',
    });
  });

  it('returns null for non-entitlement notifications so expired subscriptions are never reactivated', () => {
    expect(mapAppleNotification('TEST', undefined, undefined, false, nowMs)).toBeNull();
    expect(mapAppleNotification('CONSUMPTION_REQUEST', undefined, pastMs, false, nowMs)).toBeNull();
    expect(mapAppleNotification('PRICE_INCREASE', 'PENDING', futureMs, false, nowMs)).toBeNull();
    expect(mapAppleNotification('REFUND_DECLINED', undefined, futureMs, false, nowMs)).toBeNull();
    expect(mapAppleNotification('UNKNOWN_FUTURE_EVENT', undefined, pastMs, false, nowMs)).toBeNull();
  });

  it('maps SUBSCRIBED INITIAL_BUY with FREE_TRIAL to trial + active + trialUsed', () => {
    expect(mapAppleNotification('SUBSCRIBED', 'INITIAL_BUY', futureMs, true, nowMs)).toEqual({
      status: 'trial',
      entitlementState: 'active',
      trialUsed: true,
    });
  });

  it('maps AUTO_RENEW_DISABLED to cancelled_but_active_until_end while period is active, expired once past', () => {
    expect(
      mapAppleNotification('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED', futureMs, false, nowMs),
    ).toEqual({
      status: 'canceled',
      entitlementState: 'cancelled_but_active_until_end',
    });
    expect(
      mapAppleNotification('DID_CHANGE_RENEWAL_STATUS', 'AUTO_RENEW_DISABLED', pastMs, false, nowMs),
    ).toEqual({
      status: 'canceled',
      entitlementState: 'expired',
    });
  });

  it('uses renewalInfo.gracePeriodExpiresDate during grace period', () => {
    const graceEndMs = nowMs + 16 * 24 * 60 * 60 * 1000;
    const mapped = mapAppleNotification('DID_FAIL_TO_RENEW', 'GRACE_PERIOD', pastMs, false, nowMs)!;
    expect(
      effectiveApplePeriodEndMs(mapped, { expiresDate: pastMs }, { gracePeriodExpiresDate: graceEndMs }),
    ).toBe(graceEndMs);
  });
});

// ---------------------------------------------------------------------------
// 3. Transaction Claim Validation & client_sync Restoration Tests
// ---------------------------------------------------------------------------

describe('validateVerifiedAppleTransaction & decideAppleClientSync', () => {
  const nowMs = Date.parse('2026-12-20T00:00:00Z');
  const futureMs = nowMs + 30 * 24 * 60 * 60 * 1000;
  const userId = '11111111-2222-3333-4444-555555555555';
  const otherUserId = '99999999-2222-3333-4444-555555555555';
  const allowedEnvs = resolveAllowedAppleEnvironments(undefined);

  it('rejects mismatched bundleId, Xcode environment, unknown productId, expired, revoked, and foreign appAccountToken', () => {
    const baseTx = {
      bundleId: APPLE_DEFAULT_BUNDLE_ID,
      environment: 'Production',
      productId: APPLE_COACHING_PRODUCT_ID,
      originalTransactionId: 'orig_1',
      expiresDate: futureMs,
      appAccountToken: userId,
    };

    expect(
      validateVerifiedAppleTransaction(baseTx, {
        expectedBundleId: APPLE_DEFAULT_BUNDLE_ID,
        allowedEnvironments: allowedEnvs,
        forClientSync: true,
        authUserId: userId,
        nowMs,
      }).ok,
    ).toBe(true);

    expect(
      validateVerifiedAppleTransaction(
        { ...baseTx, bundleId: 'com.evil.app' },
        {
          expectedBundleId: APPLE_DEFAULT_BUNDLE_ID,
          allowedEnvironments: allowedEnvs,
          forClientSync: true,
          authUserId: userId,
          nowMs,
        },
      ),
    ).toMatchObject({ ok: false, statusCode: 403, error: 'bundle_id_mismatch' });

    expect(
      validateVerifiedAppleTransaction(
        { ...baseTx, environment: 'Xcode' },
        {
          expectedBundleId: APPLE_DEFAULT_BUNDLE_ID,
          allowedEnvironments: allowedEnvs,
          forClientSync: true,
          authUserId: userId,
          nowMs,
        },
      ),
    ).toMatchObject({ ok: false, statusCode: 403, error: 'disallowed_apple_environment' });

    expect(
      validateVerifiedAppleTransaction(
        { ...baseTx, productId: 'jp.jazzify.fake.product' },
        {
          expectedBundleId: APPLE_DEFAULT_BUNDLE_ID,
          allowedEnvironments: allowedEnvs,
          forClientSync: true,
          authUserId: userId,
          nowMs,
        },
      ),
    ).toMatchObject({ ok: false, statusCode: 400, error: 'unknown_apple_product_id' });

    expect(
      validateVerifiedAppleTransaction(
        { ...baseTx, expiresDate: nowMs - 1000 },
        {
          expectedBundleId: APPLE_DEFAULT_BUNDLE_ID,
          allowedEnvironments: allowedEnvs,
          forClientSync: true,
          authUserId: userId,
          nowMs,
        },
      ),
    ).toMatchObject({ ok: false, statusCode: 409, error: 'transaction_expired' });

    expect(
      validateVerifiedAppleTransaction(
        { ...baseTx, revocationDate: nowMs - 1000 },
        {
          expectedBundleId: APPLE_DEFAULT_BUNDLE_ID,
          allowedEnvironments: allowedEnvs,
          forClientSync: true,
          authUserId: userId,
          nowMs,
        },
      ),
    ).toMatchObject({ ok: false, statusCode: 409, error: 'transaction_revoked' });

    expect(
      validateVerifiedAppleTransaction(
        { ...baseTx, appAccountToken: otherUserId },
        {
          expectedBundleId: APPLE_DEFAULT_BUNDLE_ID,
          allowedEnvironments: allowedEnvs,
          forClientSync: true,
          authUserId: userId,
          nowMs,
        },
      ),
    ).toMatchObject({ ok: false, statusCode: 403, error: 'app_account_token_mismatch' });
  });

  it('does NOT short-circuit client_sync when subscriptions already has the same Apple coaching product so restore repairs missing coaching_subscriptions', () => {
    const decision = decideAppleClientSync(
      {
        provider: 'apple',
        provider_subscription_id: 'orig_1',
        provider_product_id: APPLE_COACHING_PRODUCT_ID,
        entitlement_state: 'active',
        status: 'active',
        current_period_ends_at: new Date(futureMs).toISOString(),
        trial_used: false,
      },
      null,
      {
        originalTransactionId: 'orig_1',
        productId: APPLE_COACHING_PRODUCT_ID,
        expiresDateMs: futureMs,
        isFreeTrial: false,
      },
    );

    expect(decision).toMatchObject({
      action: 'sync',
      planCode: 'core_monthly',
      entitlementState: 'active',
      syncCoaching: true,
    });
  });

  it('preserves cancelled_but_active_until_end while still repairing coaching_subscriptions on same-period restore', () => {
    const decision = decideAppleClientSync(
      {
        provider: 'apple',
        provider_subscription_id: 'orig_1',
        provider_product_id: APPLE_COACHING_PRODUCT_ID,
        entitlement_state: 'cancelled_but_active_until_end',
        status: 'canceled',
        current_period_ends_at: new Date(futureMs).toISOString(),
        trial_used: true,
      },
      null,
      {
        originalTransactionId: 'orig_1',
        productId: APPLE_COACHING_PRODUCT_ID,
        expiresDateMs: futureMs,
        isFreeTrial: false,
      },
    );

    expect(decision).toMatchObject({
      action: 'sync',
      status: 'canceled',
      entitlementState: 'cancelled_but_active_until_end',
      syncCoaching: true,
      clearCoachingPendingCancel: false,
    });
  });

  it('returns conflict when Stripe or Lemon has an ongoing or billing-retry subscription (including payment_issue_no_access)', () => {
    expect(
      decideAppleClientSync(
        { provider: 'stripe', entitlement_state: 'payment_issue_no_access' },
        null,
        {
          originalTransactionId: 'orig_1',
          productId: APPLE_COACHING_PRODUCT_ID,
          expiresDateMs: futureMs,
          isFreeTrial: false,
        },
      ),
    ).toEqual({ action: 'conflict', reason: 'active_other_provider' });

    expect(
      decideAppleClientSync(
        { provider: 'none', entitlement_state: 'expired' },
        { provider: 'stripe', entitlement_state: 'payment_issue_no_access' },
        {
          originalTransactionId: 'orig_1',
          productId: APPLE_COACHING_PRODUCT_ID,
          expiresDateMs: futureMs,
          isFreeTrial: false,
        },
      ),
    ).toEqual({ action: 'conflict', reason: 'active_other_provider_coaching' });
  });

  it('blocks Apple webhook mirror when Web provider has payment_issue_no_access', () => {
    expect(
      shouldSkipAppleMirrorForExistingProvider({
        provider: 'stripe',
        entitlement_state: 'payment_issue_no_access',
      }),
    ).toBe(true);
    expect(
      shouldSkipAppleMirrorForExistingProvider({
        provider: 'lemon',
        entitlement_state: 'payment_issue_no_access',
      }),
    ).toBe(true);
    expect(
      shouldSkipAppleMirrorForExistingProvider({
        provider: 'stripe',
        entitlement_state: 'expired',
      }),
    ).toBe(false);
  });

  it('maps product helpers and trial monotonicity accurately', () => {
    expect(isAppleCoachingProduct(APPLE_COACHING_PRODUCT_ID)).toBe(true);
    expect(isAppleCoachingProduct(APPLE_MONTHLY_PRODUCT_ID)).toBe(false);
    expect(planCodeForAppleProduct(APPLE_COACHING_PRODUCT_ID)).toBe('core_monthly');
    expect(planCodeForAppleProduct(APPLE_YEARLY_PRODUCT_ID)).toBe('core_yearly');
    expect(planCodeForAppleProduct('unknown')).toBeNull();
    expect(isAppleFreeTrialOffer({ offerDiscountType: 'FREE_TRIAL' })).toBe(true);
    expect(nextAppleTrialUsed(true, false)).toBe(true);
    expect(appleTrialBecameUsed(false, true)).toBe(true);
    expect(shouldExpireAppleCoachingOnNotification('DID_RENEW', APPLE_MONTHLY_PRODUCT_ID, 'active')).toBe(
      true,
    );
    expect(
      shouldExpireAppleCoachingOnNotification(
        'DID_CHANGE_RENEWAL_PREF',
        APPLE_MONTHLY_PRODUCT_ID,
        'active',
      ),
    ).toBe(false);
  });
});
