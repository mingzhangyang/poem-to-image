/** Shared by the actual font loader and the build-time cmap extractor. */
export const TRADITIONAL_CALLIGRAPHY_FACES = [
  { family: 'InkPoem Masa', file: 'MasaFont-2.1.woff2' },
  { family: 'InkPoem Bakudai', file: 'Bakudai-1.46.woff2' },
] as const;

export function getTraditionalCalligraphyFace(family: string) {
  return TRADITIONAL_CALLIGRAPHY_FACES.find(face => face.family === family);
}
