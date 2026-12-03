const L = ["0001101", "0011001", "0010011", "0111101", "0100011", "0110001", "0101111", "0111011", "0110111", "0001011"];
const G = ["0100111", "0110011", "0011011", "0100001", "0011101", "0111001", "0000101", "0010001", "0001001", "0010111"];
const R = ["1110010", "1100110", "1101100", "1000010", "1011100", "1001110", "1010000", "1000100", "1001000", "1110100"];
const PARITY = ["LLLLLL", "LLGLGG", "LLGGLG", "LLGGGL", "LGLLGG", "LGGLLG", "LGGGLL", "LGLGLG", "LGLGGL", "LGGLGL"];

/** Check digit for the first 12 digits of an EAN-13. */
export function ean13CheckDigit(d12: string): number {
  const sum = [...d12].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10;
}

export const isValidEan13 = (code: string) => /^\d{13}$/.test(code) && ean13CheckDigit(code.slice(0, 12)) === Number(code[12]);

/** The 95 bar/space modules ("1" = bar) for a valid EAN-13. Used for dev test barcodes and tests. */
export function ean13Modules(code: string): string {
  if (!isValidEan13(code)) throw new RangeError(`Not a valid EAN-13: ${code}`);
  const parity = PARITY[Number(code[0])];
  const left = [...code.slice(1, 7)].map((d, i) => (parity[i] === "L" ? L : G)[Number(d)]).join("");
  const right = [...code.slice(7)].map((d) => R[Number(d)]).join("");
  return `101${left}01010${right}101`;
}

/** A random internal-use EAN-13 (prefix 2 = reserved for in-house codes, so it can't clash with a manufacturer's). */
export function generateInternalEan(random: () => number = Math.random): string {
  const d12 = "2" + Array.from({ length: 11 }, () => Math.floor(random() * 10)).join("");
  return d12 + ean13CheckDigit(d12);
}
