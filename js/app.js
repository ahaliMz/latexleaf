// Latexleaf Studio - Full-Stack Application Coordinator

import { FileManager } from './file_manager.js';
import { MonacoEditorManager } from './editor_monaco.js';
import { PDFViewer } from './pdf_viewer.js';
import { SyncTeXEngine } from './synctex_engine.js';
import { CompilerClient } from './compiler_client.js';
import { AICompositor } from './ai_compositor.js';
import { AuthService } from './auth_service.js';
import { ICONS } from './icons.js';
import {
  ACADEMIC_SNIPPETS,
  buildManualBibtex,
  removeBibEntryByKey,
  searchAcademicLiterature
} from './academic_hub.js';

class LatexleafApp {
  constructor() {
    this.fileManager = new FileManager();
    this.syncTeX = new SyncTeXEngine();
    this.compiler = new CompilerClient('');
    this.auth = new AuthService();
    this.ai = new AICompositor({
      onApplyDiff: (newText) => this.handleApplyDiff(newText)
    });

    this.editor = null;
    this.pdfViewer = null;
    this.autoCompile = false;
    this.autoCompileTimer = null;
    this.lastParsedLog = null;
    this.lastPdfBytes = null;
    this.presenceTimer = null;
    this.onlineMembers = [];
    this.compileSeq = 0;
    this.dom = {};
  }

  async init() {
    this.cacheDom();
    this.injectIcons();
    this.bindEvents();
    this.initTheme();
    this.loadSettings();
    this.syncAiSettingsUi();

    // Wait for auth check, then load workspace (respecting ?project=<id>&token=<shareToken> in URL)
    await this.auth.readyPromise;
    const urlParams = new URLSearchParams(window.location.search);
    const requestedProject = urlParams.get('project');
    const shareToken = urlParams.get('token') || '';
    const startFresh = urlParams.get('fresh') === '1';
    if (startFresh) {
      urlParams.delete('fresh');
      const nextQs = urlParams.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${nextQs ? '?' + nextQs : ''}`);
    }
    await this.fileManager.initServerWorkspace(requestedProject, this.auth.token, shareToken, this.auth.currentUser, startFresh);
    if (this.fileManager.lastWorkspaceError) {
      setTimeout(() => this.showToast(this.fileManager.lastWorkspaceError, 'error'), 300);
    }

    let initializedAuthUser = this.auth.currentUser?.id || null;
    this.syncProjectTitleUi();
    this.renderAuthUi(this.auth.currentUser);
    this.auth.onAuthStateChanged(async (user) => {
      this.fileManager.setCredentials(this.auth.token);
      this.renderAuthUi(user);
      const nextId = user?.id || null;
      if (nextId !== initializedAuthUser) {
        const wasSignedIn = Boolean(initializedAuthUser);
        initializedAuthUser = nextId;
        if (!user && wasSignedIn) {
          this.editor?.clearModels();
          await this.fileManager.initServerWorkspace(null, null, '', null);
          this.syncProjectTitleUi();
          this.renderFileTree();
          this.renderTabs();
          this.renderEditorOrAsset(this.fileManager.activeFile, this.fileManager.getFile(this.fileManager.activeFile));
          this.recompile(true);
        } else if (user) {
          this.editor?.clearModels();
          await this.fileManager.initServerWorkspace(requestedProject, this.auth.token, shareToken, user);
          this.syncProjectTitleUi();
          this.renderFileTree();
          this.renderTabs();
          this.renderEditorOrAsset(this.fileManager.activeFile, this.fileManager.getFile(this.fileManager.activeFile));
          this.recompile(true);
        }
      }
      this.connectProjectLiveSync();
      this.syncAccessUi();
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
      },
      onError: (msg) => this.showToast(msg, 'error')
    });

    // Render initial workspace state
    this.renderFileTree();
    this.renderTabs();
    this.renderEditorOrAsset(this.fileManager.activeFile, this.fileManager.getFile(this.fileManager.activeFile));
    this.editor.renderReviewMarkers(this.fileManager.getReviewComments());
    this.syncAccessUi();
    this.updateWordCount();
    this.renderOutline();
    this.connectProjectLiveSync();

    // Run initial compilation
    this.recompile(true);

    // Initialize interactive animations
    this.initFlutterInkRipples();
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
      saveStatusText: document.getElementById('saveStatusText'),
      recompileBtn: document.getElementById('recompileBtn'),
      recompileLabel: document.getElementById('recompileLabel'),
      compileTimeBadge: document.getElementById('compileTimeBadge'),
      autoCompileToggle: document.getElementById('menuAutoCompileCheck'),
      downloadPdfBtn: document.getElementById('downloadPdfBtn'),
      downloadSourceBtn: document.getElementById('menuDownloadZipBtn'),
      themeToggleBtn: document.getElementById('themeToggleBtn'),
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
      projectsBtn: document.getElementById('projectsBtn'),
      projectsModal: document.getElementById('projectsModal'),
      closeProjectsModalBtn: document.getElementById('closeProjectsModalBtn'),
      newFileBtn: document.getElementById('newFileBtn'),
      newFolderBtn: document.getElementById('newFolderBtn'),
      uploadBtn: document.getElementById('uploadBtn'),
      fileUploadInput: document.getElementById('fileUploadInput'),
      settingsBtn: document.getElementById('railSettingsBtn'),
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
      shortcutsBtn: document.getElementById('drawerShortcutsBtn'),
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

  renderAuthUi(user) {
    const nameEl = document.getElementById('popoverUserName');
    const emailEl = document.getElementById('popoverUserEmail');
    const instEl = document.getElementById('popoverUserInstitution');
    const tierEl = document.getElementById('popoverUserTier');
    const authBtn = document.getElementById('popoverAuthBtn');
    const accountBtn = document.getElementById('popoverAccountBtn');
    const revAuthor = document.getElementById('reviewAuthorInput');
    const topImg = document.getElementById('topbarAvatarImg');
    const topInit = document.getElementById('topbarAvatarInitials');
    const topSignInBtn = document.getElementById('topbarSignInBtn');
    const topUserLabel = document.getElementById('topbarUserLabel');

    if (user) {
      if (nameEl) nameEl.textContent = user.name;
      if (emailEl) emailEl.textContent = user.email;
      if (instEl) instEl.textContent = [user.roleTitle, user.institution, user.department].filter(Boolean).join(' · ');
      if (tierEl) tierEl.innerHTML = user.isStudent ? `${ICONS.academic} Student Pro` : 'Standard';
      if (authBtn) authBtn.innerHTML = `${ICONS.logout}<span>Sign Out</span>`;
      if (accountBtn) accountBtn.innerHTML = `${ICONS.user}<span>My Account &amp; Security</span>`;
      if (revAuthor && !revAuthor.value) revAuthor.value = user.name;
      if (topSignInBtn) topSignInBtn.style.display = 'none';
      if (topUserLabel) {
        topUserLabel.textContent = (user.name || 'Account').split(/\s+/)[0];
        topUserLabel.style.display = 'inline';
      }

      const hasCustomImg = Boolean(user.avatar);
      if (topImg && topInit) {
        if (hasCustomImg) {
          topImg.src = user.avatar;
          topImg.style.display = 'block';
          topInit.style.display = 'none';
        } else {
          topImg.style.display = 'none';
          topInit.style.display = 'flex';
          const initials = (user.name || 'U').split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();
          topInit.textContent = initials || 'U';
        }
      }
    } else {
      if (nameEl) nameEl.textContent = 'Guest Session';
      if (emailEl) emailEl.textContent = 'Sign in to sync private projects';
      if (instEl) instEl.textContent = '';
      if (tierEl) tierEl.textContent = 'Guest';
      if (authBtn) authBtn.innerHTML = `${ICONS.login}<span>Sign In / Create Account</span>`;
      if (accountBtn) accountBtn.innerHTML = `${ICONS.user}<span>Account (Sign In)</span>`;
      if (topSignInBtn) topSignInBtn.style.display = 'inline-flex';
      if (topUserLabel) topUserLabel.style.display = 'none';
      if (topImg && topInit) {
        topImg.style.display = 'none';
        topInit.style.display = 'flex';
        topInit.textContent = 'G';
      }
    }
  }

  syncProjectTitleUi() {
    const proj = this.fileManager.project;
    if (!proj) return;
    const name = proj.name || 'Untitled.tex';
    if (this.dom.projectTitle) this.dom.projectTitle.value = name;
    if (this.dom.sidebarProjectName) this.dom.sidebarProjectName.textContent = name.replace(/\.tex$/i, '');
    const shareTitle = document.getElementById('shareModalTitle');
    if (shareTitle) shareTitle.textContent = `Share — ${name}`;
    this.setActiveEngine(proj.engine || 'pdflatex', false);
    this.syncAccessUi();
    this.updateShareModalUi();
  }

  syncAccessUi() {
    const readOnly = this.fileManager.isReadOnly();
    this.editor?.setReadOnly(readOnly);
    const badge = document.getElementById('readOnlyBadge');
    if (badge) badge.style.display = readOnly ? 'inline-flex' : 'none';
    if (this.dom.projectTitle) this.dom.projectTitle.disabled = readOnly;
    if (this.dom.saveStatusText) {
      this.dom.saveStatusText.textContent = readOnly
        ? 'Read-Only'
        : (this.fileManager.project?.isLocalDraft ? 'Local Draft' : 'Saved');
    }
    ['newFileBtn', 'newFolderBtn', 'uploadBtn', 'createCheckpointBtn', 'postReviewCommentBtn',
      'drawerMainDocSelect', 'resetProjectBtn', 'formatCodeBtn'].forEach(id => {
      const el = document.getElementById(id);
      if (el) {
        el.disabled = readOnly;
        el.style.opacity = readOnly ? '0.45' : '';
        el.style.pointerEvents = readOnly ? 'none' : '';
      }
    });
  }

  anchorPopover(popoverEl, triggerEl, alignRight = true) {
    if (!popoverEl || !triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    popoverEl.style.top = `${Math.min(window.innerHeight - 160, Math.round(rect.bottom + 6))}px`;
    if (alignRight) {
      const rightOffset = Math.max(8, Math.round(window.innerWidth - rect.right));
      popoverEl.style.left = 'auto';
      popoverEl.style.right = `${rightOffset}px`;
    } else {
      const leftOffset = Math.min(window.innerWidth - (popoverEl.offsetWidth || 250) - 8, Math.max(8, Math.round(rect.left)));
      popoverEl.style.right = 'auto';
      popoverEl.style.left = `${leftOffset}px`;
    }
  }

  connectProjectLiveSync() {
    this.fileManager.connectLiveSync(this.auth.currentUser, {
      onPresence: (members) => {
        this.onlineMembers = members || [];
        this.renderPresenceUi();
        this.editor?.renderRemoteCursors(this.onlineMembers, this.fileManager.clientId);
      },
      onRemoteUpdate: (data) => {
        this.renderFileTree();
        this.renderTabs();
        const changed = Array.isArray(data.changedPaths) ? data.changedPaths : [this.fileManager.activeFile];
        for (const p of changed) {
          const updated = this.fileManager.getFile(p);
          if (typeof updated === 'string') {
            this.editor?.applyRemoteContent(p, updated);
          }
        }
        this.editor?.renderReviewMarkers(this.fileManager.getReviewComments());
        this.updateWordCount();
        this.renderOutline();
        if (document.getElementById('reviewModal')?.classList.contains('open')) {
          this.populateReviewComments();
        }
        if (document.getElementById('historyModal')?.classList.contains('open')) {
          this.populateHistoryList();
        }
        this.showToast('Workspace updated by collaborator');
      },
      onCollaboratorsUpdate: () => {
        this.updateShareModalUi();
      }
    });
  }

  renderPresenceUi() {
    const avatarsEl = document.getElementById('collabAvatarsBtn');
    const headerEl = document.getElementById('collabPopoverHeader');
    const listEl = document.getElementById('collabPopoverList');

    const members = this.onlineMembers;
    if (avatarsEl) {
      avatarsEl.innerHTML = '';
      members.slice(0, 4).forEach((m, idx) => {
        const badge = document.createElement('div');
        badge.className = `ol-avatar-circle ${idx === 0 ? 'av' : 'er'}`;
        const initials = (m.name || 'U').split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();
        badge.textContent = initials || 'U';
        badge.title = `${m.name} (${m.file}:${m.line})`;
        avatarsEl.appendChild(badge);
      });
    }

    if (headerEl) headerEl.textContent = `ONLINE SESSIONS (${members.length})`;
    if (listEl) {
      listEl.innerHTML = '';
      if (members.length === 0) {
        listEl.innerHTML = '<div class="modal-subtitle-muted" style="padding:6px;">No active sessions</div>';
        return;
      }
      members.forEach(m => {
        const isSelf = m.clientId === this.fileManager.clientId;
        const row = document.createElement('div');
        row.className = 'context-item collab-jump-item';
        row.innerHTML = `
          <span class="green-status-dot"></span>
          <div>
            <div class="collab-member-name">${this.escapeHtml(m.name)}${isSelf ? ' (You)' : ''}</div>
            <div class="collab-member-meta">${this.escapeHtml(m.file)}:${m.line}</div>
          </div>
        `;
        row.addEventListener('click', () => {
          this.closeAllPopovers();
          this.fileManager.setActiveFile(m.file);
          setTimeout(() => this.editor?.jumpToLine(m.line), 60);
        });
        listEl.appendChild(row);
      });
    }
  }

  bindEvents() {
    // Project title rename
    this.dom.projectTitle?.addEventListener('change', () => {
      const nextName = this.dom.projectTitle.value.trim() || 'Untitled.tex';
      this.fileManager.project.name = nextName;
      this.fileManager.save(true);
      this.syncProjectTitleUi();
      this.showToast('Project title updated');
    });

    // Projects Modal
    const openProjects = () => this.openProjectsModal();
    this.dom.projectsBtn?.addEventListener('click', openProjects);
    document.getElementById('menuProjectsBtn')?.addEventListener('click', () => {
      this.closeProjectMenu();
      openProjects();
    });
    this.dom.closeProjectsModalBtn?.addEventListener('click', () => {
      this.dom.projectsModal?.classList.remove('open');
    });
    document.getElementById('createProjectConfirmBtn')?.addEventListener('click', async () => {
      const nameInput = document.getElementById('newProjectNameInput');
      const tmplSelect = document.getElementById('newProjectTemplateSelect');
      const customName = nameInput?.value.trim() || '';
      const tmplKey = tmplSelect?.value || 'blank';
      try {
        this.editor?.clearModels();
        await this.fileManager.createFromTemplate(tmplKey, customName, this.auth.token, this.auth.currentUser);
        if (nameInput) nameInput.value = '';
        this.dom.projectsModal?.classList.remove('open');
        this.syncProjectTitleUi();
        this.connectProjectLiveSync();
        this.recompile();
        this.showToast(`Created project "${this.fileManager.project.name}"`, 'success');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // Auth Modal & Profile
    const authModal = document.getElementById('authModal');
    const studioTabLogin = document.getElementById('studioTabLoginBtn');
    const studioTabSignup = document.getElementById('studioTabSignupBtn');
    const studioTabRecover = document.getElementById('studioTabRecoverBtn');
    const studioLoginForm = document.getElementById('studioLoginForm');
    const studioSignupForm = document.getElementById('studioSignupForm');
    const studioRecoverForm = document.getElementById('studioRecoverForm');
    const studioAuthErr = document.getElementById('studioAuthError');
    const studioSignupEmail = document.getElementById('studioSignupEmail');
    const studioStudentBadge = document.getElementById('studioStudentBadge');

    const setAuthError = (msg = '') => {
      if (!studioAuthErr) return;
      studioAuthErr.textContent = msg;
      studioAuthErr.style.display = msg ? 'block' : 'none';
    };

    const refreshGuestClaimUi = () => {
      const proj = this.fileManager.project;
      const canClaim = Boolean(proj && (proj.isLocalDraft || !proj.ownerId));
      const wrapL = document.getElementById('studioClaimLoginWrap');
      const wrapS = document.getElementById('studioClaimSignupWrap');
      if (wrapL) wrapL.style.display = canClaim ? 'flex' : 'none';
      if (wrapS) wrapS.style.display = canClaim ? 'flex' : 'none';
    };

    const switchStudioAuthTab = (which) => {
      setAuthError('');
      refreshGuestClaimUi();
      [studioTabLogin, studioTabSignup, studioTabRecover].forEach(b => b?.classList.remove('active'));
      if (studioLoginForm) studioLoginForm.style.display = which === 'login' ? 'block' : 'none';
      if (studioSignupForm) studioSignupForm.style.display = which === 'signup' ? 'block' : 'none';
      if (studioRecoverForm) studioRecoverForm.style.display = which === 'recover' ? 'block' : 'none';
      if (which === 'login') studioTabLogin?.classList.add('active');
      else if (which === 'signup') studioTabSignup?.classList.add('active');
      else studioTabRecover?.classList.add('active');
    };

    this.openAuthModal = (tab = 'login') => {
      this.closeAllPopovers();
      switchStudioAuthTab(tab);
      authModal?.classList.add('open');
    };
    const openAuthModal = this.openAuthModal;

    document.getElementById('topbarSignInBtn')?.addEventListener('click', () => openAuthModal('login'));
    document.getElementById('projectsSignInBtn')?.addEventListener('click', () => {
      this.dom.projectsModal?.classList.remove('open');
      openAuthModal('login');
    });
    document.getElementById('shareSignInBtn')?.addEventListener('click', () => {
      document.getElementById('shareModal')?.classList.remove('open');
      openAuthModal('login');
    });
    document.getElementById('popoverAuthBtn')?.addEventListener('click', async () => {
      this.closeAllPopovers();
      if (this.auth.currentUser) {
        await this.auth.logout();
        this.showToast('Signed out');
      } else {
        openAuthModal('login');
      }
    });
    document.getElementById('closeAuthModalBtn')?.addEventListener('click', () => {
      authModal?.classList.remove('open');
    });
    studioTabLogin?.addEventListener('click', () => switchStudioAuthTab('login'));
    studioTabSignup?.addEventListener('click', () => switchStudioAuthTab('signup'));
    studioTabRecover?.addEventListener('click', () => switchStudioAuthTab('recover'));

    studioSignupEmail?.addEventListener('input', () => {
      studioStudentBadge?.classList.toggle('active', this.auth.isStudentEmail(studioSignupEmail.value));
    });

    const maybeClaimGuestProject = async (checkboxId) => {
      const cb = document.getElementById(checkboxId);
      const proj = this.fileManager.project;
      if (!cb?.checked || !proj) return;
      if (proj.isLocalDraft) {
        const created = await this.fileManager.createProjectOnServer({
          name: proj.name || 'Untitled Document',
          templateId: proj.templateId || 'blank',
          engine: proj.engine || 'pdflatex',
          mainFile: proj.mainFile || 'main.tex',
          activeFile: proj.activeFile || 'main.tex',
          files: proj.files
        }, this.auth.token);
        if (created) created.isLocalDraft = false;
      } else if (proj.id && !proj.ownerId) {
        const claimed = await this.auth.claimGuestProject(proj.id);
        if (claimed?.success && claimed.project) {
          claimed.project.isLocalDraft = false;
          this.fileManager.applyLoadedProject(claimed.project, false);
        }
      }
    };

    studioLoginForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAuthError('');
      const email = document.getElementById('studioLoginEmail')?.value || '';
      const pass = document.getElementById('studioLoginPassword')?.value || '';
      const res = await this.auth.login(email, pass);
      if (res.success) {
        await maybeClaimGuestProject('claimGuestLoginCheck');
        studioLoginForm.reset();
        authModal?.classList.remove('open');
        this.showToast(`Signed in as ${res.user.name}`, 'success');
      } else {
        setAuthError(res.message);
      }
    });
    studioSignupForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAuthError('');
      const name = document.getElementById('studioSignupName')?.value || '';
      const email = document.getElementById('studioSignupEmail')?.value || '';
      const pass = document.getElementById('studioSignupPassword')?.value || '';
      const res = await this.auth.signup(name, email, pass);
      if (res.success) {
        await maybeClaimGuestProject('claimGuestSignupCheck');
        studioSignupForm.reset();
        studioStudentBadge?.classList.remove('active');
        authModal?.classList.remove('open');
        this.showToast(`Account created (${res.user.tier})`, 'success');
      } else {
        setAuthError(res.message);
      }
    });
    studioRecoverForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      setAuthError('');
      const email = document.getElementById('studioRecoverEmail')?.value || '';
      const recoveryKey = document.getElementById('studioRecoverKey')?.value || '';
      const newPassword = document.getElementById('studioRecoverNewPass')?.value || '';
      const res = await this.auth.recoverPassword({ email, recoveryKey, newPassword });
      if (res.success) {
        studioRecoverForm.reset();
        authModal?.classList.remove('open');
        this.showToast(res.message || 'Password reset & signed in', 'success');
      } else {
        setAuthError(res.message);
      }
    });

    // Recompile & Downloads
    this.dom.recompileBtn?.addEventListener('click', () => this.recompile());

    this.dom.downloadPdfBtn?.addEventListener('click', () => {
      const name = (this.fileManager.project.name || 'document').replace(/\s+/g, '_') + '.pdf';
      this.pdfViewer.download(name);
    });

    this.dom.downloadSourceBtn?.addEventListener('click', () => {
      this.fileManager.exportZip({ suffix: 'source' });
      this.showToast('Project source exported (.zip)');
    });

    this.dom.jumpToPdfBtn?.addEventListener('click', () => {
      if (this.editor?.editor) {
        const pos = this.editor.editor.getPosition();
        this.triggerForwardSync(this.fileManager.activeFile, pos.lineNumber, pos.column);
      }
    });

    // Theme Toggle
    this.dom.themeToggleBtn?.addEventListener('click', () => this.toggleTheme());

    document.querySelectorAll('[data-layout]').forEach(btn => {
      btn.addEventListener('click', () => this.setLayout(btn.dataset.layout));
    });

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

    const handBtn = document.getElementById('pdfHandToolBtn');
    handBtn?.addEventListener('click', () => {
      const next = !this.pdfViewer.isHandMode;
      this.pdfViewer.setHandMode(next);
      handBtn.classList.toggle('active', next);
      this.showToast(next ? 'Hand pan tool enabled' : 'Selection tool enabled');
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
      this.showToast(active ? 'Fullscreen preview (Esc to exit)' : 'Exited fullscreen');
    });

    // PDF Search & Print
    const searchPdfBtn = document.getElementById('searchPdfBtn');
    const pdfSearchBar = document.getElementById('pdfSearchBar');
    const pdfSearchInput = document.getElementById('pdfSearchInput');
    const pdfSearchCount = document.getElementById('pdfSearchCount');
    const pdfSearchCloseBtn = document.getElementById('pdfSearchCloseBtn');
    const pdfSearchPrevBtn = document.getElementById('pdfSearchPrevBtn');
    const pdfSearchNextBtn = document.getElementById('pdfSearchNextBtn');

    const updateSearchBadge = (res) => {
      if (pdfSearchCount) {
        pdfSearchCount.textContent = `${res?.current || 0} / ${res?.total || 0}`;
      }
    };

    if (searchPdfBtn && pdfSearchBar) {
      searchPdfBtn.addEventListener('click', () => {
        const isShown = pdfSearchBar.style.display !== 'none';
        pdfSearchBar.style.display = isShown ? 'none' : 'flex';
        if (!isShown && pdfSearchInput) {
          pdfSearchInput.focus();
          pdfSearchInput.select();
        } else {
          updateSearchBadge(this.pdfViewer.searchText(''));
        }
      });
      pdfSearchCloseBtn?.addEventListener('click', () => {
        pdfSearchBar.style.display = 'none';
        updateSearchBadge(this.pdfViewer.searchText(''));
      });
      pdfSearchInput?.addEventListener('input', (e) => {
        const q = e.target.value;
        updateSearchBadge(this.pdfViewer.searchText(q));
      });
      pdfSearchPrevBtn?.addEventListener('click', () => updateSearchBadge(this.pdfViewer.prevMatch()));
      pdfSearchNextBtn?.addEventListener('click', () => updateSearchBadge(this.pdfViewer.nextMatch()));
      pdfSearchInput?.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          pdfSearchBar.style.display = 'none';
          updateSearchBadge(this.pdfViewer.searchText(''));
        } else if (e.key === 'Enter') {
          e.preventDefault();
          updateSearchBadge(e.shiftKey ? this.pdfViewer.prevMatch() : this.pdfViewer.nextMatch());
        }
      });
    }

    document.getElementById('printPdfBtn')?.addEventListener('click', () => this.pdfViewer.print());

    // Quick LaTeX Formatting Toolbar
    document.querySelectorAll('[data-qb]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!this.editor) return;
        if (this.fileManager.isReadOnly()) {
          this.showToast('Read-only project: editing is disabled', 'info');
          return;
        }
        const qb = btn.dataset.qb;
        switch (qb) {
          case 'bold': this.editor.wrapSelection('\\textbf{', '}'); break;
          case 'italic': this.editor.wrapSelection('\\textit{', '}'); break;
          case 'underline': this.editor.wrapSelection('\\underline{', '}'); break;
          case 'code': this.editor.wrapSelection('\\texttt{', '}'); break;
          case 'math': this.editor.wrapSelection('$', '$'); break;
          case 'equation': this.editor.insertSnippet('\\begin{equation}\n\t${1:y = f(x)}\n\t\\label{eq:${2:label}}\n\\end{equation}\n'); break;
          case 'cite': this.editor.insertSnippet('\\cite{${1:key}}'); break;
          case 'ref': this.editor.insertSnippet('\\ref{${1:label}}'); break;
          case 'table': this.editor.insertSnippet('\\begin{table}[htbp]\n\\centering\n\\caption{${1:Table caption}}\n\\label{tab:${2:label}}\n\\begin{tabular}{lcc}\n\\toprule\n\\textbf{Column 1} & \\textbf{Column 2} & \\textbf{Column 3} \\\\\n\\midrule\n & & \\\\\n\\bottomrule\n\\end{tabular}\n\\end{table}\n'); break;
          case 'figure': this.editor.insertSnippet('\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.85\\linewidth]{${1:figures/image.png}}\n\\caption{${2:Figure caption}}\n\\label{fig:${3:label}}\n\\end{figure}\n'); break;
        }
      });
    });

    document.getElementById('sectionDropdown')?.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val && this.editor) {
        const titleSnippet = val.charAt(0).toUpperCase() + val.slice(1);
        this.editor.insertSnippet(`\\${val}{\${1:${titleSnippet} Title}}\n\\label{${val.slice(0, 3)}:\${2:label}}\n`);
        e.target.value = '';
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
        this.showToast('Compilation log copied');
      }).catch(() => {
        this.showToast('Failed to copy log', 'error');
      });
    });

    this.dom.clearLogBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.lastParsedLog = null;
      if (this.dom.drawerContent) {
        this.dom.drawerContent.innerHTML = `<div class="ol-log-empty-state"><span class="ol-log-clean-check">${ICONS.check}</span><span>Logs cleared.</span></div>`;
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

    // AI Drawer & Live LLM Settings
    this.dom.aiToggleBtn?.addEventListener('click', () => {
      this.syncAiSettingsUi();
      this.dom.aiDrawer?.classList.toggle('open');
    });
    this.dom.aiCloseBtn?.addEventListener('click', () => {
      this.dom.aiDrawer?.classList.remove('open');
    });

    document.getElementById('aiSaveKeyBtn')?.addEventListener('click', () => {
      const provider = document.getElementById('aiProviderSelect')?.value || 'gemini';
      const apiKey = document.getElementById('aiApiKeyInput')?.value || '';
      const model = document.getElementById('aiModelInput')?.value || '';
      this.ai.saveSettings({ provider, apiKey, model });
      this.syncAiSettingsUi();
      this.showToast(apiKey.trim() ? `Saved ${provider} API key` : 'Cleared API key', 'success');
    });

    document.getElementById('aiRunCustomBtn')?.addEventListener('click', () => {
      const promptText = document.getElementById('aiCustomPrompt')?.value.trim() || '';
      if (!promptText) {
        this.showToast('Enter an instruction for the AI assistant', 'error');
        return;
      }
      this.triggerAiAction('custom', promptText);
    });

    document.querySelectorAll('[data-ai-action]').forEach(card => {
      card.addEventListener('click', () => this.triggerAiAction(card.dataset.aiAction));
    });

    this.dom.diffAcceptBtn?.addEventListener('click', () => {
      this.ai.acceptDiff(this.dom.diffModal);
      this.showToast('Changes applied from Monaco Diff', 'success');
      if (this.autoCompile) this.recompile();
    });
    this.dom.diffRejectBtn?.addEventListener('click', () => {
      this.ai.closeDiffModal(this.dom.diffModal);
      this.showToast('Diff changes discarded');
    });

    // Templates Modal
    const openTemplates = () => {
      if (this.fileManager.isReadOnly()) {
        this.showToast('Read-only project: template replacement disabled', 'info');
        return;
      }
      this.dom.templatesModal?.classList.add('open');
    };
    this.dom.templatesBtn?.addEventListener('click', openTemplates);
    document.getElementById('menuTemplatesBtn')?.addEventListener('click', () => {
      this.closeProjectMenu();
      openTemplates();
    });
    this.dom.closeTemplatesBtn?.addEventListener('click', () => this.dom.templatesModal?.classList.remove('open'));
    document.querySelectorAll('[data-template-key]').forEach(card => {
      card.addEventListener('click', () => {
        if (this.fileManager.isReadOnly()) {
          this.showToast('Read-only access: cannot replace project template', 'error');
          return;
        }
        this.loadTemplate(card.dataset.templateKey);
        this.dom.templatesModal?.classList.remove('open');
      });
    });

    // Settings Modal
    this.dom.settingsBtn?.addEventListener('click', () => this.dom.settingsModal?.classList.add('open'));
    document.getElementById('statusEngineMode')?.addEventListener('click', () => {
      this.dom.settingsModal?.classList.add('open');
      setTimeout(() => this.dom.engineSelect?.focus(), 60);
    });
    document.getElementById('drawerOpenSettingsBtn')?.addEventListener('click', () => {
      this.closeProjectMenu();
      this.dom.settingsModal?.classList.add('open');
    });
    this.dom.closeSettingsBtn?.addEventListener('click', () => this.dom.settingsModal?.classList.remove('open'));
    this.dom.saveSettingsBtn?.addEventListener('click', () => {
      this.applySettings();
      this.dom.settingsModal?.classList.remove('open');
      this.showToast('Settings saved');
    });

    this.dom.resetProjectBtn?.addEventListener('click', () => {
      if (this.fileManager.isReadOnly()) {
        this.showToast('Read-only project: reset disabled', 'error');
        return;
      }
      this.showConfirmModal({
        title: 'Reset Project to Defaults',
        message: 'This will revert all files to the active template defaults. Any edits will be lost. Are you sure?',
        okText: 'Reset Project',
        isDanger: true,
        onConfirm: () => {
          this.dom.settingsModal?.classList.remove('open');
          this.loadTemplate(this.fileManager.project.templateId || 'blank');
          this.showToast('Project reset to template defaults');
        }
      });
    });

    // Stats & Shortcuts Modals
    this.dom.statsBtn?.addEventListener('click', () => this.openStatsModal());
    this.dom.closeStatsBtn?.addEventListener('click', () => this.dom.statsModal?.classList.remove('open'));
    this.dom.shortcutsBtn?.addEventListener('click', () => {
      this.closeProjectMenu();
      this.dom.shortcutsModal?.classList.add('open');
    });
    this.dom.closeShortcutsBtn?.addEventListener('click', () => this.dom.shortcutsModal?.classList.remove('open'));

    this.setupContextMenu();
    this.setupDragAndDrop();

    this.dom.newFileBtn?.addEventListener('click', () => {
      if (this.fileManager.isReadOnly()) { this.showToast('Read-only access', 'error'); return; }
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
      if (this.fileManager.isReadOnly()) { this.showToast('Read-only access', 'error'); return; }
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

    this.dom.uploadBtn?.addEventListener('click', () => {
      if (this.fileManager.isReadOnly()) { this.showToast('Read-only access', 'error'); return; }
      this.dom.fileUploadInput?.click();
    });
    this.dom.fileUploadInput?.addEventListener('change', async (e) => {
      const files = Array.from(e.target.files || []);
      if (files.length > 0) {
        try {
          for (const file of files) {
            await this.fileManager.uploadFile(file);
          }
          this.showToast(`Uploaded ${files.length} file(s)`, 'success');
        } catch (err) {
          this.showToast(err.message || 'File upload failed', 'error');
        } finally {
          this.dom.fileUploadInput.value = '';
        }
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
        this.fileManager.save(true);
        this.setStatus('Saved.');
        this.showToast('Project saved');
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

    document.querySelectorAll('.modal-overlay').forEach(overlay => {
      overlay.addEventListener('click', (e) => {
        if (e.target === overlay) {
          overlay.classList.remove('open');
          if (['historyModal', 'reviewModal', 'academicResourcesModal'].includes(overlay.id)) {
            this.activateEditorNavTab();
          }
        }
      });
    });

    // Recompile Split Caret Floating Menu (anchored dynamically)
    const recompileCaret = document.getElementById('recompileCaret');
    const recompileMenu = document.getElementById('recompileMenu');
    if (recompileCaret && recompileMenu) {
      recompileCaret.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = recompileMenu.style.display === 'block';
        this.closeAllPopovers();
        if (!isOpen) {
          recompileMenu.style.display = 'block';
          this.anchorPopover(recompileMenu, document.getElementById('recompileBtnWrap') || recompileCaret, false);
        }
      });

      document.getElementById('menuClearCacheBtn')?.addEventListener('click', () => {
        recompileMenu.style.display = 'none';
        this.recompile();
      });

      const menuAutoCheck = document.getElementById('menuAutoCompileCheck');
      if (menuAutoCheck) {
        menuAutoCheck.checked = this.autoCompile;
        menuAutoCheck.addEventListener('change', () => {
          this.autoCompile = menuAutoCheck.checked;
          this.saveSettingsToStorage();
          this.showToast(this.autoCompile ? 'Auto-compile enabled' : 'Auto-compile disabled');
        });
      }

      const menuEngine = document.getElementById('menuEngineSelect');
      if (menuEngine) {
        menuEngine.value = this.fileManager.project?.engine || 'pdflatex';
        menuEngine.addEventListener('change', () => this.setActiveEngine(menuEngine.value, true));
      }
    }

    // Share Modal (Real Server Collaborators)
    const shareModal = document.getElementById('shareModal');
    document.getElementById('shareBtn')?.addEventListener('click', () => {
      this.closeAllPopovers();
      this.updateShareModalUi();
      shareModal?.classList.add('open');
    });
    document.getElementById('closeShareModalBtn')?.addEventListener('click', () => {
      shareModal?.classList.remove('open');
    });
    document.getElementById('copyShareLinkBtn')?.addEventListener('click', () => {
      const linkInput = document.getElementById('shareLinkInput');
      if (linkInput) {
        navigator.clipboard.writeText(linkInput.value).then(() => {
          this.showToast('Share link copied to clipboard', 'success');
        }).catch(() => {
          this.showToast('Copy failed; please copy from input box', 'error');
        });
      }
    });
    document.getElementById('shareLinkAccessSelect')?.addEventListener('change', (e) => {
      if (this.fileManager.project && this.fileManager.accessRole === 'owner') {
        this.fileManager.project.shareAccess = e.target.value === 'view' ? 'view' : 'edit';
        this.fileManager.save(true);
        this.showToast(`Share link set to ${this.fileManager.project.shareAccess === 'view' ? 'Read-Only' : 'Can Edit'}`);
      }
    });
    // Live Registered User Lookup in Share Modal
    const inviteInput = document.getElementById('inviteEmailInput');
    const suggestionsBox = document.getElementById('collabSuggestions');
    if (inviteInput && suggestionsBox) {
      let lookupTimer = null;
      inviteInput.addEventListener('input', () => {
        if (lookupTimer) clearTimeout(lookupTimer);
        const q = inviteInput.value.trim();
        if (q.length < 2 || !this.auth.token) {
          suggestionsBox.style.display = 'none';
          return;
        }
        lookupTimer = setTimeout(async () => {
          const users = await this.auth.lookupUsers(q);
          if (!users.length) {
            suggestionsBox.style.display = 'none';
            return;
          }
          suggestionsBox.innerHTML = users.map(u => `
            <div class="collab-suggestion-item" data-email="${this.escapeHtml(u.email)}">
              <div>
                <div style="font-weight:600; color:var(--text-main);">${this.escapeHtml(u.name)}</div>
                <div class="modal-subtitle-muted">${this.escapeHtml(u.email)}${u.institution ? ` · ${this.escapeHtml(u.institution)}` : ''}</div>
              </div>
              <span class="status-pill-green">${u.isStudent ? 'Academic' : 'User'}</span>
            </div>
          `).join('');
          suggestionsBox.style.display = 'block';
          suggestionsBox.querySelectorAll('.collab-suggestion-item').forEach(row => {
            row.addEventListener('click', () => {
              inviteInput.value = row.dataset.email || '';
              suggestionsBox.style.display = 'none';
            });
          });
        }, 180);
      });
      document.addEventListener('click', (e) => {
        if (!suggestionsBox.contains(e.target) && e.target !== inviteInput) {
          suggestionsBox.style.display = 'none';
        }
      });
    }

    document.getElementById('sendInviteBtn')?.addEventListener('click', async () => {
      const emailInput = document.getElementById('inviteEmailInput');
      const roleSelect = document.getElementById('inviteRoleSelect');
      const email = emailInput ? emailInput.value.trim() : '';
      if (suggestionsBox) suggestionsBox.style.display = 'none';
      if (!email || !email.includes('@')) {
        this.showToast('Enter a valid collaborator email address', 'error');
        return;
      }
      try {
        await this.fileManager.addCollaborator(email, roleSelect?.value || 'edit');
        this.updateShareModalUi();
        if (emailInput) emailInput.value = '';
        this.showToast(`Added ${email} to project`, 'success');
      } catch (err) {
        this.showToast(err.message, 'error');
      }
    });

    // Submit & Pre-Flight Modal
    const submitModal = document.getElementById('submitModal');
    const preflightBox = document.getElementById('preflightResultsBox');
    document.getElementById('closeSubmitModalBtn')?.addEventListener('click', () => {
      submitModal?.classList.remove('open');
    });
    document.getElementById('submitArxivCard')?.addEventListener('click', () => {
      this.fileManager.exportZip({ stripComments: true, suffix: 'arxiv_clean' });
      this.showToast('Comment-stripped arXiv bundle (.zip) downloaded', 'success');
    });
    document.getElementById('submitIeeeCard')?.addEventListener('click', () => {
      const report = this.compiler.runPreflightChecks(this.fileManager.project, this.lastPdfBytes, 'ieee');
      this.renderPreflightReport(preflightBox, report);
      this.showToast(
        report.allPassed ? 'IEEE pre-flight check passed!' : 'Pre-flight check found items to review',
        report.allPassed ? 'success' : 'info'
      );
    });
    document.getElementById('submitBubtCard')?.addEventListener('click', () => {
      const report = this.compiler.runPreflightChecks(this.fileManager.project, this.lastPdfBytes, 'bubt');
      this.renderPreflightReport(preflightBox, report);
      this.fileManager.exportZip({ stripComments: false, suffix: 'archive_bundle' });
      this.showToast('Complete source archive (.zip) downloaded', 'success');
    });

    // Profile Popover (anchored dynamically)
    const profileAvatarBtn = document.getElementById('profileAvatarBtn');
    const profilePopover = document.getElementById('profilePopover');
    if (profileAvatarBtn && profilePopover) {
      profileAvatarBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = profilePopover.style.display === 'block';
        this.closeAllPopovers();
        if (!isOpen) {
          profilePopover.style.display = 'block';
          this.anchorPopover(profilePopover, profileAvatarBtn, true);
        }
      });
      document.getElementById('popoverAccountBtn')?.addEventListener('click', () => {
        profilePopover.style.display = 'none';
        if (!this.auth.currentUser) {
          document.getElementById('authModal')?.classList.add('open');
          this.showToast('Sign in to manage your account and profile');
        } else {
          this.openAccountModal();
        }
      });
    }

    this.bindAccountModalEvents();
    this.bindAcademicResourcesEvents();

    // Collaborators Presence Popover (anchored dynamically)
    const collabAvatars = document.getElementById('collabAvatarsBtn');
    const collabPopover = document.getElementById('collabPopover');
    if (collabAvatars && collabPopover) {
      collabAvatars.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = collabPopover.style.display === 'block';
        this.closeAllPopovers();
        if (!isOpen) {
          collabPopover.style.display = 'block';
          this.anchorPopover(collabPopover, collabAvatars, true);
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.ol-floating-menu') &&
          !e.target.closest('#recompileCaret') &&
          !e.target.closest('#profileAvatarBtn') &&
          !e.target.closest('#collabAvatarsBtn')) {
        this.closeAllPopovers();
      }
    });

    // Left Activity Rail Navigation (Files, Resources, History, Review, AI)
    document.getElementById('railFilesBtn')?.addEventListener('click', () => {
      this.setLayout('split');
      this.dom.workspace?.classList.remove('tree-collapsed');
      this.dom.paneFiles?.classList.remove('collapsed');
      this.activateEditorNavTab('files');
      setTimeout(() => this.editor?.editor?.layout(), 80);
    });
    document.getElementById('railResourcesBtn')?.addEventListener('click', () => {
      this.activateEditorNavTab('resources');
      this.openAcademicResourcesModal();
    });
    document.getElementById('railHistoryBtn')?.addEventListener('click', () => {
      this.activateEditorNavTab('history');
      this.openHistoryModal();
    });
    document.getElementById('railReviewBtn')?.addEventListener('click', () => {
      this.activateEditorNavTab('review');
      this.openReviewModal();
    });
    document.getElementById('railAiBtn')?.addEventListener('click', () => {
      this.syncAiSettingsUi();
      this.dom.aiDrawer?.classList.toggle('open');
    });

    // History Modal
    document.getElementById('closeHistoryModalBtn')?.addEventListener('click', () => {
      document.getElementById('historyModal')?.classList.remove('open');
      this.activateEditorNavTab();
    });
    document.getElementById('createCheckpointBtn')?.addEventListener('click', () => {
      const author = this.auth.currentUser?.name || 'Author';
      this.fileManager.createSnapshot(`Snapshot (${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })})`, author);
      this.populateHistoryList();
      this.showToast('Version snapshot created');
    });

    // Review Modal
    document.getElementById('closeReviewModalBtn')?.addEventListener('click', () => {
      document.getElementById('reviewModal')?.classList.remove('open');
      this.activateEditorNavTab();
    });
    document.getElementById('postReviewCommentBtn')?.addEventListener('click', () => {
      const file = document.getElementById('reviewFileInput')?.value || this.fileManager.activeFile;
      const line = document.getElementById('reviewLineInput')?.value || 1;
      const author = document.getElementById('reviewAuthorInput')?.value.trim() || this.auth.currentUser?.name || 'Reviewer';
      const text = document.getElementById('reviewTextInput')?.value.trim();
      if (!text) {
        this.showToast('Please enter comment text', 'error');
        return;
      }
      this.fileManager.addReviewComment(file, line, author, text);
      const textInput = document.getElementById('reviewTextInput');
      if (textInput) textInput.value = '';
      this.populateReviewComments();
      this.editor?.renderReviewMarkers(this.fileManager.getReviewComments());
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

    this.closeProjectMenu = () => {
      projectMenuDrawer?.classList.remove('open');
      if (menuDrawerBackdrop) menuDrawerBackdrop.style.display = 'none';
    };

    const openProjectMenu = () => {
      projectMenuDrawer?.classList.add('open');
      if (menuDrawerBackdrop) menuDrawerBackdrop.style.display = 'block';
      this.updateWordCount();
      updateMainDocSelect();
    };

    projectMenuBtn?.addEventListener('click', openProjectMenu);
    logoBtn?.addEventListener('click', openProjectMenu);
    closeMenuDrawerBtn?.addEventListener('click', this.closeProjectMenu);
    menuDrawerBackdrop?.addEventListener('click', this.closeProjectMenu);

    document.getElementById('menuDownloadPdfBtn')?.addEventListener('click', () => {
      this.closeProjectMenu();
      this.dom.downloadPdfBtn?.click();
    });
    document.getElementById('menuDownloadZipBtn')?.addEventListener('click', () => {
      this.closeProjectMenu();
      this.fileManager.exportZip({ suffix: 'source' });
      this.showToast('Project source exported (.zip)');
    });
    document.getElementById('menuSubmitPackageBtn')?.addEventListener('click', () => {
      this.closeProjectMenu();
      if (preflightBox) preflightBox.style.display = 'none';
      submitModal?.classList.add('open');
    });

    document.getElementById('drawerMainDocSelect')?.addEventListener('change', (e) => {
      if (this.fileManager.project && !this.fileManager.isReadOnly()) {
        this.fileManager.project.mainFile = e.target.value;
        this.fileManager.save(true);
        this.showToast(`Main entry document set to ${e.target.value}`);
        this.recompile();
      }
    });

    // Sidebar View Switcher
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
      this.dom.workspace?.classList.toggle('tree-collapsed');
      this.dom.paneFiles?.classList.toggle('collapsed');
      if (this.editor?.editor) setTimeout(() => this.editor.editor.layout(), 120);
    });

    const filterInput = document.getElementById('filterFilesInput');
    if (filterInput) {
      filterInput.addEventListener('input', (e) => {
        const q = e.target.value.toLowerCase().trim();
        document.querySelectorAll('#fileTreeList li.file-item').forEach(item => {
          item.style.display = (!q || item.textContent.toLowerCase().includes(q)) ? '' : 'none';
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

    toggleLogsBtn?.addEventListener('click', () => {
      if (!logsDrawer) return;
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

    // FileManager Events
    this.fileManager.on('onSaveStatus', (status) => {
      if (this.dom.saveStatusText && !this.fileManager.isReadOnly()) {
        this.dom.saveStatusText.textContent = status;
      }
    });
    this.fileManager.on('onTreeChanged', () => {
      this.renderFileTree();
      this.updateWordCount();
    });
    this.fileManager.on('onTabsChanged', () => this.renderTabs());
    this.fileManager.on('onActiveFileChanged', ({ path, content }) => {
      this.renderEditorOrAsset(path, content);
      this.editor?.renderReviewMarkers(this.fileManager.getReviewComments());
      this.editor?.renderRemoteCursors(this.onlineMembers, this.fileManager.clientId);
      this.renderTabs();
      this.renderFileTree();
      this.updateWordCount();
      this.renderOutline();
    });
  }

  renderEditorOrAsset(filePath, content) {
    const assetPane = document.getElementById('assetPreviewPane');
    const isBinaryImage = typeof content === 'string' && content.startsWith('data:image/');
    if (isBinaryImage && assetPane && this.dom.editorContainer) {
      this.dom.editorContainer.style.display = 'none';
      assetPane.style.display = 'flex';
      const nameEl = document.getElementById('assetPreviewName');
      const infoEl = document.getElementById('assetPreviewInfo');
      const imgEl = document.getElementById('assetPreviewImg');
      const insBtn = document.getElementById('assetInsertCmdBtn');
      const dlBtn = document.getElementById('assetDownloadBtn');
      if (nameEl) nameEl.textContent = filePath;
      if (infoEl) infoEl.textContent = `${Math.max(1, Math.round((content.length * 0.75) / 1024))} KB`;
      if (imgEl) imgEl.src = content;
      if (insBtn) {
        insBtn.onclick = () => {
          const mainDoc = this.fileManager.project?.mainFile || 'main.tex';
          this.fileManager.openTab(mainDoc);
          setTimeout(() => {
            this.editor?.insertSnippet(`\\begin{figure}[htbp]\n\\centering\n\\includegraphics[width=0.8\\linewidth]{${filePath}}\n\\caption{Caption for ${filePath.split('/').pop()}}\n\\label{fig:${filePath.replace(/[^a-zA-Z0-9]/g, '_')}}\n\\end{figure}\n`);
            this.showToast(`Inserted \\includegraphics{${filePath}}`, 'success');
          }, 60);
        };
      }
      if (dlBtn) dlBtn.onclick = () => this.fileManager.downloadSingleFile(filePath);
    } else {
      if (assetPane) assetPane.style.display = 'none';
      if (this.dom.editorContainer) this.dom.editorContainer.style.display = '';
      this.editor?.openFile(filePath, content);
    }
  }

  async openProjectsModal() {
    this.dom.projectsModal?.classList.add('open');
    const container = document.getElementById('projectsListContainer');
    const authBanner = document.getElementById('projectsAuthBanner');
    const heading = document.getElementById('projectsListHeading');
    if (!container) return;

    const isAuthed = Boolean(this.auth.token && this.auth.currentUser);
    if (authBanner) authBanner.style.display = isAuthed ? 'none' : 'block';
    if (heading) heading.textContent = isAuthed ? 'Projects Saved on Server' : 'Current Local Draft';

    if (!isAuthed) {
      const p = this.fileManager.project;
      container.innerHTML = p ? `
        <div class="project-list-card active">
          <div>
            <div class="collab-member-name">${this.escapeHtml(p.name)} <span class="status-pill-green">Local Draft</span></div>
            <div class="collab-member-meta">Stored locally in this browser · Engine: ${this.escapeHtml(p.engine || 'pdflatex')}</div>
          </div>
        </div>
      ` : '<div class="modal-subtitle-muted">No local draft active.</div>';
      return;
    }

    container.innerHTML = '<div class="modal-subtitle-muted">Loading projects...</div>';

    try {
      const projects = await this.fileManager.listProjects();
      container.innerHTML = '';

      if (projects.length === 0) {
        container.innerHTML = '<div class="modal-subtitle-muted">No projects saved yet. Create one above.</div>';
        return;
      }

      projects.forEach(p => {
        const isCurrent = p.id === this.fileManager.project?.id;
        const card = document.createElement('div');
        card.className = `project-list-card ${isCurrent ? 'active' : ''}`;
        const updatedStr = new Date(p.updatedAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
        card.innerHTML = `
          <div>
            <div class="collab-member-name">${this.escapeHtml(p.name)} ${isCurrent ? '<span class="status-pill-green">Active</span>' : ''}</div>
            <div class="collab-member-meta">${p.fileCount} files · Engine: ${this.escapeHtml(p.engine)} · Updated ${this.escapeHtml(updatedStr)}</div>
          </div>
          <div class="inline-input-row">
            ${!isCurrent ? '<button class="btn-accept-diff open-proj-btn" style="height:28px; font-size:12px; padding:0 12px;">Open</button>' : ''}
            ${projects.length > 1 ? '<button class="btn-cancel del-proj-btn" style="height:28px; font-size:12px; padding:0 10px; color:var(--danger);">Delete</button>' : ''}
          </div>
        `;

        card.querySelector('.open-proj-btn')?.addEventListener('click', async () => {
          this.editor?.clearModels();
          await this.fileManager.switchProject(p.id);
          this.dom.projectsModal?.classList.remove('open');
          this.syncProjectTitleUi();
          this.connectProjectLiveSync();
          this.recompile();
          this.showToast(`Switched to ${p.name}`);
        });

        card.querySelector('.del-proj-btn')?.addEventListener('click', () => {
          this.showConfirmModal({
            title: 'Delete Project',
            message: `Permanently delete project "${p.name}" from the server?`,
            okText: 'Delete',
            isDanger: true,
            onConfirm: async () => {
              try {
                await this.fileManager.deleteProjectOnServer(p.id);
                if (isCurrent) {
                  const remaining = (await this.fileManager.listProjects())[0];
                  if (remaining) {
                    this.editor?.clearModels();
                    await this.fileManager.switchProject(remaining.id);
                    this.syncProjectTitleUi();
                    this.connectProjectLiveSync();
                    this.recompile();
                  }
                }
                this.openProjectsModal();
                this.showToast(`Deleted ${p.name}`);
              } catch (err) {
                this.showToast(err.message || 'Delete failed', 'error');
              }
            }
          });
        });

        container.appendChild(card);
      });
    } catch (err) {
      container.innerHTML = `<div class="modal-subtitle-muted">${this.escapeHtml(err.message)}</div>`;
    }
  }

  updateShareModalUi() {
    const proj = this.fileManager.project;
    if (!proj) return;
    const shareAuthBanner = document.getElementById('shareAuthRequiredBanner');
    const shareControlsWrap = document.getElementById('shareControlsWrap');
    const isLocalOnly = Boolean(proj.isLocalDraft);
    if (shareAuthBanner) shareAuthBanner.style.display = isLocalOnly ? 'block' : 'none';
    if (shareControlsWrap) shareControlsWrap.style.display = isLocalOnly ? 'none' : 'block';
    if (isLocalOnly) return;

    const linkAccessSel = document.getElementById('shareLinkAccessSelect');
    if (linkAccessSel) {
      linkAccessSel.value = proj.shareAccess === 'view' ? 'view' : 'edit';
      linkAccessSel.disabled = this.fileManager.accessRole !== 'owner';
    }
    const linkInput = document.getElementById('shareLinkInput');
    if (linkInput && typeof window !== 'undefined') {
      const tokenPart = proj.shareToken ? `&token=${encodeURIComponent(proj.shareToken)}` : '';
      linkInput.value = `${window.location.origin}/?project=${encodeURIComponent(proj.id)}${tokenPart}`;
    }

    const list = document.getElementById('collabMembersList');
    if (!list) return;
    list.innerHTML = '';

    const ownerName = this.auth.currentUser?.name || proj.ownerName || 'Owner';
    const ownerEmail = this.auth.currentUser?.email || proj.ownerEmail || '';
    const ownerInitials = ownerName.split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase() || 'ME';

    const ownerRow = document.createElement('div');
    ownerRow.className = 'collab-member-row';
    ownerRow.innerHTML = `
      <div class="collab-member-info">
        <div class="ol-avatar-circle" style="background:#0969da; color:#fff;">${this.escapeHtml(ownerInitials)}</div>
        <div>
          <div class="collab-member-name">${this.escapeHtml(ownerName)} (Owner)</div>
          <div class="collab-member-meta">${this.escapeHtml(ownerEmail)}</div>
        </div>
      </div>
      <span class="collab-role-tag">Owner</span>
    `;
    list.appendChild(ownerRow);

    const collabs = Array.isArray(proj.collaborators) ? proj.collaborators : [];
    if (collabs.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'modal-subtitle-muted';
      empty.style.padding = '8px 0';
      empty.textContent = 'No collaborators added yet. Invite someone above or share the live collaboration link.';
      list.appendChild(empty);
      return;
    }

    collabs.forEach(c => {
      const row = document.createElement('div');
      row.className = 'collab-member-row';
      const initials = (c.name || c.email).slice(0, 2).toUpperCase();
      row.innerHTML = `
        <div class="collab-member-info">
          <div class="ol-avatar-circle" style="background:#8b5cf6; color:#fff;">${this.escapeHtml(initials)}</div>
          <div>
            <div class="collab-member-name">${this.escapeHtml(c.email)}</div>
            <div class="collab-member-meta">${c.role === 'edit' ? 'Can edit' : 'Read-only'}</div>
          </div>
        </div>
        <div class="inline-input-row">
          <span class="collab-role-tag ${c.role === 'edit' ? 'edit' : ''}">${c.role === 'edit' ? 'Editor' : 'Viewer'}</span>
          <button class="icon-btn remove-collab-btn" title="Remove collaborator">${ICONS.close}</button>
        </div>
      `;
      row.querySelector('.remove-collab-btn')?.addEventListener('click', async () => {
        try {
          await this.fileManager.removeCollaborator(c.email);
          this.updateShareModalUi();
          this.showToast(`Removed ${c.email}`);
        } catch (err) {
          this.showToast(err.message, 'error');
        }
      });
      list.appendChild(row);
    });
  }

  renderPreflightReport(container, report) {
    if (!container) return;
    container.style.display = 'block';
    container.innerHTML = `
      <div class="surface-box-row">
        <span class="surface-box-title">Pre-Flight Validation Results</span>
        <span class="preflight-status ${report.allPassed ? 'pass' : 'fail'}">${report.allPassed ? 'ALL PASSED' : 'REVIEW NEEDED'}</span>
      </div>
      <div>
        ${report.checks.map(c => `
          <div class="preflight-row">
            <div>
              <div style="font-weight:600; color:var(--text-main);">${this.escapeHtml(c.label)}</div>
              <div class="modal-subtitle-muted">${this.escapeHtml(c.detail)}</div>
            </div>
            <span class="preflight-status ${c.passed ? 'pass' : 'fail'}">${c.passed ? 'PASS' : 'ISSUE'}</span>
          </div>
        `).join('')}
      </div>
    `;
  }

  syncAiSettingsUi() {
    const prov = document.getElementById('aiProviderSelect');
    const keyInput = document.getElementById('aiApiKeyInput');
    const modelInput = document.getElementById('aiModelInput');
    const pill = document.getElementById('aiKeyStatusPill');

    if (prov) prov.value = this.ai.settings.provider || 'gemini';
    if (keyInput) keyInput.value = this.ai.settings.apiKey || '';
    if (modelInput) modelInput.value = this.ai.settings.model || '';
    if (pill) {
      const hasKey = this.ai.hasClientKey();
      pill.textContent = hasKey ? `${(this.ai.settings.provider || 'gemini').toUpperCase()} Ready` : 'API Key Needed';
      pill.style.color = hasKey ? '#16a34a' : '#d97706';
      pill.style.background = hasKey ? 'rgba(16,185,129,0.14)' : 'rgba(245,158,11,0.14)';
    }
  }

  activateEditorNavTab(which = 'files') {
    document.querySelectorAll('.ol-activity-rail .rail-btn[data-rail]').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.rail === which);
    });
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

    if (this.presenceTimer) clearTimeout(this.presenceTimer);
    this.presenceTimer = setTimeout(() => {
      this.fileManager.sendPresence(file, line);
    }, 300);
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

    if (snapshots.length === 0) {
      container.innerHTML = '<div class="modal-subtitle-muted" style="padding:10px;">No snapshots yet. Click + Snapshot to save one.</div>';
      return;
    }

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

    this.selectHistorySnapshot(snapshots[0]);
  }

  selectHistorySnapshot(snap) {
    const titleEl = document.getElementById('selectedHistoryTitle');
    const metaEl = document.getElementById('selectedHistoryMeta');
    const fileSel = document.getElementById('historyFileSelect');
    const previewEl = document.getElementById('historyFilePreview');
    const restoreBtn = document.getElementById('restoreSnapshotBtn');

    if (titleEl) titleEl.textContent = snap.title;
    if (metaEl) {
      const dateStr = new Date(snap.timestamp).toLocaleString();
      metaEl.textContent = `${dateStr} · ${snap.author}`;
    }

    const snapFiles = Object.keys(snap.files || {}).filter(f => !f.endsWith('.gitkeep'));
    const defaultFile = (this.fileManager.activeFile in (snap.files || {}))
      ? this.fileManager.activeFile
      : (snapFiles[0] || 'main.tex');

    if (fileSel) {
      fileSel.innerHTML = snapFiles.map(f => `<option value="${this.escapeHtml(f)}" ${f === defaultFile ? 'selected' : ''}>${this.escapeHtml(f)}</option>`).join('');
      fileSel.onchange = () => {
        if (previewEl) previewEl.textContent = snap.files[fileSel.value] || '';
      };
    }
    if (previewEl) {
      previewEl.textContent = snap.files?.[defaultFile] || '';
    }
    if (restoreBtn) {
      restoreBtn.onclick = () => {
        const author = this.auth.currentUser?.name || 'Author';
        this.fileManager.restoreSnapshot(snap.id, author);
        document.getElementById('historyModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.showToast(`Restored project to: ${snap.title}`, 'success');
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
    const authorInput = document.getElementById('reviewAuthorInput');
    if (authorInput && !authorInput.value && this.auth.currentUser?.name) {
      authorInput.value = this.auth.currentUser.name;
    }
    this.populateReviewComments();
  }

  populateReviewComments() {
    const container = document.getElementById('reviewCommentsContainer');
    if (!container) return;
    const comments = this.fileManager.getReviewComments();
    container.innerHTML = '';

    if (comments.length === 0) {
      container.innerHTML = '<div class="modal-subtitle-muted">No review comments yet. Add a note above to annotate a specific file and line.</div>';
      return;
    }

    comments.forEach(c => {
      const card = document.createElement('div');
      card.className = `review-comment-card ${c.resolved ? 'resolved' : ''}`;
      card.innerHTML = `
        <div class="surface-box-row" style="margin-bottom:4px;">
          <div class="collab-member-name">${this.escapeHtml(c.author)} · <span style="color:var(--accent); font-weight:500;">${this.escapeHtml(c.file)}:${c.line}</span></div>
          <div class="inline-input-row">
            <span class="collab-member-meta">${this.escapeHtml(c.time)}</span>
            <button class="icon-btn del-comment-btn" title="Delete comment">${ICONS.close}</button>
          </div>
        </div>
        <div style="font-size:12.5px; color:var(--text-main); margin-bottom:8px; line-height:1.45;">${this.escapeHtml(c.text)}</div>
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <button class="ol-btn-jump jump-btn" style="font-size:11px; height:24px; padding:0 8px;">Jump to Line ${c.line}</button>
          <button class="btn-cancel resolve-btn" style="font-size:11px; height:24px; padding:0 8px;">${c.resolved ? 'Resolved' : 'Mark Resolved'}</button>
        </div>
      `;
      card.querySelector('.jump-btn')?.addEventListener('click', () => {
        document.getElementById('reviewModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.fileManager.setActiveFile(c.file);
        setTimeout(() => {
          this.editor.jumpToLine(c.line);
          this.showToast(`Jumped to ${c.file}:${c.line}`);
        }, 60);
      });
      card.querySelector('.resolve-btn')?.addEventListener('click', () => {
        this.fileManager.toggleResolveComment(c.id);
        this.populateReviewComments();
        this.editor?.renderReviewMarkers(this.fileManager.getReviewComments());
      });
      card.querySelector('.del-comment-btn')?.addEventListener('click', () => {
        this.fileManager.deleteReviewComment(c.id);
        this.populateReviewComments();
        this.editor?.renderReviewMarkers(this.fileManager.getReviewComments());
      });
      container.appendChild(card);
    });
  }

  // --- RECOMPILE PIPELINE & DIAGNOSTICS ---
  async recompile(silent = false) {
    const seq = ++this.compileSeq;
    const recompileWrap = document.getElementById('recompileBtnWrap');
    recompileWrap?.classList.add('compiling');
    this.dom.recompileBtn?.classList.add('compiling');
    this.setHtml('recompileIcon', ICONS.spinner);
    if (this.dom.recompileLabel) this.dom.recompileLabel.textContent = 'Compiling...';
    this.setStatus('Compiling LaTeX document...', true);

    try {
      const activeTextPath = this.fileManager.activeFile;
      const activeContent = this.fileManager.getFile(activeTextPath);
      if (!this.fileManager.isReadOnly() && !(typeof activeContent === 'string' && activeContent.startsWith('data:image/'))) {
        this.fileManager.setFileContent(activeTextPath, this.editor.getValue(), true);
      }
      const startTime = performance.now();

      const result = await this.compiler.compile(this.fileManager.project);
      if (seq !== this.compileSeq) {
        if (result?.pdfBlobUrl?.startsWith('blob:')) {
          try { URL.revokeObjectURL(result.pdfBlobUrl); } catch {}
        }
        return;
      }
      const duration = Math.round(performance.now() - startTime);

      if (result.pdfBytes) this.lastPdfBytes = result.pdfBytes;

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

      const issueTotal = parsed.errorCount + parsed.warningCount;
      const topBadge = document.getElementById('topLogsBadge');
      if (topBadge) {
        topBadge.textContent = String(issueTotal);
        topBadge.style.display = issueTotal > 0 ? 'inline-flex' : 'none';
      }
      if (this.dom.errorBadge) {
        this.dom.errorBadge.textContent = String(issueTotal);
        this.dom.errorBadge.style.display = issueTotal > 0 ? 'inline-flex' : 'none';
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
          compileStatusLabel.textContent = `${engineName}: ${parsed.errorCount} Error(s)`;
          compileStatusLabel.style.color = '#ef4444';
        } else if (parsed.warningCount > 0) {
          compileStatusLabel.textContent = `${engineName}: ${parsed.warningCount} Warning(s)`;
          compileStatusLabel.style.color = '#f59e0b';
        } else {
          compileStatusLabel.textContent = `${engineName}: OK (${(duration / 1000).toFixed(2)}s)`;
          compileStatusLabel.style.color = '#16a34a';
        }
      }

      if (parsed.errorCount > 0) {
        if (!this.pdfViewer.pdfDoc && this.dom.pdfViewport) {
          this.dom.pdfViewport.innerHTML = `<div class="pdf-loading-placeholder" style="color:var(--danger);">Compilation failed (${parsed.errorCount} error(s)). Inspect the Logs drawer below to jump to the error.</div>`;
        }
        if (this.dom.logDrawer) {
          this.dom.logDrawer.classList.remove('collapsed');
          this.dom.logDrawer.style.display = 'flex';
        }
        this.renderDrawerTab('errors');
        this.setStatus(`Compilation failed with ${parsed.errorCount} error(s).`, false, true);
        if (!silent) this.showToast(`Compilation failed (${parsed.errorCount} errors)`, 'error');
      } else {
        this.renderDrawerTab('errors');
        this.setStatus('Compilation successful. PDF up to date.', false);
        if (!silent) this.showToast(`Compiled in ${duration}ms (${this.pdfViewer.totalPages || 1} pages)`, 'success');
      }
    } catch (err) {
      console.error('Compilation error:', err);
      if (!this.pdfViewer.pdfDoc && this.dom.pdfViewport) {
        this.dom.pdfViewport.innerHTML = `<div class="pdf-loading-placeholder" style="color:var(--danger);">PDF preview error: ${this.escapeHtml(err.message)}</div>`;
      }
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

  triggerForwardSync(file, line) {
    const target = this.syncTeX.forwardLookup(file, line);
    if (target) {
      this.pdfViewer.scrollToPageAndHighlight(target.page, target.rect);
      this.setStatus(`Jumped to PDF Page ${target.page}`);
      this.showToast(`SyncTeX: Page ${target.page}`);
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
        this.showToast(`SyncTeX: ${target.file}:${target.line}`);
      }, 50);
    }
  }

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

    const errors = this.lastParsedLog?.errors || [];
    const warnings = this.lastParsedLog?.warnings || [];

    if (errors.length === 0 && warnings.length === 0) {
      contentEl.innerHTML = `<div class="ol-log-empty-state"><span class="ol-log-clean-check">${ICONS.check}</span><span>No compilation errors or warnings. Document is clean.</span></div>`;
      return;
    }

    const issues = [...errors, ...warnings];
    for (const issue of issues) {
      const isErr = issue.type === 'error';
      const item = document.createElement('div');
      item.className = `ol-log-issue-card ${isErr ? 'warn' : 'info'}`;
      item.innerHTML = `
        <div class="ol-issue-icon-wrap ${isErr ? 'warn' : 'info'}"><span>${isErr ? ICONS.close : ICONS.warning}</span></div>
        <div class="ol-issue-content">
          <div class="ol-issue-header-line">
            <span class="ol-issue-type-badge ${isErr ? 'warn' : 'info'}">${isErr ? 'Error' : 'Warning'}</span>
            <span class="ol-issue-file-tag">${this.escapeHtml(issue.file || 'main.tex')} : ${issue.line || 1}</span>
          </div>
          <div class="ol-issue-msg">${this.escapeHtml(issue.message)}</div>
        </div>
        <div class="ol-issue-actions">
          <button class="ol-btn-jump primary">Jump to Line ${issue.line || 1}</button>
        </div>
      `;
      item.querySelector('button')?.addEventListener('click', () => {
        if (issue.file) this.fileManager.openTab(issue.file);
        if (issue.line) setTimeout(() => this.editor.revealLine(issue.line), 50);
      });
      contentEl.appendChild(item);
    }
  }

  // --- LIVE AI COMPOSITOR ---
  async triggerAiAction(action, customPrompt = '') {
    if (this.fileManager.isReadOnly()) {
      this.showToast('Read-only project: AI edits are disabled', 'info');
      return;
    }
    const selection = this.editor.getSelection();
    const activeText = selection || this.editor.getValue();

    if (!activeText.trim()) {
      this.showToast('Select text or open a non-empty file first.', 'error');
      return;
    }

    this.setStatus(`Running AI Compositor (${action})...`, true);
    const res = await this.ai.compose({ action, text: activeText, customPrompt });

    if (!res.success) {
      this.setStatus('Ready');
      this.showToast(res.message || 'Configure an API key in AI Settings.', 'error');
      if (res.needsApiKey) {
        document.getElementById('aiApiKeyInput')?.focus();
      }
      return;
    }

    this.setStatus('AI proposal ready for diff review.');
    this.dom.aiDrawer?.classList.remove('open');
    this.ai.openDiffModal(activeText, res.output, this.dom.diffModal, this.dom.diffContainer);
  }

  handleApplyDiff(newText) {
    const selection = this.editor.getSelection();
    if (selection) {
      this.editor.replaceSelection(newText);
    } else {
      this.editor.setValue(newText);
    }
    this.setStatus('Changes applied to document.');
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
          if (this.fileManager.isReadOnly()) {
            this.showToast('Read-only project: editing disabled', 'info');
            return;
          }
          if (this.editor) {
            this.editor.insertSnippet(item.cmd);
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
      const pop = this.dom.symbolsPopover;
      if (!pop) return;
      const opening = !pop.classList.contains('open');
      pop.classList.toggle('open', opening);
      if (opening) {
        this.anchorPopover(pop, this.dom.symbolsToggleBtn, false);
      }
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

  setupContextMenu() {
    const menu = this.dom.customContextMenu;
    if (!menu) return;
    this.activeContextData = null;

    document.addEventListener('click', () => menu.classList.remove('open'));
  }

  showFileContextMenu(e, path) {
    e.preventDefault();
    e.stopPropagation();
    const menu = this.dom.customContextMenu;
    if (!menu) return;

    this.activeContextData = { type: 'file', path };
    menu.innerHTML = `
      <div class="context-item" data-action="open">${ICONS.folderOpen}<span>Open in Editor</span></div>
      <div class="context-item" data-action="rename">${ICONS.edit}<span>Rename</span></div>
      <div class="context-item" data-action="duplicate">${ICONS.copy}<span>Duplicate File</span></div>
      <div class="context-item" data-action="download">${ICONS.download}<span>Download File</span></div>
      <div class="context-divider"></div>
      <div class="context-item danger" data-action="delete">${ICONS.trash}<span>Delete</span></div>
    `;
    this.rebindContextMenuItems(menu);

    menu.style.left = `${Math.min(window.innerWidth - 200, e.clientX)}px`;
    menu.style.top = `${Math.min(window.innerHeight - 240, e.clientY)}px`;
    menu.classList.add('open');
  }

  showFolderContextMenu(e, folder) {
    e.preventDefault();
    e.stopPropagation();
    const menu = this.dom.customContextMenu;
    if (!menu) return;

    this.activeContextData = { type: 'folder', path: folder };
    menu.innerHTML = `
      <div class="context-item" data-action="folder-new-file">${ICONS.noteAdd}<span>New File in ${this.escapeHtml(folder)}/</span></div>
      <div class="context-item" data-action="folder-upload">${ICONS.upload}<span>Upload File Here</span></div>
      <div class="context-item" data-action="folder-rename">${ICONS.edit}<span>Rename Folder</span></div>
      <div class="context-divider"></div>
      <div class="context-item danger" data-action="folder-delete">${ICONS.trash}<span>Delete Folder</span></div>
    `;
    this.rebindContextMenuItems(menu);

    menu.style.left = `${Math.min(window.innerWidth - 220, e.clientX)}px`;
    menu.style.top = `${Math.min(window.innerHeight - 220, e.clientY)}px`;
    menu.classList.add('open');
  }

  showTabContextMenu(e, tabPath) {
    e.preventDefault();
    e.stopPropagation();
    const menu = this.dom.customContextMenu;
    if (!menu) return;

    this.activeContextData = { type: 'tab', path: tabPath };
    menu.innerHTML = `
      <div class="context-item" data-action="close">${ICONS.close}<span>Close Tab</span></div>
      <div class="context-item" data-action="close-others">${ICONS.folder}<span>Close Other Tabs</span></div>
      <div class="context-item" data-action="close-right">${ICONS.chevronRight}<span>Close Tabs to the Right</span></div>
      <div class="context-divider"></div>
      <div class="context-item danger" data-action="close-all">${ICONS.trash}<span>Close All Tabs</span></div>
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
                    this.editor?.closeFile(path);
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
            if (path === (this.fileManager.project.mainFile || 'main.tex')) {
              this.showToast('Cannot delete main document', 'error');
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
        } else if (type === 'folder') {
          if (action === 'folder-new-file') {
            this.showPromptModal({
              title: `New File in ${path}/`,
              label: 'File Path',
              defaultValue: `${path}/notes.tex`,
              hint: 'File will be placed inside this folder',
              onConfirm: (filename) => {
                try {
                  this.fileManager.addFile(filename);
                  this.showToast(`Created ${filename}`);
                } catch (err) {
                  this.showToast(err.message, 'error');
                }
              }
            });
          } else if (action === 'folder-upload') {
            const picker = document.createElement('input');
            picker.type = 'file';
            picker.multiple = true;
            picker.onchange = async (ev) => {
              const files = Array.from(ev.target.files || []);
              for (const f of files) await this.fileManager.uploadFile(f, path);
              if (files.length) this.showToast(`Uploaded ${files.length} file(s) to ${path}/`, 'success');
            };
            picker.click();
          } else if (action === 'folder-rename') {
            this.showPromptModal({
              title: 'Rename Folder',
              label: 'Folder Name',
              defaultValue: path,
              hint: 'Moves all files inside this folder',
              onConfirm: (newName) => {
                try {
                  const pairs = this.fileManager.renameFolder(path, newName);
                  pairs.forEach(([oldP]) => this.editor?.closeFile(oldP));
                  this.showToast(`Renamed folder ${path} -> ${newName}`);
                } catch (err) {
                  this.showToast(err.message, 'error');
                }
              }
            });
          } else if (action === 'folder-delete') {
            this.showConfirmModal({
              title: 'Delete Folder',
              message: `Delete folder "${path}/" and all files inside it?`,
              okText: 'Delete Folder',
              isDanger: true,
              onConfirm: () => {
                try {
                  const removed = this.fileManager.deleteFolder(path);
                  removed.forEach(p => this.editor?.closeFile(p));
                  this.showToast(`Deleted folder ${path}/`);
                } catch (err) {
                  this.showToast(err.message, 'error');
                }
              }
            });
          }
        } else if (type === 'tab') {
          if (action === 'close') this.fileManager.closeTab(path);
          if (action === 'close-others') this.fileManager.closeOtherTabs(path);
          if (action === 'close-right') this.fileManager.closeTabsToTheRight(path);
          if (action === 'close-all') this.fileManager.closeAllTabs();
        }
      });
    });
  }

  setupDragAndDrop() {
    const pane = this.dom.paneFiles;
    if (!pane) return;

    pane.addEventListener('dragover', (e) => {
      e.preventDefault();
      pane.classList.add('dragover');
    });
    pane.addEventListener('dragleave', (e) => {
      if (!pane.contains(e.relatedTarget)) pane.classList.remove('dragover');
    });
    pane.addEventListener('drop', async (e) => {
      e.preventDefault();
      pane.classList.remove('dragover');
      if (this.fileManager.isReadOnly()) {
        this.showToast('Read-only access: upload disabled', 'error');
        return;
      }
      const files = Array.from(e.dataTransfer?.files || []);
      if (files.length > 0) {
        try {
          for (const file of files) {
            await this.fileManager.uploadFile(file);
          }
          this.showToast(`Uploaded ${files.length} file(s)`, 'success');
        } catch (err) {
          this.showToast(err.message || 'Upload failed', 'error');
        }
      }
    });
  }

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

    const mainDoc = this.fileManager.project?.mainFile || 'main.tex';
    if (structure.root.includes(mainDoc)) {
      this.appendTreeFile(treeEl, mainDoc);
    }

    for (const [folder, folderFiles] of Object.entries(structure.folders)) {
      const folderLi = document.createElement('li');
      folderLi.className = 'folder-group';
      folderLi.style.marginBottom = '2px';
      folderLi.innerHTML = `
        <div class="folder-header">
          <span class="folder-toggle-icon">${ICONS.chevronDown}</span>
          <span class="folder-icon">${ICONS.folder}</span>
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
      toggle?.addEventListener('contextmenu', (e) => this.showFolderContextMenu(e, folder));
      toggle?.addEventListener('dragover', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.style.background = 'rgba(16, 185, 129, 0.14)';
      });
      toggle?.addEventListener('dragleave', () => {
        toggle.style.background = '';
      });
      toggle?.addEventListener('drop', async (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.style.background = '';
        if (this.fileManager.isReadOnly()) {
          this.showToast('Read-only access: upload disabled', 'error');
          return;
        }
        const dropped = Array.from(e.dataTransfer?.files || []);
        if (dropped.length > 0) {
          try {
            for (const f of dropped) await this.fileManager.uploadFile(f, folder);
            this.showToast(`Uploaded ${dropped.length} file(s) to ${folder}/`, 'success');
          } catch (err) {
            this.showToast(err.message || 'Upload failed', 'error');
          }
        }
      });

      for (const filePath of folderFiles) {
        this.appendTreeFile(childrenUl, filePath, filePath.split('/').slice(1).join('/'));
      }
      treeEl.appendChild(folderLi);
    }

    for (const path of structure.root) {
      if (path === mainDoc) continue;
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

    const icon = isTex ? ICONS.fileTex :
                 isBib ? ICONS.fileBib :
                 isClsSty ? ICONS.settings :
                 isPdfImg ? ICONS.fileImg :
                 ICONS.fileGeneric;

    const mainDoc = this.fileManager.project?.mainFile || 'main.tex';

    li.innerHTML = `
      <div class="file-item-left">
        <span class="file-icon">${icon}</span>
        <span class="file-name-text" title="${this.escapeHtml(path)}">${this.escapeHtml(displayName)}</span>
      </div>
      <div class="file-item-actions" style="display:none; gap:2px;">
        <button class="icon-btn rename-file" title="Rename">${ICONS.edit}</button>
        ${path !== mainDoc ? `<button class="icon-btn delete-file" title="Delete">${ICONS.trash}</button>` : ''}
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
              this.editor?.closeFile(path);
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
        <span class="tab-file-icon">${tabPath.endsWith('.bib') ? ICONS.fileBib : ICONS.fileTex}</span>
        <span>${this.escapeHtml(tabName)}</span>
        ${this.fileManager.openTabs.length > 1 ? `<button class="tab-close-btn" style="background:none; border:none; color:#8c959f; font-size:11px; cursor:pointer; margin-left:4px;" title="Close tab">${ICONS.close}</button>` : ''}
      `;

      tabEl.addEventListener('click', (e) => {
        if (!e.target.closest('.tab-close-btn')) this.fileManager.setActiveFile(tabPath);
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
    if (this.fileManager.isReadOnly()) return;
    this.fileManager.setFileContent(path, content, false);
    this.updateWordCount();

    if (this.autoCompile) {
      if (this.autoCompileTimer) clearTimeout(this.autoCompileTimer);
      this.autoCompileTimer = setTimeout(() => this.recompile(true), 1200);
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
        sections.push({ type: match[1], title: match[2], line: i + 1 });
      }
    }

    const metricSec = document.getElementById('menuMetricSections');
    if (metricSec) metricSec.textContent = sections.filter(s => s.type === 'section' || s.type === 'chapter').length;

    if (sections.length === 0) {
      outlineEl.innerHTML = `
        <div style="padding:18px 10px; text-align:center; color:var(--text-muted); font-size:11.5px;">
          <div style="font-size:18px; margin-bottom:6px; color:var(--primary);">${ICONS.list}</div>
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
      }
    } catch {}
  }

  applySettings() {
    const prevEngine = this.fileManager.project?.engine || 'pdflatex';
    const engine = this.dom.engineSelect?.value || 'pdflatex';
    const fontSize = parseFloat(this.dom.fontSizeSelect?.value || '13.5');
    const tabSize = parseInt(this.dom.tabSizeSelect?.value || '2', 10);
    const wordWrap = this.dom.wordWrapSelect?.value || 'on';
    const lineNumbers = this.dom.lineNumbersSelect?.value || 'on';

    this.setActiveEngine(engine, prevEngine !== engine);

    if (this.editor) {
      this.editor.updateOptions({ fontSize, tabSize, wordWrap, lineNumbers });
    }

    this.saveSettingsToStorage();
    this.fileManager.save(true);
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
      this.dom.readingTimeBanner.textContent = `Estimated Reading Time: ~${stats.estimatedReadingMinutes} min · Estimated Printed Pages: ~${stats.estimatedPrintedPages} pages`;
    }

    this.dom.statsModal?.classList.add('open');
  }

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
        const newLeft = Math.max(160, Math.min(420, parseFloat(cols[1]) + dx));
        cols[1] = `${newLeft}px`;
      } else if (drag.num === 2) {
        const leftEditor = parseFloat(cols[3]) + dx;
        const rightPdf = parseFloat(cols[5]) - dx;
        if (leftEditor > 220 && rightPdf > 220) {
          cols[3] = `${leftEditor}px`;
          cols[5] = `${rightPdf}px`;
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

    ws.classList.remove('tree-collapsed', 'layout-editor', 'layout-pdf', 'layout-split');
    ws.classList.add(`layout-${mode}`);
    ws.style.gridTemplateColumns = '';

    document.querySelectorAll('[data-layout]').forEach(b => {
      b.classList.toggle('active', b.dataset.layout === mode);
    });

    const { paneFiles, gutter1, paneEditor, gutter2, panePdf } = this.dom;
    if (paneFiles) {
      paneFiles.classList.remove('collapsed');
      paneFiles.style.display = mode === 'pdf' ? 'none' : 'flex';
    }
    if (gutter1) gutter1.style.display = mode === 'pdf' ? 'none' : 'block';
    if (paneEditor) paneEditor.style.display = mode === 'pdf' ? 'none' : 'flex';
    if (gutter2) gutter2.style.display = mode === 'split' ? 'block' : 'none';
    if (panePdf) panePdf.style.display = mode === 'editor' ? 'none' : 'flex';

    if (this.editor?.editor) {
      setTimeout(() => this.editor.editor.layout(), 80);
    }
  }

  initTheme() {
    const saved = localStorage.getItem('latexleaf-theme');
    this.applyTheme(saved === 'dark');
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

    if (this.dom.themeToggleBtn) {
      this.dom.themeToggleBtn.innerHTML = isDark ? ICONS.sun : ICONS.moon;
      this.dom.themeToggleBtn.title = isDark ? 'Switch to Light Theme (Ctrl+D)' : 'Switch to Dark Theme (Ctrl+D)';
    }

    if (this.editor) this.editor.setTheme(isDark);
  }

  loadTemplate(key) {
    if (this.fileManager.isReadOnly()) {
      this.showToast('Read-only project: cannot change template', 'error');
      return;
    }
    this.editor?.clearModels();
    this.fileManager.loadTemplate(key, true);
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
    const icon = type === 'error' ? ICONS.warning : type === 'success' ? ICONS.check : ICONS.templates;
    toast.innerHTML = `<span class="toast-icon">${icon}</span><span>${this.escapeHtml(msg)}</span>`;

    container.appendChild(toast);

    setTimeout(() => {
      toast.classList.add('toast-exit');
      setTimeout(() => toast.remove(), 240);
    }, 2800);
  }

  initFlutterInkRipples() {
    document.addEventListener('pointerdown', (e) => {
      const target = e.target.closest(
        '.rail-btn, .ol-menu-btn, .ol-recompile-main, .ol-recompile-caret, ' +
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

  // --- USER ACCOUNT & PROFILE CENTER ---
  bindAccountModalEvents() {
    const accountModal = document.getElementById('accountModal');
    const tabProf = document.getElementById('accountTabProfile');
    const tabSec = document.getElementById('accountTabSecurity');
    const profPane = document.getElementById('accountProfilePane');
    const secPane = document.getElementById('accountSecurityPane');

    this.switchAccountTab = (which) => {
      if (which === 'security') {
        tabSec?.classList.add('active');
        tabProf?.classList.remove('active');
        if (profPane) profPane.style.display = 'none';
        if (secPane) secPane.style.display = 'block';
        this.renderAccountSessions();
      } else {
        tabProf?.classList.add('active');
        tabSec?.classList.remove('active');
        if (profPane) profPane.style.display = 'block';
        if (secPane) secPane.style.display = 'none';
      }
    };

    document.getElementById('closeAccountModalBtn')?.addEventListener('click', () => {
      accountModal?.classList.remove('open');
    });

    tabProf?.addEventListener('click', () => this.switchAccountTab('profile'));
    tabSec?.addEventListener('click', () => this.switchAccountTab('security'));

    const uploadInput = document.getElementById('accountAvatarUpload');
    document.getElementById('accountAvatarUploadBtn')?.addEventListener('click', () => uploadInput?.click());
    uploadInput?.addEventListener('change', (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      if (file.size > 2 * 1024 * 1024) {
        this.showToast('Avatar image must be under 2 MB', 'error');
        return;
      }
      const reader = new FileReader();
      reader.onload = async (ev) => {
        const dataUrl = ev.target?.result;
        if (typeof dataUrl === 'string') {
          const res = await this.auth.updateProfile({ avatar: dataUrl });
          if (res.success) {
            this.syncAccountAvatarPreview(res.user);
            this.showToast('Profile photo updated', 'success');
          } else {
            this.showToast(res.message, 'error');
          }
        }
      };
      reader.readAsDataURL(file);
      uploadInput.value = '';
    });

    document.getElementById('accountAvatarResetBtn')?.addEventListener('click', async () => {
      const res = await this.auth.updateProfile({ avatar: '' });
      if (res.success) {
        this.syncAccountAvatarPreview(res.user);
        this.showToast('Avatar switched to initials');
      } else {
        this.showToast(res.message, 'error');
      }
    });

    document.getElementById('accountProfileForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('accountNameInput')?.value || '';
      const email = document.getElementById('accountEmailInput')?.value || '';
      const institution = document.getElementById('accountInstitutionInput')?.value || '';
      const department = document.getElementById('accountDepartmentInput')?.value || '';
      const roleTitle = document.getElementById('accountRoleInput')?.value || '';
      const orcid = document.getElementById('accountOrcidInput')?.value || '';
      const res = await this.auth.updateProfile({ name, email, institution, department, roleTitle, orcid });
      if (res.success) {
        this.openAccountModal();
        this.showToast('Profile changes saved', 'success');
      } else {
        this.showToast(res.message, 'error');
      }
    });

    document.getElementById('insertAuthorTexBtn')?.addEventListener('click', () => {
      if (this.fileManager.isReadOnly()) {
        this.showToast('Read-only project: cannot insert into editor', 'error');
        return;
      }
      const u = this.auth.currentUser;
      if (!u) return;
      const affParts = [u.department, u.institution].filter(Boolean).join(', ');
      const thanksParts = [`Email: ${u.email}`];
      if (u.orcid) thanksParts.push(`ORCID: ${u.orcid}`);
      const snippet = `\\author{${u.name}${affParts ? ` \\\\ ${affParts}` : ''}\\thanks{${thanksParts.join(' · ')}}}\n`;
      this.editor?.insertSnippet(snippet);
      accountModal?.classList.remove('open');
      this.showToast('Inserted LaTeX \\author{} from your profile', 'success');
    });

    document.getElementById('accountPasswordForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const currentPassword = document.getElementById('accountCurrentPassword')?.value || '';
      const newPassword = document.getElementById('accountNewPassword')?.value || '';
      const confirm = document.getElementById('accountConfirmPassword')?.value || '';
      if (newPassword !== confirm) {
        this.showToast('New passwords do not match', 'error');
        return;
      }
      const res = await this.auth.changePassword({ currentPassword, newPassword });
      if (res.success) {
        document.getElementById('accountPasswordForm')?.reset();
        this.showToast('Password updated successfully', 'success');
      } else {
        this.showToast(res.message, 'error');
      }
    });

    document.getElementById('accountRevokeOthersBtn')?.addEventListener('click', async () => {
      const res = await this.auth.revokeOtherSessions();
      if (res.success) {
        await this.renderAccountSessions();
        this.showToast(`Signed out ${res.revokedCount || 0} other session(s)`, 'success');
      } else {
        this.showToast(res.message || 'Failed to revoke sessions', 'error');
      }
    });

    document.getElementById('accountGenRecoveryBtn')?.addEventListener('click', async () => {
      const res = await this.auth.generateRecoveryKey();
      const box = document.getElementById('accountRecoveryKeyBox');
      const copyBtn = document.getElementById('accountCopyRecoveryBtn');
      const status = document.getElementById('accountRecoveryStatus');
      if (res.success && box) {
        box.textContent = res.recoveryKey;
        box.style.display = 'block';
        if (copyBtn) copyBtn.style.display = 'inline-flex';
        if (status) status.textContent = 'Save this recovery key securely. It replaces any previous key.';
        this.showToast('Generated new account recovery key', 'success');
      } else {
        this.showToast(res.message, 'error');
      }
    });

    document.getElementById('accountCopyRecoveryBtn')?.addEventListener('click', () => {
      const code = document.getElementById('accountRecoveryKeyBox')?.textContent || '';
      if (code) {
        navigator.clipboard.writeText(code).then(() => this.showToast('Recovery key copied', 'success'));
      }
    });

    document.getElementById('accountDeleteForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const pass = document.getElementById('accountDeletePassword')?.value || '';
      if (!pass) return;
      this.showConfirmModal({
        title: 'Delete Account Permanently',
        message: 'Are you sure you want to delete your account and sign out? This cannot be undone.',
        okText: 'Delete Account',
        isDanger: true,
        onConfirm: async () => {
          const res = await this.auth.deleteAccount(pass);
          if (res.success) {
            document.getElementById('accountDeleteForm')?.reset();
            accountModal?.classList.remove('open');
            this.showToast('Account deleted', 'info');
          } else {
            this.showToast(res.message || 'Account deletion failed', 'error');
          }
        }
      });
    });

    document.getElementById('accountSignOutBtn')?.addEventListener('click', async () => {
      accountModal?.classList.remove('open');
      await this.auth.logout();
      this.showToast('Signed out of session');
    });
  }

  syncAccountAvatarPreview(user) {
    const preview = document.getElementById('accountAvatarPreview');
    const initialsEl = document.getElementById('accountAvatarInitials');
    const hasCustom = Boolean(user?.avatar);
    if (preview && initialsEl) {
      if (hasCustom) {
        preview.src = user.avatar;
        preview.style.display = 'block';
        initialsEl.style.display = 'none';
      } else {
        preview.style.display = 'none';
        initialsEl.style.display = 'flex';
        const initials = (user?.name || 'U').split(/\s+/).map(p => p[0]).join('').slice(0, 2).toUpperCase();
        initialsEl.textContent = initials || 'U';
      }
    }
  }

  async renderAccountSessions() {
    const listEl = document.getElementById('accountSessionsList');
    if (!listEl) return;
    listEl.innerHTML = '<div class="modal-subtitle-muted">Loading active sessions...</div>';
    const res = await this.auth.listSessions();
    const sessions = res.sessions || [];
    listEl.innerHTML = '';
    if (!sessions.length) {
      listEl.innerHTML = '<div class="modal-subtitle-muted">No active sessions found.</div>';
      return;
    }
    sessions.forEach(s => {
      const row = document.createElement('div');
      row.className = 'session-row';
      const created = new Date(s.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
      row.innerHTML = `
        <div>
          <div style="font-weight:600; color:var(--text-main);">${this.escapeHtml(s.userAgent || 'Browser Session')} ${s.isCurrent ? '<span class="status-pill-green">Current</span>' : ''}</div>
          <div class="modal-subtitle-muted">Signed in ${this.escapeHtml(created)}</div>
        </div>
        ${!s.isCurrent ? '<button type="button" class="btn-cancel revoke-ses-btn" style="height:24px; font-size:11px; padding:0 8px; color:var(--danger);">Revoke</button>' : ''}
      `;
      row.querySelector('.revoke-ses-btn')?.addEventListener('click', async () => {
        const r = await this.auth.revokeSession(s.id);
        if (r.success) {
          this.showToast('Session revoked');
          this.renderAccountSessions();
        }
      });
      listEl.appendChild(row);
    });
  }

  async openAccountModal() {
    const user = this.auth.currentUser;
    if (!user) return;
    const modal = document.getElementById('accountModal');
    if (!modal) return;

    this.switchAccountTab?.('profile');
    this.syncAccountAvatarPreview(user);

    const headerName = document.getElementById('accountHeaderName');
    if (headerName) headerName.textContent = user.name || 'Academic User';

    const tierBadge = document.getElementById('accountTierBadge');
    if (tierBadge) tierBadge.innerHTML = user.isStudent ? `${ICONS.academic} Student Unlimited (.edu)` : 'Standard Account';

    const tierHint = document.getElementById('accountTierHint');
    if (tierHint) {
      tierHint.textContent = user.isStudent
        ? `Verified academic email (${user.email}) — Unlimited projects & collaborators enabled.`
        : 'Use a .edu, .ac.*, or .edu.bd email to unlock verified Academic Student Pro status.';
    }

    const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
    setVal('accountNameInput', user.name);
    setVal('accountEmailInput', user.email);
    setVal('accountInstitutionInput', user.institution);
    setVal('accountDepartmentInput', user.department);
    setVal('accountRoleInput', user.roleTitle);
    setVal('accountOrcidInput', user.orcid);

    const metaSummary = document.getElementById('accountMetaSummary');
    if (metaSummary) {
      let projCount = 1;
      try {
        const list = await this.fileManager.listProjects();
        projCount = list.length;
      } catch {}
      const joined = user.createdAt ? new Date(user.createdAt).toLocaleDateString() : 'Active session';
      metaSummary.textContent = `Account: ${user.email} · Created: ${joined} · Server Projects: ${projCount}`;
    }

    const recStatus = document.getElementById('accountRecoveryStatus');
    const recBox = document.getElementById('accountRecoveryKeyBox');
    const copyBtn = document.getElementById('accountCopyRecoveryBtn');
    if (recBox) recBox.style.display = 'none';
    if (copyBtn) copyBtn.style.display = 'none';
    if (recStatus) {
      recStatus.textContent = user.hasRecoveryKey
        ? 'Recovery key is configured on your account. Click Generate New Key to rotate it.'
        : 'Generate an offline recovery key to reset your password if forgotten.';
    }

    modal.classList.add('open');
  }

  // --- ACADEMIC RESOURCES & BIBLIOGRAPHY HUB ---
  bindAcademicResourcesEvents() {
    const modal = document.getElementById('academicResourcesModal');
    const tabBib = document.getElementById('acadTabBib');
    const tabLabels = document.getElementById('acadTabLabels');
    const tabSnippets = document.getElementById('acadTabSnippets');
    const paneBib = document.getElementById('acadPaneBib');
    const paneLabels = document.getElementById('acadPaneLabels');
    const paneSnippets = document.getElementById('acadPaneSnippets');

    const switchAcadTab = (which) => {
      [tabBib, tabLabels, tabSnippets].forEach(t => t?.classList.remove('active'));
      [paneBib, paneLabels, paneSnippets].forEach(p => { if (p) p.style.display = 'none'; });
      if (which === 'bib') {
        tabBib?.classList.add('active');
        if (paneBib) paneBib.style.display = 'flex';
        this.renderProjectBibList();
      } else if (which === 'labels') {
        tabLabels?.classList.add('active');
        if (paneLabels) paneLabels.style.display = 'flex';
        this.renderProjectLabelsList();
      } else {
        tabSnippets?.classList.add('active');
        if (paneSnippets) paneSnippets.style.display = 'flex';
        this.renderAcademicSnippets();
      }
    };

    document.getElementById('closeAcademicModalBtn')?.addEventListener('click', () => {
      modal?.classList.remove('open');
      this.activateEditorNavTab();
    });
    tabBib?.addEventListener('click', () => switchAcadTab('bib'));
    tabLabels?.addEventListener('click', () => switchAcadTab('labels'));
    tabSnippets?.addEventListener('click', () => switchAcadTab('snippets'));

    document.getElementById('acadToggleManualBtn')?.addEventListener('click', () => {
      const form = document.getElementById('acadManualForm');
      if (form) form.style.display = form.style.display === 'none' ? 'block' : 'none';
    });

    const runSearch = async () => {
      const q = document.getElementById('acadSearchInput')?.value.trim() || '';
      const resultsBox = document.getElementById('acadSearchResults');
      if (!q || !resultsBox) return;
      resultsBox.style.display = 'block';
      resultsBox.innerHTML = '<div class="modal-subtitle-muted">Searching DOI / arXiv / CrossRef...</div>';

      try {
        const res = await searchAcademicLiterature(q);
        if (!res.success || !res.results?.length) {
          resultsBox.innerHTML = `<div class="modal-subtitle-muted" style="color:var(--danger);">${this.escapeHtml(res.message || 'No matching citations found.')}</div>`;
          return;
        }
        resultsBox.innerHTML = '';
        res.results.forEach(item => {
          const card = document.createElement('div');
          card.className = 'acad-item-card';
          card.style.marginBottom = '6px';
          card.innerHTML = `
            <div class="surface-box-row" style="margin-bottom:0;">
              <strong style="font-size:12px; color:var(--text-main);">${this.escapeHtml(item.title)}</strong>
              <span class="status-pill-green">${this.escapeHtml(res.source || 'Lookup')}</span>
            </div>
            <div class="modal-subtitle-muted">${this.escapeHtml(item.author)} (${this.escapeHtml(item.year)}) · ${this.escapeHtml(item.venue)}</div>
            <div class="inline-input-row" style="margin-top:4px;">
              <button type="button" class="btn-accept-diff add-bib-btn" style="height:24px; font-size:11px; padding:0 10px;">+ Add to .bib</button>
              <button type="button" class="btn-secondary add-cite-btn" style="height:24px; font-size:11px; padding:0 10px;">Add &amp; Insert \\cite{${this.escapeHtml(item.key)}}</button>
              <button type="button" class="btn-cancel copy-bib-btn" style="height:24px; font-size:11px; padding:0 10px;">Copy BibTeX</button>
            </div>
          `;
          card.querySelector('.add-bib-btn')?.addEventListener('click', () => {
            this.appendBibtexEntry(item.key, item.bibtex);
          });
          card.querySelector('.add-cite-btn')?.addEventListener('click', () => {
            this.appendBibtexEntry(item.key, item.bibtex);
            this.editor?.insertSnippet(`\\cite{${item.key}}`);
            modal?.classList.remove('open');
            this.activateEditorNavTab();
            this.showToast(`Added & inserted \\cite{${item.key}}`, 'success');
          });
          card.querySelector('.copy-bib-btn')?.addEventListener('click', () => {
            navigator.clipboard.writeText(item.bibtex).then(() => this.showToast('BibTeX copied'));
          });
          resultsBox.appendChild(card);
        });
      } catch (err) {
        resultsBox.innerHTML = `<div class="modal-subtitle-muted" style="color:var(--danger);">${this.escapeHtml(err.message)}</div>`;
      }
    };

    document.getElementById('acadSearchBtn')?.addEventListener('click', runSearch);
    document.getElementById('acadSearchInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        runSearch();
      }
    });

    document.getElementById('acadManualForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const bibtex = buildManualBibtex({
        type: document.getElementById('manualBibType')?.value,
        key: document.getElementById('manualBibKey')?.value.trim(),
        author: document.getElementById('manualBibAuthor')?.value.trim(),
        title: document.getElementById('manualBibTitle')?.value.trim(),
        venue: document.getElementById('manualBibVenue')?.value.trim(),
        year: document.getElementById('manualBibYear')?.value.trim(),
        pages: document.getElementById('manualBibPages')?.value.trim()
      });
      const key = document.getElementById('manualBibKey')?.value.trim();
      this.appendBibtexEntry(key, bibtex);
      document.getElementById('acadManualForm')?.reset();
      const form = document.getElementById('acadManualForm');
      if (form) form.style.display = 'none';
    });

    document.getElementById('acadProjectBibFilter')?.addEventListener('input', () => this.renderProjectBibList());
    document.getElementById('acadLabelFilter')?.addEventListener('input', () => this.renderProjectLabelsList());
    document.getElementById('acadLabelsPrefixSelect')?.addEventListener('change', () => this.renderProjectLabelsList());
    document.getElementById('acadSnippetCatSelect')?.addEventListener('change', () => this.renderAcademicSnippets());
  }

  appendBibtexEntry(key, bibtexText) {
    if (this.fileManager.isReadOnly()) {
      this.showToast('Read-only project: cannot modify bibliography', 'error');
      return;
    }
    const files = this.fileManager.getFiles();
    const targetBib = Object.keys(files).find(f => f.endsWith('.bib')) || 'references.bib';
    if (!(targetBib in files)) {
      this.fileManager.addFile(targetBib, '% BibTeX Bibliography\n\n' + bibtexText + '\n');
    } else {
      const existing = files[targetBib] || '';
      if (key && existing.includes(`{${key},`)) {
        this.showToast(`Citation key "${key}" already exists in ${targetBib}`, 'info');
        return;
      }
      const updated = (existing.trimEnd() + '\n\n' + bibtexText.trim() + '\n').trimStart();
      this.fileManager.setFileContent(targetBib, updated);
      if (this.fileManager.activeFile === targetBib && this.editor) {
        this.editor.openFile(targetBib, updated);
      }
    }
    this.updateWordCount();
    this.renderProjectBibList();
    this.showToast(`Saved @${key} to ${targetBib}`, 'success');
  }

  openAcademicResourcesModal() {
    const modal = document.getElementById('academicResourcesModal');
    if (!modal) return;
    modal.classList.add('open');
    this.renderProjectBibList();
    this.renderProjectLabelsList();
    this.renderAcademicSnippets();
  }

  renderProjectBibList() {
    const listEl = document.getElementById('acadProjectBibList');
    const countEl = document.getElementById('acadBibCount');
    const q = (document.getElementById('acadProjectBibFilter')?.value || '').trim().toLowerCase();
    if (!listEl) return;

    const entries = this.fileManager.getBibEntries();
    if (countEl) countEl.textContent = String(entries.length);

    const filtered = entries.filter(e =>
      !q || e.key.toLowerCase().includes(q) || e.title.toLowerCase().includes(q) || e.author.toLowerCase().includes(q)
    );

    listEl.innerHTML = '';
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="modal-subtitle-muted">No matching bibliography entries found in project .bib files.</div>';
      return;
    }

    filtered.forEach(entry => {
      const card = document.createElement('div');
      card.className = 'acad-item-card';
      card.innerHTML = `
        <div class="surface-box-row" style="margin-bottom:0;">
          <div>
            <code style="font-weight:700; color:var(--primary);">@${this.escapeHtml(entry.key)}</code>
            <span class="template-badge">${this.escapeHtml(entry.type)}</span>
          </div>
          <div class="inline-input-row">
            <button type="button" class="btn-accept-diff insert-cite-btn" style="height:24px; font-size:11px; padding:0 10px;">Insert \\cite{}</button>
            <button type="button" class="btn-cancel del-bib-btn" style="height:24px; font-size:11px; padding:0 8px; color:var(--danger);">Remove</button>
          </div>
        </div>
        <div style="font-size:12px; font-weight:600; color:var(--text-main);">${this.escapeHtml(entry.title)}</div>
        <div class="modal-subtitle-muted">${this.escapeHtml(entry.author)} ${entry.year ? `(${this.escapeHtml(entry.year)})` : ''} ${entry.journal ? `· ${this.escapeHtml(entry.journal)}` : ''}</div>
      `;
      card.querySelector('.insert-cite-btn')?.addEventListener('click', () => {
        this.editor?.insertSnippet(`\\cite{${entry.key}}`);
        document.getElementById('academicResourcesModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.showToast(`Inserted \\cite{${entry.key}}`);
      });
      card.querySelector('.del-bib-btn')?.addEventListener('click', () => {
        if (this.fileManager.isReadOnly()) {
          this.showToast('Read-only project: cannot edit bibliography', 'error');
          return;
        }
        const files = this.fileManager.getFiles();
        for (const bibFile of Object.keys(files).filter(f => f.endsWith('.bib'))) {
          const updated = removeBibEntryByKey(files[bibFile], entry.key);
          this.fileManager.setFileContent(bibFile, updated);
          if (this.fileManager.activeFile === bibFile && this.editor) {
            this.editor.openFile(bibFile, updated);
          }
        }
        this.updateWordCount();
        this.renderProjectBibList();
        this.showToast(`Removed ${entry.key}`);
      });
      listEl.appendChild(card);
    });
  }

  renderProjectLabelsList() {
    const listEl = document.getElementById('acadLabelsList');
    if (!listEl) return;
    const query = (document.getElementById('acadLabelFilter')?.value || '').trim().toLowerCase();
    const prefix = document.getElementById('acadLabelsPrefixSelect')?.value || 'all';

    const files = this.fileManager.getFiles();
    const items = [];
    for (const [file, content] of Object.entries(files)) {
      if (!file.endsWith('.tex') || typeof content !== 'string') continue;
      const lines = content.split('\n');
      lines.forEach((lineText, idx) => {
        for (const m of lineText.matchAll(/\\label\{([^}]+)\}/g)) {
          items.push({ label: m[1].trim(), file, line: idx + 1 });
        }
      });
    }

    const filtered = items.filter(it => {
      const matchQuery = !query || it.label.toLowerCase().includes(query) || it.file.toLowerCase().includes(query);
      const matchPrefix = prefix === 'all' || it.label.startsWith(prefix);
      return matchQuery && matchPrefix;
    });

    listEl.innerHTML = '';
    if (filtered.length === 0) {
      listEl.innerHTML = '<div class="modal-subtitle-muted">No matching \\label{...} anchors found in this project.</div>';
      return;
    }

    filtered.forEach(it => {
      const isEq = it.label.startsWith('eq:');
      const card = document.createElement('div');
      card.className = 'acad-item-card';
      card.innerHTML = `
        <div class="surface-box-row" style="margin-bottom:0;">
          <div>
            <code style="font-weight:700; color:var(--accent);">${this.escapeHtml(it.label)}</code>
            <span class="modal-subtitle-muted" style="margin-left:8px;">${this.escapeHtml(it.file)}:${it.line}</span>
          </div>
          <div class="inline-input-row">
            <button type="button" class="btn-accept-diff ins-ref-btn" style="height:24px; font-size:11px; padding:0 10px;">Insert ${isEq ? '\\eqref' : '\\ref'}</button>
            <button type="button" class="btn-secondary jump-lbl-btn" style="height:24px; font-size:11px; padding:0 10px;">Jump</button>
          </div>
        </div>
      `;
      card.querySelector('.ins-ref-btn')?.addEventListener('click', () => {
        const cmd = isEq ? `\\eqref{${it.label}}` : `\\ref{${it.label}}`;
        this.editor?.insertSnippet(cmd);
        document.getElementById('academicResourcesModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.showToast(`Inserted ${cmd}`);
      });
      card.querySelector('.jump-lbl-btn')?.addEventListener('click', () => {
        document.getElementById('academicResourcesModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.fileManager.setActiveFile(it.file);
        setTimeout(() => this.editor?.jumpToLine(it.line), 60);
      });
      listEl.appendChild(card);
    });
  }

  renderAcademicSnippets() {
    const gridEl = document.getElementById('acadSnippetsGrid');
    if (!gridEl) return;
    const cat = document.getElementById('acadSnippetCatSelect')?.value || 'all';
    const items = ACADEMIC_SNIPPETS.filter(s => cat === 'all' || s.category === cat);

    gridEl.innerHTML = '';
    items.forEach(snip => {
      const card = document.createElement('div');
      card.className = 'acad-item-card';
      card.innerHTML = `
        <div class="surface-box-row" style="margin-bottom:0;">
          <div>
            <strong style="font-size:12.5px; color:var(--text-main);">${this.escapeHtml(snip.title)}</strong>
            <span class="template-badge">${this.escapeHtml(snip.category)}</span>
          </div>
          <button type="button" class="btn-accept-diff ins-snip-btn" style="height:26px; font-size:11.5px; padding:0 12px;">Insert at Cursor</button>
        </div>
        <div class="modal-subtitle-muted">${this.escapeHtml(snip.description)}</div>
        <pre class="acad-snippet-pre">${this.escapeHtml(snip.code)}</pre>
      `;
      card.querySelector('.ins-snip-btn')?.addEventListener('click', () => {
        this.editor?.insertSnippet(snip.code + '\n');
        document.getElementById('academicResourcesModal')?.classList.remove('open');
        this.activateEditorNavTab();
        this.showToast(`Inserted ${snip.title}`);
      });
      gridEl.appendChild(card);
    });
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
