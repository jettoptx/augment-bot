const ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const INDEX = new Map([...ALPHABET].map((char, i) => [char, i]));

export function encodeBase58(bytes) {
  const input = Buffer.from(bytes);
  if (input.length === 0) return "";

  let zeros = 0;
  while (zeros < input.length && input[zeros] === 0) zeros += 1;

  const digits = [0];
  for (const byte of input) {
    let carry = byte;
    for (let i = 0; i < digits.length; i += 1) {
      carry += digits[i] << 8;
      digits[i] = carry % 58;
      carry = (carry / 58) | 0;
    }
    while (carry > 0) {
      digits.push(carry % 58);
      carry = (carry / 58) | 0;
    }
  }

  let out = "1".repeat(zeros);
  for (let i = digits.length - 1; i >= 0; i -= 1) {
    if (digits[i] === 0 && i === digits.length - 1 && out.length === zeros && zeros === input.length) {
      break;
    }
    out += ALPHABET[digits[i]];
  }
  return out === "" ? "1".repeat(zeros) : out;
}

export function decodeBase58(value) {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error("invalid base58");
  }

  let zeros = 0;
  while (zeros < value.length && value[zeros] === "1") zeros += 1;

  const bytes = [0];
  for (const char of value) {
    const digit = INDEX.get(char);
    if (digit === undefined) throw new Error("invalid base58");
    let carry = digit;
    for (let i = 0; i < bytes.length; i += 1) {
      carry += bytes[i] * 58;
      bytes[i] = carry & 0xff;
      carry >>= 8;
    }
    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  const decoded = Buffer.alloc(zeros + bytes.length);
  for (let i = 0; i < bytes.length; i += 1) {
    decoded[decoded.length - 1 - i] = bytes[i];
  }
  return decoded;
}
