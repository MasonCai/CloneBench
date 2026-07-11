import {
  getFeatureToColorMap,
  getFeatureTypes,
  genbankFeatureTypes,
  getMergedFeatureMap
} from "@teselagen/sequence-utils/src/featureTypesAndColors.js";

export { computeDigestFragments, getDigestFragsForSeqAndEnzymes } from "@teselagen/sequence-utils/src/computeDigestFragments.js";
export * from "@teselagen/sequence-utils/src/diffUtils.js";
export { annotationTypes, modifiableTypes } from "@teselagen/sequence-utils/src/annotationTypes.js";
export {
  autoAnnotate,
  convertApELikeRegexToRegex,
  convertProteinSeqToDNAIupac
} from "@teselagen/sequence-utils/src/autoAnnotate.js";
export * as bioData from "@teselagen/sequence-utils/src/bioData.js";
export { default as getAllInsertionsInSeqReads } from "@teselagen/sequence-utils/src/getAllInsertionsInSeqReads.js";
export { default as annotateSingleSeq } from "@teselagen/sequence-utils/src/annotateSingleSeq.js";
export { default as getDegenerateDnaStringFromAAString } from "@teselagen/sequence-utils/src/getDegenerateDnaStringFromAAString.js";
export { default as getDegenerateRnaStringFromAAString } from "@teselagen/sequence-utils/src/getDegenerateRnaStringFromAAString.js";
export { default as getVirtualDigest } from "@teselagen/sequence-utils/src/getVirtualDigest.js";
export { default as isEnzymeType2S } from "@teselagen/sequence-utils/src/isEnzymeType2S.js";
export { default as insertGapsIntoRefSeq } from "@teselagen/sequence-utils/src/insertGapsIntoRefSeq.js";
export { default as adjustBpsToReplaceOrInsert } from "@teselagen/sequence-utils/src/adjustBpsToReplaceOrInsert.js";
export { default as calculatePercentGC } from "@teselagen/sequence-utils/src/calculatePercentGC.js";
export { default as calculateTm } from "@teselagen/sequence-utils/src/calculateTm.js";
export { default as cutSequenceByRestrictionEnzyme } from "@teselagen/sequence-utils/src/cutSequenceByRestrictionEnzyme.js";
export { default as deleteSequenceDataAtRange } from "@teselagen/sequence-utils/src/deleteSequenceDataAtRange.js";
export { default as DNAComplementMap } from "@teselagen/sequence-utils/src/DNAComplementMap.js";
export { default as doesEnzymeChopOutsideOfRecognitionSite } from "@teselagen/sequence-utils/src/doesEnzymeChopOutsideOfRecognitionSite.js";
export { default as generateSequenceData } from "@teselagen/sequence-utils/src/generateSequenceData.js";
export { default as generateAnnotations } from "@teselagen/sequence-utils/src/generateAnnotations.js";
export {
  default as filterSequenceString,
  filterRnaString
} from "@teselagen/sequence-utils/src/filterSequenceString.js";
export { default as findNearestRangeOfSequenceOverlapToPosition } from "@teselagen/sequence-utils/src/findNearestRangeOfSequenceOverlapToPosition.js";
export { default as findOrfsInPlasmid } from "@teselagen/sequence-utils/src/findOrfsInPlasmid.js";
export { default as findSequenceMatches } from "@teselagen/sequence-utils/src/findSequenceMatches.js";
export { default as getAminoAcidDataForEachBaseOfDna } from "@teselagen/sequence-utils/src/getAminoAcidDataForEachBaseOfDna.js";
export { default as getAminoAcidFromSequenceTriplet } from "@teselagen/sequence-utils/src/getAminoAcidFromSequenceTriplet.js";
export { default as getAminoAcidStringFromSequenceString } from "@teselagen/sequence-utils/src/getAminoAcidStringFromSequenceString.js";
export { default as getCodonRangeForAASliver } from "@teselagen/sequence-utils/src/getCodonRangeForAASliver.js";
export { default as getComplementAminoAcidStringFromSequenceString } from "@teselagen/sequence-utils/src/getComplementAminoAcidStringFromSequenceString.js";
export { default as getComplementSequenceAndAnnotations } from "@teselagen/sequence-utils/src/getComplementSequenceAndAnnotations.js";
export { default as getComplementSequenceString } from "@teselagen/sequence-utils/src/getComplementSequenceString.js";
export { default as getCutsitesFromSequence } from "@teselagen/sequence-utils/src/getCutsitesFromSequence.js";
export { default as getCutsiteType } from "@teselagen/sequence-utils/src/getCutsiteType.js";
export { default as getInsertBetweenVals } from "@teselagen/sequence-utils/src/getInsertBetweenVals.js";
export { default as getLeftAndRightOfSequenceInRangeGivenPosition } from "@teselagen/sequence-utils/src/getLeftAndRightOfSequenceInRangeGivenPosition.js";
export { default as getOrfsFromSequence } from "@teselagen/sequence-utils/src/getOrfsFromSequence.js";
export { default as getOverlapBetweenTwoSequences } from "@teselagen/sequence-utils/src/getOverlapBetweenTwoSequences.js";
export { default as getPossiblePartsFromSequenceAndEnzymes } from "@teselagen/sequence-utils/src/getPossiblePartsFromSequenceAndEnzymes.js";
export { default as getReverseAminoAcidStringFromSequenceString } from "@teselagen/sequence-utils/src/getReverseAminoAcidStringFromSequenceString.js";
export { default as getReverseComplementAminoAcidStringFromSequenceString } from "@teselagen/sequence-utils/src/getReverseComplementAminoAcidStringFromSequenceString.js";
export { default as getReverseComplementAnnotation } from "@teselagen/sequence-utils/src/getReverseComplementAnnotation.js";
export { default as getReverseComplementSequenceAndAnnotations } from "@teselagen/sequence-utils/src/getReverseComplementSequenceAndAnnotations.js";
export { default as getReverseComplementSequenceString } from "@teselagen/sequence-utils/src/getReverseComplementSequenceString.js";
export { default as getReverseSequenceString } from "@teselagen/sequence-utils/src/getReverseSequenceString.js";
export { default as getSequenceDataBetweenRange } from "@teselagen/sequence-utils/src/getSequenceDataBetweenRange.js";
export { default as guessIfSequenceIsDnaAndNotProtein } from "@teselagen/sequence-utils/src/guessIfSequenceIsDnaAndNotProtein.js";
export { default as insertSequenceDataAtPosition } from "@teselagen/sequence-utils/src/insertSequenceDataAtPosition.js";
export { default as insertSequenceDataAtPositionOrRange } from "@teselagen/sequence-utils/src/insertSequenceDataAtPositionOrRange.js";
export { default as mapAnnotationsToRows } from "@teselagen/sequence-utils/src/mapAnnotationsToRows.js";
export { default as prepareCircularViewData } from "@teselagen/sequence-utils/src/prepareCircularViewData.js";
export { default as prepareRowData } from "@teselagen/sequence-utils/src/prepareRowData.js";
export { default as proteinAlphabet } from "@teselagen/sequence-utils/src/proteinAlphabet.js";
export { default as rotateSequenceDataToPosition } from "@teselagen/sequence-utils/src/rotateSequenceDataToPosition.js";
export { default as rotateBpsToPosition } from "@teselagen/sequence-utils/src/rotateBpsToPosition.js";
export { default as threeLetterSequenceStringToAminoAcidMap } from "@teselagen/sequence-utils/src/threeLetterSequenceStringToAminoAcidMap.js";
export { default as tidyUpSequenceData } from "@teselagen/sequence-utils/src/tidyUpSequenceData.js";
export { default as tidyUpAnnotation } from "@teselagen/sequence-utils/src/tidyUpAnnotation.js";
export { default as condensePairwiseAlignmentDifferences } from "@teselagen/sequence-utils/src/condensePairwiseAlignmentDifferences.js";
export { default as addGapsToSeqReads } from "@teselagen/sequence-utils/src/addGapsToSeqReads.js";
export { default as calculateNebTm } from "@teselagen/sequence-utils/src/calculateNebTm.js";
export { default as calculateNebTa } from "@teselagen/sequence-utils/src/calculateNebTa.js";
export { default as getDigestFragmentsForCutsites } from "@teselagen/sequence-utils/src/getDigestFragmentsForCutsites.js";
export { default as getDigestFragmentsForRestrictionEnzymes } from "@teselagen/sequence-utils/src/getDigestFragmentsForRestrictionEnzymes.js";
export { default as convertDnaCaretPositionOrRangeToAA } from "@teselagen/sequence-utils/src/convertDnaCaretPositionOrRangeToAA.js";
export { default as convertAACaretPositionOrRangeToDna } from "@teselagen/sequence-utils/src/convertAACaretPositionOrRangeToDna.js";
export { default as aminoAcidToDegenerateDnaMap } from "@teselagen/sequence-utils/src/aminoAcidToDegenerateDnaMap.js";
export { default as aminoAcidToDegenerateRnaMap } from "@teselagen/sequence-utils/src/aminoAcidToDegenerateRnaMap.js";
export { default as degenerateDnaToAminoAcidMap } from "@teselagen/sequence-utils/src/degenerateDnaToAminoAcidMap.js";
export { default as degenerateRnaToAminoAcidMap } from "@teselagen/sequence-utils/src/degenerateRnaToAminoAcidMap.js";
export { default as getMassOfAaString } from "@teselagen/sequence-utils/src/getMassOfAaString.js";
export { default as shiftAnnotationsByLen } from "@teselagen/sequence-utils/src/shiftAnnotationsByLen.js";
export { default as adjustAnnotationsToInsert } from "@teselagen/sequence-utils/src/adjustAnnotationsToInsert.js";

export const aliasedEnzymesByName = {};
export const defaultEnzymesByName = {};

const FeatureTypes = getFeatureTypes();
const featureColors = getFeatureToColorMap();

export {
  getFeatureToColorMap,
  getFeatureTypes,
  genbankFeatureTypes,
  getMergedFeatureMap,
  FeatureTypes,
  featureColors
};
