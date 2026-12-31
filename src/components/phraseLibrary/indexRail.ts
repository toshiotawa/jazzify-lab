export const categoryIndexAtOffset = (offsetY: number, height: number, count: number): number => {
  if (count <= 0 || height <= 0) return 0;
  return Math.min(count - 1, Math.max(0, Math.floor((offsetY / height) * count)));
};
