const encodeDerLength = (length: number): Uint8Array => {
  if (length < 0x80) return new Uint8Array([length]);

  if (length < 0x100) return new Uint8Array([0x81, length]);

  return new Uint8Array([0x82, (length >> 8) & 0xff, length & 0xff]);
};

const wrapDer = (tag: number, content: Uint8Array): Uint8Array => {
  const length = encodeDerLength(content.byteLength);
  const out = new Uint8Array(1 + length.byteLength + content.byteLength);

  out[0] = tag;
  out.set(length, 1);
  out.set(content, 1 + length.byteLength);

  return out;
};

const concatBytes = (parts: ReadonlyArray<Uint8Array>): Uint8Array => {
  const total = parts.reduce((sum, part) => sum + part.byteLength, 0);
  const out = new Uint8Array(total);
  let offset = 0;

  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }

  return out;
};

export const buildMinimalX509Der = (spkiDer: Uint8Array): Uint8Array => {
  const version = wrapDer(0xa0, wrapDer(0x02, new Uint8Array([2])));
  const serial = wrapDer(0x02, new Uint8Array([1]));
  const sigAlg = wrapDer(0x30, new Uint8Array([0x06, 0x01, 0x00]));
  const issuer = wrapDer(0x30, new Uint8Array([]));
  const validity = wrapDer(0x30, new Uint8Array([]));
  const subject = wrapDer(0x30, new Uint8Array([]));

  const tbs = wrapDer(
    0x30,
    concatBytes([version, serial, sigAlg, issuer, validity, subject, spkiDer]),
  );

  const signature = wrapDer(0x03, new Uint8Array([0x00]));

  return wrapDer(0x30, concatBytes([tbs, sigAlg, signature]));
};
