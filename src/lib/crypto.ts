import "server-only";
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  randomInt,
  sign,
  verify,
} from "node:crypto";

function masterKey(): Buffer {
  const v = process.env.PM_MASTER_KEY;
  if (!v || v.length < 32) throw new Error("PM_MASTER_KEY is missing or too short");
  return createHash("sha256").update(v).digest();
}
function subKey(label: string): Buffer {
  return createHmac("sha256", masterKey()).update(label).digest();
}

export const b64url = (b: Buffer) => b.toString("base64url");
export const fromB64url = (s: string) => Buffer.from(s, "base64url");
export const sha256hex = (s: string) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => b64url(randomBytes(bytes));

/** AES-256-GCM encryption with a key derived from PM_MASTER_KEY. */
export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", subKey("enc"), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return b64url(Buffer.concat([iv, c.getAuthTag(), ct]));
}
export function decrypt(enc: string): string {
  const raw = fromB64url(enc);
  const d = createDecipheriv("aes-256-gcm", subKey("enc"), raw.subarray(0, 12));
  d.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString("utf8");
}

/** Private link token (128-bit), derived so it can be shown again; only its hash is stored. */
export function linkToken(kind: "g" | "h", id: string, version: number): string {
  return b64url(createHmac("sha256", subKey("link")).update(`${kind}:${id}:${version}`).digest().subarray(0, 16));
}

// ---------- Ed25519 event keys ----------
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function newEventKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const spki = publicKey.export({ format: "der", type: "spki" }) as Buffer;
  const pkcs8 = privateKey.export({ format: "der", type: "pkcs8" }) as Buffer;
  return {
    publicKey: spki.subarray(SPKI_PREFIX.length).toString("base64"),
    privateKeyEnc: encrypt(pkcs8.toString("base64")),
  };
}

// ---------- QR token: PM1.<payload>.<signature> ----------
// payload = event_short_id (uint32) | ticket_id (16 bytes) | token_version (uint16)  = 22 bytes
export function buildQr(eventShortId: number, ticketId: string, version: number, privateKeyEnc: string): string {
  const p = Buffer.alloc(22);
  p.writeUInt32BE(eventShortId, 0);
  Buffer.from(ticketId.replace(/-/g, ""), "hex").copy(p, 4);
  p.writeUInt16BE(version, 20);
  const key = createPrivateKey({ key: Buffer.from(decrypt(privateKeyEnc), "base64"), format: "der", type: "pkcs8" });
  const sig = sign(null, p, key);
  return `PM1.${b64url(p)}.${b64url(sig)}`;
}

export type ParsedQr = { eventShortId: number; ticketId: string; version: number; payload: Buffer; sig: Buffer };

export function parseQr(qr: string): ParsedQr | null {
  const parts = qr.trim().split(".");
  if (parts.length !== 3 || parts[0] !== "PM1") return null;
  const payload = fromB64url(parts[1]);
  const sig = fromB64url(parts[2]);
  if (payload.length !== 22 || sig.length !== 64) return null;
  const hex = payload.subarray(4, 20).toString("hex");
  const ticketId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  return { eventShortId: payload.readUInt32BE(0), ticketId, version: payload.readUInt16BE(20), payload, sig };
}

export function verifyQr(parsed: ParsedQr, publicKeyB64: string): boolean {
  try {
    const key = createPublicKey({
      key: Buffer.concat([SPKI_PREFIX, Buffer.from(publicKeyB64, "base64")]),
      format: "der",
      type: "spki",
    });
    return verify(null, parsed.payload, key, parsed.sig);
  } catch {
    return false;
  }
}

// ---------- misc ----------
const REF_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alikes (0/O, 1/I/L)
export function ticketReference(code: string): string {
  let s = "";
  for (let i = 0; i < 6; i++) s += REF_ALPHABET[randomInt(REF_ALPHABET.length)];
  return `${code}-${s}`;
}
export const sixDigitPin = () => String(randomInt(0, 1_000_000)).padStart(6, "0");
export const randomShortId = () => randomInt(1, 2 ** 32 - 1);
