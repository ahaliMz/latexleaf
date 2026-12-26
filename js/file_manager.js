// File Manager - Persistent Multi-Project Virtual Filesystem, Sync, History, Reviews & PKZip Exporter

import { TEMPLATES, personalizeTemplateFiles } from './templates.js';

export class FileManager {
  constructor() {
    this.storageKey = 'latexleaf_workspace_v2';
    this.activeIdKey = 'latexleaf_active_project_v2';
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem('latexleaf_active_project');
        localStorage.removeItem('latexleaf_active_project_id');
      }
    } catch {}
    this.clientId = 'cli_' + Math.random().toString(36).slice(2, 10);
    this.project = null;
    this.activeFile = 'main.tex';
    this.openTabs = ['main.tex'];
    this.saveTimer = null;
    this.eventSource = null;
    this.authToken = null;
    this.shareToken = '';
    this.accessRole = 'owner';
    this.lastLocalEditAt = 0;
    this.listeners = {
      onFileChanged: [],
      onTreeChanged: [],
      onActiveFileChanged: [],
      onTabsChanged: [],
      onSaveStatus: []
    };
    this.lastWorkspaceError = null;

    this.initLocalFallback();
  }

  setCredentials(authToken = null, shareToken = '') {
    this.authToken = authToken || null;
    if (shareToken !== undefined && shareToken !== null) {
      this.shareToken = shareToken;
    }
  }

  isReadOnly() {
    return this.accessRole === 'view';
  }

  buildHeaders(extra = {}) {
    const h = { ...extra };
    if (this.authToken) h.Authorization = `Bearer ${this.authToken}`;
    if (this.shareToken) h['X-Share-Token'] = this.shareToken;
    return h;
  }

  initLocalFallback() {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(this.storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed?.files && Object.keys(parsed.files).length > 0) {
            this.applyLoadedProject(parsed, false);
            return;
          }
        }
      }
    } catch {}

    this.loadTemplate('blank', false);
  }

  applyLoadedProject(proj, notify = true) {
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    this.project = proj;
    if (!this.project.comments) this.project.comments = [];
    if (!this.project.collaborators) this.project.collaborators = [];
    if (!this.project.history) this.project.history = [];

    const files = this.project.files || {};
    const desiredActive = this.project.activeFile || this.project.mainFile || Object.keys(files)[0] || 'main.tex';
    this.activeFile = desiredActive in files ? desiredActive : (Object.keys(files)[0] || 'main.tex');

    const tabs = Array.isArray(this.project.openTabs) ? this.project.openTabs.filter(t => t in files) : [];
    if (!tabs.includes(this.activeFile) && this.activeFile in files) {
      tabs.unshift(this.activeFile);
    }
    this.openTabs = tabs.length > 0 ? tabs : [this.activeFile];

    if (typeof localStorage !== 'undefined' && this.project.id) {
      localStorage.setItem(this.activeIdKey, this.project.id);
      localStorage.setItem(this.storageKey, JSON.stringify(this.project));
    }

    if (notify) this.notifyAll();
  }

  async initServerWorkspace(requestedProjectId = null, authToken = null, shareToken = '', currentUser = null, startFresh = false) {
    this.setCredentials(authToken, shareToken);
    this.lastWorkspaceError = null;
    if (typeof fetch === 'undefined') return this.project;

    const isGuestSession = !this.authToken && !this.shareToken && !requestedProjectId;
    if (isGuestSession) {
      this.accessRole = 'owner';
      if (startFresh) {
        try {
          if (typeof localStorage !== 'undefined') {
            localStorage.removeItem(this.storageKey);
            localStorage.removeItem(this.activeIdKey);
          }
        } catch {}
        this.project = null;
        this.loadTemplate('blank', false);
      } else {
        this.initLocalFallback();
      }
      if (this.project) {
        this.project.isLocalDraft = true;
        this.save(false);
      }
      this.emit('onSaveStatus', 'Local Draft');
      return this.project;
    }

    const targetId = requestedProjectId || (typeof localStorage !== 'undefined' ? localStorage.getItem(this.activeIdKey) : null);

    try {
      if (targetId) {
        const qs = this.shareToken ? `?token=${encodeURIComponent(this.shareToken)}` : '';
        const res = await fetch(`/api/projects/${encodeURIComponent(targetId)}${qs}`, {
          headers: this.buildHeaders(),
          credentials: 'same-origin'
        });
        if (res.ok) {
          const data = await res.json();
          if (data.project) {
            this.accessRole = data.accessRole || 'owner';
            data.project.isLocalDraft = false;
            this.applyLoadedProject(data.project, true);
            return this.project;
          }
        } else if (requestedProjectId && (res.status === 403 || res.status === 404)) {
          const errData = await res.json().catch(() => ({}));
          this.lastWorkspaceError = errData.error || (res.status === 403
            ? 'Access denied to shared project. Sign in or check your share link token.'
            : 'Requested project was not found.');
        }
      }

      if (this.authToken) {
        const listRes = await fetch('/api/projects', { headers: this.buildHeaders(), credentials: 'same-origin' });
        if (listRes.ok) {
          const listData = await listRes.json();
          if (Array.isArray(listData.projects) && listData.projects.length > 0) {
            const firstId = listData.projects[0].id;
            const getRes = await fetch(`/api/projects/${encodeURIComponent(firstId)}`, {
              headers: this.buildHeaders(),
              credentials: 'same-origin'
            });
            if (getRes.ok) {
              const getData = await getRes.json();
              if (getData.project) {
                this.accessRole = getData.accessRole || 'owner';
                getData.project.isLocalDraft = false;
                this.applyLoadedProject(getData.project, true);
                return this.project;
              }
            }
          }
        }

        // First-time workspace bootstrap for signed-in user: clean starter document
        const tmpl = TEMPLATES.blank;
        return await this.createProjectOnServer({
          name: 'Untitled.tex',
          templateId: tmpl.id,
          engine: 'pdflatex',
          mainFile: 'main.tex',
          activeFile: 'main.tex',
          files: personalizeTemplateFiles(tmpl.files, currentUser)
        }, authToken);
      }

      this.accessRole = 'owner';
      this.initLocalFallback();
      if (this.project) this.project.isLocalDraft = true;
      this.emit('onSaveStatus', 'Local Draft');
      return this.project;
    } catch (e) {
      console.warn('Server workspace unavailable, using local storage:', e.message);
      return this.project;
    }
  }

  async listProjects() {
    const res = await fetch('/api/projects', { headers: this.buildHeaders() });
    if (!res.ok) throw new Error('Failed to load projects');
    const data = await res.json();
    return data.projects || [];
  }

  async createProjectOnServer(payload, authToken = null) {
    if (authToken) this.authToken = authToken;
    const res = await fetch('/api/projects', {
      method: 'POST',
      headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error('Failed to create project');
    const data = await res.json();
    this.accessRole = data.accessRole || 'owner';
    this.applyLoadedProject(data.project, true);
    return data.project;
  }

  async createFromTemplate(templateKey, customName = null, authToken = null, currentUser = null) {
    const tmpl = TEMPLATES[templateKey] || TEMPLATES.blank;
    const personalizedFiles = personalizeTemplateFiles(tmpl.files, currentUser);
    if (!this.authToken && !authToken) {
      this.loadTemplate(templateKey, false);
      if (customName?.trim()) this.project.name = customName.trim();
      this.project.files = personalizedFiles;
      this.project.isLocalDraft = true;
      this.save(true);
      this.notifyAll();
      return this.project;
    }
    return await this.createProjectOnServer({
      name: (customName || '').trim() || tmpl.name,
      templateId: tmpl.id,
      engine: templateKey === 'bubt_thesis' ? 'xelatex' : 'pdflatex',
      mainFile: 'main.tex',
      activeFile: tmpl.activeFile || 'main.tex',
      files: personalizedFiles
    }, authToken);
  }

  async switchProject(projectId) {
    const qs = this.shareToken ? `?token=${encodeURIComponent(this.shareToken)}` : '';
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}${qs}`, {
      headers: this.buildHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Project not found');
    this.accessRole = data.accessRole || 'owner';
    this.applyLoadedProject(data.project, true);
    return data.project;
  }

  async deleteProjectOnServer(projectId) {
    const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`, {
      method: 'DELETE',
      headers: this.buildHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to delete project');
    return true;
  }

  save(immediate = false) {
    if (!this.project || this.isReadOnly()) return;
    this.project.activeFile = this.activeFile;
    this.project.openTabs = this.openTabs;
    this.project.updatedAt = Date.now();

    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey, JSON.stringify(this.project));
        if (this.project.id) localStorage.setItem(this.activeIdKey, this.project.id);
      }
    } catch {}

    if (typeof fetch === 'undefined' || !this.project.id || this.project.isLocalDraft) {
      if (this.project.isLocalDraft) this.emit('onSaveStatus', 'Local Draft');
      return;
    }

    const snapProject = JSON.parse(JSON.stringify(this.project));
    const targetId = snapProject.id;

    const pushToServer = async () => {
      if (this.project?.id !== targetId || this.isReadOnly()) return;
      this.emit('onSaveStatus', 'Saving...');
      try {
        const qs = this.shareToken ? `?token=${encodeURIComponent(this.shareToken)}` : '';
        const res = await fetch(`/api/projects/${encodeURIComponent(targetId)}${qs}`, {
          method: 'PUT',
          headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({ ...snapProject, _clientId: this.clientId })
        });
        if (res.ok) {
          const data = await res.json();
          if (data.project?.shareToken && this.project?.id === targetId) {
            this.project.shareToken = data.project.shareToken;
          }
          this.emit('onSaveStatus', 'Saved');
        } else {
          this.emit('onSaveStatus', res.status === 403 ? 'Read-Only' : 'Save failed');
        }
      } catch {
        this.emit('onSaveStatus', 'Offline (local)');
      }
    };

    if (immediate) {
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = null;
      pushToServer();
    } else {
      this.emit('onSaveStatus', 'Saving...');
      if (this.saveTimer) clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(pushToServer, 450);
    }
  }

  connectLiveSync(user, { onPresence, onRemoteUpdate, onCollaboratorsUpdate }) {
    if (typeof EventSource === 'undefined' || !this.project?.id || this.project.isLocalDraft) return;
    if (this.eventSource) {
      this.eventSource.close();
      this.eventSource = null;
    }

    const params = new URLSearchParams({
      projectId: this.project.id,
      clientId: this.clientId,
      name: user?.name || 'Guest Author',
      email: user?.email || ''
    });
    if (this.shareToken) params.set('token', this.shareToken);
    if (this.authToken) params.set('authToken', this.authToken);

    const es = new EventSource(`/api/events?${params.toString()}`);
    this.eventSource = es;

    es.addEventListener('presence', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (onPresence) onPresence(data.members || []);
      } catch {}
    });

    es.addEventListener('project_updated', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data.projectId === this.project?.id && data.clientId !== this.clientId) {
          const remoteFiles = data.files || {};
          const localFiles = this.project.files || {};
          const editingActiveRecently = (Date.now() - this.lastLocalEditAt) < 900;
          const changedPaths = [];

          for (const [k, v] of Object.entries(remoteFiles)) {
            if (k === this.activeFile && editingActiveRecently) continue;
            if (localFiles[k] !== v) {
              localFiles[k] = v;
              changedPaths.push(k);
            }
          }
          for (const k of Object.keys(localFiles)) {
            if (!(k in remoteFiles) && !(k === this.activeFile && editingActiveRecently)) {
              delete localFiles[k];
              changedPaths.push(k);
            }
          }

          this.project.name = data.name || this.project.name;
          this.project.engine = data.engine || this.project.engine;
          this.project.mainFile = data.mainFile || this.project.mainFile;
          if (data.shareAccess) this.project.shareAccess = data.shareAccess;
          this.project.comments = data.comments || this.project.comments;
          this.project.history = data.history || this.project.history;
          this.project.collaborators = data.collaborators || this.project.collaborators;
          if (onRemoteUpdate) onRemoteUpdate({ ...data, changedPaths });
        }
      } catch {}
    });

    es.addEventListener('collaborators_updated', (e) => {
      try {
        const data = JSON.parse(e.data);
        if (this.project) this.project.collaborators = data.collaborators || [];
        if (onCollaboratorsUpdate) onCollaboratorsUpdate(this.project.collaborators);
      } catch {}
    });
  }

  sendPresence(file, line) {
    if (typeof fetch === 'undefined' || !this.project?.id) return;
    fetch('/api/presence', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        projectId: this.project.id,
        clientId: this.clientId,
        file,
        line
      })
    }).catch(() => {});
  }

  async addCollaborator(email, role = 'edit') {
    if (!this.project?.id) throw new Error('No active project');
    const res = await fetch(`/api/projects/${encodeURIComponent(this.project.id)}/collaborators`, {
      method: 'POST',
      headers: this.buildHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ email, role })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to add collaborator');
    this.project.collaborators = data.collaborators;
    this.save(true);
    return data.collaborators;
  }

  async removeCollaborator(email) {
    if (!this.project?.id) throw new Error('No active project');
    const res = await fetch(`/api/projects/${encodeURIComponent(this.project.id)}/collaborators/${encodeURIComponent(email)}`, {
      method: 'DELETE',
      headers: this.buildHeaders()
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Failed to remove collaborator');
    this.project.collaborators = data.collaborators;
    this.save(true);
    return data.collaborators;
  }

  loadTemplate(templateKey, persist = true) {
    if (persist && this.isReadOnly()) {
      throw new Error('Read-only project: cannot replace template.');
    }
    const tmpl = TEMPLATES[templateKey] || TEMPLATES.blank;
    const prev = this.project || {};

    this.project = {
      id: prev.id || ('proj_' + Date.now()),
      isLocalDraft: prev.isLocalDraft ?? (!this.authToken && !this.shareToken),
      name: tmpl.name,
      templateId: tmpl.id,
      engine: templateKey === 'bubt_thesis' ? 'xelatex' : 'pdflatex',
      mainFile: 'main.tex',
      ownerId: prev.ownerId ?? null,
      ownerName: prev.ownerName || 'Author',
      ownerEmail: prev.ownerEmail || '',
      shareToken: prev.shareToken,
      shareAccess: prev.shareAccess || 'edit',
      collaborators: prev.collaborators || [],
      comments: [],
      history: [
        {
          id: 'snap_' + Date.now(),
          timestamp: Date.now(),
          title: `Loaded Template: ${tmpl.name}`,
          author: prev.ownerName || 'Author',
          files: JSON.parse(JSON.stringify(tmpl.files))
        }
      ],
      files: JSON.parse(JSON.stringify(tmpl.files))
    };
    this.activeFile = tmpl.activeFile || 'main.tex';
    this.openTabs = [this.activeFile];
    if (persist) {
      this.save(true);
      this.notifyAll();
    }
  }

  getFiles() {
    return this.project ? this.project.files : {};
  }

  getFile(path) {
    if (!this.project?.files) return '';
    return typeof this.project.files[path] === 'string' ? this.project.files[path] : '';
  }

  setFileContent(path, content, skipSave = false) {
    if (!this.project?.files || this.isReadOnly()) return;
    this.lastLocalEditAt = Date.now();
    this.project.files[path] = content;
    if (!skipSave) this.save();
    this.emit('onFileChanged', { path, content });
  }

  addFile(rawPath, content = null) {
    if (this.isReadOnly()) throw new Error('Read-only project: cannot add files.');
    if (!this.project?.files) return;
    let filePath = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!filePath) return;
    if (!/\.(tex|bib|sty|cls|txt|md|png|jpg|jpeg|svg|pdf)$/i.test(filePath)) {
      filePath += '.tex';
    }
    if (filePath in this.project.files) {
      throw new Error(`File "${filePath}" already exists.`);
    }
    if (content === null) {
      if (filePath.endsWith('.bib')) {
        content = `% BibTeX Bibliography Database\n@article{reference1,\n  author  = {Author, A.},\n  title   = {Article Title},\n  journal = {Journal Name},\n  year    = {2025}\n}\n`;
      } else if (filePath.endsWith('.cls') || filePath.endsWith('.sty')) {
        content = `% LaTeX Package / Class File\n\\ProvidesPackage{${filePath.replace(/\.[^/.]+$/, '')}}\n`;
      } else {
        content = '% New LaTeX file\n';
      }
    }
    this.project.files[filePath] = content;
    this.openTab(filePath);
    this.save(true);
    this.emit('onTreeChanged', this.getFiles());
  }

  addFolder(folderName) {
    if (this.isReadOnly()) throw new Error('Read-only project: cannot add folders.');
    const folder = folderName.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    if (!folder) return;
    const marker = `${folder}/.gitkeep`;
    if (!(marker in this.project.files)) {
      this.project.files[marker] = '';
      this.save(true);
      this.emit('onTreeChanged', this.getFiles());
    }
  }

  renameFolder(oldFolder, newFolder) {
    if (this.isReadOnly()) throw new Error('Read-only project: cannot rename folders.');
    const cleanOld = String(oldFolder || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const cleanNew = String(newFolder || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!cleanOld || !cleanNew || cleanOld === cleanNew) return [];

    const prefix = `${cleanOld}/`;
    const renamedPairs = [];
    for (const key of Object.keys(this.project.files || {})) {
      if (key.startsWith(prefix)) {
        const nextKey = `${cleanNew}/${key.slice(prefix.length)}`;
        if (nextKey in this.project.files) {
          throw new Error(`Target file "${nextKey}" already exists.`);
        }
        renamedPairs.push([key, nextKey]);
      }
    }

    for (const [oldPath, newPath] of renamedPairs) {
      this.project.files[newPath] = this.project.files[oldPath];
      delete this.project.files[oldPath];
      const tabIdx = this.openTabs.indexOf(oldPath);
      if (tabIdx !== -1) this.openTabs[tabIdx] = newPath;
      if (this.activeFile === oldPath) this.activeFile = newPath;
      if (this.project.mainFile === oldPath) this.project.mainFile = newPath;
    }

    this.save(true);
    this.notifyAll();
    return renamedPairs;
  }

  deleteFolder(folderName) {
    if (this.isReadOnly()) throw new Error('Read-only project: cannot delete folders.');
    const cleanFolder = String(folderName || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    if (!cleanFolder) return [];
    const prefix = `${cleanFolder}/`;
    const mainDoc = this.project.mainFile || 'main.tex';
    if (mainDoc.startsWith(prefix)) {
      throw new Error(`Cannot delete folder containing main document "${mainDoc}".`);
    }

    const deletedPaths = [];
    for (const key of Object.keys(this.project.files || {})) {
      if (key.startsWith(prefix)) {
        delete this.project.files[key];
        deletedPaths.push(key);
      }
    }

    this.openTabs = this.openTabs.filter(t => !deletedPaths.includes(t));
    if (deletedPaths.includes(this.activeFile) || this.openTabs.length === 0) {
      this.activeFile = this.openTabs[0] || mainDoc;
      if (!this.openTabs.includes(this.activeFile)) this.openTabs.unshift(this.activeFile);
    }

    this.save(true);
    this.notifyAll();
    return deletedPaths;
  }

  deleteFile(filePath) {
    if (this.isReadOnly()) throw new Error('Read-only project: cannot delete files.');
    if (!this.project?.files || !(filePath in this.project.files)) return;
    if (filePath === (this.project.mainFile || 'main.tex')) {
      throw new Error(`Cannot delete main document "${filePath}"`);
    }
    delete this.project.files[filePath];
    this.closeTab(filePath);
    this.save(true);
    this.emit('onTreeChanged', this.getFiles());
  }

  renameFile(oldPath, newPath) {
    if (this.isReadOnly()) throw new Error('Read-only project: cannot rename files.');
    if (!this.project?.files || !(oldPath in this.project.files)) return;
    const cleanNew = newPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanNew || cleanNew === oldPath) return;
    if (cleanNew in this.project.files) {
      throw new Error(`File "${cleanNew}" already exists.`);
    }
    const content = this.project.files[oldPath];
    delete this.project.files[oldPath];
    this.project.files[cleanNew] = content;

    const tabIdx = this.openTabs.indexOf(oldPath);
    if (tabIdx !== -1) this.openTabs[tabIdx] = cleanNew;
    if (this.activeFile === oldPath) this.activeFile = cleanNew;
    if (this.project.mainFile === oldPath) this.project.mainFile = cleanNew;

    this.save(true);
    this.emit('onTreeChanged', this.getFiles());
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
    this.emit('onActiveFileChanged', { path: this.activeFile, content });
  }

  async uploadFile(fileObj, targetFolder = '') {
    const cleanFolder = String(targetFolder || '').trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
    const filename = cleanFolder ? `${cleanFolder}/${fileObj.name}` : fileObj.name;
    const isText = /\.(tex|bib|sty|cls|txt|md|log)$/i.test(fileObj.name);

    if (isText) {
      const text = await fileObj.text();
      this.addFile(filename, text);
    } else {
      await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => {
          try {
            this.addFile(filename, e.target.result);
            resolve();
          } catch (err) {
            reject(err);
          }
        };
        reader.onerror = reject;
        reader.readAsDataURL(fileObj);
      });
    }
  }

  openTab(filePath) {
    if (!this.openTabs.includes(filePath)) this.openTabs.push(filePath);
    this.setActiveFile(filePath);
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
  }

  closeTab(filePath) {
    const idx = this.openTabs.indexOf(filePath);
    if (idx === -1) return;
    this.openTabs.splice(idx, 1);

    if (this.activeFile === filePath) {
      if (this.openTabs.length > 0) {
        this.setActiveFile(this.openTabs[Math.max(0, idx - 1)]);
      } else {
        const fallback = this.project.mainFile || Object.keys(this.project.files)[0] || 'main.tex';
        this.openTabs = [fallback];
        this.setActiveFile(fallback);
      }
    }
    this.save();
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
  }

  setActiveFile(filePath) {
    if (!this.project?.files) return;
    if (!(filePath in this.project.files)) {
      const main = this.project.mainFile || 'main.tex';
      if (main in this.project.files) filePath = main;
      else {
        const first = Object.keys(this.project.files)[0];
        if (!first) return;
        filePath = first;
      }
    }
    this.activeFile = filePath;
    if (!this.openTabs.includes(filePath)) {
      this.openTabs.push(filePath);
      this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
    }
    this.save();
    this.emit('onActiveFileChanged', { path: filePath, content: this.project.files[filePath] ?? '' });
  }

  duplicateFile(sourcePath) {
    if (!this.project?.files || !(sourcePath in this.project.files)) return;
    const ext = sourcePath.includes('.') ? sourcePath.substring(sourcePath.lastIndexOf('.')) : '.tex';
    const base = sourcePath.substring(0, sourcePath.length - ext.length);
    let newPath = `${base}_copy${ext}`;
    let counter = 1;
    while (newPath in this.project.files) {
      newPath = `${base}_copy${counter++}${ext}`;
    }
    this.addFile(newPath, this.project.files[sourcePath]);
    return newPath;
  }

  downloadSingleFile(filePath) {
    if (!this.project?.files || !(filePath in this.project.files)) return;
    const content = this.project.files[filePath] ?? '';
    let blob;
    if (typeof content === 'string' && content.startsWith('data:')) {
      const b64 = content.split(';base64,')[1];
      const binStr = atob(b64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      blob = new Blob([bytes]);
    } else {
      blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filePath.includes('/') ? filePath.substring(filePath.lastIndexOf('/') + 1) : filePath;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  }

  closeOtherTabs(keepPath) {
    this.openTabs = [keepPath];
    this.setActiveFile(keepPath);
    this.save();
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
  }

  closeTabsToTheRight(refPath) {
    const idx = this.openTabs.indexOf(refPath);
    if (idx !== -1) {
      this.openTabs = this.openTabs.slice(0, idx + 1);
      if (!this.openTabs.includes(this.activeFile)) this.setActiveFile(refPath);
      this.save();
      this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
    }
  }

  closeAllTabs() {
    const main = this.project.mainFile || 'main.tex';
    this.openTabs = [main];
    this.setActiveFile(main);
    this.save();
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
  }

  getProjectStats() {
    const files = this.getFiles();
    let totalWords = 0;
    let totalChars = 0;
    let texCount = 0;
    let bibEntries = 0;
    const filesBreakdown = [];

    for (const [name, content] of Object.entries(files)) {
      if (name.endsWith('.gitkeep')) continue;
      if (typeof content !== 'string') continue;

      let fileWords = 0;
      let fileChars = 0;
      const lineCount = content.startsWith('data:') ? 0 : content.split('\n').length;

      if (name.endsWith('.tex')) {
        texCount++;
        const textOnly = content
          .replace(/%.*$/gm, '')
          .replace(/\\[a-zA-Z*]+(\[[^\]]*\])?(\{([^}]*)\})?/g, '$3')
          .replace(/[{}()\[\]\\$=_#&^~]/g, ' ');
        const words = (textOnly.match(/[\w\u0980-\u09FF]+/g) || []).length;
        fileWords = words;
        fileChars = textOnly.replace(/\s+/g, '').length;
        totalWords += words;
        totalChars += fileChars;
      } else if (name.endsWith('.bib')) {
        const matches = content.match(/@\w+\s*\{/g);
        const count = matches ? matches.length : 0;
        bibEntries += count;
        fileWords = count;
      }

      filesBreakdown.push({
        file: name,
        type: name.endsWith('.tex') ? 'TeX' : name.endsWith('.bib') ? 'Bib' : 'Asset',
        words: fileWords,
        chars: fileChars,
        lines: lineCount
      });
    }

    filesBreakdown.sort((a, b) => b.words - a.words);

    return {
      totalWords,
      totalChars,
      totalFiles: Object.keys(files).filter(f => !f.endsWith('.gitkeep')).length,
      texCount,
      bibEntries,
      filesBreakdown,
      estimatedReadingMinutes: Math.max(1, Math.round(totalWords / 200)),
      estimatedPrintedPages: Math.max(1, Math.ceil(totalWords / 450)),
      engine: this.project.engine || 'pdflatex'
    };
  }

  on(event, callback) {
    if (this.listeners[event]) this.listeners[event].push(callback);
  }

  emit(event, data) {
    if (this.listeners[event]) {
      for (const cb of this.listeners[event]) {
        try { cb(data); } catch (err) { console.error(`Error in listener for ${event}:`, err); }
      }
    }
  }

  notifyAll() {
    this.emit('onTreeChanged', this.getFiles());
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
    this.emit('onActiveFileChanged', { path: this.activeFile, content: this.getFile(this.activeFile) });
  }

  getBibEntries() {
    const bibFiles = Object.entries(this.getFiles()).filter(([n]) => n.endsWith('.bib'));
    const entries = [];

    const readField = (body, re) => {
      const m = re.exec(body);
      if (!m) return '';
      let idx = m.index + m[0].length;
      while (idx < body.length && /\s/.test(body[idx])) idx++;
      const ch = body[idx];
      if (ch === '{') {
        let depth = 0, start = idx + 1;
        for (let i = idx; i < body.length; i++) {
          if (body[i] === '{') depth++;
          else if (body[i] === '}') {
            depth--;
            if (depth === 0) return body.slice(start, i).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
          }
        }
      } else if (ch === '"') {
        let start = idx + 1;
        for (let i = start; i < body.length; i++) {
          if (body[i] === '"' && body[i - 1] !== '\\') return body.slice(start, i).replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
        }
      } else {
        const rest = body.slice(idx).match(/^([a-zA-Z0-9_:-]+)/);
        return rest ? rest[1].trim() : '';
      }
      return '';
    };

    for (const [, content] of bibFiles) {
      if (typeof content !== 'string') continue;
      const headRe = /@(\w+)\s*\{\s*([^,\s]+)\s*,/g;
      let match;
      while ((match = headRe.exec(content)) !== null) {
        const type = match[1].toLowerCase();
        const key = match[2].trim();
        let idx = content.indexOf('{', match.index);
        let depth = 0, end = content.length;
        for (; idx < content.length; idx++) {
          if (content[idx] === '{') depth++;
          else if (content[idx] === '}') {
            depth--;
            if (depth === 0) { end = idx; break; }
          }
        }
        const body = content.slice(match.index + match[0].length, end);

        entries.push({
          type,
          key,
          title: readField(body, /(?:^|[\s,])title\s*=\s*/i) || 'No title',
          author: readField(body, /(?:^|[\s,])author\s*=\s*/i) || 'Unknown author',
          year: readField(body, /(?:^|[\s,])year\s*=\s*/i),
          journal: readField(body, /(?:^|[\s,])(?:journal|booktitle|publisher)\s*=\s*/i)
        });
        headRe.lastIndex = end + 1;
      }
    }
    return entries;
  }

  getProjectLabels() {
    const texFiles = Object.entries(this.getFiles()).filter(([n]) => n.endsWith('.tex'));
    const labels = [];

    for (const [filename, content] of texFiles) {
      if (typeof content !== 'string') continue;
      const labelRegex = /\\label\{([^}]+)\}/g;
      let match;
      while ((match = labelRegex.exec(content)) !== null) {
        labels.push({ label: match[1].trim(), file: filename });
      }
    }
    return labels;
  }

  getTexFilesList() {
    return Object.keys(this.getFiles()).filter(n => n.endsWith('.tex'));
  }

  stripTexComments(tex) {
    return tex
      .split('\n')
      .map(line => {
        // Count consecutive backslashes before % (even backslashes means real comment)
        let out = '';
        let bsCount = 0;
        for (let i = 0; i < line.length; i++) {
          if (line[i] === '%' && (bsCount % 2 === 0)) {
            break;
          }
          bsCount = line[i] === '\\' ? bsCount + 1 : 0;
          out += line[i];
        }
        return out.replace(/\s+$/, '');
      })
      .join('\n');
  }

  exportZip({ stripComments = false, suffix = 'source' } = {}) {
    const files = this.getFiles();
    const fileEntries = [];
    const encoder = new TextEncoder();

    for (const [rawPath, rawContent] of Object.entries(files)) {
      if (rawPath.endsWith('.gitkeep')) continue;
      const cleanPath = rawPath.replace(/\\/g, '/');
      let dataBytes;

      if (typeof rawContent === 'string') {
        if (rawContent.startsWith('data:') && rawContent.includes(';base64,')) {
          const b64 = rawContent.split(';base64,')[1];
          const binStr = atob(b64);
          dataBytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) dataBytes[i] = binStr.charCodeAt(i);
        } else {
          const textToWrite = (stripComments && cleanPath.endsWith('.tex'))
            ? this.stripTexComments(rawContent)
            : rawContent;
          dataBytes = encoder.encode(textToWrite);
        }
      } else {
        dataBytes = new Uint8Array(0);
      }

      const pathBytes = encoder.encode(cleanPath);
      const crc = this.computeCRC32(dataBytes);
      fileEntries.push({ path: cleanPath, pathBytes, dataBytes, crc, size: dataBytes.length });
    }

    let localHeadersSize = 0;
    let centralDirSize = 0;
    for (const f of fileEntries) {
      localHeadersSize += 30 + f.pathBytes.length + f.size;
      centralDirSize += 46 + f.pathBytes.length;
    }

    const zipBuffer = new Uint8Array(localHeadersSize + centralDirSize + 22);
    const view = new DataView(zipBuffer.buffer);
    let offset = 0;
    const centralOffsets = [];

    for (const f of fileEntries) {
      centralOffsets.push(offset);
      view.setUint32(offset, 0x04034b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint16(offset + 6, 0, true);
      view.setUint16(offset + 8, 0, true);
      view.setUint16(offset + 10, 0x5421, true);
      view.setUint16(offset + 12, 0x5421, true);
      view.setUint32(offset + 14, f.crc, true);
      view.setUint32(offset + 18, f.size, true);
      view.setUint32(offset + 22, f.size, true);
      view.setUint16(offset + 26, f.pathBytes.length, true);
      view.setUint16(offset + 28, 0, true);
      offset += 30;
      zipBuffer.set(f.pathBytes, offset);
      offset += f.pathBytes.length;
      zipBuffer.set(f.dataBytes, offset);
      offset += f.size;
    }

    const centralDirStartOffset = offset;
    for (let i = 0; i < fileEntries.length; i++) {
      const f = fileEntries[i];
      view.setUint32(offset, 0x02014b50, true);
      view.setUint16(offset + 4, 20, true);
      view.setUint16(offset + 6, 20, true);
      view.setUint16(offset + 8, 0, true);
      view.setUint16(offset + 10, 0, true);
      view.setUint16(offset + 12, 0x5421, true);
      view.setUint16(offset + 14, 0x5421, true);
      view.setUint32(offset + 16, f.crc, true);
      view.setUint32(offset + 20, f.size, true);
      view.setUint32(offset + 24, f.size, true);
      view.setUint16(offset + 28, f.pathBytes.length, true);
      view.setUint16(offset + 30, 0, true);
      view.setUint16(offset + 32, 0, true);
      view.setUint16(offset + 34, 0, true);
      view.setUint16(offset + 36, 0, true);
      view.setUint32(offset + 38, 0, true);
      view.setUint32(offset + 42, centralOffsets[i], true);
      offset += 46;
      zipBuffer.set(f.pathBytes, offset);
      offset += f.pathBytes.length;
    }

    view.setUint32(offset, 0x06054b50, true);
    view.setUint16(offset + 4, 0, true);
    view.setUint16(offset + 6, 0, true);
    view.setUint16(offset + 8, fileEntries.length, true);
    view.setUint16(offset + 10, fileEntries.length, true);
    view.setUint32(offset + 12, centralDirSize, true);
    view.setUint32(offset + 16, centralDirStartOffset, true);
    view.setUint16(offset + 20, 0, true);

    const blob = new Blob([zipBuffer], { type: 'application/zip' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(this.project.name || 'project').replace(/\s+/g, '_').toLowerCase()}_${suffix}.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  }

  computeCRC32(bytes) {
    if (!FileManager._crcTable) {
      const table = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        table[i] = c >>> 0;
      }
      FileManager._crcTable = table;
    }
    const table = FileManager._crcTable;
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < bytes.length; i++) {
      crc = (crc >>> 8) ^ table[(crc ^ bytes[i]) & 0xFF];
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
  }

  // --- Version History / Snapshots ---
  createSnapshot(title = 'Manual Snapshot', authorName = 'Author') {
    if (!this.project || this.isReadOnly()) return null;
    if (!this.project.history) this.project.history = [];
    const snapshot = {
      id: 'snap_' + Date.now(),
      timestamp: Date.now(),
      title,
      author: authorName,
      files: JSON.parse(JSON.stringify(this.project.files))
    };
    this.project.history.unshift(snapshot);
    if (this.project.history.length > 30) {
      this.project.history = this.project.history.slice(0, 30);
    }
    this.save(true);
    return snapshot;
  }

  getSnapshots() {
    if (!this.project) return [];
    if (!this.project.history) this.project.history = [];
    return this.project.history;
  }

  restoreSnapshot(id, authorName = 'Author') {
    if (!this.project?.history || this.isReadOnly()) return false;
    const snap = this.project.history.find(s => s.id === id);
    if (!snap) return false;
    this.createSnapshot('Checkpoint before Restore', authorName);
    this.project.files = JSON.parse(JSON.stringify(snap.files));
    this.save(true);
    this.notifyAll();
    return true;
  }

  // --- Real Review Comments ---
  getReviewComments() {
    if (!this.project) return [];
    if (!this.project.comments) this.project.comments = [];
    return this.project.comments;
  }

  addReviewComment(file, line, author, text) {
    if (!this.project || this.isReadOnly()) return null;
    if (!this.project.comments) this.project.comments = [];
    const comment = {
      id: 'c_' + Date.now(),
      file: file || this.activeFile,
      line: parseInt(line, 10) || 1,
      author: author || 'Reviewer',
      text,
      time: new Date().toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
      resolved: false
    };
    this.project.comments.unshift(comment);
    this.save(true);
    return comment;
  }

  toggleResolveComment(id) {
    if (!this.project?.comments || this.isReadOnly()) return;
    const c = this.project.comments.find(x => x.id === id);
    if (c) {
      c.resolved = !c.resolved;
      this.save(true);
    }
  }

  deleteReviewComment(id) {
    if (!this.project?.comments || this.isReadOnly()) return;
    this.project.comments = this.project.comments.filter(x => x.id !== id);
    this.save(true);
  }

  getWordCount() {
    const stats = this.getProjectStats();
    return { words: stats.totalWords, pages: stats.estimatedPrintedPages };
  }
}
