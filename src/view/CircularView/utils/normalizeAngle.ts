const normalizeAngle = (
  angle: number,
  rangeStart = 0,
  rangeEnd = Math.PI * 2,
): number => {
  const rangeSize = rangeEnd - rangeStart;
  const normalizedAngle = (angle - rangeStart) % rangeSize;

  if (normalizedAngle < 0) {
    return normalizedAngle + rangeSize + rangeStart;
  }

  return normalizedAngle + rangeStart;
};
export default normalizeAngle;
