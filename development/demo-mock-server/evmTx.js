const { keccak256 } = require('js-sha3');

function encodeLength(length, offset) {
  if (length < 56) {
    return Buffer.from([offset + length]);
  }
  const hex = length.toString(16);
  const body = Buffer.from(hex.length % 2 === 0 ? hex : `0${hex}`, 'hex');
  return Buffer.concat([Buffer.from([offset + 55 + body.length]), body]);
}

function rlpEncode(item) {
  if (Array.isArray(item)) {
    const payload = Buffer.concat(item.map((entry) => rlpEncode(entry)));
    return Buffer.concat([encodeLength(payload.length, 0xc0), payload]);
  }
  const buf = Buffer.isBuffer(item) ? item : Buffer.from(item);
  if (buf.length === 1 && buf[0] < 0x80) {
    return buf;
  }
  return Buffer.concat([encodeLength(buf.length, 0x80), buf]);
}

function readLength(buf, offset, size) {
  let length = 0;
  for (let i = 0; i < size; i += 1) {
    length = length * 256 + buf[offset + i];
  }
  return length;
}

function readItem(buf, offset) {
  const prefix = buf[offset];
  if (prefix < 0x80) {
    return [buf.subarray(offset, offset + 1), offset + 1];
  }
  if (prefix <= 0xb7) {
    const length = prefix - 0x80;
    const start = offset + 1;
    return [buf.subarray(start, start + length), start + length];
  }
  if (prefix <= 0xbf) {
    const size = prefix - 0xb7;
    const length = readLength(buf, offset + 1, size);
    const start = offset + 1 + size;
    return [buf.subarray(start, start + length), start + length];
  }
  if (prefix <= 0xf7) {
    const length = prefix - 0xc0;
    const start = offset + 1;
    return [readList(buf.subarray(start, start + length)), start + length];
  }
  const size = prefix - 0xf7;
  const length = readLength(buf, offset + 1, size);
  const start = offset + 1 + size;
  return [readList(buf.subarray(start, start + length)), start + length];
}

function readList(buf) {
  const items = [];
  let offset = 0;
  while (offset < buf.length) {
    const [item, next] = readItem(buf, offset);
    items.push(item);
    offset = next;
  }
  return items;
}

function rlpDecode(buf) {
  const [item] = readItem(buf, 0);
  return item;
}

function bufferToBigInt(buf) {
  if (!buf || buf.length === 0) return 0n;
  return BigInt(`0x${Buffer.from(buf).toString('hex')}`);
}

function formatTokenAmount(value, decimals) {
  const base = 10n ** BigInt(decimals);
  const whole = value / base;
  const fraction = (value % base)
    .toString()
    .padStart(decimals, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole.toString()}.${fraction}` : whole.toString();
}

function hexQuantity(value) {
  const hex = BigInt(value).toString(16);
  return Buffer.from(hex.length % 2 === 0 ? hex : `0${hex}`, 'hex');
}

function hashSignedEvmTx(raw) {
  const hex = String(raw || '').replace(/^0x/i, '');
  if (!hex) return undefined;
  // The wallet treats the broadcast id as keccak256 of the signed payload.
  return `0x${keccak256(new Uint8Array(Buffer.from(hex, 'hex')))}`;
}

function signedFieldIndex(typeByte, type2Index, type1Index, legacyIndex) {
  if (typeByte === 0x02) {
    return type2Index;
  }
  if (typeByte === 0x01) {
    return type1Index;
  }
  return legacyIndex;
}

function decodeSignedEvmTx(raw) {
  const hex = String(raw || '').replace(/^0x/i, '');
  if (!hex || hex.length < 10) return null;
  const buf = Buffer.from(hex, 'hex');
  const typed = buf[0] === 0x01 || buf[0] === 0x02;
  const fields = typed ? rlpDecode(buf.subarray(1)) : rlpDecode(buf);
  if (!Array.isArray(fields)) return null;
  const toIndex = signedFieldIndex(buf[0], 5, 4, 3);
  const valueIndex = toIndex + 1;
  const gasIndex = signedFieldIndex(buf[0], 4, 3, 2);
  const priceIndex = signedFieldIndex(buf[0], 3, 2, 1);
  const toBuf = Buffer.from(fields[toIndex] || []);
  const to = toBuf.length ? `0x${toBuf.toString('hex')}` : '';
  const valueWei = bufferToBigInt(fields[valueIndex]);
  const feeWei =
    bufferToBigInt(fields[gasIndex]) * bufferToBigInt(fields[priceIndex]);
  return {
    to,
    amountParsed: formatTokenAmount(valueWei, 18),
    feeParsed: formatTokenAmount(feeWei, 18),
  };
}

module.exports = {
  decodeSignedEvmTx,
  formatTokenAmount,
  hashSignedEvmTx,
  hexQuantity,
  rlpEncode,
};
