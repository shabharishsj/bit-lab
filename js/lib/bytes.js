/** Is this byte an ASCII letter, digit, symbol or space? */
export const isPrintable = (byte) => byte > 31 && byte < 127;

export const byteToHex = (byte) => byte.toString(16).padStart(2, '0');
