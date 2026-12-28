export const pdfExamples = [
  { name: "annots.pdf", color: false },
  { name: "spots2.pdf", color: true },
  { name: "text_graphic_image.pdf", color: true, chrome: true },
  { name: "text_graph_image_cmyk_rgb.pdf", color: true, chrome: true },
];

// The first page of each fixture is US Letter (8.5 by 11 inches).
export const letterAt300Dpi = [2550, 3300];

export function countPixels(data) {
  let dark = 0;
  let light = 0;
  let chromatic = 0;
  for (let i = 0; i < data.length; i += 4) {
    const red = data[i];
    const green = data[i + 1];
    const blue = data[i + 2];
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    if (max < 100) dark++;
    if (min > 240) light++;
    if (max - min > 32) chromatic++;
  }
  return { dark, light, chromatic };
}
