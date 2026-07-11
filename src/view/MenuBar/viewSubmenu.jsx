import { MenuItem } from '@blueprintjs/core';
import React from 'react';
import { InfoHelper } from '@teselagen/ui';
import useAAColorType from '../utils/useAAColorType';
import { LimitAnnotations } from '../utils/useAnnotationLimits';
import { chromatogramMenu } from '../utils/useChromatogramPrefs';
import useMeltingTemp from '../utils/useMeltingTemp';
import { langFormat } from '@/lang';
export const translationsSubmenu = [
  {
    text: langFormat('10160'),
    cmd: 'toggleTranslations',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10162'),
    cmd: 'toggleCdsFeatureTranslations',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10161'),
    cmd: 'toggleOrfTranslations',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10091'),
    cmd: 'toggleAminoAcidNumbers_dna',
    shouldDismissPopover: false,
  },
];
export const orfsSubmenu = [
  {
    text: langFormat('10153'),
    cmd: 'toggleOrfs',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10161'),
    cmd: 'toggleOrfTranslations',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10155'),
    cmd: 'useGtgAndCtgAsStartCodons',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10156'),
    cmd: 'minOrfSizeCmd',
    shouldDismissPopover: false,
  },
];
export const cutsitesSubmenu = [
  {
    text: langFormat('10196'),
    cmd: 'toggleCutsites',
    shouldDismissPopover: false,
  },
];
export const featuresSubmenu = [
  {
    text: langFormat('10157'),
    cmd: 'toggleFeatures',
    shouldDismissPopover: false,
  },
  {
    // text: langFormat('10157'),
    cmd: 'onConfigureFeatureTypesClick',
  },
  {
    text: langFormat('10528'),
    cmd: 'featureTypesCmd',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10529'),
    cmd: 'featureFilterIndividualCmd',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10530'),
    cmd: 'filterFeatureLengthsCmd',
    shouldDismissPopover: false,
  },
];
export const partsSubmenu = (props) => {
  return [
    {
      text: langFormat('10158'),
      cmd: 'toggleParts',
      shouldDismissPopover: false,
    },
    {
      text: langFormat('10529'),
      cmd: 'partFilterIndividualCmd',
      shouldDismissPopover: false,
    },
    ...(props.allPartTags
      ? [
          {
            cmd: 'filterPartsByTagCmd',
            shouldDismissPopover: false,
          },
        ]
      : []),
    {
      cmd: 'filterPartLengthsCmd',
      shouldDismissPopover: false,
    },
  ];
};
export const primersSubmenu = [
  {
    cmd: 'togglePrimers',
    shouldDismissPopover: false,
  },
  {
    cmd: 'primerFilterIndividualCmd',
    shouldDismissPopover: false,
  },
  {
    cmd: 'filterPrimerLengthsCmd',
    shouldDismissPopover: false,
  },
];

export const fullSequenceTranslationMenu = {
  text: langFormat('10088'),
  cmd: 'fullSequenceTranslations',
  submenu: [
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAA_allFrames',
      text: langFormat('10299'),
      // frameNumber: "all" // TODO ?
    },
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAA_frame1',
      text: 'Frame 1',
      // frameNumber: 1 // TODO ?
    },
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAA_frame2',
      text: 'Frame 2',
      // frameNumber: 2 // TODO ?
    },
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAA_frame3',
      text: 'Frame 3',
      // frameNumber: 3 // TODO ?
    },
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAAReverse_allFrames',
      text: langFormat('10303'),
      // frameNumber: "all" // TODO ?
    },
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAAReverse_frame1',
      text: 'Frame -1',
      // frameNumber: 1 // TODO ?
    },
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAAReverse_frame2',
      text: 'Frame -2',
      // frameNumber: 2 // TODO ?
    },
    {
      shouldDismissPopover: false,
      cmd: 'sequenceAAReverse_frame3',
      text: 'Frame -3',
      // frameNumber: 3 // TODO ?
    },
  ],
};
export default [
  // { cmd: "mapCaret" },
  { text: langFormat('10078'), cmd: 'showAll', shouldDismissPopover: false },
  { text: langFormat('10079'), cmd: 'hideAll', shouldDismissPopover: false },
  {
    text: langFormat('10519'),
    cmd: 'toggleChromatogram',
    shouldDismissPopover: false,
    submenu: [
      {
        text: langFormat('10519'),
        cmd: 'toggleChromatogram',
        shouldDismissPopover: false,
      },
      chromatogramMenu,
    ],
  },
  {
    text: langFormat('10521'),
    cmd: 'toggleWarnings',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10522'),
    cmd: 'toggleAssemblyPieces',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10523'),
    cmd: 'toggleLineageAnnotations',
    shouldDismissPopover: false,
  },
  //deprecating
  //{ cmd: "toggleFeatures", shouldDismissPopover: false },
  {
    text: langFormat('10115'),
    cmd: 'toggleFeatures',
    // onClick: () => {}, //commenting this out to allow top level clicking -- https://github.com/TeselaGen/openVectorEditor/issues/865)
    shouldDismissPopover: false,
    submenu: featuresSubmenu,
  },
  {
    text: langFormat('10149'),
    cmd: 'toggleTranslations',
    // onClick: () => {}, //commenting this out to allow top level clicking -- https://github.com/TeselaGen/openVectorEditor/issues/865)
    shouldDismissPopover: false,
    submenu: translationsSubmenu,
  },
  {
    text: langFormat('10148'),
    cmd: 'togglePrimers',
    shouldDismissPopover: false,
  },
  // {
  //   // TODO preprocess this as needed
  //   cmd: "featureTypes",
  //   itemId: "featureTypes",
  //   //submenu of checklist of all feature types here
  //   submenu: [{ text: "TO DO...", disabled: true }]
  // },
  {
    text: langFormat('10147'),
    cmd: 'togglePartsWithSubmenu',
    // onClick: () => {}, //commenting this out to allow top level clicking -- https://github.com/TeselaGen/openVectorEditor/issues/865)
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10150'),
    cmd: 'toggleCutsites',
    shouldDismissPopover: false,
  },
  // TODO translations, cds feature translations?
  {
    text: langFormat('10151'),
    cmd: 'toggleOrfs',
    // onClick: () => {}, //commenting this out to allow top level clicking -- https://github.com/TeselaGen/openVectorEditor/issues/865)
    shouldDismissPopover: false,
    submenu: orfsSubmenu,
  },
  // { cmd: "complementary" },
  // { cmd: "spaces" },
  { divider: '' },
  {
    cmd: 'toggleGcContent',
    shouldDismissPopover: false,
    text: langFormat('view.gcRing'),
  },
  {
    cmd: 'toggleGcSkew',
    shouldDismissPopover: false,
    text: langFormat('view.gcSkew'),
  },
  {
    text: langFormat('10087'),
    component: ToggleShowMeltingTemp,
  },
  { divider: '' },
  fullSequenceTranslationMenu,
  { divider: '' },

  { text: langFormat('10089'), cmd: 'toggleAxis', shouldDismissPopover: false },
  {
    text: langFormat('10090'),
    cmd: 'toggleAxisNumbers',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10091'),
    cmd: 'toggleAminoAcidNumbers_protein',
    shouldDismissPopover: false,
  },
  {
    text: `${langFormat('10092')} ${langFormat('10525')}`,
    component: function AAColorType(props) {
      const [aaColorType, setAAColorType] = useAAColorType();
      return (
        <MenuItem
          {...props}
          text={langFormat('10092')}
          shouldDismissPopover={false}
        >
          <MenuItem
            {...props}
            text={
              <div style={{ display: 'flex' }}>
                <span style={{ marginRight: 10 }}>{langFormat('10093')}</span>
                <InfoHelper
                  content={
                    <div style={{ color: 'white' }}>
                      <div
                        style={{
                          padding: 2,
                          backgroundColor: 'hsl(258.1, 100%, 69%)',
                        }}
                      >
                        {langFormat('10550')} (4.5)
                      </div>
                      <div
                        style={{
                          padding: 2,
                          backgroundColor: 'hsl(356.9, 100%, 69%)',
                        }}
                      >
                        {langFormat('10551')} (-4.5)
                      </div>
                    </div>
                  }
                ></InfoHelper>
              </div>
            }
            shouldDismissPopover={false}
            onClick={() => {
              setAAColorType('byHydrophobicity');
            }}
            icon={aaColorType === 'byHydrophobicity' ? 'small-tick' : 'blank'}
          ></MenuItem>
          <MenuItem
            {...props}
            text={
              <div style={{ display: 'flex' }}>
                <span style={{ marginRight: 10 }}>{langFormat('10093')}</span>
                <InfoHelper
                  content={
                    <div style={{ color: 'black' }}>
                      <div style={{ padding: 2, backgroundColor: '#FFC0CB' }}>
                        {langFormat('10319')}: K, H, R
                      </div>
                      <div style={{ padding: 2, backgroundColor: '#EE82EE' }}>
                        {langFormat('10320')}: D, E
                      </div>
                      <div style={{ padding: 2, backgroundColor: '#D3D3D3' }}>
                        {langFormat('10552')}: N, Q
                      </div>
                      <div style={{ padding: 2, backgroundColor: '#00FFFF' }}>
                        {langFormat('10553')}: A, G, L, I, P, V
                      </div>
                      <div style={{ padding: 2, backgroundColor: '#FFA500' }}>
                        {langFormat('10554')}: F, W, Y
                      </div>
                      <div style={{ padding: 2, backgroundColor: '#FFFF00' }}>
                        {langFormat('10555')}: C, M
                      </div>
                      <div style={{ padding: 2, backgroundColor: '#90EE90' }}>
                        {langFormat('10556')}: S, T
                      </div>
                    </div>
                  }
                ></InfoHelper>
              </div>
            }
            shouldDismissPopover={false}
            onClick={() => {
              setAAColorType('byFamily');
            }}
            icon={aaColorType === 'byFamily' ? 'small-tick' : 'blank'}
          ></MenuItem>
        </MenuItem>
      );
    },
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10095'),
    cmd: 'toggleDnaColors',
    shouldDismissPopover: false,
  },
  {
    text: langFormat('10096'),
    submenu: [
      {
        text: langFormat('10096'),
        cmd: 'toggleSequence',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10097'),
        cmd: 'toggleFivePrimeThreePrimeHints',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10098'),
        cmd: 'toggleReverseSequence',
        shouldDismissPopover: false,
      },

      {
        text: langFormat('10099'),
        cmd: 'sequenceCase',
        submenu: [
          {
            cmd: 'toggleSequenceMapFontUpper',
            text: langFormat('10100'),
            shouldDismissPopover: false,
          },
          {
            cmd: 'toggleSequenceMapFontRaw',
            text: langFormat('10526'),
            shouldDismissPopover: false,
          },
          {
            cmd: 'toggleSequenceMapFontLower',
            text: langFormat('10101'),
            shouldDismissPopover: false,
          },
        ],
      },
      {
        text: langFormat('10102'),
        cmd: 'setRowViewSequenceSpacing',
        shouldDismissPopover: false,
      },
    ],
  },

  { divider: '' },
  {
    text: langFormat('10103'),
    cmd: 'limitsMenu',
    submenu: [
      {
        text: langFormat('10104'),
        component: LimitAnnotations,
        type: 'features',
      },
      {
        text: langFormat('10105'),
        type: 'parts',
        component: LimitAnnotations,
      },
      {
        text: langFormat('10106'),
        component: LimitAnnotations,
        type: 'cutsites',
      },
      {
        text: langFormat('10107'),
        component: LimitAnnotations,
        type: 'primers',
      },
      {
        text: langFormat('10108'),
        component: LimitAnnotations,
        type: 'warnings',
      },
      {
        text: langFormat('10109'),
        component: LimitAnnotations,
        type: 'assemblyPieces',
      },
      {
        text: langFormat('10110'),
        component: LimitAnnotations,
        type: 'lineageAnnotations',
      },
    ],
  },
  {
    text: langFormat('10111'),
    submenu: [
      { divider: langFormat('10112') },
      {
        text: langFormat('10078'),
        hiddenButSearchableText: 'labels',
        cmd: 'showAllLabels',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10079'),
        hiddenButSearchableText: 'labels',
        cmd: 'hideAllLabels',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10080'),
        hiddenButSearchableText: 'labels',
        cmd: 'toggleFeatureLabels',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10083'),
        hiddenButSearchableText: 'labels',
        cmd: 'togglePartLabels',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10117'),
        hiddenButSearchableText: 'labels',
        cmd: 'toggleCutsiteLabels',
        shouldDismissPopover: false,
      },
      {
        text: 'Assembly Pieces',
        hiddenButSearchableText: 'labels',
        cmd: 'toggleAssemblyPieceLabels',
        shouldDismissPopover: false,
      },
      {
        text: 'LineageAnnotations',
        hiddenButSearchableText: 'labels',
        cmd: 'toggleLineageAnnotationLabels',
        shouldDismissPopover: false,
      },
      {
        text: 'Warnings',
        hiddenButSearchableText: 'labels',
        cmd: 'toggleWarningLabels',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10082'),
        hiddenButSearchableText: 'labels',
        cmd: 'togglePrimerLabels',
        shouldDismissPopover: false,
      },

      { divider: '' },

      {
        text: langFormat('10303'),
        cmd: 'adjustLabelLineIntensity',
        shouldDismissPopover: false,
      },
      {
        text: langFormat('10303'),
        cmd: 'adjustLabelSize',
        shouldDismissPopover: false,
      },
    ],
  },
];

function ToggleShowMeltingTemp(props) {
  const [showMeltingTemp, setShowMeltingTemp] = useMeltingTemp();
  return (
    <MenuItem
      {...props}
      shouldDismissPopover={false}
      onClick={() => {
        setShowMeltingTemp(!showMeltingTemp);
      }}
      icon={showMeltingTemp ? 'small-tick' : 'blank'}
    ></MenuItem>
  );
}
