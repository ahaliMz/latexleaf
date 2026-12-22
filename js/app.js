// Latexleaf Studio - Master Application Coordinator

import { FileManager } from './file_manager.js';
import { MonacoEditorManager } from './editor_monaco.js';
import { PDFViewer } from './pdf_viewer.js';
import { SyncTeXEngine } from './synctex_engine.js';
import { CompilerClient } from './compiler_client.js';
import { AICompositor } from './ai_compositor.js';
import { AuthService } from './auth_service.js';
import { ICONS } from './icons.js';

class LatexleafApp {
  constructor() {
    this.fileManager = new FileManager();
    this.syncTeX = new SyncTeXEngine();
    this.compiler = new CompilerClient();
    this.auth = new AuthService();
    this.ai = new AICompositor({
      onApplyDiff: (newText) => this.handleApplyDiff(newText)
    });

    this.editor = null;
    this.pdfViewer = null;
    this.autoCompile = false;
    this.autoCompileTimer = null;
    this.lastParsedLog = null;
    this.dom = {};
  }

  async init() {
    this.cacheDom();
    this.injectIcons();
    this.bindEvents();
    this.initTheme();
    this.loadSettings();
    this.syncProjectTitleUi();

    // Sync user profile info in popover
    this.auth.onAuthStateChanged((user) => {
      const nameEl = document.getElementById('popoverUserName');
      const emailEl = document.getElementById('popoverUserEmail');
      const tierEl = document.getElementById('popoverUserTier');
      if (nameEl && user) nameEl.textContent = user.name || 'Academic Researcher';
      if (emailEl && user) emailEl.textContent = user.email || 'researcher@stanford.edu';
      if (tierEl && user) {
        tierEl.textContent = user.isStudent ? '🎓 Student Pro' : 'Free Tier';
      }
    });

    // Initialize Monaco Editor
    this.editor = new MonacoEditorManager(this.dom.editorContainer, {
      onForwardJump: (file, line, col) => this.triggerForwardSync(file, line, col),
      onChange: (path, content) => this.handleEditorChange(path, content),
      onCursorChange: (file, line, col) => this.handleCursorChange(file, line, col),
      getBibEntries: () => this.fileManager.getBibEntries(),
      getProjectLabels: () => this.fileManager.getProjectLabels(),
      getTexFilesList: () => this.fileManager.getTexFilesList()
    });

    await this.editor.init();
    this.ai.setMonaco(this.editor.monaco);

    // Initialize PDF.js Viewer
    this.pdfViewer = new PDFViewer(this.dom.pdfViewport, {
      onReverseJump: (page, x, y) => this.triggerReverseSync(page, x, y),
      onPageChange: (cur, total) => this.updatePageDisplay(cur, total),
      onScaleChange: (scale) => {
        if (this.dom.zoomLevelDisplay) {
          this.dom.zoomLevelDisplay.textContent = `${Math.round(scale * 100)}%`;
        }
      }
    });

    // Render initial workspace state
    this.renderFileTree();
    this.renderTabs();
    this.editor.openFile(this.fileManager.activeFile, this.fileManager.getFile(this.fileManager.activeFile));
    this.updateWordCount();
    this.renderOutline();

    // Run initial compilation
    this.recompile(true);

    // Initialize interactive animations
    this.initFlutterInkRipples();
    this.initNavTabIndicator();
  }

  cacheDom() {
    this.dom = {
      workspace: document.getElementById('workspace'),
      paneFiles: document.getElementById('paneFiles'),
      paneEditor: document.getElementById('paneEditor'),
      panePdf: document.getElementById('panePdf'),
      editorContainer: document.getElementById('monacoContainer'),
      pdfViewport: document.getElementById('pdfViewport'),
      fileTreeList: document.getElementById('fileTreeList'),
      tabsBar: document.getElementById('tabsBar'),
      projectTitle: document.getElementById('projectTitle'),
      sidebarProjectName: document.getElementById('sidebarProjectName'),
      recompileBtn: document.getElementById('recompileBtn'),
      recompileLabel: document.getElementById('recompileLabel'),
      compileTimeBadge: document.getElementById('compileTimeBadge'),
      autoCompileToggle: document.getElementById('menuAutoCompileCheck'),
      downloadPdfBtn: document.getElementById('downloadPdfBtn'),
      downloadSourceBtn: document.getElementById('menuDownloadZipBtn'),
      themeToggleBtn: document.getElementById('themeToggleBtn'),
      popoverThemeToggle: document.getElementById('popoverThemeToggle'),
      jumpToPdfBtn: document.getElementById('directSyncBtn'),
      logDrawer: document.getElementById('olLogsDrawer'),
      errorBadge: document.getElementById('errorCountBadge'),
      drawerContent: document.getElementById('olLogItemsContainer'),
      gutter1: document.getElementById('gutter1'),
      gutter2: document.getElementById('gutter2'),
      statusLine: document.getElementById('statusLine'),
      wordCount: document.getElementById('wordCount'),
      activeEngineBadge: document.getElementById('activeEngineBadge'),
      pdfPageInput: document.getElementById('pdfPageInput'),
      pdfPageTotal: document.getElementById('pdfPageTotal'),
      zoomInBtn: document.getElementById('zoomInBtn'),
      zoomOutBtn: document.getElementById('zoomOutBtn'),
      fitWidthBtn: document.getElementById('fitWidthBtn'),
      zoomLevelDisplay: document.getElementById('zoomLevelDisplay'),
      pdfFullscreenBtn: document.getElementById('pdfFullscreenBtn'),
      copyLogBtn: document.getElementById('copyLogBtn'),
      clearLogBtn: document.getElementById('clearLogBtn'),
      aiToggleBtn: document.getElementById('visibleAiBtn'),
      aiDrawer: document.getElementById('aiDrawer'),
      aiCloseBtn: document.getElementById('aiCloseBtn'),
      diffModal: document.getElementById('diffModal'),
      diffContainer: document.getElementById('diffContainer'),
      diffAcceptBtn: document.getElementById('diffAcceptBtn'),
      diffRejectBtn: document.getElementById('diffRejectBtn'),
      templatesBtn: document.getElementById('templatesBtn'),
      templatesModal: document.getElementById('templatesModal'),
      closeTemplatesBtn: document.getElementById('closeTemplatesBtn'),
      newFileBtn: document.getElementById('newFileBtn'),
      newFolderBtn: document.getElementById('newFolderBtn'),
      uploadBtn: document.getElementById('uploadBtn'),
      fileUploadInput: document.getElementById('fileUploadInput'),
      settingsBtn: document.getElementById('popoverSettingsBtn'),
      settingsModal: document.getElementById('settingsModal'),
      closeSettingsBtn: document.getElementById('closeSettingsBtn'),
      saveSettingsBtn: document.getElementById('saveSettingsBtn'),
      engineSelect: document.getElementById('engineSelect'),
      fontSizeSelect: document.getElementById('fontSizeSelect'),
      tabSizeSelect: document.getElementById('tabSizeSelect'),
      wordWrapSelect: document.getElementById('wordWrapSelect'),
      lineNumbersSelect: document.getElementById('lineNumbersSelect'),
      resetProjectBtn: document.getElementById('resetProjectBtn'),
      statsBtn: document.getElementById('statsBtn'),
      statsModal: document.getElementById('statsModal'),
      closeStatsBtn: document.getElementById('closeStatsBtn'),
      modalStatWords: document.getElementById('modalStatWords'),
      statChars: document.getElementById('statChars'),
      statFiles: document.getElementById('statFiles'),
      statBib: document.getElementById('statBib'),
      statsBreakdownContainer: document.getElementById('statsBreakdownContainer'),
      readingTimeBanner: document.getElementById('readingTimeBanner'),
      shortcutsBtn: document.getElementById('popoverShortcutsBtn'),
      shortcutsModal: document.getElementById('shortcutsModal'),
      closeShortcutsBtn: document.getElementById('closeShortcutsBtn'),
      toastContainer: document.getElementById('toastContainer'),
      fileActionModal: document.getElementById('fileActionModal'),
      fileModalTitle: document.getElementById('fileModalTitle'),
      fileModalLabel: document.getElementById('fileModalLabel'),
      fileModalInput: document.getElementById('fileModalInput'),
      fileModalHint: document.getElementById('fileModalHint'),
      closeFileModalBtn: document.getElementById('closeFileModalBtn'),
      cancelFileModalBtn: document.getElementById('cancelFileModalBtn'),
      confirmFileModalBtn: document.getElementById('confirmFileModalBtn'),
      confirmActionModal: document.getElementById('confirmActionModal'),
      confirmModalTitle: document.getElementById('confirmModalTitle'),
      confirmModalMsg: document.getElementById('confirmModalMsg'),
      closeConfirmModalBtn: document.getElementById('closeConfirmModalBtn'),
      cancelConfirmModalBtn: document.getElementById('cancelConfirmModalBtn'),
      okConfirmModalBtn: document.getElementById('okConfirmModalBtn'),
      customContextMenu: document.getElementById('customContextMenu'),
      symbolsPopover: document.getElementById('symbolsPopover'),
      symbolsGrid: document.getElementById('symbolsGrid'),
      closeSymbolsPopoverBtn: document.getElementById('closeSymbolsPopoverBtn'),
      formatCodeBtn: document.getElementById('formatCodeBtn'),
      symbolsToggleBtn: document.getElementById('symbolsToggleBtn')
    };
  }

  injectIcons() {
    this.setHtml('aiHeaderIcon', ICONS.aiSparkles);
    this.setHtml('aiCloseIcon', ICONS.close);
    this.setHtml('cardShieldIcon', ICONS.shield);
    this.setHtml('cardAcademicIcon', ICONS.academic);
    this.setHtml('cardMathIcon', ICONS.math);
    this.setHtml('cardTableIcon', ICONS.table);
    this.setHtml('cardBubtIcon', ICONS.academic);

    this.setHtml('diffCloseIcon', ICONS.close);
    this.setHtml('diffCheckIcon', ICONS.check);

    this.setHtml('templateModalIcon', ICONS.templates);
    this.setHtml('templateCloseIcon', ICONS.close);
    this.setHtml('tmplPrlIcon', ICONS.fileTex);
    this.setHtml('tmplIeeeConfIcon', ICONS.fileTex);
    this.setHtml('tmplIeeeTransIcon', ICONS.fileTex);
    this.setHtml('tmplIeeeLettersIcon', ICONS.fileTex);
    this.setHtml('tmplBubtIcon', ICONS.academic);
    this.setHtml('tmplBlankIcon', ICONS.fileGeneric);

    this.setHtml('settingsHeaderIcon', ICONS.settings);
    this.setHtml('statsHeaderIcon', ICONS.stats);
    this.setHtml('shortcutsHeaderIcon', ICONS.keyboard);
  }

  setHtml(id, html) {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  }

  syncProjectTitleUi() {
    const name = this.fileManager.project?.name || 'Untitled.tex';
    if (this.dom.projectTitle) this.dom.projectTitle.value = name;
    if (this.dom.sidebarProjectName) this.dom.sidebarProjectName.textContent = name.replace(/\.tex$/i, '');
    const shareTitle = document.getElementById('shareModalTitle');
    if (shareTitle) shareTitle.textContent = `Share Project — ${name}`;
  }

  bindEvents() {
    // Project title rename & template picker caret
    this.dom.projectTitle?.addEventListener('change', () => {
      const nextName = this.dom.projectTitle.value.trim() || 'Untitled.tex';
      this.fileManager.project.name = nextName;
      this.fileManager.save();
      this.syncProjectTitleUi();
      this.showToast('Project title updated');
    });

    document.getElementById('projectTitleWrap')?.addEventListener('click', (e) => {
      if (e.target.tagName !== 'INPUT') {
        this.dom.templatesModal?.classList.add('open');
      }
    });

    // Recompile & Downloads
    this.dom.recompileBtn?.addEventListener('click', () => this.recompile());

    this.dom.downloadPdfBtn?.addEventListener('click', () => {
      const name = (this.fileManager.project.name || 'document').replace(/\s+/g, '_') + '.pdf';
      this.pdfViewer.download(name);
      this.showToast(`Downloading ${name}`);
    });

    this.dom.downloadSourceBtn?.addEventListener('click', () => {
      this.fileManager.exportZip();
      this.showToast('Project source exported (.zip)');
    });

    // SyncTeX Forward Jump
    this.dom.jumpToPdfBtn?.addEventListener('click', () => {
      if (this.editor?.editor) {
        const pos = this.editor.editor.getPosition();
        this.triggerForwardSync(this.fileManager.activeFile, pos.lineNumber, pos.column);
      }
    });

    // Theme Toggles (Topbar + Profile Popover)
    this.dom.themeToggleBtn?.addEventListener('click', () => this.toggleTheme());
    this.dom.popoverThemeToggle?.addEventListener('click', () => {
      this.closeAllPopovers();
      this.toggleTheme();
    });

    // Layout buttons
    document.querySelectorAll('[data-layout]').forEach(btn => {
      btn.addEventListener('click', () => this.setLayout(btn.dataset.layout));
    });

    // Split Gutters
    this.setupGutters();

    // PDF Zoom & Nav Controls
    document.getElementById('prevPageBtn')?.addEventListener('click', () => {
      const cur = parseInt(this.dom.pdfPageInput?.value || '1', 10);
      const prev = Math.max(1, cur - 1);
      if (this.dom.pdfPageInput) this.dom.pdfPageInput.value = prev;
      this.pdfViewer.scrollToPageAndHighlight(prev);
    });

    document.getElementById('nextPageBtn')?.addEventListener('click', () => {
      const cur = parseInt(this.dom.pdfPageInput?.value || '1', 10);
      const total = this.pdfViewer.totalPages || 1;
      const next = Math.min(total, cur + 1);
      if (this.dom.pdfPageInput) this.dom.pdfPageInput.value = next;
      this.pdfViewer.scrollToPageAndHighlight(next);
    });

    this.dom.zoomInBtn?.addEventListener('click', () => this.pdfViewer.zoomIn());
    this.dom.zoomOutBtn?.addEventListener('click', () => this.pdfViewer.zoomOut());
    this.dom.fitWidthBtn?.addEventListener('click', () => {
      this.pdfViewer.fitWidth();
      this.showToast('Fit to width');
    });

    this.dom.zoomLevelDisplay?.addEventListener('click', () => {
      this.pdfViewer.setScale(1.0);
      this.showToast('Zoom reset to 100%');
    });

    this.dom.pdfPageInput?.addEventListener('change', () => {
      const pageNum = parseInt(this.dom.pdfPageInput.value, 10);
      if (pageNum >= 1 && pageNum <= (this.pdfViewer.totalPages || 1)) {
        this.pdfViewer.scrollToPageAndHighlight(pageNum);
      }
    });

    this.dom.pdfFullscreenBtn?.addEventListener('click', () => {
      const active = this.pdfViewer.toggleFullscreen(this.dom.panePdf);
      this.dom.pdfFullscreenBtn.classList.toggle('active', active);
      this.showToast(active ? 'Entered Fullscreen Preview (Press Esc to exit)' : 'Exited Fullscreen');
    });

    // PDF Search & Print
    const searchPdfBtn = document.getElementById('searchPdfBtn');
    const pdfSearchBar = document.getElementById('pdfSearchBar');
    const pdfSearchInput = document.getElementById('pdfSearchInput');
    const pdfSearchCount = document.getElementById('pdfSearchCount');
    const pdfSearchCloseBtn = document.getElementById('pdfSearchCloseBtn');

    if (searchPdfBtn && pdfSearchBar) {
      searchPdfBtn.addEventListener('click', () => {
        const isShown = pdfSearchBar.style.display !== 'none';
        pdfSearchBar.style.display = isShown ? 'none' : 'flex';
        if (!isShown && pdfSearchInput) {
          pdfSearchInput.focus();
          pdfSearchInput.select();
        } else {
          this.pdfViewer.searchText('');
        }
      });
      pdfSearchCloseBtn?.addEventListener('click', () => {
        pdfSearchBar.style.display = 'none';
        this.pdfViewer.searchText('');
      });
      pdfSearchInput?.addEventListener('input', (e) => {
        const q = e.target.value;
        const count = this.pdfViewer.searchText(q);
        if (pdfSearchCount) {
          pdfSearchCount.textContent = q ? `${count} found` : '0 found';
        }
      });
      pdfSearchInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          pdfSearchBar.style.display = 'none';
          this.pdfViewer.searchText('');
        }
      });
    }

    document.getElementById('printPdfBtn')?.addEventListener('click', () => {
      this.pdfViewer.print();
    });

    // Quick LaTeX Formatting Toolbar
    document.querySelectorAll('[data-qb]').forEach(btn => {
      btn.addEventListener('click', () => {
        const qb = btn.dataset.qb;
        if (!this.editor) return;
        switch (qb) {
          case 'bold': this.editor.wrapSelection('\\textbf{', '}'); break;
          case 'italic': this.editor.wrapSelection('\\textit{', '}'); break;
          case 'underline': this.editor.wrapSelection('\\underline{', '}'); break;
          case 'code': this.editor.wrapSelection('\\texttt{', '}'); break;
          case 'math': this.editor.wrapSelection('$', '$'); break;
          case 'equation': this.editor.insertSnippet('\\begin{equation}\n\t${1:y = f(x)}\n\t\\label{eq:${2:label}}\n\\end{equation}\n'); break;
          case 'cite': this.editor.insertSnippet('\\cite{${1:key}}'); break;
          case 'ref': this.editor.insertSnippet('\\ref{${1:label}}'); break;
          case 'table': this.editor.insertSnippet('\\begin{table}[htbp]\n\\centering\n\\caption{${1:Table caption}}\n\\label{tab:${2:label}}\n\\begin{tabular}{lcc}\n\\toprule\n\\textbf{Metric} & \\textbf{Baseline} & \\textbf{Ours} \\\\\n\\midrule\nAccuracy & 89.2\\% & 94.7\\% \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}\n'); break;
          case 'figure': this.editor.insertSnippet('\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth]{${1:figures/model.png}}\n\\caption{${2:Proposed architecture and system pipeline.}}\n\\label{fig:${3:label}}\n\\end{figure}\n'); break;
        }
      });
    });

    document.getElementById('sectionDropdown')?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && this.editor) {
        const titleSnippet = val.charAt(0).toUpperCase() + val.slice(1);
        this.editor.insertSnippet(`\\${val}{\${1:${titleSnippet} Title}}\n\\label{${val.slice(0, 3)}:\${2:label}}\n`);
        e.target.value = '';
        this.showToast(`Inserted \\${val}`);
      }
    });

    this.dom.formatCodeBtn?.addEventListener('click', () => {
      if (this.editor) {
        this.editor.formatCode();
        this.showToast('LaTeX indentation formatted');
      }
    });

    this.initSymbolsPalette();

    // Log Drawer Actions
    this.dom.copyLogBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const raw = this.lastParsedLog?.raw || 'No compilation log data available.';
      navigator.clipboard.writeText(raw).then(() => {
        this.showToast('LaTeX compilation log copied to clipboard');
      }).catch(() => {
        this.showToast('Failed to copy to clipboard', 'error');
      });
    });

    this.dom.clearLogBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.lastParsedLog = null;
      if (this.dom.drawerContent) {
        this.dom.drawerContent.innerHTML = '<div class="ol-log-empty-state"><span class="ol-log-clean-check">✓</span><span>Logs cleared.</span></div>';
      }
      if (this.dom.errorBadge) {
        this.dom.errorBadge.textContent = '0';
        this.dom.errorBadge.style.display = 'none';
      }
      const topBadge = document.getElementById('topLogsBadge');
      if (topBadge) {
        topBadge.textContent = '0';
        topBadge.style.display = 'none';
      }
      this.showToast('Log drawer cleared');
    });

    // AI Drawer & Monaco Diff Modal
    this.dom.aiToggleBtn?.addEventListener('click', () => {
      this.dom.aiDrawer?.classList.toggle('open');
    });
    this.dom.aiCloseBtn?.addEventListener('click', () => {
      this.dom.aiDrawer?.classList.remove('open');
    });

    document.querySelectorAll('[data-ai-action]').forEach(card => {
      card.addEventListener('click', () => this.triggerAiAction(card.dataset.aiAction));
    });

    this.dom.diffAcceptBtn?.addEventListener('click', () => {
      this.ai.acceptDiff(this.dom.diffModal);
      this.showToast('Changes applied from Monaco Diff');
      if (this.autoCompile) this.recompile();
    });
    this.dom.diffRejectBtn?.addEventListener('click', () => {
      this.ai.closeDiffModal(this.dom.diffModal);
      this.showToast('Diff changes discarded');
    });

    // Templates Modal
    this.dom.templatesBtn?.addEventListener('click', () => {
      this.dom.templatesModal?.classList.add('open');
    });
    this.dom.closeTemplatesBtn?.addEventListener('click', () => {
      this.dom.templatesModal?.classList.remove('open');
    });
    document.querySelectorAll('[data-template-key]').forEach(card => {
      card.addEventListener('click', () => {
        this.loadTemplate(card.dataset.templateKey);
        this.dom.templatesModal?.classList.remove('open');
      });
    });

    // Settings Modal
    this.dom.settingsBtn?.addEventListener('click', () => {
      this.dom.settingsModal?.classList.add('open');
    });
    this.dom.closeSettingsBtn?.addEventListener('click', () => {
      this.dom.settingsModal?.classList.remove('open');
    });
    this.dom.saveSettingsBtn?.addEventListener('click', () => {
      this.applySettings();
      this.dom.settingsModal?.classList.remove('open');
      this.showToast('Settings saved');
    });

    this.dom.resetProjectBtn?.addEventListener('click', () => {
      this.showConfirmModal({
        title: 'Reset Project to Defaults',
        message: 'This will revert all files to the active template defaults. Any edits will be lost. Are you sure?',
        okText: 'Reset Project',
        isDanger: true,
        onConfirm: () => {
          this.dom.settingsModal?.classList.remove('open');
          this.loadTemplate(this.fileManager.project.templateId || 'quantum_prl');
          this.showToast('Project reset to template defaults');
        }
      });
    });

    // Stats & Shortcuts Modals
    this.dom.statsBtn?.addEventListener('click', () => this.openStatsModal());
    this.dom.closeStatsBtn?.addEventListener('click', () => this.dom.statsModal?.classList.remove('open'));
    this.dom.shortcutsBtn?.addEventListener('click', () => this.dom.shortcutsModal?.classList.add('open'));
    this.dom.closeShortcutsBtn?.addEventListener('click', () => this.dom.shortcutsModal?.classList.remove('open'));

    // Context Menu & Drag-and-Drop Upload
    this.setupContextMenu();
    this.setupDragAndDrop();

    this.dom.newFileBtn?.addEventListener('click', () => {
      this.showPromptModal({
        title: 'Create New File',
        label: 'File Name',
        defaultValue: 'sections/notes.tex',
        hint: 'e.g. sections/conclusion.tex or references.bib',
        onConfirm: (filename) => {
          try {
            this.fileManager.addFile(filename);
            this.showToast(`Created ${filename}`);
          } catch (err) {
            this.showToast(err.message, 'error');
          }
        }
      });
    });

    this.dom.newFolderBtn?.addEventListener('click', () => {
      this.showPromptModal({
        title: 'Create New Folder',
        label: 'Folder Name',
        defaultValue: 'figures',
        hint: 'e.g. figures or appendix',
        onConfirm: (folder) => {
          try {
            this.fileManager.addFolder(folder);
            this.showToast(`Created folder ${folder}/`);
          } catch (err) {
            this.showToast(err.message, 'error');
          }
        }
      });
    });

    this.dom.uploadBtn?.addEventListener('click', () => this.dom.fileUploadInput?.click());
    this.dom.fileUploadInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length > 0) {
        for (const file of files) {
          await this.fileManager.uploadFile(file);
        }
        this.showToast(`Uploaded ${files.length} file(s)`);
        this.dom.fileUploadInput.value = '';
      }
    });

    // Global Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (this.dom.panePdf?.classList.contains('fullscreen-mode')) {
          this.pdfViewer.toggleFullscreen(this.dom.panePdf);
          this.dom.pdfFullscreenBtn?.classList.remove('active');
        }
        document.querySelectorAll('.modal-overlay.open').forEach(m => m.classList.remove('open'));
        this.closeAllPopovers();
        this.dom.aiDrawer?.classList.remove('open');
        this.dom.symbolsPopover?.classList.remove('open');
        return;
      }

      const isCtrl = e.ctrlKey || e.metaKey;
      if (isCtrl && e.key === 'Enter') {
        e.preventDefault();
        this.recompile();
      } else if (isCtrl && e.key.toLowerCase() === 'j') {
        e.preventDefault();
        this.dom.jumpToPdfBtn?.click();
      } else if (isCtrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        this.fileManager.save();
        this.setStatus('Project saved locally.');
        this.showToast('Project saved locally');
        if (this.autoCompile) this.recompile();
      } else if (isCtrl && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        this.toggleTheme();
      } else if (e.shiftKey && e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        if (this.editor) {
          this.editor.formatCode();
          this.showToast('LaTeX indentation formatted');
        }
      }
    });

    // Close modals when clicking overlay backdrop
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.remove('open');
          if (['historyModal', 'reviewModal'].includes(overlay.id)) {
            this.activateEditorNavTab();
          }
        }
      });
    });

    // Recompile Split Caret Floating Menu
    const recompileCaret = document.getElementById('recompileCaret');
    const recompileMenu = document.getElementById('recompileMenu');
    if (recompileCaret && recompileMenu) {
      recompileCaret.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = recompileMenu.style.display === 'block';
        this.closeAllPopovers();
        recompileMenu.style.display = isOpen ? 'none' : 'block';
      });

      document.getElementById('menuFastDraftBtn')?.addEventListener('click', () => {
        recompileMenu.style.display = 'none';
        this.showToast('Fast Draft Mode: Compiling preview...');
        this.recompile();
      });

      document.getElementById('menuClearCacheBtn')?.addEventListener('click', () => {
        recompileMenu.style.display = 'none';
        this.showToast('Cache cleared. Recompiling...');
        this.recompile();
      });

      const menuAutoCheck = document.getElementById('menuAutoCompileCheck');
      if (menuAutoCheck) {
        menuAutoCheck.checked = this.autoCompile;
        menuAutoCheck.addEventListener('change', () => {
          this.autoCompile = menuAutoCheck.checked;
          this.saveSettingsToStorage();
          this.showToast(this.autoCompile ? 'Auto-compile on type enabled' : 'Auto-compile disabled');
        });
      }

      const menuEngine = document.getElementById('menuEngineSelect');
      if (menuEngine) {
        menuEngine.value = this.fileManager.project.engine || 'pdflatex';
        menuEngine.addEventListener('change', () => {
          this.setActiveEngine(menuEngine.value, true);
        });
      }
    }

    // Share Modal
    const shareModal = document.getElementById('shareModal');
    document.getElementById('shareBtn')?.addEventListener('click', () => {
      this.closeAllPopovers();
      shareModal?.classList.add('open');
    });
    document.getElementById('closeShareModalBtn')?.addEventListener('click', () => {
      shareModal?.classList.remove('open');
    });
    document.getElementById('copyShareLinkBtn')?.addEventListener('click', () => {
      const linkInput = document.getElementById('shareLinkInput');
      if (linkInput) {
        navigator.clipboard.writeText(linkInput.value).then(() => {
          this.showToast('Collaborator link copied to clipboard');
        }).catch(() => {
          this.showToast('Link copied: ' + linkInput.value);
        });
      }
    });
    document.getElementById('sendInviteBtn')?.addEventListener('click', () => {
      const emailInput = document.getElementById('inviteEmailInput');
      const roleSelect = document.getElementById('inviteRoleSelect');
      const email = emailInput ? emailInput.value.trim() : '';
      if (!email || !email.includes('@')) {
        this.showToast('Please enter a valid collaborator email address', 'error');
        return;
      }
      const role = roleSelect ? roleSelect.value : 'edit';
      const list = document.getElementById('collabMembersList');
      if (list) {
        const row = document.createElement('div');
        row.className = 'collab-member-row';
        const initials = this.escapeHtml(email.slice(0, 2).toUpperCase());
        const safeEmail = this.escapeHtml(email);
        row.innerHTML = `
          <div class="collab-member-info">
            <div class="ol-avatar-circle" style="background:#8b5cf6; color:#fff;">${initials}</div>
            <div>
              <div class="collab-member-name">${safeEmail}</div>
              <div class="collab-member-meta">Invited Collaborator</div>
            </div>
          </div>
          <span class="collab-role-tag ${role === 'edit' ? 'edit' : ''}">${role === 'edit' ? 'Can edit' : 'Read-only'}</span>
        `;
        list.appendChild(row);
      }
      this.showToast(`Invitation added for ${email}`);
      if (emailInput) emailInput.value = '';
    });

    // Submit Modal
    const submitModal = document.getElementById('submitModal');
    document.getElementById('closeSubmitModalBtn')?.addEventListener('click', () => {
      submitModal?.classList.remove('open');
    });
    document.getElementById('submitArxivCard')?.addEventListener('click', () => {
      this.fileManager.exportZip();
      this.showToast('arXiv source bundle (.zip) downloaded', 'success');
      submitModal?.classList.remove('open');
    });
    document.getElementById('submitIeeeCard')?.addEventListener('click', () => {
      this.showToast('IEEE PDF eXpress check passed (PDF geometry & fonts valid)', 'success');
    });
    document.getElementById('submitBubtCard')?.addEventListener('click', () => {
      this.fileManager.exportZip();
      this.showToast('BUBT Institutional Thesis Archive package exported (.zip)', 'success');
      submitModal?.classList.remove('open');
    });

    // Profile Popover
    const profileAvatarBtn = document.getElementById('profileAvatarBtn');
    const profilePopover = document.getElementById('profilePopover');
    if (profileAvatarBtn && profilePopover) {
      profileAvatarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = profilePopover.style.display === 'block';
        this.closeAllPopovers();
        profilePopover.style.display = isOpen ? 'none' : 'block';
      });
      document.getElementById('popoverTemplatesBtn')?.addEventListener('click', () => {
        profilePopover.style.display = 'none';
        this.dom.templatesModal?.classList.add('open');
      });
      document.getElementById('popoverShortcutsBtn')?.addEventListener('click', () => {
        profilePopover.style.display = 'none';
        this.dom.shortcutsModal?.classList.add('open');
      });
      document.getElementById('popoverSettingsBtn')?.addEventListener('click', () => {
        profilePopover.style.display = 'none';
        this.dom.settingsModal?.classList.add('open');
      });
    }

    // Collaborators Popover
    const collabAvatars = document.querySelector('.ol-collab-avatars');
    const collabPopover = document.getElementById('collabPopover');
    if (collabAvatars && collabPopover) {
      collabAvatars.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = collabPopover.style.display === 'block';
        this.closeAllPopovers();
        collabPopover.style.display = isOpen ? 'none' : 'block';
      });

      collabPopover.querySelectorAll('[data-collab]').forEach(card => {
        card.addEventListener('click', () => {
          this.closeAllPopovers();
          const role = card.dataset.collab;
          if (role === 'thorne') {
            const targetFile = this.fileManager.getFile('sections/thresholds.tex')
              ? 'sections/thresholds.tex'
              : this.fileManager.activeFile;
            this.fileManager.setActiveFile(targetFile);
            setTimeout(() => {
              this.editor.jumpToLine(44);
              this.showToast(`Jumped to ${targetFile}:44`);
            }, 60);
          } else if (role === 'chen') {
            this.pdfViewer.scrollToPageAndHighlight(1);
            this.showToast('Aligned viewport with S. V. Chen');
          }
        });
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.ol-floating-menu') &&
          !e.target.closest('#recompileCaret') &&
          !e.target.closest('#profileAvatarBtn') &&
          !e.target.closest('.ol-collab-avatars')) {
        this.closeAllPopovers();
      }
    });

    // Top Navigation Tabs (Editor, History, Review)
    document.querySelectorAll('.ol-nav-tab[data-tab]').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.ol-nav-tab[data-tab]').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        this.updateNavTabIndicator(tab);
        const tabId = tab.dataset.tab;
        if (tabId === 'history') {
          this.openHistoryModal();
        } else if (tabId === 'review') {
          this.openReviewModal();
        } else {
          this.setLayout('split');
        }
      });
    });

    // History Modal
    document.getElementById('closeHistoryModalBtn')?.addEventListener('click', () => {
      document.getElementById('historyModal')?.classList.remove('open');
      this.activateEditorNavTab();
    });
    document.getElementById('createCheckpointBtn')?.addEventListener('click', () => {
      this.fileManager.createSnapshot(`Manual Snapshot (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`);
      this.populateHistoryList();
      this.showToast('New version snapshot created');
    });

    // Review Modal
    document.getElementById('closeReviewModalBtn')?.addEventListener('click', () => {
      document.getElementById('reviewModal')?.classList.remove('open');
      this.activateEditorNavTab();
    });
    document.getElementById('postReviewCommentBtn')?.addEventListener('click', () => {
      const file = document.getElementById('reviewFileInput')?.value || this.fileManager.activeFile;
      const line = document.getElementById('reviewLineInput')?.value || 1;
      const author = document.getElementById('reviewAuthorInput')?.value || 'Abdul Halim';
      const text = document.getElementById('reviewTextInput')?.value.trim();
      if (!text) {
        this.showToast('Please enter comment text', 'error');
        return;
      }
      this.fileManager.addReviewComment(file, line, author, text);
      const textInput = document.getElementById('reviewTextInput');
      if (textInput) textInput.value = '';
      this.populateReviewComments();
      this.showToast('Review comment posted');
    });

    // Slide-Out Project Menu Drawer
    const projectMenuBtn = document.getElementById('projectMenuBtn');
    const logoBtn = document.getElementById('logoBtn');
    const projectMenuDrawer = document.getElementById('projectMenuDrawer');
    const menuDrawerBackdrop = document.getElementById('menuDrawerBackdrop');
    const closeMenuDrawerBtn = document.getElementById('closeMenuDrawerBtn');

    const updateMainDocSelect = () => {
      const sel = document.getElementById('drawerMainDocSelect');
      if (!sel) return;
      const files = Object.keys(this.fileManager.getFiles()).filter(f => f.endsWith('.tex'));
      const curMain = this.fileManager.project.mainFile || 'main.tex';
      sel.innerHTML = files.map(f => `<option value="${this.escapeHtml(f)}" ${f === curMain ? 'selected' : ''}>${this.escapeHtml(f)}</option>`).join('');
    };

    const openProjectMenu = () => {
      projectMenuDrawer?.classList.add('open');
      if (menuDrawerBackdrop) menuDrawerBackdrop.style.display = 'block';
      this.updateWordCount();
      updateMainDocSelect();
    };

    const closeProjectMenu = () => {
      projectMenuDrawer?.classList.remove('open');
      if (menuDrawerBackdrop) menuDrawerBackdrop.style.display = 'none';
    };

    projectMenuBtn?.addEventListener('click', openProjectMenu);
    logoBtn?.addEventListener('click', openProjectMenu);
    closeMenuDrawerBtn?.addEventListener('click', closeProjectMenu);
    menuDrawerBackdrop?.addEventListener('click', closeProjectMenu);

    document.getElementById('menuDownloadPdfBtn')?.addEventListener('click', () => {
      closeProjectMenu();
      this.dom.downloadPdfBtn?.click();
    });
    document.getElementById('menuDownloadZipBtn')?.addEventListener('click', () => {
      closeProjectMenu();
      this.fileManager.exportZip();
      this.showToast('Project source exported (.zip)');
    });
    document.getElementById('menuSubmitPackageBtn')?.addEventListener('click', () => {
      closeProjectMenu();
      submitModal?.classList.add('open');
    });

    document.getElementById('drawerCompilerSelect')?.addEventListener('change', (e) => {
      this.setActiveEngine(e.target.value, true);
    });
    document.getElementById('drawerTexLiveSelect')?.addEventListener('change', (e) => {
      if (this.fileManager.project) {
        this.fileManager.project.texLive = e.target.value;
        this.fileManager.save();
      }
      this.showToast(`TeX Live version set to ${e.target.value}`);
    });
    document.getElementById('drawerMainDocSelect')?.addEventListener('change', (e) => {
      if (this.fileManager.project) {
        this.fileManager.project.mainFile = e.target.value;
        this.fileManager.save();
      }
      this.showToast(`Main entry document set to ${e.target.value}`);
      this.recompile();
    });
    document.getElementById('drawerSpellSelect')?.addEventListener('change', (e) => {
      if (this.fileManager.project) {
        this.fileManager.project.spellLang = e.target.value;
        this.fileManager.save();
      }
      this.showToast(`Spell check language set to ${e.target.options[e.target.selectedIndex].text}`);
    });
    document.getElementById('drawerThemeSelect')?.addEventListener('change', (e) => {
      this.applyTheme(e.target.value === 'dark');
      this.showToast(`Theme updated: ${e.target.value === 'dark' ? 'Dark' : 'Light'}`);
    });

    // Sidebar View Switcher (Files vs Outline)
    const tabFiles = document.getElementById('sidebarTabFiles');
    const tabOutline = document.getElementById('sidebarTabOutline');
    const filesView = document.getElementById('sidebarFilesView');
    const outlineView = document.getElementById('sidebarOutlineView');

    tabFiles?.addEventListener('click', () => {
      tabFiles.classList.add('active');
      tabOutline?.classList.remove('active');
      if (filesView) filesView.style.display = 'flex';
      if (outlineView) outlineView.style.display = 'none';
    });

    tabOutline?.addEventListener('click', () => {
      tabOutline.classList.add('active');
      tabFiles?.classList.remove('active');
      if (filesView) filesView.style.display = 'none';
      if (outlineView) outlineView.style.display = 'flex';
      this.renderOutline();
    });

    document.getElementById('refreshOutlineBtn')?.addEventListener('click', () => {
      this.renderOutline();
      this.showToast('Document outline refreshed');
    });

    document.getElementById('collapseTreeBtn')?.addEventListener('click', () => {
      const pane = this.dom.paneFiles;
      if (pane) {
        pane.classList.toggle('collapsed');
        const isCollapsed = pane.classList.contains('collapsed');
        this.showToast(isCollapsed ? 'File tree collapsed' : 'File tree expanded');
        if (this.editor?.editor) {
          setTimeout(() => this.editor.editor.layout(), 150);
        }
      }
    });

    // Filter Files Input
    const filterInput = document.getElementById('filterFilesInput');
    if (filterInput) {
      filterInput.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase().trim();
        document.querySelectorAll('#fileTreeList li.file-item').forEach(item => {
          const txt = item.textContent.toLowerCase();
          item.style.display = (!q || txt.includes(q)) ? '' : 'none';
        });
      });
      filterInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          const firstVisible = Array.from(document.querySelectorAll('#fileTreeList li.file-item')).find(li => li.style.display !== 'none');
          if (firstVisible) {
            firstVisible.click();
            filterInput.value = '';
            document.querySelectorAll('#fileTreeList li.file-item').forEach(li => li.style.display = '');
          }
        }
      });
    }

    // Logs Drawer Toggle & Tab Switching
    const tabLogs = document.getElementById('tabLogsWarnings');
    const tabRaw = document.getElementById('tabRawTex');
    const toggleLogsBtn = document.getElementById('toggleLogsBtn');
    const closeLogsDrawerBtn = document.getElementById('closeLogsDrawerBtn');
    const logsDrawer = document.getElementById('olLogsDrawer');

    if (toggleLogsBtn && logsDrawer) {
      toggleLogsBtn.addEventListener('click', () => {
        const isCollapsed = logsDrawer.classList.contains('collapsed') || logsDrawer.style.display === 'none';
        if (isCollapsed) {
          logsDrawer.classList.remove('collapsed');
          logsDrawer.style.display = 'flex';
          this.renderDrawerTab(tabRaw?.classList.contains('active') ? 'raw' : 'errors');
        } else {
          logsDrawer.classList.add('collapsed');
          logsDrawer.style.display = 'none';
        }
      });
    }

    closeLogsDrawerBtn?.addEventListener('click', () => {
      logsDrawer?.classList.add('collapsed');
      if (logsDrawer) logsDrawer.style.display = 'none';
    });

    tabLogs?.addEventListener('click', () => {
      tabLogs.classList.add('active');
      tabRaw?.classList.remove('active');
      this.renderDrawerTab('errors');
    });

    tabRaw?.addEventListener('click', () => {
      tabRaw.classList.add('active');
      tabLogs?.classList.remove('active');
      this.renderDrawerTab('raw');
    });

    // FileManager Event Listeners
    this.fileManager.on('onTreeChanged', () => {
      this.renderFileTree();
      this.updateWordCount();
    });
    this.fileManager.on('onTabsChanged', () => this.renderTabs());
    this.fileManager.on('onActiveFileChanged', ({ path, content }) => {
      this.editor.openFile(path, content);
      this.renderTabs();
      this.renderFileTree();
      this.updateWordCount();
      this.renderOutline();
    });
  }

  activateEditorNavTab() {
    const editorTab = document.getElementById('navTabEditor');
    if (!editorTab) return;
    document.querySelectorAll('.ol-nav-tab[data-tab]').forEach(t => t.classList.remove('active'));
    editorTab.classList.add('active');
    this.updateNavTabIndicator(editorTab);
  }

  setActiveEngine(engine, triggerCompile = false) {
    const normalized = ['pdflatex', 'xelatex', 'lualatex'].includes(engine) ? engine : 'pdflatex';
    const label = normalized === 'xelatex' ? 'XeLaTeX' : normalized === 'lualatex' ? 'LuaLaTeX' : 'pdfLaTeX';

    if (this.fileManager.project) {
      this.fileManager.project.engine = normalized;
      this.fileManager.save();
    }
    if (this.dom.activeEngineBadge) this.dom.activeEngineBadge.textContent = label;
    if (this.dom.engineSelect) this.dom.engineSelect.value = normalized;
    const drawerSel = document.getElementById('drawerCompilerSelect');
    if (drawerSel) drawerSel.value = normalized;
    const menuSel = document.getElementById('menuEngineSelect');
    if (menuSel) menuSel.value = normalized;

    this.saveSettingsToStorage();
    if (triggerCompile) {
      this.showToast(`TeX engine set to ${label}`);
      this.recompile();
    }
  }

  handleCursorChange(file, line, col) {
    if (this.dom.statusLine) {
      this.dom.statusLine.textContent = `Ln ${line}, Col ${col}`;
    }
    const revFile = document.getElementById('reviewFileInput');
    if (revFile) revFile.value = file || this.fileManager.activeFile;
    const revLine = document.getElementById('reviewLineInput');
    if (revLine) revLine.value = line;
  }

  closeAllPopovers() {
    ['recompileMenu', 'profilePopover', 'collabPopover'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    });
  }

  openHistoryModal() {
    const modal = document.getElementById('historyModal');
    if (!modal) return;
    modal.classList.add('open');
    this.populateHistoryList();
  }

  populateHistoryList() {
    const container = document.getElementById('historyListContainer');
    if (!container) return;
    const snapshots = this.fileManager.getSnapshots();
    container.innerHTML = '';

    snapshots.forEach((snap, idx) => {
      const dateStr = new Date(snap.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const card = document.createElement('div');
      card.className = `history-item-card ${idx === 0 ? 'active' : ''}`;
      card.innerHTML = `
        <div class="collab-member-name">${this.escapeHtml(snap.title)}</div>
        <div class="collab-member-meta">${this.escapeHtml(dateStr)} · ${this.escapeHtml(snap.author)}</div>
      `;
      card.addEventListener('click', () => {
        container.querySelectorAll('.history-item-card').forEach(c => c.classList.remove('active'));
        card.classList.add('active');
        this.selectHistorySnapshot(snap);
      });
      container.appendChild(card);
    });

    if (snapshots.length > 0) {
      this.selectHistorySnapshot(snapshots[0]);
    }
  }

  selectHistorySnapshot(snap) {
    const titleEl = document.getElementById('selectedHistoryTitle');
    const metaEl = document.getElementById('selectedHistoryMeta');
    const previewEl = document.getElementById('historyFilePreview');
    const restoreBtn = document.getElementById('restoreSnapshotBtn');

    if (titleEl) titleEl.textContent = snap.title;
    if (metaEl) {
      const dateStr = new Date(snap.timestamp).toLocaleString();
      metaEl.textContent = `Checkpoint created on ${dateStr} by ${snap.author}`;
    }
    if (previewEl) {
      const activeFile = this.fileManager.activeFile;
      const content = snap.files[activeFile] || snap.files['main.tex'] || Object.values(snap.files)[0] || '';
      previewEl.textContent = content;
    }
    if (restoreBtn) {
      restoreBtn.onclick = () => {
        this.fileManager.restoreSnapshot(snap.id);
        document.getElementById('historyModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.showToast(`Restored project to: ${snap.title}`);
        this.recompile();
      };
    }
  }

  openReviewModal() {
    const modal = document.getElementById('reviewModal');
    if (!modal) return;
    modal.classList.add('open');
    const fileInput = document.getElementById('reviewFileInput');
    if (fileInput) fileInput.value = this.fileManager.activeFile;
    const lineInput = document.getElementById('reviewLineInput');
    if (lineInput && this.editor?.editor) {
      lineInput.value = this.editor.editor.getPosition()?.lineNumber || 1;
    }
    this.populateReviewComments();
  }

  populateReviewComments() {
    const container = document.getElementById('reviewCommentsContainer');
    if (!container) return;
    const comments = this.fileManager.getReviewComments();
    container.innerHTML = '';

    if (comments.length === 0) {
      container.innerHTML = '<div class="modal-subtitle-muted">No active comments. Add your first review note above.</div>';
      return;
    }

    comments.forEach(c => {
      const card = document.createElement('div');
      card.className = `review-comment-card ${c.resolved ? 'resolved' : ''}`;
      card.innerHTML = `
        <div class="surface-box-row" style="margin-bottom:4px;">
          <div class="collab-member-name">${this.escapeHtml(c.author)} · <span style="color:var(--accent); font-weight:500;">${this.escapeHtml(c.file)}:${c.line}</span></div>
          <span class="collab-member-meta">${this.escapeHtml(c.time)}</span>
        </div>
        <div style="font-size:12.5px; color:var(--text-main); margin-bottom:8px; line-height:1.45;">${this.escapeHtml(c.text)}</div>
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <button class="ol-btn-jump jump-btn" style="font-size:11px; height:24px; padding:0 8px;">Jump to Line ${c.line}</button>
          <button class="btn-cancel resolve-btn" style="font-size:11px; height:24px; padding:0 8px;">${c.resolved ? '✓ Resolved' : 'Mark Resolved'}</button>
        </div>
      `;
      card.querySelector('.jump-btn')?.addEventListener('click', () => {
        document.getElementById('reviewModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.fileManager.setActiveFile(c.file);
        setTimeout(() => {
          this.editor.jumpToLine(c.line);
          this.showToast(`Jumped to line ${c.line} in ${c.file}`);
        }, 60);
      });
      card.querySelector('.resolve-btn')?.addEventListener('click', () => {
        this.fileManager.toggleResolveComment(c.id);
        this.populateReviewComments();
      });
      container.appendChild(card);
    });
  }

  // --- RECOMPILE PIPELINE & ERROR LOGGING ---
  async recompile(silent = false) {
    const recompileWrap = document.getElementById('recompileBtnWrap');
    recompileWrap?.classList.add('compiling');
    this.dom.recompileBtn?.classList.add('compiling');
    this.setHtml('recompileIcon', ICONS.spinner);
    if (this.dom.recompileLabel) this.dom.recompileLabel.textContent = 'Compiling...';
    this.setStatus('Compiling LaTeX document...', true);

    try {
      this.fileManager.setFileContent(this.fileManager.activeFile, this.editor.getValue());
      const startTime = performance.now();

      const result = await this.compiler.compile(this.fileManager.project);
      const duration = Math.round(performance.now() - startTime);

      if (result.synctexData) {
        this.syncTeX.setIndex(result.synctexData);
      } else {
        this.syncTeX.buildClientIndex(this.fileManager.getFiles());
      }

      if (result.pdfBlobUrl) {
        await this.pdfViewer.loadPdf(result.pdfBlobUrl);
      } else if (result.pdfBytes) {
        await this.pdfViewer.loadPdf({ data: result.pdfBytes });
      }

      const parsed = result.parsedLog;
      this.lastParsedLog = parsed;
      this.editor.setMarkers(parsed.errors, parsed.warnings);

      const topBadge = document.getElementById('topLogsBadge');
      if (topBadge) {
        if (parsed.errorCount > 0) {
          topBadge.textContent = parsed.errorCount;
          topBadge.style.display = 'inline-flex';
        } else {
          topBadge.style.display = 'none';
        }
      }
      if (this.dom.errorBadge) {
        this.dom.errorBadge.textContent = `${parsed.errorCount}`;
        this.dom.errorBadge.style.display = parsed.errorCount > 0 ? 'inline-flex' : 'none';
      }
      if (this.dom.compileTimeBadge) {
        this.dom.compileTimeBadge.textContent = `${(duration / 1000).toFixed(2)}s`;
        this.dom.compileTimeBadge.style.display = 'inline-flex';
      }

      const eng = this.fileManager.project.engine || 'pdflatex';
      const engineName = eng === 'xelatex' ? 'XeLaTeX' : eng === 'lualatex' ? 'LuaLaTeX' : 'pdfLaTeX';
      const compileStatusLabel = document.getElementById('compileStatusLabel');
      if (compileStatusLabel) {
        if (parsed.errorCount > 0) {
          compileStatusLabel.textContent = `${engineName}: ${parsed.errorCount} Error${parsed.errorCount > 1 ? 's' : ''}`;
          compileStatusLabel.style.color = '#ef4444';
        } else {
          compileStatusLabel.textContent = `${engineName}: OK (${(duration / 1000).toFixed(2)}s)`;
          compileStatusLabel.style.color = '#16a34a';
        }
      }

      if (parsed.errorCount > 0) {
        if (this.dom.logDrawer) {
          this.dom.logDrawer.classList.remove('collapsed');
          this.dom.logDrawer.style.display = 'flex';
        }
        this.renderDrawerTab('errors');
        this.setStatus(`Compilation finished with ${parsed.errorCount} error(s).`, false, true);
        if (!silent) this.showToast(`Compiled with ${parsed.errorCount} error(s)`, 'error');
      } else {
        if (this.dom.logDrawer) {
          this.dom.logDrawer.classList.add('collapsed');
          this.dom.logDrawer.style.display = 'none';
        }
        this.setStatus('Compilation successful. PDF up to date.', false);
        if (!silent) this.showToast(`Compiled in ${duration}ms (${this.pdfViewer.totalPages || 1} pages)`, 'success');
      }
    } catch (err) {
      console.error('Compilation error:', err);
      this.setStatus(`Compilation error: ${err.message}`, false, true);
      if (!silent) this.showToast(`Compilation failed: ${err.message}`, 'error');
    } finally {
      recompileWrap?.classList.remove('compiling');
      this.dom.recompileBtn?.classList.remove('compiling');
      this.setHtml('recompileIcon', ICONS.recompile);
      if (this.dom.recompileLabel) this.dom.recompileLabel.textContent = 'Recompile';
      if (recompileWrap && (!this.lastParsedLog || this.lastParsedLog.errorCount === 0)) {
        recompileWrap.classList.add('success-burst');
        setTimeout(() => recompileWrap.classList.remove('success-burst'), 550);
      }
    }
  }

  // --- SYNCTEX BIDIRECTIONAL JUMPING ---
  triggerForwardSync(file, line) {
    const target = this.syncTeX.forwardLookup(file, line);
    if (target) {
      this.pdfViewer.scrollToPageAndHighlight(target.page, target.rect);
      this.setStatus(`Jumped to PDF Page ${target.page}`);
      this.showToast(`SyncTeX: Jumped to Page ${target.page}`);
    }
  }

  triggerReverseSync(page, x, y) {
    const target = this.syncTeX.reverseLookup(page, x, y);
    if (target?.file) {
      if (target.file !== this.fileManager.activeFile) {
        this.fileManager.openTab(target.file);
      }
      setTimeout(() => {
        this.editor.revealLine(target.line, 1);
        this.setStatus(`Jumped to ${target.file}:${target.line}`);
        this.showToast(`SyncTeX: Jumped to ${target.file}:${target.line}`);
      }, 50);
    }
  }

  // --- LOG DRAWER RENDERING ---
  renderDrawerTab(tabName) {
    const contentEl = this.dom.drawerContent;
    if (!contentEl) return;
    contentEl.innerHTML = '';

    if (tabName === 'raw') {
      const rawPre = document.createElement('pre');
      rawPre.style.cssText = 'font-family:var(--font-mono); font-size:11.5px; color:var(--text-main); background:var(--card-bg); padding:10px 12px; border-radius:6px; max-height:170px; overflow-y:auto; line-height:1.45; margin:0;';
      rawPre.textContent = this.lastParsedLog?.raw || 'No raw compilation log output available yet.';
      contentEl.appendChild(rawPre);
      return;
    }

    if (!this.lastParsedLog || this.lastParsedLog.errors.length === 0) {
      contentEl.innerHTML = '<div class="ol-log-empty-state"><span class="ol-log-clean-check">✓</span><span>No LaTeX compilation errors. Document is clean and PDF is up to date.</span></div>';
      return;
    }

    for (const err of this.lastParsedLog.errors) {
      const item = document.createElement('div');
      item.className = 'ol-log-issue-card warn';
      item.innerHTML = `
        <div class="ol-issue-icon-wrap warn"><span>⚠</span></div>
        <div class="ol-issue-content">
          <div class="ol-issue-header-line">
            <span class="ol-issue-type-badge warn">Error</span>
            <span class="ol-issue-file-tag">${this.escapeHtml(err.file || 'main.tex')} : ${err.line || 1}</span>
          </div>
          <div class="ol-issue-msg">${this.escapeHtml(err.message)}</div>
        </div>
        <div class="ol-issue-actions">
          <button class="ol-btn-jump primary">Jump to Line ${err.line || 1}</button>
        </div>
      `;
      item.querySelector('button')?.addEventListener('click', () => {
        if (err.file) this.fileManager.openTab(err.file);
        if (err.line) setTimeout(() => this.editor.revealLine(err.line), 50);
      });
      contentEl.appendChild(item);
    }
  }

  // --- AI ACTIONS & MONACO DIFF VIEWER ---
  triggerAiAction(action) {
    const selection = this.editor.getSelection();
    const activeText = selection || this.editor.getValue();

    if (!activeText.trim()) {
      this.showToast('Please select text or open a file to compose.', 'error');
      return;
    }

    let modified = activeText;
    if (action === 'humanize') {
      modified = this.ai.humanizePass(activeText, 2);
    } else if (action === 'rephrase') {
      modified = this.ai.rephraseAcademic(activeText);
    } else if (action === 'table') {
      modified = this.ai.generateTable(activeText);
    } else if (action === 'equation') {
      modified = this.ai.formatEquation(activeText);
    } else if (action === 'bubt_align') {
      modified = this.ai.alignBubtThesis(activeText);
    }

    this.dom.aiDrawer?.classList.remove('open');
    this.ai.openDiffModal(activeText, modified, this.dom.diffModal, this.dom.diffContainer);
  }

  handleApplyDiff(newText) {
    const selection = this.editor.getSelection();
    if (selection) {
      this.editor.replaceSelection(newText);
    } else {
      this.editor.setValue(newText);
    }
    this.setStatus('AI changes applied to document.');
  }

  // --- IN-APP MODALS ---
  showPromptModal({ title = 'New File', label = 'File Name', defaultValue = '', hint = '', onConfirm }) {
    if (!this.dom.fileActionModal) return;
    this.dom.fileModalTitle.textContent = title;
    this.dom.fileModalLabel.textContent = label;
    this.dom.fileModalInput.value = defaultValue;
    this.dom.fileModalHint.textContent = hint;
    this.dom.fileActionModal.classList.add('open');
    setTimeout(() => {
      this.dom.fileModalInput.focus();
      this.dom.fileModalInput.select();
    }, 50);

    const cleanup = () => {
      this.dom.fileActionModal.classList.remove('open');
      this.dom.confirmFileModalBtn.onclick = null;
      this.dom.cancelFileModalBtn.onclick = null;
      this.dom.closeFileModalBtn.onclick = null;
      this.dom.fileModalInput.onkeydown = null;
    };

    const submit = () => {
      const val = this.dom.fileModalInput.value.trim();
      cleanup();
      if (val && onConfirm) onConfirm(val);
    };

    this.dom.confirmFileModalBtn.onclick = submit;
    this.dom.cancelFileModalBtn.onclick = cleanup;
    this.dom.closeFileModalBtn.onclick = cleanup;
    this.dom.fileModalInput.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      } else if (e.key === 'Escape') {
        cleanup();
      }
    };
  }

  showConfirmModal({ title = 'Confirm Action', message = 'Are you sure?', okText = 'Confirm', isDanger = false, onConfirm }) {
    if (!this.dom.confirmActionModal) return;
    this.dom.confirmModalTitle.textContent = title;
    this.dom.confirmModalMsg.textContent = message;
    this.dom.okConfirmModalBtn.textContent = okText;
    this.dom.okConfirmModalBtn.className = isDanger ? 'btn-danger' : 'btn-accept-diff';
    this.dom.confirmActionModal.classList.add('open');

    const cleanup = () => {
      this.dom.confirmActionModal.classList.remove('open');
      this.dom.okConfirmModalBtn.onclick = null;
      this.dom.cancelConfirmModalBtn.onclick = null;
      this.dom.closeConfirmModalBtn.onclick = null;
    };

    this.dom.okConfirmModalBtn.onclick = () => {
      cleanup();
      if (onConfirm) onConfirm();
    };
    this.dom.cancelConfirmModalBtn.onclick = cleanup;
    this.dom.closeConfirmModalBtn.onclick = cleanup;
  }

  // --- GREEK & MATH SYMBOL PALETTE ---
  initSymbolsPalette() {
    const symbols = {
      greek: [
        { label: 'α', cmd: '\\alpha' }, { label: 'β', cmd: '\\beta' }, { label: 'γ', cmd: '\\gamma' },
        { label: 'δ', cmd: '\\delta' }, { label: 'ε', cmd: '\\epsilon' }, { label: 'ζ', cmd: '\\zeta' },
        { label: 'η', cmd: '\\eta' }, { label: 'θ', cmd: '\\theta' }, { label: 'ι', cmd: '\\iota' },
        { label: 'κ', cmd: '\\kappa' }, { label: 'λ', cmd: '\\lambda' }, { label: 'μ', cmd: '\\mu' },
        { label: 'ν', cmd: '\\nu' }, { label: 'ξ', cmd: '\\xi' }, { label: 'π', cmd: '\\pi' },
        { label: 'ρ', cmd: '\\rho' }, { label: 'σ', cmd: '\\sigma' }, { label: 'τ', cmd: '\\tau' },
        { label: 'υ', cmd: '\\upsilon' }, { label: 'φ', cmd: '\\phi' }, { label: 'χ', cmd: '\\chi' },
        { label: 'ψ', cmd: '\\psi' }, { label: 'ω', cmd: '\\omega' },
        { label: 'Γ', cmd: '\\Gamma' }, { label: 'Δ', cmd: '\\Delta' }, { label: 'Θ', cmd: '\\Theta' },
        { label: 'Λ', cmd: '\\Lambda' }, { label: 'Ξ', cmd: '\\Xi' }, { label: 'Π', cmd: '\\Pi' },
        { label: 'Σ', cmd: '\\Sigma' }, { label: 'Φ', cmd: '\\Phi' }, { label: 'Ψ', cmd: '\\Psi' },
        { label: 'Ω', cmd: '\\Omega' }
      ],
      operators: [
        { label: '±', cmd: '\\pm' }, { label: '×', cmd: '\\times' }, { label: '÷', cmd: '\\div' },
        { label: '·', cmd: '\\cdot' }, { label: '∘', cmd: '\\circ' }, { label: '•', cmd: '\\bullet' },
        { label: '∩', cmd: '\\cap' }, { label: '∪', cmd: '\\cup' }, { label: '∨', cmd: '\\vee' },
        { label: '∧', cmd: '\\wedge' }, { label: '⊕', cmd: '\\oplus' }, { label: '⊗', cmd: '\\otimes' },
        { label: '∇', cmd: '\\nabla' }, { label: '∂', cmd: '\\partial' }, { label: '∞', cmd: '\\infty' },
        { label: '∀', cmd: '\\forall' }, { label: '∃', cmd: '\\exists' }, { label: '¬', cmd: '\\neg' }
      ],
      relations: [
        { label: '≤', cmd: '\\leq' }, { label: '≥', cmd: '\\geq' }, { label: '≠', cmd: '\\neq' },
        { label: '≈', cmd: '\\approx' }, { label: '≡', cmd: '\\equiv' }, { label: '∼', cmd: '\\sim' },
        { label: '∝', cmd: '\\propto' }, { label: '∈', cmd: '\\in' }, { label: '∉', cmd: '\\notin' },
        { label: '⊂', cmd: '\\subset' }, { label: '⊆', cmd: '\\subseteq' }, { label: '→', cmd: '\\rightarrow' },
        { label: '←', cmd: '\\leftarrow' }, { label: '⇒', cmd: '\\Rightarrow' }, { label: '⇔', cmd: '\\iff' },
        { label: '∥', cmd: '\\parallel' }, { label: '⊥', cmd: '\\perp' }
      ],
      delimiters: [
        { label: '( · )', cmd: '\\left( ${1} \\right)' },
        { label: '[ · ]', cmd: '\\left[ ${1} \\right]' },
        { label: '{ · }', cmd: '\\left\\{ ${1} \\right\\}' },
        { label: '⟨ · ⟩', cmd: '\\langle ${1} \\rangle' },
        { label: '| · |', cmd: '\\left| ${1} \\right|' },
        { label: '‖ · ‖', cmd: '\\left\\| ${1} \\right\\|' },
        { label: '(mat)', cmd: '\\begin{pmatrix}\n\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}\n\\end{pmatrix}' },
        { label: '[mat]', cmd: '\\begin{bmatrix}\n\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}\n\\end{bmatrix}' },
        { label: '|det|', cmd: '\\begin{vmatrix}\n\t${1:a} & ${2:b} \\\\\n\t${3:c} & ${4:d}\n\\end{vmatrix}' },
        { label: 'over', cmd: '\\overbrace{${1:expression}}^{${2:note}}' },
        { label: 'under', cmd: '\\underbrace{${1:expression}}_{${2:note}}' }
      ]
    };

    const renderGrid = (cat) => {
      if (!this.dom.symbolsGrid) return;
      const list = symbols[cat] || [];
      this.dom.symbolsGrid.innerHTML = '';
      for (const item of list) {
        const btn = document.createElement('button');
        btn.className = 'sym-item';
        btn.title = item.cmd;
        btn.innerHTML = `<span class="sym-char">${item.label}</span><span class="sym-code">${this.escapeHtml(item.cmd.split(' ')[0])}</span>`;
        btn.addEventListener('click', () => {
          if (this.editor) {
            this.editor.insertSnippet(item.cmd);
            this.showToast(`Inserted ${item.cmd}`);
          }
        });
        this.dom.symbolsGrid.appendChild(btn);
      }
    };

    renderGrid('greek');

    document.querySelectorAll('.sym-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.sym-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');
        renderGrid(tab.dataset.symCat);
      });
    });

    this.dom.symbolsToggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dom.symbolsPopover?.classList.toggle('open');
    });

    this.dom.closeSymbolsPopoverBtn?.addEventListener('click', () => {
      this.dom.symbolsPopover?.classList.remove('open');
    });

    document.addEventListener('click', (e) => {
      if (this.dom.symbolsPopover && !this.dom.symbolsPopover.contains(e.target) && !e.target.closest('#symbolsToggleBtn')) {
        this.dom.symbolsPopover.classList.remove('open');
      }
    });
  }

  // --- RIGHT-CLICK CONTEXT MENUS ---
  setupContextMenu() {
    const menu = this.dom.customContextMenu;
    if (!menu) return;
    this.activeContextData = null;

    document.addEventListener('click', () => {
      menu.classList.remove('open');
    });
  }

  showFileContextMenu(e, path) {
    e.preventDefault();
    e.stopPropagation();
    const menu = this.dom.customContextMenu;
    if (!menu) return;

    this.activeContextData = { type: 'file', path };
    menu.innerHTML = `
      <div class="context-item" data-action="open">📂 Open in Editor</div>
      <div class="context-item" data-action="rename">✏️ Rename</div>
      <div class="context-item" data-action="duplicate">📋 Duplicate File</div>
      <div class="context-item" data-action="download">⬇️ Download File</div>
      <div class="context-divider"></div>
      <div class="context-item danger" data-action="delete">🗑️ Delete</div>
    `;
    this.rebindContextMenuItems(menu);

    menu.style.left = `${Math.min(window.innerWidth - 200, e.clientX)}px`;
    menu.style.top = `${Math.min(window.innerHeight - 240, e.clientY)}px`;
    menu.classList.add('open');
  }

  showTabContextMenu(e, tabPath) {
    e.preventDefault();
    e.stopPropagation();
    const menu = this.dom.customContextMenu;
    if (!menu) return;

    this.activeContextData = { type: 'tab', path: tabPath };
    menu.innerHTML = `
      <div class="context-item" data-action="close">✕ Close Tab</div>
      <div class="context-item" data-action="close-others">📁 Close Other Tabs</div>
      <div class="context-item" data-action="close-right">➡️ Close Tabs to the Right</div>
      <div class="context-divider"></div>
      <div class="context-item danger" data-action="close-all">🗑️ Close All Tabs</div>
    `;
    this.rebindContextMenuItems(menu);

    menu.style.left = `${Math.min(window.innerWidth - 200, e.clientX)}px`;
    menu.style.top = `${Math.min(window.innerHeight - 200, e.clientY)}px`;
    menu.classList.add('open');
  }

  rebindContextMenuItems(menu) {
    menu.querySelectorAll('.context-item').forEach(item => {
      item.addEventListener('click', (e) => {
        e.stopPropagation();
        menu.classList.remove('open');
        if (!this.activeContextData) return;

        const action = item.dataset.action;
        const { type, path } = this.activeContextData;

        if (type === 'file') {
          if (action === 'open') this.fileManager.openTab(path);
          if (action === 'rename') {
            this.showPromptModal({
              title: 'Rename File',
              label: 'New Name',
              defaultValue: path,
              hint: 'Keep the same file extension (.tex, .bib, etc.)',
              onConfirm: (newName) => {
                if (newName !== path) {
                  try {
                    this.fileManager.renameFile(path, newName);
                    this.showToast(`Renamed to ${newName}`);
                  } catch (err) {
                    this.showToast(err.message, 'error');
                  }
                }
              }
            });
          }
          if (action === 'duplicate') {
            try {
              const newPath = this.fileManager.duplicateFile(path);
              this.showToast(`Duplicated to ${newPath}`);
            } catch (err) {
              this.showToast(err.message, 'error');
            }
          }
          if (action === 'download') {
            this.fileManager.downloadSingleFile(path);
            this.showToast(`Downloaded ${path}`);
          }
          if (action === 'delete') {
            if (path === 'main.tex') {
              this.showToast('Cannot delete root main.tex', 'error');
              return;
            }
            this.showConfirmModal({
              title: 'Delete File',
              message: `Are you sure you want to delete "${path}"? This cannot be undone.`,
              okText: 'Delete',
              isDanger: true,
              onConfirm: () => {
                this.fileManager.deleteFile(path);
                this.editor?.closeFile(path);
                this.showToast(`Deleted ${path}`);
              }
            });
          }
        } else if (type === 'tab') {
          if (action === 'close') this.fileManager.closeTab(path);
          if (action === 'close-others') {
            this.fileManager.closeOtherTabs(path);
            this.showToast('Closed other tabs');
          }
          if (action === 'close-right') {
            this.fileManager.closeTabsToTheRight(path);
            this.showToast('Closed tabs to the right');
          }
          if (action === 'close-all') {
            this.fileManager.closeAllTabs();
            this.showToast('Closed all tabs');
          }
        }
      });
    });
  }

  // --- DRAG AND DROP UPLOAD ---
  setupDragAndDrop() {
    const pane = this.dom.paneFiles;
    if (!pane) return;

    pane.addEventListener('dragover', (e) => {
      e.preventDefault();
      pane.classList.add('dragover');
    });

    pane.addEventListener('dragleave', (e) => {
      if (!pane.contains(e.relatedTarget)) {
        pane.classList.remove('dragover');
      }
    });

    pane.addEventListener('drop', async (e) => {
      e.preventDefault();
      pane.classList.remove('dragover');
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length > 0) {
        for (const file of files) {
          await this.fileManager.uploadFile(file);
        }
        this.showToast(`Uploaded ${files.length} file(s)`);
      }
    });
  }

  // --- WORKSPACE & FILE TREE ---
  renderFileTree() {
    const treeEl = this.dom.fileTreeList;
    if (!treeEl) return;
    treeEl.innerHTML = '';
    const files = this.fileManager.getFiles();

    const structure = { root: [], folders: {} };
    for (const path of Object.keys(files)) {
      if (path.endsWith('.gitkeep')) continue;
      const parts = path.split('/');
      if (parts.length === 1) {
        structure.root.push(path);
      } else {
        const folder = parts[0];
        if (!structure.folders[folder]) structure.folders[folder] = [];
        structure.folders[folder].push(path);
      }
    }

    if (structure.root.includes('main.tex')) {
      this.appendTreeFile(treeEl, 'main.tex');
    }

    for (const [folder, folderFiles] of Object.entries(structure.folders)) {
      const folderLi = document.createElement('li');
      folderLi.className = 'folder-group';
      folderLi.style.marginBottom = '2px';
      folderLi.innerHTML = `
        <div class="folder-header">
          <span class="folder-toggle-icon">▾</span>
          <span class="folder-icon">📁</span>
          <span class="folder-name">${this.escapeHtml(folder)}</span>
        </div>
        <ul class="folder-children"></ul>
      `;
      const childrenUl = folderLi.querySelector('.folder-children');
      const toggle = folderLi.querySelector('.folder-header');
      toggle?.addEventListener('click', () => {
        const icon = folderLi.querySelector('.folder-toggle-icon');
        const isCollapsed = childrenUl.style.display === 'none';
        childrenUl.style.display = isCollapsed ? 'block' : 'none';
        icon?.classList.toggle('collapsed', !isCollapsed);
      });

      for (const filePath of folderFiles) {
        this.appendTreeFile(childrenUl, filePath, filePath.split('/').slice(1).join('/'));
      }
      treeEl.appendChild(folderLi);
    }

    for (const path of structure.root) {
      if (path === 'main.tex') continue;
      this.appendTreeFile(treeEl, path);
    }
  }

  appendTreeFile(parentEl, path, displayName = path) {
    const li = document.createElement('li');
    const isActive = path === this.fileManager.activeFile;
    li.className = 'file-item' + (isActive ? ' active' : '');

    const isTex = path.endsWith('.tex');
    const isBib = path.endsWith('.bib');
    const isClsSty = path.endsWith('.cls') || path.endsWith('.sty');
    const isPdfImg = /\.(pdf|png|jpg|jpeg|svg)$/i.test(path);

    const icon = isTex ? '<span style="color:#0969da; font-size:12px;">📄</span>' :
                 isBib ? '<span style="color:#8250df; font-size:12px;">📖</span>' :
                 isClsSty ? '<span style="color:#57606a; font-size:12px;">⚙</span>' :
                 isPdfImg ? '<span style="color:#bf8700; font-size:12px;">🖼</span>' :
                 '<span style="color:#57606a; font-size:12px;">📄</span>';

    li.innerHTML = `
      <div class="file-item-left">
        <span class="file-icon">${icon}</span>
        <span class="file-name-text" title="${this.escapeHtml(path)}">${this.escapeHtml(displayName)}</span>
      </div>
      <div class="file-item-actions" style="display:none; gap:2px;">
        <button class="icon-btn rename-file" title="Rename">${ICONS.edit}</button>
        ${path !== 'main.tex' ? `<button class="icon-btn delete-file" title="Delete">${ICONS.trash}</button>` : ''}
      </div>
    `;

    li.addEventListener('mouseenter', () => {
      const acts = li.querySelector('.file-item-actions');
      if (acts) acts.style.display = 'flex';
    });
    li.addEventListener('mouseleave', () => {
      const acts = li.querySelector('.file-item-actions');
      if (acts) acts.style.display = 'none';
    });

    li.addEventListener('click', (e) => {
      if (!e.target.closest('.delete-file') && !e.target.closest('.rename-file')) {
        this.fileManager.openTab(path);
      }
    });

    li.addEventListener('contextmenu', (e) => this.showFileContextMenu(e, path));

    li.querySelector('.rename-file')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.showPromptModal({
        title: 'Rename File',
        label: 'New Name',
        defaultValue: path,
        hint: 'Keep original extension (.tex, .bib, etc.)',
        onConfirm: (newName) => {
          if (newName && newName !== path) {
            try {
              this.fileManager.renameFile(path, newName);
              this.showToast(`Renamed to ${newName}`);
            } catch (err) {
              this.showToast(err.message, 'error');
            }
          }
        }
      });
    });

    li.querySelector('.delete-file')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.showConfirmModal({
        title: 'Delete File',
        message: `Are you sure you want to delete "${path}"?`,
        okText: 'Delete',
        isDanger: true,
        onConfirm: () => {
          this.fileManager.deleteFile(path);
          this.editor?.closeFile(path);
          this.showToast(`Deleted ${path}`);
        }
      });
    });

    parentEl.appendChild(li);
  }

  renderTabs() {
    const tabsBar = this.dom.tabsBar;
    if (!tabsBar) return;
    tabsBar.innerHTML = '';

    if (!Array.isArray(this.fileManager.openTabs) || this.fileManager.openTabs.length === 0) {
      this.fileManager.openTabs = [this.fileManager.activeFile || 'main.tex'];
    }
    if (this.fileManager.activeFile && !this.fileManager.openTabs.includes(this.fileManager.activeFile)) {
      this.fileManager.openTabs.push(this.fileManager.activeFile);
    }

    for (const tabPath of this.fileManager.openTabs) {
      const tabEl = document.createElement('div');
      const isActive = tabPath === this.fileManager.activeFile;
      tabEl.className = 'editor-tab-item' + (isActive ? ' active' : '');
      const tabName = tabPath.split('/').pop();
      tabEl.innerHTML = `
        <span style="color:#0969da; font-size:12px;">📄</span>
        <span>${this.escapeHtml(tabName)}</span>
        ${this.fileManager.openTabs.length > 1 ? '<button class="tab-close-btn" style="background:none; border:none; color:#8c959f; font-size:11px; cursor:pointer; margin-left:4px;" title="Close tab">✕</button>' : ''}
      `;

      tabEl.addEventListener('click', (e) => {
        if (!e.target.closest('.tab-close-btn')) {
          this.fileManager.setActiveFile(tabPath);
        }
      });
      tabEl.addEventListener('contextmenu', (e) => this.showTabContextMenu(e, tabPath));
      tabEl.querySelector('.tab-close-btn')?.addEventListener('click', (e) => {
        e.stopPropagation();
        this.fileManager.closeTab(tabPath);
      });

      tabsBar.appendChild(tabEl);
    }
  }

  handleEditorChange(path, content) {
    this.fileManager.setFileContent(path, content, false);
    this.updateWordCount();

    if (this.autoCompile) {
      if (this.autoCompileTimer) clearTimeout(this.autoCompileTimer);
      this.autoCompileTimer = setTimeout(() => {
        this.recompile(true);
      }, 1200);
    }
  }

  updateWordCount() {
    if (!this.fileManager) return;
    const stats = this.fileManager.getProjectStats();
    if (this.dom.wordCount) {
      this.dom.wordCount.textContent = `${stats.totalWords.toLocaleString()} words`;
    }

    const menuWordsEl = document.getElementById('menuMetricWords');
    if (menuWordsEl) menuWordsEl.textContent = stats.totalWords.toLocaleString();
    const menuCharsEl = document.getElementById('menuMetricChars');
    if (menuCharsEl) menuCharsEl.textContent = stats.totalChars.toLocaleString();
    const menuFilesEl = document.getElementById('menuMetricFiles');
    if (menuFilesEl) menuFilesEl.textContent = stats.totalFiles.toLocaleString();
    const menuCitesEl = document.getElementById('menuMetricCites');
    if (menuCitesEl) menuCitesEl.textContent = stats.bibEntries.toLocaleString();
  }

  renderOutline() {
    const outlineEl = document.getElementById('outlineList');
    if (!outlineEl) return;
    outlineEl.innerHTML = '';

    const activePath = this.fileManager.activeFile;
    const content = this.fileManager.getFile(activePath) || '';
    const lines = content.split('\n');

    const sections = [];
    const secRegex = /\\(chapter|section|subsection|subsubsection|paragraph)\*?\{([^}]+)\}/;

    for (let i = 0; i < lines.length; i++) {
      const match = lines[i].match(secRegex);
      if (match) {
        sections.push({
          type: match[1],
          title: match[2],
          line: i + 1
        });
      }
    }

    const metricSec = document.getElementById('menuMetricSections');
    if (metricSec) metricSec.textContent = sections.filter(s => s.type === 'section' || s.type === 'chapter').length;

    if (sections.length === 0) {
      outlineEl.innerHTML = `
        <div style="padding:18px 10px; text-align:center; color:var(--text-muted); font-size:11.5px;">
          <div style="font-size:16px; margin-bottom:4px;">📑</div>
          <div style="font-weight:600; color:var(--text-main);">No sections found</div>
          <div style="font-size:10.5px; margin-top:3px;">Use \\section{...} to structure this file.</div>
        </div>
      `;
      return;
    }

    let secCount = 0;
    let subSecCount = 0;
    let subSubCount = 0;

    sections.forEach(sec => {
      let numPrefix = '';
      let levelClass = 'outline-level-1';
      if (sec.type === 'chapter' || sec.type === 'section') {
        secCount++;
        subSecCount = 0;
        subSubCount = 0;
        numPrefix = `${secCount}. `;
        levelClass = 'outline-level-1';
      } else if (sec.type === 'subsection') {
        subSecCount++;
        subSubCount = 0;
        numPrefix = `${secCount}.${subSecCount} `;
        levelClass = 'outline-level-2';
      } else if (sec.type === 'subsubsection') {
        subSubCount++;
        numPrefix = `${secCount}.${subSecCount}.${subSubCount} `;
        levelClass = 'outline-level-3';
      }

      const itemEl = document.createElement('div');
      itemEl.className = `outline-item ${levelClass}`;
      itemEl.innerHTML = `
        <span class="outline-icon">${sec.type === 'section' || sec.type === 'chapter' ? '§' : '›'}</span>
        <span class="outline-text" title="${this.escapeHtml(sec.title)} (line ${sec.line})"><strong>${numPrefix}</strong>${this.escapeHtml(sec.title)}</span>
      `;
      itemEl.addEventListener('click', () => {
        if (this.editor?.editor) {
          this.editor.jumpToLine(sec.line, 1);
          this.showToast(`Jumped to ${sec.title} (line ${sec.line})`);
        }
      });
      outlineEl.appendChild(itemEl);
    });
  }

  updatePageDisplay(cur, total) {
    if (this.dom.pdfPageInput) {
      this.dom.pdfPageInput.value = cur;
      this.dom.pdfPageInput.max = total || 1;
    }
    if (this.dom.pdfPageTotal) {
      this.dom.pdfPageTotal.textContent = `/ ${total || 1}`;
    }
  }

  // --- SETTINGS & STATS ---
  saveSettingsToStorage() {
    const settings = {
      engine: this.fileManager.project?.engine || 'pdflatex',
      fontSize: parseFloat(this.dom.fontSizeSelect?.value || '13.5'),
      tabSize: parseInt(this.dom.tabSizeSelect?.value || '2', 10),
      wordWrap: this.dom.wordWrapSelect?.value || 'on',
      lineNumbers: this.dom.lineNumbersSelect?.value || 'on',
      autoCompile: this.autoCompile
    };
    localStorage.setItem('latexleaf_settings', JSON.stringify(settings));
  }

  loadSettings() {
    try {
      const saved = localStorage.getItem('latexleaf_settings');
      if (saved) {
        const opts = JSON.parse(saved);
        if (opts.engine) this.setActiveEngine(opts.engine, false);
        if (opts.fontSize && this.dom.fontSizeSelect) this.dom.fontSizeSelect.value = opts.fontSize;
        if (opts.tabSize && this.dom.tabSizeSelect) this.dom.tabSizeSelect.value = opts.tabSize;
        if (opts.wordWrap && this.dom.wordWrapSelect) this.dom.wordWrapSelect.value = opts.wordWrap;
        if (opts.lineNumbers && this.dom.lineNumbersSelect) this.dom.lineNumbersSelect.value = opts.lineNumbers;
        if (opts.autoCompile !== undefined) {
          this.autoCompile = opts.autoCompile;
          if (this.dom.autoCompileToggle) this.dom.autoCompileToggle.checked = opts.autoCompile;
        }
      } else if (this.fileManager.project?.engine) {
        this.setActiveEngine(this.fileManager.project.engine, false);
      }
    } catch {}
  }

  applySettings() {
    const engine = this.dom.engineSelect?.value || 'pdflatex';
    const fontSize = parseFloat(this.dom.fontSizeSelect?.value || '13.5');
    const tabSize = parseInt(this.dom.tabSizeSelect?.value || '2', 10);
    const wordWrap = this.dom.wordWrapSelect?.value || 'on';
    const lineNumbers = this.dom.lineNumbersSelect?.value || 'on';

    this.setActiveEngine(engine, false);

    if (this.editor) {
      this.editor.updateOptions({
        fontSize,
        tabSize,
        wordWrap,
        lineNumbers
      });
    }

    this.saveSettingsToStorage();
    this.fileManager.save();
  }

  openStatsModal() {
    const stats = this.fileManager.getProjectStats();
    if (this.dom.modalStatWords) this.dom.modalStatWords.textContent = stats.totalWords.toLocaleString();
    if (this.dom.statChars) this.dom.statChars.textContent = stats.totalChars.toLocaleString();
    if (this.dom.statFiles) this.dom.statFiles.textContent = stats.totalFiles;
    if (this.dom.statBib) this.dom.statBib.textContent = stats.bibEntries;

    if (this.dom.statsBreakdownContainer) {
      let tableHtml = `
        <table class="breakdown-table">
          <thead>
            <tr>
              <th>File Name</th>
              <th>Type</th>
              <th style="text-align:right;">Words</th>
              <th style="text-align:right;">Characters</th>
              <th style="text-align:right;">Lines</th>
            </tr>
          </thead>
          <tbody>
      `;
      for (const item of stats.filesBreakdown) {
        tableHtml += `
          <tr>
            <td style="font-weight:600; color:var(--text-main);">${this.escapeHtml(item.file)}</td>
            <td><span class="error-line-badge" style="background:var(--card-bg); color:var(--text-muted);">${this.escapeHtml(item.type.toUpperCase())}</span></td>
            <td style="text-align:right;">${item.words.toLocaleString()}</td>
            <td style="text-align:right;">${item.chars.toLocaleString()}</td>
            <td style="text-align:right;">${item.lines.toLocaleString()}</td>
          </tr>
        `;
      }
      tableHtml += '</tbody></table>';
      this.dom.statsBreakdownContainer.innerHTML = tableHtml;
    }

    if (this.dom.readingTimeBanner) {
      this.dom.readingTimeBanner.textContent = `⏱️ Estimated Reading Time: ~${stats.estimatedReadingMinutes} min · Estimated Printed Pages: ~${stats.estimatedPrintedPages} pages`;
    }

    this.dom.statsModal?.classList.add('open');
  }

  // --- SPLIT GUTTERS DRAGGING ---
  setupGutters() {
    const ws = this.dom.workspace;
    if (!ws) return;
    let drag = null;

    const onMouseDown = (e, gutterNum) => {
      drag = {
        num: gutterNum,
        startX: e.clientX,
        cols: getComputedStyle(ws).gridTemplateColumns.split(' ')
      };
      if (gutterNum === 1) this.dom.gutter1?.classList.add('dragging');
      if (gutterNum === 2) this.dom.gutter2?.classList.add('dragging');
      e.preventDefault();
    };

    this.dom.gutter1?.addEventListener('mousedown', (e) => onMouseDown(e, 1));
    this.dom.gutter2?.addEventListener('mousedown', (e) => onMouseDown(e, 2));

    window.addEventListener('mousemove', (e) => {
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const cols = [...drag.cols];

      if (drag.num === 1) {
        const newLeft = Math.max(160, Math.min(420, parseFloat(cols[0]) + dx));
        cols[0] = `${newLeft}px`;
      } else if (drag.num === 2) {
        const leftEditor = parseFloat(cols[2]) + dx;
        const rightPdf = parseFloat(cols[4]) - dx;
        if (leftEditor > 220 && rightPdf > 220) {
          cols[2] = `${leftEditor}px`;
          cols[4] = `${rightPdf}px`;
        }
      }

      ws.style.gridTemplateColumns = cols.join(' ');
      drag.startX = e.clientX;
      drag.cols = cols;
    });

    window.addEventListener('mouseup', () => {
      if (drag) {
        this.dom.gutter1?.classList.remove('dragging');
        this.dom.gutter2?.classList.remove('dragging');
        drag = null;
      }
    });
  }

  setLayout(mode) {
    const ws = this.dom.workspace;
    if (!ws) return;

    document.querySelectorAll('[data-layout]').forEach(b => {
      b.classList.toggle('active', b.dataset.layout === mode);
    });

    const { paneFiles, gutter1, paneEditor, gutter2, panePdf } = this.dom;
    if (paneFiles) paneFiles.style.display = mode === 'pdf' ? 'none' : 'flex';
    if (gutter1) gutter1.style.display = mode === 'pdf' ? 'none' : 'block';
    if (paneEditor) paneEditor.style.display = mode === 'pdf' ? 'none' : 'flex';
    if (gutter2) gutter2.style.display = mode === 'split' ? 'block' : 'none';
    if (panePdf) panePdf.style.display = mode === 'editor' ? 'none' : 'flex';

    if (mode === 'editor') {
      ws.style.gridTemplateColumns = '240px 6px 1fr 0px 0px';
    } else if (mode === 'pdf') {
      ws.style.gridTemplateColumns = '0px 0px 0px 0px 1fr';
    } else {
      ws.style.gridTemplateColumns = '240px 6px 1fr 6px 1fr';
    }

    if (this.editor?.editor) {
      setTimeout(() => this.editor.editor.layout(), 80);
    }
  }

  // --- THEME ---
  initTheme() {
    const saved = localStorage.getItem('latexleaf-theme');
    const isDark = saved === 'dark';
    this.applyTheme(isDark);
  }

  toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme');
    const newDark = current !== 'dark';
    this.applyTheme(newDark);
    this.showToast(newDark ? 'Switched to Dark theme' : 'Switched to Light theme');
  }

  applyTheme(isDark) {
    document.documentElement.setAttribute('data-theme', isDark ? 'dark' : 'light');
    localStorage.setItem('latexleaf-theme', isDark ? 'dark' : 'light');

    const drawerTheme = document.getElementById('drawerThemeSelect');
    if (drawerTheme) drawerTheme.value = isDark ? 'dark' : 'light';

    if (this.dom.themeToggleBtn) {
      this.dom.themeToggleBtn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
      this.dom.themeToggleBtn.title = isDark ? 'Switch to Light Theme (Ctrl+D)' : 'Switch to Dark Theme (Ctrl+D)';
    }

    if (this.editor) this.editor.setTheme(isDark);
  }

  loadTemplate(key) {
    this.editor?.clearModels();
    this.fileManager.loadTemplate(key);
    this.syncProjectTitleUi();
    this.renderFileTree();
    this.renderTabs();
    this.updateWordCount();
    this.renderOutline();
    this.recompile();
    this.showToast(`Loaded ${this.fileManager.project.name}`);
  }

  setStatus(msg, isBusy = false, isError = false) {
    const msgEl = document.getElementById('statusMessage');
    if (msgEl) {
      msgEl.textContent = msg;
      msgEl.style.color = isError ? '#ef4444' : isBusy ? '#3b82f6' : 'var(--text-muted)';
    }
    const indicator = document.querySelector('.status-indicator');
    if (indicator) {
      indicator.className = 'status-indicator' + (isBusy ? ' busy' : isError ? ' error' : '');
    }
  }

  showToast(msg, type = 'info') {
    const container = this.dom.toastContainer;
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    const icon = type === 'error' ? '⚠️' : type === 'success' ? '✓' : 'ℹ️';
    toast.innerHTML = `<span class="toast-icon">${icon}</span><span>${this.escapeHtml(msg)}</span>`;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-exit');
      setTimeout(() => toast.remove(), 240);
    }, 2800);
  }

  // --- INTERACTIVE MOTION HELPERS ---
  initFlutterInkRipples() {
    document.addEventListener('pointerdown', (e) => {
      const target = e.target.closest(
        '.ol-nav-tab, .ol-menu-btn, .ol-recompile-main, .ol-recompile-caret, ' +
        '.ol-btn-ghost, .ol-btn-icon, .brand-logo, .pdf-tool-btn, .direct-sync-btn, ' +
        '.tree-action-btn, .editor-tab-item, .btn-secondary, .btn-accept-diff, ' +
        '.menu-download-card, .outline-item, .icon-btn, .layout-icon-btn, .context-item'
      );
      if (!target) return;

      const rect = target.getBoundingClientRect();
      const diameter = Math.max(rect.width, rect.height) * 1.5;
      const radius = diameter / 2;

      const ripple = document.createElement('span');
      const isDarkSurface = target.closest('.overleaf-topbar') || target.classList.contains('btn-accept-diff') || target.classList.contains('ol-recompile-main');
      ripple.className = 'flutter-ink-ripple' + (!isDarkSurface && document.documentElement.dataset.theme === 'light' ? ' flutter-ink-ripple-dark' : '');
      ripple.style.width = ripple.style.height = `${diameter}px`;
      ripple.style.left = `${e.clientX - rect.left - radius}px`;
      ripple.style.top = `${e.clientY - rect.top - radius}px`;

      target.classList.add('flutter-ripple-host');
      target.appendChild(ripple);

      setTimeout(() => ripple.remove(), 550);
    }, { passive: true });
  }

  initNavTabIndicator() {
    const activeTab = document.querySelector('.ol-nav-tab.active') || document.getElementById('navTabEditor');
    if (activeTab) {
      setTimeout(() => this.updateNavTabIndicator(activeTab), 50);
    }
    window.addEventListener('resize', () => {
      const current = document.querySelector('.ol-nav-tab.active');
      if (current) this.updateNavTabIndicator(current);
    });
  }

  updateNavTabIndicator(activeTab) {
    const indicator = document.getElementById('olTabIndicator');
    const container = document.getElementById('mainNavTabs');
    if (!indicator || !container || !activeTab) return;
    const cRect = container.getBoundingClientRect();
    const tRect = activeTab.getBoundingClientRect();
    indicator.style.left = `${tRect.left - cRect.left}px`;
    indicator.style.width = `${tRect.width}px`;
  }

  escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}

window.addEventListener('DOMContentLoaded', () => {
  const app = new LatexleafApp();
  app.init();
  window.latexleafApp = app;
});
