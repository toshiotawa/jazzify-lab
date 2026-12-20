/**
 * Cryptographic JWS & X.509 certificate-chain verifier for Apple App Store
 * Server Notifications v2 (`signedPayload`, `signedTransactionInfo`,
 * `signedRenewalInfo`) and StoreKit 2 `VerificationResult.jwsRepresentation`.
 *
 * Uses only the standard Web Crypto API (`crypto.subtle`) so the exact same
 * module runs in both Supabase Edge Functions (Deno) and Vitest (Node 22+).
 */

export const APPLE_ROOT_CA_G3_SHA256 =
  '63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179';

export const APPLE_ROOT_CA_G2_SHA256 =
  'c2b9b042dd57830e7d117dac55ac8ae19407d38e41d88f3215bc3a890444a050';

export const DEFAULT_APPLE_TRUSTED_ROOT_FINGERPRINTS: readonly string[] = [
  APPLE_ROOT_CA_G3_SHA256,
  APPLE_ROOT_CA_G2_SHA256,
];

/** Marker extension OID on Apple App Store signing leaf certificates. */
export const APPLE_LEAF_EXTENSION_OID = '1.2.840.113635.100.6.11.1';

/** Marker extension OID on Apple WWDR intermediate certificates. */
export const APPLE_INTERMEDIATE_EXTENSION_OID = '1.2.840.113635.100.6.2.1';

const OID_BASIC_CONSTRAINTS = '2.5.29.19';
const OID_EC_PUBLIC_KEY = '1.2.840.10045.2.1';
const OID_RSA_ENCRYPTION = '1.2.840.113549.1.1.1';
const OID_CURVE_P256 = '1.2.840.10045.3.1.7';
const OID_CURVE_P384 = '1.3.132.0.34';
const OID_CURVE_P521 = '1.3.132.0.35';

const OID_ECDSA_WITH_SHA256 = '1.2.840.10045.4.3.2';
const OID_ECDSA_WITH_SHA384 = '1.2.840.10045.4.3.3';
const OID_ECDSA_WITH_SHA512 = '1.2.840.10045.4.3.4';
const OID_RSA_WITH_SHA256 = '1.2.840.113549.1.1.11';
const OID_RSA_WITH_SHA384 = '1.2.840.113549.1.1.12';
const OID_RSA_WITH_SHA512 = '1.2.840.113549.1.1.13';

const MAX_FUTURE_SIGNED_DATE_SKEW_MS = 5 * 60 * 1000;

export type AppleJwsVerificationErrorCode =
  | 'invalid_jws_format'
  | 'unsupported_alg'
  | 'invalid_x5c_chain'
  | 'invalid_certificate'
  | 'untrusted_root_certificate'
  | 'missing_apple_oid'
  | 'invalid_ca_constraints'
  | 'certificate_expired_or_not_yet_valid'
  | 'issuer_subject_mismatch'
  | 'certificate_signature_invalid'
  | 'jws_signature_invalid'
  | 'invalid_payload';

export class AppleJwsVerificationError extends Error {
  readonly code: AppleJwsVerificationErrorCode;

  constructor(code: AppleJwsVerificationErrorCode, message: string) {
    super(message);
    this.name = 'AppleJwsVerificationError';
    this.code = code;
  }
}

export interface VerifyAppleJwsOptions {
  /** Override current timestamp (ms) for deterministic verification/tests. */
  nowMs?: number;
  /** Override trusted root CA SHA-256 hex fingerprints (lowercase). */
  trustedRootFingerprints?: readonly string[];
  /**
   * Whether to enforce Apple App Store leaf/intermediate marker OIDs
   * (`1.2.840.113635.100.6.11.1` / `1.2.840.113635.100.6.2.1`). Defaults to true.
   */
  requireAppleOids?: boolean;
}

export interface AppleJwsHeader {
  alg: string;
  x5c: string[];
  [key: string]: unknown;
}

export interface VerifiedAppleJws<T> {
  header: AppleJwsHeader;
  payload: T;
  rootFingerprint: string;
}

interface Asn1Node {
  tag: number;
  start: number;
  contentStart: number;
  end: number;
}

interface ParsedX509Certificate {
  der: Uint8Array<ArrayBuffer>;
  tbsRaw: Uint8Array<ArrayBuffer>;
  signatureAlgorithmOid: string;
  signatureBytes: Uint8Array<ArrayBuffer>;
  issuerRaw: Uint8Array<ArrayBuffer>;
  subjectRaw: Uint8Array<ArrayBuffer>;
  notBeforeMs: number;
  notAfterMs: number;
  spkiRaw: Uint8Array<ArrayBuffer>;
  publicKeyAlgorithmOid: string;
  ecCurveOid: string | null;
  extensionOids: Set<string>;
  isCa: boolean;
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder('utf-8', { fatal: true });

function copyToArrayBufferBytes(view: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(view.byteLength));
  out.set(view);
  return out;
}

function bytesEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

function toHex(bytes: Uint8Array): string {
  let hex = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return hex;
}

function decodeBase64Strict(input: string, isBase64Url: boolean): Uint8Array<ArrayBuffer> {
  const cleaned = isBase64Url ? input : input.replace(/\s+/g, '');
  if (!cleaned) {
    throw new AppleJwsVerificationError('invalid_jws_format', 'Empty base64 input');
  }
  if (isBase64Url && !/^[A-Za-z0-9_-]+$/.test(cleaned)) {
    throw new AppleJwsVerificationError('invalid_jws_format', 'Invalid base64url characters');
  }
  if (!isBase64Url && !/^[A-Za-z0-9+/]+={0,2}$/.test(cleaned)) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Invalid base64 certificate');
  }
  const normalized = isBase64Url
    ? cleaned.replace(/-/g, '+').replace(/_/g, '/')
    : cleaned;
  const remainder = normalized.length % 4;
  if (remainder === 1) {
    throw new AppleJwsVerificationError('invalid_jws_format', 'Invalid base64 length');
  }
  const padded = remainder === 0 ? normalized : normalized + '='.repeat(4 - remainder);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    throw new AppleJwsVerificationError('invalid_jws_format', 'Base64 decode failed');
  }
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function readAsn1Node(bytes: Uint8Array, offset: number, limit: number): Asn1Node {
  if (offset + 2 > limit) {
    throw new AppleJwsVerificationError('invalid_certificate', 'ASN.1 node truncated');
  }
  const tag = bytes[offset];
  const lengthByte = bytes[offset + 1];
  let contentStart = offset + 2;
  let length: number;

  if ((lengthByte & 0x80) === 0) {
    length = lengthByte;
  } else {
    const numOctets = lengthByte & 0x7f;
    if (numOctets === 0 || numOctets > 3) {
      throw new AppleJwsVerificationError('invalid_certificate', 'Unsupported ASN.1 length encoding');
    }
    if (contentStart + numOctets > limit) {
      throw new AppleJwsVerificationError('invalid_certificate', 'ASN.1 length octets truncated');
    }
    length = 0;
    for (let i = 0; i < numOctets; i += 1) {
      length = length * 256 + bytes[contentStart + i];
    }
    contentStart += numOctets;
  }

  const end = contentStart + length;
  if (end > limit) {
    throw new AppleJwsVerificationError('invalid_certificate', 'ASN.1 node exceeds bounds');
  }

  return { tag, start: offset, contentStart, end };
}

function readAsn1Children(bytes: Uint8Array, container: Asn1Node): Asn1Node[] {
  const children: Asn1Node[] = [];
  let cursor = container.contentStart;
  while (cursor < container.end) {
    const child = readAsn1Node(bytes, cursor, container.end);
    children.push(child);
    cursor = child.end;
  }
  if (cursor !== container.end) {
    throw new AppleJwsVerificationError('invalid_certificate', 'ASN.1 container trailing bytes');
  }
  return children;
}

function decodeOid(bytes: Uint8Array, node: Asn1Node): string {
  if (node.tag !== 0x06 || node.contentStart >= node.end) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Invalid ASN.1 OID');
  }
  const first = bytes[node.contentStart];
  const arcs: number[] = [Math.floor(first / 40), first % 40];
  let value = 0;
  let inMultiByte = false;

  for (let i = node.contentStart + 1; i < node.end; i += 1) {
    const octet = bytes[i];
    if (!inMultiByte && octet === 0x80) {
      throw new AppleJwsVerificationError('invalid_certificate', 'Non-canonical OID encoding');
    }
    value = value * 128 + (octet & 0x7f);
    if ((octet & 0x80) === 0) {
      arcs.push(value);
      value = 0;
      inMultiByte = false;
    } else {
      inMultiByte = true;
    }
  }

  if (inMultiByte) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Truncated ASN.1 OID');
  }

  return arcs.join('.');
}

function decodeAsn1Time(bytes: Uint8Array, node: Asn1Node): number {
  const text = textDecoder.decode(bytes.subarray(node.contentStart, node.end));
  if (node.tag === 0x17) {
    // UTCTime: YYMMDDHHMMSSZ
    const match = /^(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})Z$/.exec(text);
    if (!match) {
      throw new AppleJwsVerificationError('invalid_certificate', `Invalid UTCTime: ${text}`);
    }
    const yy = Number.parseInt(match[1], 10);
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    return Date.UTC(
      year,
      Number.parseInt(match[2], 10) - 1,
      Number.parseInt(match[3], 10),
      Number.parseInt(match[4], 10),
      Number.parseInt(match[5], 10),
      Number.parseInt(match[6], 10),
    );
  }
  if (node.tag === 0x18) {
    // GeneralizedTime: YYYYMMDDHHMMSSZ
    const match = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})(?:\.\d+)?Z$/.exec(text);
    if (!match) {
      throw new AppleJwsVerificationError('invalid_certificate', `Invalid GeneralizedTime: ${text}`);
    }
    return Date.UTC(
      Number.parseInt(match[1], 10),
      Number.parseInt(match[2], 10) - 1,
      Number.parseInt(match[3], 10),
      Number.parseInt(match[4], 10),
      Number.parseInt(match[5], 10),
      Number.parseInt(match[6], 10),
    );
  }
  throw new AppleJwsVerificationError('invalid_certificate', 'Unexpected ASN.1 time tag');
}

function parseBasicConstraintsIsCa(extValueBytes: Uint8Array): boolean {
  const seq = readAsn1Node(extValueBytes, 0, extValueBytes.byteLength);
  if (seq.tag !== 0x30) {
    return false;
  }
  const children = readAsn1Children(extValueBytes, seq);
  if (children.length === 0) {
    return false;
  }
  const first = children[0];
  if (first.tag === 0x01 && first.end - first.contentStart === 1) {
    return extValueBytes[first.contentStart] !== 0x00;
  }
  return false;
}

function parseX509Certificate(der: Uint8Array<ArrayBuffer>): ParsedX509Certificate {
  const rootSeq = readAsn1Node(der, 0, der.byteLength);
  if (rootSeq.tag !== 0x30 || rootSeq.end !== der.byteLength) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Certificate is not a single DER SEQUENCE');
  }
  const certParts = readAsn1Children(der, rootSeq);
  if (certParts.length !== 3) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Certificate must have 3 top-level fields');
  }

  const [tbsNode, sigAlgNode, sigValNode] = certParts;
  if (tbsNode.tag !== 0x30 || sigAlgNode.tag !== 0x30 || sigValNode.tag !== 0x03) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Invalid certificate structure tags');
  }

  const sigAlgChildren = readAsn1Children(der, sigAlgNode);
  if (sigAlgChildren.length < 1) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Missing signature algorithm OID');
  }
  const signatureAlgorithmOid = decodeOid(der, sigAlgChildren[0]);

  if (sigValNode.end - sigValNode.contentStart < 2 || der[sigValNode.contentStart] !== 0x00) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Invalid certificate signature BIT STRING');
  }
  const signatureBytes = copyToArrayBufferBytes(der.subarray(sigValNode.contentStart + 1, sigValNode.end));

  const tbsChildren = readAsn1Children(der, tbsNode);
  let idx = 0;
  if (tbsChildren[idx]?.tag === 0xa0) {
    // Explicit [0] version
    idx += 1;
  }
  // serialNumber, signature, issuer, validity, subject, subjectPublicKeyInfo
  if (tbsChildren.length < idx + 6) {
    throw new AppleJwsVerificationError('invalid_certificate', 'TBS certificate missing required fields');
  }
  const issuerNode = tbsChildren[idx + 2];
  const validityNode = tbsChildren[idx + 3];
  const subjectNode = tbsChildren[idx + 4];
  const spkiNode = tbsChildren[idx + 5];

  if (
    issuerNode.tag !== 0x30 ||
    validityNode.tag !== 0x30 ||
    subjectNode.tag !== 0x30 ||
    spkiNode.tag !== 0x30
  ) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Invalid TBS required field tags');
  }

  const validityChildren = readAsn1Children(der, validityNode);
  if (validityChildren.length !== 2) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Invalid certificate validity field');
  }
  const notBeforeMs = decodeAsn1Time(der, validityChildren[0]);
  const notAfterMs = decodeAsn1Time(der, validityChildren[1]);

  const spkiChildren = readAsn1Children(der, spkiNode);
  if (spkiChildren.length !== 2 || spkiChildren[0].tag !== 0x30 || spkiChildren[1].tag !== 0x03) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Invalid SubjectPublicKeyInfo');
  }
  const spkiAlgChildren = readAsn1Children(der, spkiChildren[0]);
  if (spkiAlgChildren.length < 1) {
    throw new AppleJwsVerificationError('invalid_certificate', 'Missing SPKI algorithm OID');
  }
  const publicKeyAlgorithmOid = decodeOid(der, spkiAlgChildren[0]);
  let ecCurveOid: string | null = null;
  if (publicKeyAlgorithmOid === OID_EC_PUBLIC_KEY && spkiAlgChildren.length >= 2 && spkiAlgChildren[1].tag === 0x06) {
    ecCurveOid = decodeOid(der, spkiAlgChildren[1]);
  }

  const extensionOids = new Set<string>();
  let isCa = false;
  for (let i = idx + 6; i < tbsChildren.length; i += 1) {
    const field = tbsChildren[i];
    if (field.tag !== 0xa3) continue;
    const extContainer = readAsn1Node(der, field.contentStart, field.end);
    if (extContainer.tag !== 0x30) {
      throw new AppleJwsVerificationError('invalid_certificate', 'Invalid X.509 extensions container');
    }
    const extensions = readAsn1Children(der, extContainer);
    for (const extNode of extensions) {
      if (extNode.tag !== 0x30) {
        throw new AppleJwsVerificationError('invalid_certificate', 'Invalid X.509 extension entry');
      }
      const extParts = readAsn1Children(der, extNode);
      if (extParts.length < 2) {
        throw new AppleJwsVerificationError('invalid_certificate', 'Incomplete X.509 extension');
      }
      const extOid = decodeOid(der, extParts[0]);
      extensionOids.add(extOid);
      const extValueNode = extParts[extParts.length - 1];
      if (extOid === OID_BASIC_CONSTRAINTS && extValueNode.tag === 0x04) {
        isCa = parseBasicConstraintsIsCa(der.subarray(extValueNode.contentStart, extValueNode.end));
      }
    }
  }

  return {
    der,
    tbsRaw: copyToArrayBufferBytes(der.subarray(tbsNode.start, tbsNode.end)),
    signatureAlgorithmOid,
    signatureBytes,
    issuerRaw: copyToArrayBufferBytes(der.subarray(issuerNode.start, issuerNode.end)),
    subjectRaw: copyToArrayBufferBytes(der.subarray(subjectNode.start, subjectNode.end)),
    notBeforeMs,
    notAfterMs,
    spkiRaw: copyToArrayBufferBytes(der.subarray(spkiNode.start, spkiNode.end)),
    publicKeyAlgorithmOid,
    ecCurveOid,
    extensionOids,
    isCa,
  };
}

function ecCurveSpecFromOid(
  curveOid: string | null,
): { namedCurve: 'P-256' | 'P-384' | 'P-521'; coordLength: number } | null {
  switch (curveOid) {
    case OID_CURVE_P256:
      return { namedCurve: 'P-256', coordLength: 32 };
    case OID_CURVE_P384:
      return { namedCurve: 'P-384', coordLength: 48 };
    case OID_CURVE_P521:
      return { namedCurve: 'P-521', coordLength: 66 };
    default:
      return null;
  }
}

function ecdsaIntegerToFixedBytes(
  der: Uint8Array,
  node: Asn1Node,
  coordLength: number,
): Uint8Array<ArrayBuffer> {
  if (node.tag !== 0x02 || node.contentStart >= node.end) {
    throw new AppleJwsVerificationError('certificate_signature_invalid', 'Invalid ECDSA INTEGER');
  }
  let start = node.contentStart;
  const end = node.end;
  if ((der[start] & 0x80) !== 0) {
    throw new AppleJwsVerificationError('certificate_signature_invalid', 'Negative ECDSA integer');
  }
  while (start < end - 1 && der[start] === 0x00) {
    start += 1;
  }
  const sliceLen = end - start;
  if (sliceLen > coordLength) {
    throw new AppleJwsVerificationError('certificate_signature_invalid', 'ECDSA integer exceeds curve size');
  }
  const out = new Uint8Array(new ArrayBuffer(coordLength));
  out.set(der.subarray(start, end), coordLength - sliceLen);
  return out;
}

function derEcdsaSignatureToP1363(
  derSig: Uint8Array,
  coordLength: number,
): Uint8Array<ArrayBuffer> {
  const seq = readAsn1Node(derSig, 0, derSig.byteLength);
  if (seq.tag !== 0x30 || seq.end !== derSig.byteLength) {
    throw new AppleJwsVerificationError('certificate_signature_invalid', 'Invalid DER ECDSA signature');
  }
  const parts = readAsn1Children(derSig, seq);
  if (parts.length !== 2) {
    throw new AppleJwsVerificationError('certificate_signature_invalid', 'DER ECDSA signature must have r and s');
  }
  const r = ecdsaIntegerToFixedBytes(derSig, parts[0], coordLength);
  const s = ecdsaIntegerToFixedBytes(derSig, parts[1], coordLength);
  const out = new Uint8Array(new ArrayBuffer(coordLength * 2));
  out.set(r, 0);
  out.set(s, coordLength);
  return out;
}

function signatureSpecFromOid(
  oid: string,
): { family: 'ecdsa' | 'rsa'; hash: 'SHA-256' | 'SHA-384' | 'SHA-512' } | null {
  switch (oid) {
    case OID_ECDSA_WITH_SHA256:
      return { family: 'ecdsa', hash: 'SHA-256' };
    case OID_ECDSA_WITH_SHA384:
      return { family: 'ecdsa', hash: 'SHA-384' };
    case OID_ECDSA_WITH_SHA512:
      return { family: 'ecdsa', hash: 'SHA-512' };
    case OID_RSA_WITH_SHA256:
      return { family: 'rsa', hash: 'SHA-256' };
    case OID_RSA_WITH_SHA384:
      return { family: 'rsa', hash: 'SHA-384' };
    case OID_RSA_WITH_SHA512:
      return { family: 'rsa', hash: 'SHA-512' };
    default:
      return null;
  }
}

async function verifyCertificateSignature(
  child: ParsedX509Certificate,
  issuer: ParsedX509Certificate,
): Promise<void> {
  if (!bytesEqual(child.issuerRaw, issuer.subjectRaw)) {
    throw new AppleJwsVerificationError(
      'issuer_subject_mismatch',
      'Certificate issuer DN does not match parent subject DN',
    );
  }

  const sigSpec = signatureSpecFromOid(child.signatureAlgorithmOid);
  if (!sigSpec) {
    throw new AppleJwsVerificationError(
      'certificate_signature_invalid',
      `Unsupported certificate signature algorithm: ${child.signatureAlgorithmOid}`,
    );
  }

  if (sigSpec.family === 'ecdsa') {
    if (issuer.publicKeyAlgorithmOid !== OID_EC_PUBLIC_KEY) {
      throw new AppleJwsVerificationError(
        'certificate_signature_invalid',
        'Issuer key is not ECDSA for ECDSA certificate signature',
      );
    }
    const curveSpec = ecCurveSpecFromOid(issuer.ecCurveOid);
    if (!curveSpec) {
      throw new AppleJwsVerificationError(
        'certificate_signature_invalid',
        `Unsupported EC curve OID: ${issuer.ecCurveOid ?? 'none'}`,
      );
    }
    const key = await crypto.subtle.importKey(
      'spki',
      issuer.spkiRaw,
      { name: 'ECDSA', namedCurve: curveSpec.namedCurve },
      false,
      ['verify'],
    );
    const p1363Sig = derEcdsaSignatureToP1363(child.signatureBytes, curveSpec.coordLength);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: sigSpec.hash },
      key,
      p1363Sig,
      child.tbsRaw,
    );
    if (!valid) {
      throw new AppleJwsVerificationError(
        'certificate_signature_invalid',
        'X.509 ECDSA certificate signature verification failed',
      );
    }
    return;
  }

  if (issuer.publicKeyAlgorithmOid !== OID_RSA_ENCRYPTION) {
    throw new AppleJwsVerificationError(
      'certificate_signature_invalid',
      'Issuer key is not RSA for RSA certificate signature',
    );
  }
  const key = await crypto.subtle.importKey(
    'spki',
    issuer.spkiRaw,
    { name: 'RSASSA-PKCS1-v1_5', hash: sigSpec.hash },
    false,
    ['verify'],
  );
  const valid = await crypto.subtle.verify(
    { name: 'RSASSA-PKCS1-v1_5' },
    key,
    child.signatureBytes,
    child.tbsRaw,
  );
  if (!valid) {
    throw new AppleJwsVerificationError(
      'certificate_signature_invalid',
      'X.509 RSA certificate signature verification failed',
    );
  }
}

function assertCertificateValidAt(cert: ParsedX509Certificate, effectiveDateMs: number): void {
  if (effectiveDateMs < cert.notBeforeMs || effectiveDateMs > cert.notAfterMs) {
    throw new AppleJwsVerificationError(
      'certificate_expired_or_not_yet_valid',
      'X.509 certificate is outside its validity window',
    );
  }
}

/**
 * Cryptographically verifies an Apple JWS (`signedPayload`, `signedTransactionInfo`,
 * `signedRenewalInfo`, or StoreKit 2 `jwsRepresentation`) against pinned Apple Root
 * CA certificates, the full `x5c` certificate chain, Apple marker OIDs, certificate
 * validity dates, and the ES256 JWS signature.
 */
export async function verifyAppleJws<T extends Record<string, unknown>>(
  jws: string,
  options: VerifyAppleJwsOptions = {},
): Promise<VerifiedAppleJws<T>> {
  if (typeof jws !== 'string') {
    throw new AppleJwsVerificationError('invalid_jws_format', 'JWS must be a string');
  }
  const parts = jws.split('.');
  if (parts.length !== 3 || parts.some((p) => p.length === 0)) {
    throw new AppleJwsVerificationError('invalid_jws_format', 'JWS must have exactly 3 segments');
  }

  let rawHeader: unknown;
  try {
    rawHeader = JSON.parse(textDecoder.decode(decodeBase64Strict(parts[0], true)));
  } catch (err) {
    if (err instanceof AppleJwsVerificationError) throw err;
    throw new AppleJwsVerificationError('invalid_jws_format', 'Invalid JWS header JSON');
  }

  if (typeof rawHeader !== 'object' || rawHeader === null || Array.isArray(rawHeader)) {
    throw new AppleJwsVerificationError('invalid_jws_format', 'JWS header must be an object');
  }
  const headerObj = rawHeader as Record<string, unknown>;
  if (headerObj.alg !== 'ES256') {
    throw new AppleJwsVerificationError(
      'unsupported_alg',
      `Unsupported JWS algorithm: ${String(headerObj.alg)}`,
    );
  }
  if (
    !Array.isArray(headerObj.x5c) ||
    headerObj.x5c.length !== 3 ||
    !headerObj.x5c.every((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0)
  ) {
    throw new AppleJwsVerificationError(
      'invalid_x5c_chain',
      'JWS header x5c must contain exactly 3 certificates [leaf, intermediate, root]',
    );
  }

  let rawPayload: unknown;
  try {
    rawPayload = JSON.parse(textDecoder.decode(decodeBase64Strict(parts[1], true)));
  } catch (err) {
    if (err instanceof AppleJwsVerificationError) throw err;
    throw new AppleJwsVerificationError('invalid_payload', 'Invalid JWS payload JSON');
  }
  if (typeof rawPayload !== 'object' || rawPayload === null || Array.isArray(rawPayload)) {
    throw new AppleJwsVerificationError('invalid_payload', 'JWS payload must be a JSON object');
  }

  const nowMs = options.nowMs ?? Date.now();
  const payloadRecord = rawPayload as Record<string, unknown>;
  let effectiveDateMs = nowMs;
  if (typeof payloadRecord.signedDate === 'number' && Number.isFinite(payloadRecord.signedDate)) {
    if (payloadRecord.signedDate > nowMs + MAX_FUTURE_SIGNED_DATE_SKEW_MS) {
      throw new AppleJwsVerificationError(
        'certificate_expired_or_not_yet_valid',
        'JWS signedDate is unexpectedly far in the future',
      );
    }
    effectiveDateMs = payloadRecord.signedDate;
  }

  const [leafDer, intermediateDer, rootDer] = headerObj.x5c.map((b64) =>
    decodeBase64Strict(b64, false),
  );

  const rootDigest = await crypto.subtle.digest('SHA-256', rootDer);
  const rootFingerprint = toHex(new Uint8Array(rootDigest));
  const trustedRoots = new Set(
    (options.trustedRootFingerprints ?? DEFAULT_APPLE_TRUSTED_ROOT_FINGERPRINTS).map((fp) =>
      fp.replace(/:/g, '').trim().toLowerCase(),
    ),
  );
  if (!trustedRoots.has(rootFingerprint)) {
    throw new AppleJwsVerificationError(
      'untrusted_root_certificate',
      `Root certificate fingerprint ${rootFingerprint} is not a trusted Apple Root CA`,
    );
  }

  const leafCert = parseX509Certificate(leafDer);
  const intermediateCert = parseX509Certificate(intermediateDer);
  const rootCert = parseX509Certificate(rootDer);

  const requireAppleOids = options.requireAppleOids !== false;
  if (requireAppleOids) {
    if (!leafCert.extensionOids.has(APPLE_LEAF_EXTENSION_OID)) {
      throw new AppleJwsVerificationError(
        'missing_apple_oid',
        `Leaf certificate missing required Apple OID ${APPLE_LEAF_EXTENSION_OID}`,
      );
    }
    if (!intermediateCert.extensionOids.has(APPLE_INTERMEDIATE_EXTENSION_OID)) {
      throw new AppleJwsVerificationError(
        'missing_apple_oid',
        `Intermediate certificate missing required Apple OID ${APPLE_INTERMEDIATE_EXTENSION_OID}`,
      );
    }
  }

  if (!intermediateCert.isCa || !rootCert.isCa) {
    throw new AppleJwsVerificationError(
      'invalid_ca_constraints',
      'Intermediate and root certificates must have BasicConstraints CA=true',
    );
  }

  assertCertificateValidAt(rootCert, effectiveDateMs);
  assertCertificateValidAt(intermediateCert, effectiveDateMs);
  assertCertificateValidAt(leafCert, effectiveDateMs);

  await verifyCertificateSignature(rootCert, rootCert);
  await verifyCertificateSignature(intermediateCert, rootCert);
  await verifyCertificateSignature(leafCert, intermediateCert);

  if (leafCert.publicKeyAlgorithmOid !== OID_EC_PUBLIC_KEY || leafCert.ecCurveOid !== OID_CURVE_P256) {
    throw new AppleJwsVerificationError(
      'jws_signature_invalid',
      'Leaf certificate public key must be ECDSA P-256 for ES256 JWS',
    );
  }

  const jwsSigBytes = decodeBase64Strict(parts[2], true);
  if (jwsSigBytes.byteLength !== 64) {
    throw new AppleJwsVerificationError(
      'jws_signature_invalid',
      'ES256 JWS signature must be exactly 64 bytes',
    );
  }

  const leafPublicKey = await crypto.subtle.importKey(
    'spki',
    leafCert.spkiRaw,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['verify'],
  );

  const signingInput = copyToArrayBufferBytes(textEncoder.encode(`${parts[0]}.${parts[1]}`));
  const jwsValid = await crypto.subtle.verify(
    { name: 'ECDSA', hash: 'SHA-256' },
    leafPublicKey,
    jwsSigBytes,
    signingInput,
  );
  if (!jwsValid) {
    throw new AppleJwsVerificationError('jws_signature_invalid', 'JWS ES256 signature verification failed');
  }

  return {
    header: { ...headerObj, alg: 'ES256', x5c: headerObj.x5c },
    payload: rawPayload as T,
    rootFingerprint,
  };
}
