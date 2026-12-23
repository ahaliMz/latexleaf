// Iconsax Icon Library for Latexleaf Studio
// Uses https://iconsax.gitlab.io/i/icons.css

const isax = (name, cls = '') =>
  `<i class="iconsax${cls ? ' ' + cls : ''}" icon-name="${name}" aria-hidden="true"></i>`;

export const ICONS = {
  logo: isax('book-open'),
  menu: isax('hamburger-menu'),
  projects: isax('folder-2'),
  cloudSaved: isax('cloud-tick'),

  fileTex: isax('document-text-1', 'isax-file-tex'),
  fileBib: isax('book-open', 'isax-file-bib'),
  fileCode: isax('code-1', 'isax-file-code'),
  fileImg: isax('picture', 'isax-file-img'),
  fileGeneric: isax('document-1', 'isax-file-generic'),

  folder: isax('folder-1'),
  folderOpen: isax('folder-open'),
  folderPlus: isax('folder-add'),
  plus: isax('add'),
  noteAdd: isax('note-add'),
  upload: isax('upload-1'),
  download: isax('download-1'),
  downloadPdf: isax('document-download'),
  copy: isax('copy'),
  trash: isax('trash'),
  edit: isax('edit-2'),
  close: isax('x'),

  recompile: isax('play'),
  spinner: isax('refresh', 'spinning'),
  refresh: isax('refresh'),
  jump: isax('convert'),
  search: isax('search-normal-2'),
  printer: isax('printer'),
  logs: isax('document-text-1'),
  broom: isax('broom'),

  splitView: isax('columns'),
  editorView: isax('sidebar-left'),
  pdfView: isax('sidebar-right'),
  collapseSidebar: isax('sidebar-left'),

  aiSparkles: isax('magic-star', 'ai-sparkle-icon'),
  sun: isax('sun'),
  moon: isax('moon'),
  export: isax('download-1'),

  zoomIn: isax('search-zoom-in'),
  zoomOut: isax('search-zoom-out-1'),
  fitWidth: isax('maximize-2'),
  fullscreen: isax('maximize-3'),

  templates: isax('book-open'),
  settings: isax('setting-2'),
  stats: isax('chart-square'),
  keyboard: isax('keyboard-1'),
  check: isax('tick-circle'),
  warning: isax('warning-triangle'),

  shield: isax('shield-tick'),
  academic: isax('teacher'),
  award: isax('award'),
  math: isax('math-1'),
  table: isax('grid-table'),
  box: isax('box'),

  bold: isax('bold'),
  italic: isax('italic'),
  underline: isax('underline'),
  cite: isax('book-with-bookmark'),
  ref: isax('link-1'),
  list: isax('rows-1'),
  image: isax('picture'),

  user: isax('user-1'),
  userAdd: isax('user-1-add'),
  login: isax('login-2'),
  logout: isax('logout-1'),
  key: isax('key'),
  chevronLeft: isax('chevron-left'),
  chevronRight: isax('chevron-right'),
  chevronDown: isax('chevron-down')
};
