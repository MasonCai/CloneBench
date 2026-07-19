// A small map-like glyph for a collection card: a ring for a circular molecule,
// a capped bar for a linear one, with the size in the middle. Purely decorative
// (no real feature data here) — it gives the collection a SnapGene-style tile
// feel while staying our own clean, topology-coded style (deep ocean blue =
// circular, slate blue = linear), driven only by the topology flag + length.

const formatSize = (length: number): string =>
  length >= 1000 ? `${(length / 1000).toFixed(1)} kb` : `${length} bp`;

export const PlasmidGlyph = ({
  circular,
  length,
}: {
  circular: boolean;
  length: number;
}) => {
  const size = formatSize(length);
  return (
    <svg
      viewBox="0 0 120 76"
      className={`ibf-library__glyph ibf-library__glyph--${circular ? "circular" : "linear"}`}
      role="img"
      aria-hidden="true"
      preserveAspectRatio="xMidYMid meet"
    >
      {circular ? (
        <>
          <circle cx="60" cy="34" r="23" className="ibf-library__glyph-shape" />
          {/* origin notch at the top */}
          <line
            x1="60"
            y1="7"
            x2="60"
            y2="15"
            className="ibf-library__glyph-tick"
          />
          <text x="60" y="39" className="ibf-library__glyph-size">
            {size}
          </text>
        </>
      ) : (
        <>
          <line
            x1="26"
            y1="34"
            x2="94"
            y2="34"
            className="ibf-library__glyph-shape"
          />
          <line
            x1="26"
            y1="24"
            x2="26"
            y2="44"
            className="ibf-library__glyph-tick"
          />
          <line
            x1="94"
            y1="24"
            x2="94"
            y2="44"
            className="ibf-library__glyph-tick"
          />
          <text x="60" y="60" className="ibf-library__glyph-size">
            {size}
          </text>
        </>
      )}
    </svg>
  );
};

export default PlasmidGlyph;
