const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;

/**
 * Error thrown when a SHA-256 digest is malformed or does not match
 * the expected checksum for a sacred-text or reference pack.
 */
export class IntegrityError extends Error {
  readonly expected: string;
  readonly actual: string;
  readonly packId?: string;

  constructor(
    message: string,
    details: { expected: string; actual: string; packId?: string },
  ) {
    super(message);
    this.name = 'IntegrityError';
    this.expected = details.expected;
    this.actual = details.actual;
    this.packId = details.packId;
  }
}

/**
 * Trims, lowercases, and validates a 64-character hexadecimal SHA-256 digest.
 * Throws IntegrityError if the input is not a valid SHA-256 hex string.
 */
export function normalizeSha256(hash: string): string {
  const normalized = hash.trim().toLowerCase();
  if (!SHA256_HEX_REGEX.test(normalized)) {
    throw new IntegrityError('Malformed SHA-256 checksum: expected 64 hex characters.', {
      expected: '64-character hex SHA-256',
      actual: hash,
    });
  }
  return normalized;
}

function toBufferSource(input: string | Uint8Array): Uint8Array<ArrayBuffer> {
  if (typeof input === 'string') {
    return new TextEncoder().encode(input);
  }
  // Copy into a fresh ArrayBuffer-backed view so Web Crypto accepts it cleanly under strict TS.
  return new Uint8Array(input);
}

/**
 * Computes the lowercase 64-character SHA-256 hex digest using Web Crypto.
 */
export async function sha256Hex(input: string | Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error('Web Crypto subtle.digest is unavailable in this environment.');
  }

  const bytes = toBufferSource(input);
  const digestBuffer = await subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digestBuffer), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

/**
 * Verifies that the SHA-256 digest of `input` matches `expectedHash`.
 * Returns the verified lowercase hex digest, or throws IntegrityError on mismatch.
 */
export async function verifySha256(
  input: string | Uint8Array,
  expectedHash: string,
  packId?: string,
): Promise<string> {
  let normalizedExpected: string;
  try {
    normalizedExpected = normalizeSha256(expectedHash);
  } catch (err) {
    if (err instanceof IntegrityError && packId !== undefined) {
      throw new IntegrityError(err.message, {
        expected: err.expected,
        actual: err.actual,
        packId,
      });
    }
    throw err;
  }

  const actual = await sha256Hex(input);
  if (actual !== normalizedExpected) {
    const label = packId ? ` for pack "${packId}"` : '';
    throw new IntegrityError(`SHA-256 integrity check failed${label}.`, {
      expected: normalizedExpected,
      actual,
      packId,
    });
  }

  return actual;
}
