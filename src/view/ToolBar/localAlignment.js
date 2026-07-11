import biomsa from "biomsa";

const GAP_CHAR = "-";

function getSequenceString(sequenceData) {
  return typeof sequenceData?.sequence === "string"
    ? sequenceData.sequence
    : "";
}

function getSequenceName(sequenceData, index) {
  return sequenceData?.name || `Sequence ${index + 1}`;
}

function toEntry(sequenceData, sourceIndex) {
  const name = getSequenceName(sequenceData, sourceIndex);
  return {
    sourceIndex,
    name,
    alignmentName: `${sourceIndex}_${name}`,
    sequence: getSequenceString(sequenceData),
  };
}

function toAlignmentData(entry, sequence) {
  return {
    name: entry.alignmentName,
    sequence,
    sourceIndex: entry.sourceIndex,
  };
}

async function alignEntries(entries) {
  const alignedSequences = await biomsa.align(
    entries.map((entry) => entry.sequence),
    { gapchar: GAP_CHAR },
  );

  return alignedSequences.map((sequence, index) =>
    toAlignmentData(entries[index], sequence),
  );
}

function parsePairwiseRead(referenceSequence, alignedReference, alignedRead) {
  const insertions = Array.from(
    { length: referenceSequence.length + 1 },
    () => [],
  );
  const referenceBases = Array(referenceSequence.length).fill(GAP_CHAR);
  let referenceIndex = 0;

  for (
    let columnIndex = 0;
    columnIndex < alignedReference.length;
    columnIndex++
  ) {
    const referenceBase = alignedReference[columnIndex];
    const readBase = alignedRead[columnIndex] || GAP_CHAR;

    if (referenceBase === GAP_CHAR) {
      insertions[referenceIndex].push(readBase);
    } else {
      referenceBases[referenceIndex] = readBase;
      referenceIndex++;
    }
  }

  if (referenceIndex !== referenceSequence.length) {
    throw new Error(
      "Local reference alignment did not preserve reference length.",
    );
  }

  return { insertions, referenceBases };
}

function buildReferenceAlignment(referenceSequence, insertionWidths) {
  let sequence = "";
  for (let index = 0; index < referenceSequence.length; index++) {
    sequence += GAP_CHAR.repeat(insertionWidths[index]);
    sequence += referenceSequence[index];
  }
  sequence += GAP_CHAR.repeat(insertionWidths[referenceSequence.length]);
  return sequence;
}

function buildReadAlignment(parsedRead, insertionWidths) {
  let sequence = "";
  for (let index = 0; index < parsedRead.referenceBases.length; index++) {
    const insertions = parsedRead.insertions[index].join("");
    sequence += insertions.padEnd(insertionWidths[index], GAP_CHAR);
    sequence += parsedRead.referenceBases[index];
  }

  const finalInsertions =
    parsedRead.insertions[parsedRead.referenceBases.length].join("");
  sequence += finalInsertions.padEnd(
    insertionWidths[parsedRead.referenceBases.length],
    GAP_CHAR,
  );
  return sequence;
}

async function alignReadsToReference(entries) {
  const [referenceEntry, ...readEntries] = entries;
  const pairwiseResults = await Promise.all(
    readEntries.map(async (readEntry) => {
      const [alignedReference, alignedRead] = await alignEntries([
        referenceEntry,
        readEntry,
      ]);

      return {
        readEntry,
        parsedRead: parsePairwiseRead(
          referenceEntry.sequence,
          alignedReference.sequence,
          alignedRead.sequence,
        ),
      };
    }),
  );

  const insertionWidths = Array(referenceEntry.sequence.length + 1).fill(0);
  pairwiseResults.forEach(({ parsedRead }) => {
    parsedRead.insertions.forEach((insertions, index) => {
      insertionWidths[index] = Math.max(
        insertionWidths[index],
        insertions.length,
      );
    });
  });

  return [
    toAlignmentData(
      referenceEntry,
      buildReferenceAlignment(referenceEntry.sequence, insertionWidths),
    ),
    ...pairwiseResults.map(({ readEntry, parsedRead }) =>
      toAlignmentData(
        readEntry,
        buildReadAlignment(parsedRead, insertionWidths),
      ),
    ),
  ];
}

function assertValidAlignmentInput(entries) {
  if (entries.length < 2) {
    throw new Error("At least two sequences are required for local alignment.");
  }

  if (entries.some((entry) => !entry.sequence)) {
    throw new Error(
      "All local alignment inputs must include sequence content.",
    );
  }
}

export async function runLocalAlignment(sequencesToAlign, options = {}) {
  const entries = (sequencesToAlign || []).map(toEntry);
  assertValidAlignmentInput(entries);

  if (options.isPairwiseAlignment) {
    const [templateEntry, ...comparisonEntries] = entries;
    return {
      pairwiseAlignments: await Promise.all(
        comparisonEntries.map((comparisonEntry) =>
          alignEntries([templateEntry, comparisonEntry]),
        ),
      ),
    };
  }

  return {
    alignedSequences: options.isAlignToRefSeq
      ? await alignReadsToReference(entries)
      : await alignEntries(entries),
  };
}

function sequenceForAlignmentData(sequencesToAlign, alignmentData) {
  return sequencesToAlign[alignmentData.sourceIndex];
}

function toAlignmentTrack(sequencesToAlign, alignmentData) {
  const sequenceData = sequenceForAlignmentData(
    sequencesToAlign,
    alignmentData,
  );
  return {
    sequenceData,
    alignmentData,
    chromatogramData: sequenceData?.chromatogramData,
  };
}

export function buildAlignmentRunPayload(
  sequencesToAlign,
  localAlignmentResult,
) {
  const { alignedSequences, pairwiseAlignments } = localAlignmentResult;

  return {
    pairwiseAlignments:
      pairwiseAlignments &&
      pairwiseAlignments.map((alignedPair) =>
        alignedPair.map((alignmentData) =>
          toAlignmentTrack(sequencesToAlign, alignmentData),
        ),
      ),
    alignmentTracks:
      alignedSequences &&
      alignedSequences.map((alignmentData) =>
        toAlignmentTrack(sequencesToAlign, alignmentData),
      ),
  };
}
