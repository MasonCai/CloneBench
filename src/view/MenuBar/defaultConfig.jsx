//only things specific to this menu should be included here
//things that are shared between multiple menus, or that are command specific should be
//defined in the commands/index.js file
import { langFormat } from '../../lang';
export const copyOptionsMenu = {
  text: langFormat('10048'),
  showInSearchMenu: true,
  submenu: [
    {
      text: langFormat('10049'),
      cmd: 'toggleCopyFeatures',
      shouldDismissPopover: false,
    },
    {
      text: langFormat('10050'),
      cmd: 'toggleCopyPartialFeatures',
      shouldDismissPopover: false,
    },
    {
      text: langFormat('10051'),
      cmd: 'toggleCopyParts',
      shouldDismissPopover: false,
    },
    {
      text: langFormat('10052'),
      cmd: 'toggleCopyPartialParts',
      shouldDismissPopover: false,
    },
  ],
};
export const createNewAnnotationMenu = {
  text: langFormat('10045'),
  cmd: 'createMenuHolder',
  showInSearchMenu: true,
};
export default [
  {
    text: langFormat('10002'),
    'data-test': 'file',
    submenu: [
      {
        text: langFormat('10515'),
        cmd: 'newSequence',
        'data-test': 'newSequence',
      },
      {
        text: langFormat('10033'),
        cmd: 'renameSequence',
      },
      {
        text: langFormat('10034'),
        cmd: 'saveSequence',
      },
      {
        text: langFormat('10035'),
        cmd: 'saveSequenceAs',
      },
      {
        text: langFormat('10516'),
        cmd: 'deleteSequence',
      },
      {
        text: langFormat('10517'),
        cmd: 'duplicateSequence',
      },
      '--',
      {
        text: langFormat('10036'),
        cmd: 'toggleReadOnlyMode',
        shouldDismissPopover: false,
      },
      '--',
      {
        text: langFormat('10037'),
        cmd: 'importSequence',
      },
      {
        text: langFormat('10038'),
        showInSearchMenu: true,
        submenu: [
          { cmd: 'exportSequenceAsGenbank' },
          { cmd: 'exportDNASequenceAsFasta' },
          { cmd: 'exportProteinSequenceAsFasta' },
          { cmd: 'exportSequenceAsTeselagenJson' },
        ],
      },
      '--',
      {
        text: langFormat('10042'),
        cmd: 'print',
        // submenu: [{ cmd: "printCircularView" }, { cmd: "printLinearView" }]
      },
      { cmd: 'viewRevisionHistory', text: langFormat('10518') },
      { cmd: 'viewProperties', text: langFormat('10023'), icon: 'properties' },
    ],
  },
  {
    text: langFormat('10003'),
    submenu: [
      createNewAnnotationMenu,
      '--',
      {
        text: langFormat('10046'),
        cmd: 'cut',
      },
      {
        text: langFormat('10047'),
        cmd: 'copy',
      },
      copyOptionsMenu,
      {
        text: langFormat('10053'),
        cmd: 'paste',
      },
      '--',
      {
        text: langFormat('10054'),
        cmd: 'undo',
      },
      {
        text: langFormat('10055'),
        cmd: 'redo',
      },
      '--',
      {
        text: langFormat('10056'),
        cmd: 'find',
      },
      {
        text: langFormat('10057'),
        cmd: 'rgoToedo',
      },

      '--',
      {
        text: langFormat('10058'),
        cmd: 'select',
      },
      {
        text: langFormat('10059'),
        cmd: 'selectAll',
      },
      {
        text: langFormat('10030'),
        cmd: 'selectInverse',
      },
      {
        text: langFormat('10061'),
        cmd: 'changeCaseCmd',
        submenu: [
          {
            text: langFormat('10072'),
            cmd: 'flipCaseSequence',
          },
          {
            text: langFormat('10073'),
            cmd: 'upperCaseSequence',
          },
          {
            text: langFormat('10074'),
            cmd: 'lowerCaseSequence',
          },
          {
            text: langFormat('10075'),
            cmd: 'upperCaseSelection',
          },
          {
            text: langFormat('10076'),
            cmd: 'lowerCaseSelection',
          },
        ],
      },
      {
        text: langFormat('10062'),
        cmd: 'changeCircularityCmd',
        submenu: [
          {
            text: langFormat('10069'),
            cmd: 'toggleCircular',
          },
          {
            text: langFormat('10070'),
            cmd: 'toggleLinear',
          },
        ],
      },
      // {
      //   text: "Change Sequence Case For Selection",
      //   submenu: [
      //   ]
      // },
      '--',
      {
        text: langFormat('10063'),
        cmd: 'complementSelection',
      },
      {
        text: langFormat('10064'),
        cmd: 'complementEntireSequence',
      },
      {
        text: langFormat('10065'),
        cmd: 'reverseComplementSelection',
      },
      {
        text: langFormat('10066'),
        cmd: 'reverseComplementEntireSequence',
      },
      {
        text: langFormat('10067'),
        cmd: 'rotateToCaretPosition',
      },
      // "Remove duplicates" relocated here from the retired Tools menu — it is
      // the one cleanup with no equivalent in the product Tools launcher. Every
      // other Tools-menu action (cutsite filter, enzyme manager, custom enzyme,
      // digest, PCR, auto-annotate) lives in the product Tools surface, and the
      // View menu's display toggles live on the toolbar visibility (eye) button,
      // so both OVE menus are hidden to reduce the embedded-editor feel.
      '--',
      {
        text: langFormat('10130'),
        submenu: [
          {
            text: langFormat('10131'),
            cmd: 'showRemoveDuplicatesDialogFeatures',
          },
          {
            text: langFormat('10132'),
            cmd: 'showRemoveDuplicatesDialogParts',
          },
          {
            text: langFormat('10133'),
            cmd: 'showRemoveDuplicatesDialogPrimers',
          },
        ],
      },
    ],
  },
  // { isMenuSearch: true }
  {
    text: langFormat('10006'),
    submenu: [
      { isMenuSearch: true, },
      '--',
      'about',
      'hotkeyDialog',
    ],
  },
];
