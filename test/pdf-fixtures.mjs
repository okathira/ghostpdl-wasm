const encoder = new TextEncoder();

function pdf(build) {
  const objects = [];
  const add = (data) => {
    objects.push(typeof data === "string" ? [encoder.encode(data)] : data);
    return objects.length;
  };
  const stream = (entries, data) => {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    return add([
      encoder.encode(`<< ${entries} /Length ${bytes.length} >>\nstream\n`),
      bytes,
      encoder.encode("\nendstream"),
    ]);
  };
  const catalog = add("<< /Type /Catalog /Pages 2 0 R >>");
  const pages = add("");
  const kids = build(add, stream);
  objects[pages - 1] = [encoder.encode(
    `<< /Type /Pages /Count ${kids.length} /Kids [${kids.map((id) => `${id} 0 R`).join(" ")}] >>`,
  )];

  const chunks = [];
  let length = 0;
  function write(data) {
    const bytes = typeof data === "string" ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  }
  write("%PDF-1.4\n%âãÏÓ\n");
  const offsets = objects.map((parts, index) => {
    const offset = length;
    write(`${index + 1} 0 obj\n`);
    parts.forEach(write);
    write("\nendobj\n");
    return offset;
  });
  const xref = length;
  write(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (const offset of offsets) write(`${String(offset).padStart(10, "0")} 00000 n \n`);
  write(`trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

export const japaneseText = "\u4e00\u4e8c\u65e5"; // one, two, sun

export function japanesePdf() {
  return pdf((add, stream) => {
    const descriptor = add(
      "<< /Type /FontDescriptor /FontName /HeiseiMin-W3 /Flags 6 " +
      "/FontBBox [-123 -257 1001 910] /Ascent 723 /Descent -241 /CapHeight 709 /StemV 69 >>",
    );
    const cidFont = add(
      "<< /Type /Font /Subtype /CIDFontType0 /BaseFont /HeiseiMin-W3 " +
      "/CIDSystemInfo << /Registry (Adobe) /Ordering (Japan1) /Supplement 2 >> " +
      `/FontDescriptor ${descriptor} 0 R /DW 1000 >>`,
    );
    const font = add(
      "<< /Type /Font /Subtype /Type0 /BaseFont /HeiseiMin-W3-UniJIS-UCS2-H " +
      `/Encoding /UniJIS-UCS2-H /DescendantFonts [${cidFont} 0 R] >>`,
    );
    const text = [...japaneseText].map((char) => char.charCodeAt(0).toString(16)).join("");
    const contents = stream("", `BT /F1 40 Tf 12 Tc 16 20 Td <${text}> Tj ET\n`);
    return [add(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 180 72] " +
      `/Resources << /Font << /F1 ${font} 0 R >> >> /Contents ${contents} 0 R >>`,
    )];
  });
}

export const defaultPages = 12;
export const defaultImageSide = 1536;

export function largePdf(pages, side) {
  if (!Number.isInteger(pages) || pages < 2 || pages > 16) {
    throw new RangeError("Page count must be an integer from 2 through 16");
  }
  if (!Number.isInteger(side) || side < 256 || side > 2048 || side % 2 !== 0) {
    throw new RangeError("Image side must be an even integer from 256 through 2048");
  }
  let random = 0x489abc01;
  return pdf((add, stream) => Array.from({ length: pages }, (_, index) => {
    // Each page has a different, reproducible image with two visible tones.
    const pixels = new Uint8Array(side * side);
    for (let offset = 0; offset < pixels.length; offset++) {
      random ^= random << 13;
      random ^= random >>> 17;
      random ^= random << 5;
      pixels[offset] = (offset % side < side / 2 ? 32 : 160) + ((random >>> 24) & 63);
    }
    const image = stream(
      `/Type /XObject /Subtype /Image /Width ${side} /Height ${side} /ColorSpace /DeviceGray /BitsPerComponent 8`,
      pixels,
    );
    // The top stripe encodes the zero-based page index by its width.
    const contents = stream("", `q 128 0 0 112 8 8 cm /Im Do Q\n0 0 1 rg 8 128 ${8 * (index + 1)} 8 re f\n`);
    return add(
      "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 144 144] " +
      `/Resources << /XObject << /Im ${image} 0 R >> >> /Contents ${contents} 0 R >>`,
    );
  }));
}
