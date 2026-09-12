// File Manager - Multi-file Virtual Filesystem, Folders, Uploads & Stats

import { TEMPLATES } from './templates.js';

export class FileManager {
  constructor() {
    this.storageKey = 'latexleaf_active_project';
    this.project = null;
    this.activeFile = 'main.tex';
    this.openTabs = ['main.tex'];
    this.listeners = {
      onFileChanged: [],
      onTreeChanged: [],
      onActiveFileChanged: [],
      onTabsChanged: []
    };

    this.init();
  }

  init() {
    try {
      if (typeof localStorage !== 'undefined') {
        const v1Migrated = localStorage.getItem('latexleaf_quantum_prl_v1');
        if (!v1Migrated) {
          localStorage.setItem('latexleaf_quantum_prl_v1', 'true');
          this.loadTemplate('quantum_prl');
          return;
        }

        const saved = localStorage.getItem(this.storageKey);
        if (saved) {
          const parsed = JSON.parse(saved);
          if (parsed && parsed.files && Object.keys(parsed.files).length > 0) {
            this.project = parsed;
            this.openTabs = (parsed.openTabs && Array.isArray(parsed.openTabs) && parsed.openTabs.length > 0) ? parsed.openTabs : [this.activeFile];
            if (!this.openTabs.includes(this.activeFile)) {
              this.openTabs.unshift(this.activeFile);
            }
            return;
          }
        }
      }
    } catch (e) {
      console.warn('Failed to restore saved project, loading default template:', e);
    }

    this.loadTemplate('quantum_prl');
  }

  save() {
    try {
      if (!this.project) return;
      this.project.activeFile = this.activeFile;
      this.project.openTabs = this.openTabs;
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(this.storageKey, JSON.stringify(this.project));
      }
    } catch (e) {
      console.error('Error saving project to local storage:', e);
    }
  }

  loadTemplate(templateKey) {
    const tmpl = TEMPLATES[templateKey] || TEMPLATES.quantum_prl;
    this.project = {
      id: 'proj_' + Date.now(),
      name: tmpl.name,
      templateId: tmpl.id,
      engine: 'pdflatex',
      files: JSON.parse(JSON.stringify(tmpl.files))
    };
    this.activeFile = tmpl.activeFile || tmpl.mainFile || 'sections/thresholds.tex';
    this.openTabs = [this.activeFile];
    this.save();
    this.notifyAll();
  }

  getFiles() {
    return this.project ? this.project.files : {};
  }

  getFile(path) {
    if (!this.project || !this.project.files) return '';
    return typeof this.project.files[path] === 'string' ? this.project.files[path] : '';
  }

  setFileContent(path, content, skipSave = false) {
    if (!this.project || !this.project.files) return;
    this.project.files[path] = content;
    if (!skipSave) this.save();
    this.emit('onFileChanged', { path, content });
  }

  addFile(rawPath, content = null) {
    if (!this.project || !this.project.files) return;
    let path = rawPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!path) return;
    if (!/\.(tex|bib|sty|cls|txt|md|png|jpg|jpeg|svg)$/i.test(path)) {
      path += '.tex';
    }
    if (path in this.project.files) {
      throw new Error(`File "${path}" already exists.`);
    }
    if (content === null) {
      if (path.endsWith('.bib')) {
        content = `% BibTeX Bibliography Database\n@article{reference1,\n  author  = {Author, A.},\n  title   = {Article Title},\n  journal = {Journal Name},\n  year    = {2024}\n}\n`;
      } else if (path.endsWith('.cls') || path.endsWith('.sty')) {
        content = `% LaTeX Package / Class File\n\\ProvidesPackage{${path.replace(/\.[^/.]+$/, "")}}\n`;
      } else {
        content = '% New LaTeX file\n';
      }
    }
    this.project.files[path] = content;
    this.openTab(path);
    this.save();
    this.emit('onTreeChanged', this.getFiles());
  }

  addFolder(folderName) {
    let folder = folderName.trim().replace(/\\/g, '/').replace(/^\/+/, '').replace(/\/+$/, '');
    if (!folder) return;
    const placeholder = `${folder}/.gitkeep`;
    if (!(placeholder in this.project.files)) {
      this.project.files[placeholder] = '';
      this.save();
      this.emit('onTreeChanged', this.getFiles());
    }
  }

  deleteFile(path) {
    if (!this.project || !this.project.files || !(path in this.project.files)) return;
    if (path === 'main.tex') {
      throw new Error('Cannot delete root document "main.tex"');
    }
    delete this.project.files[path];
    this.closeTab(path);
    this.save();
    this.emit('onTreeChanged', this.getFiles());
  }

  renameFile(oldPath, newPath) {
    if (!this.project || !this.project.files || !(oldPath in this.project.files)) return;
    let cleanNew = newPath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
    if (!cleanNew || cleanNew === oldPath) return;
    if (cleanNew in this.project.files) {
      throw new Error(`File "${cleanNew}" already exists.`);
    }
    const content = this.project.files[oldPath];
    delete this.project.files[oldPath];
    this.project.files[cleanNew] = content;

    const tabIdx = this.openTabs.indexOf(oldPath);
    if (tabIdx !== -1) {
      this.openTabs[tabIdx] = cleanNew;
    }
    if (this.activeFile === oldPath) {
      this.activeFile = cleanNew;
    }

    this.save();
    this.emit('onTreeChanged', this.getFiles());
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
    this.emit('onActiveFileChanged', { path: this.activeFile, content });
  }

  // Handle disk file uploads
  async uploadFile(fileObj) {
    const filename = fileObj.name;
    const isText = /\.(tex|bib|sty|cls|txt|md|log)$/i.test(filename);

    if (isText) {
      const text = await fileObj.text();
      this.addFile(filename, text);
    } else {
      // Binary (image/figure)
      const reader = new FileReader();
      reader.onload = (e) => {
        const dataUrl = e.target.result;
        this.addFile(filename, dataUrl);
      };
      reader.readAsDataURL(fileObj);
    }
  }

  openTab(path) {
    if (!this.openTabs.includes(path)) {
      this.openTabs.push(path);
    }
    this.setActiveFile(path);
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
  }

  closeTab(path) {
    const idx = this.openTabs.indexOf(path);
    if (idx === -1) return;
    this.openTabs.splice(idx, 1);

    if (this.activeFile === path) {
      if (this.openTabs.length > 0) {
        const nextIdx = Math.max(0, idx - 1);
        this.setActiveFile(this.openTabs[nextIdx]);
      } else {
        this.activeFile = 'main.tex';
        this.openTabs = ['main.tex'];
        this.setActiveFile('main.tex');
      }
    }
    this.save();
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
  }

  setActiveFile(path) {
    if (!this.project || !this.project.files) return;
    if (!(path in this.project.files)) {
      if ('main.tex' in this.project.files) {
        path = 'main.tex';
      } else {
        const first = Object.keys(this.project.files)[0];
        if (first) path = first;
        else return;
      }
    }
    this.activeFile = path;
    if (!this.openTabs.includes(path)) {
      this.openTabs.push(path);
      this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
    }
    this.save();
    this.emit('onActiveFileChanged', { path, content: this.project.files[path] ?? '' });
  }

  duplicateFile(sourcePath) {
    if (!this.project || !this.project.files || !(sourcePath in this.project.files)) return;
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

  downloadSingleFile(path) {
    if (!this.project || !this.project.files || !(path in this.project.files)) return;
    const content = this.project.files[path] ?? '';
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
    a.download = path.includes('/') ? path.substring(path.lastIndexOf('/') + 1) : path;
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
      if (!this.openTabs.includes(this.activeFile)) {
        this.setActiveFile(refPath);
      }
      this.save();
      this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
    }
  }

  closeAllTabs() {
    this.openTabs = ['main.tex'];
    this.setActiveFile('main.tex');
    this.save();
    this.emit('onTabsChanged', { tabs: this.openTabs, active: this.activeFile });
  }

  // Project Analytics & Statistics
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
      let lineCount = content.split('\n').length;

      if (name.endsWith('.tex')) {
        texCount++;
        const textOnly = content
          .replace(/%.*$/gm, '')
          .replace(/\\[a-zA-Z*]+(\[[^\]]*\])?(\{([^}]*)\})?/g, '$3')
          .replace(/[{}()\[\]\\$=_#&^~]/g, ' ');
        const words = (textOnly.match(/[\w\u0980-\u09FF]+/g) || []).length;
        fileWords = words;
        fileChars = textOnly.length;
        totalWords += words;
        totalChars += textOnly.length;
      } else if (name.endsWith('.bib')) {
        const matches = content.match(/@\w+\s*\{/g);
        const count = matches ? matches.length : 0;
        bibEntries += count;
        fileWords = count; // for bib, show entry count
      }

      filesBreakdown.push({
        file: name,
        type: name.endsWith('.tex') ? 'TeX' : name.endsWith('.bib') ? 'Bib' : 'Other',
        words: fileWords,
        chars: fileChars,
        lines: lineCount
      });
    }

    // Sort files by words descending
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
    if (this.listeners[event]) {
      this.listeners[event].push(callback);
    }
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

  // Context Metadata Extractors for Monaco Autocomplete and Engine
  getBibEntries() {
    const bibFiles = Object.entries(this.getFiles()).filter(([n]) => n.endsWith('.bib'));
    const entries = [];

    for (const [, content] of bibFiles) {
      if (typeof content !== 'string') continue;
      const entryRegex = /@(\w+)\s*\{\s*([^,]+),([\s\S]*?)(?=@\w+\s*\{|$)/g;
      let match;
      while ((match = entryRegex.exec(content)) !== null) {
        const type = match[1].toLowerCase();
        const key = match[2].trim();
        const body = match[3];

        const titleMatch = body.match(/title\s*=\s*[\"{](.*?)[\"}],?/i);
        const authorMatch = body.match(/author\s*=\s*[\"{](.*?)[\"}],?/i);
        const yearMatch = body.match(/year\s*=\s*[\"{]?(.*?)[\"}],?/i);
        const journalMatch = body.match(/(?:journal|booktitle)\s*=\s*[\"{](.*?)[\"}],?/i);

        entries.push({
          type,
          key,
          title: titleMatch ? titleMatch[1].trim() : 'No title',
          author: authorMatch ? authorMatch[1].trim() : 'Unknown author',
          year: yearMatch ? yearMatch[1].trim() : '',
          journal: journalMatch ? journalMatch[1].trim() : ''
        });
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
        labels.push({
          label: match[1].trim(),
          file: filename
        });
      }
    }
    return labels;
  }

  getTexFilesList() {
    return Object.keys(this.getFiles()).filter(n => n.endsWith('.tex'));
  }

  // Pure JavaScript Client-Side PKZip Archive Exporter (RFC 1951 / Standard ZIP format)
  // Generates genuine .zip files ready for extracting in Windows, Mac, or uploading to Overleaf!
  exportZip() {
    const files = this.getFiles();
    const fileEntries = [];
    const encoder = new TextEncoder();

    for (const [rawPath, content] of Object.entries(files)) {
      if (rawPath.endsWith('.gitkeep')) continue;
      const path = rawPath.replace(/\\/g, '/');
      let dataBytes;

      if (typeof content === 'string') {
        if (content.startsWith('data:') && content.includes(';base64,')) {
          // Binary base64 data (e.g. uploaded images)
          const b64 = content.split(';base64,')[1];
          const binStr = atob(b64);
          dataBytes = new Uint8Array(binStr.length);
          for (let i = 0; i < binStr.length; i++) dataBytes[i] = binStr.charCodeAt(i);
        } else {
          dataBytes = encoder.encode(content);
        }
      } else {
        dataBytes = new Uint8Array(0);
      }

      const pathBytes = encoder.encode(path);
      const crc = this.computeCRC32(dataBytes);

      fileEntries.push({
        path,
        pathBytes,
        dataBytes,
        crc,
        size: dataBytes.length
      });
    }

    // Build ZIP binary blocks
    let localHeadersSize = 0;
    for (const f of fileEntries) {
      localHeadersSize += 30 + f.pathBytes.length + f.size;
    }

    let centralDirSize = 0;
    for (const f of fileEntries) {
      centralDirSize += 46 + f.pathBytes.length;
    }

    const totalZipSize = localHeadersSize + centralDirSize + 22;
    const zipBuffer = new Uint8Array(totalZipSize);
    const view = new DataView(zipBuffer.buffer);

    let offset = 0;
    const centralOffsets = [];

    // Write Local File Headers & Data
    for (const f of fileEntries) {
      centralOffsets.push(offset);

      // Local Header Signature: 0x04034b50
      view.setUint32(offset, 0x04034b50, true);
      view.setUint16(offset + 4, 20, true); // version needed to extract
      view.setUint16(offset + 6, 0, true);  // general purpose bit flag
      view.setUint16(offset + 8, 0, true);  // compression method (0 = store)
      view.setUint16(offset + 10, 0x5421, true); // last mod time
      view.setUint16(offset + 12, 0x5421, true); // last mod date
      view.setUint32(offset + 14, f.crc, true);  // CRC-32
      view.setUint32(offset + 18, f.size, true); // compressed size
      view.setUint32(offset + 22, f.size, true); // uncompressed size
      view.setUint16(offset + 26, f.pathBytes.length, true); // filename length
      view.setUint16(offset + 28, 0, true); // extra field length
      offset += 30;

      // File name
      zipBuffer.set(f.pathBytes, offset);
      offset += f.pathBytes.length;

      // File data
      zipBuffer.set(f.dataBytes, offset);
      offset += f.size;
    }

    const centralDirStartOffset = offset;

    // Write Central Directory Headers
    for (let i = 0; i < fileEntries.length; i++) {
      const f = fileEntries[i];
      const localHeaderOffset = centralOffsets[i];

      // Central Directory Header Signature: 0x02014b50
      view.setUint32(offset, 0x02014b50, true);
      view.setUint16(offset + 4, 20, true); // version made by
      view.setUint16(offset + 6, 20, true); // version needed
      view.setUint16(offset + 8, 0, true);  // general purpose bit flag
      view.setUint16(offset + 10, 0, true); // compression method (0)
      view.setUint16(offset + 12, 0x5421, true); // mod time
      view.setUint16(offset + 14, 0x5421, true); // mod date
      view.setUint32(offset + 16, f.crc, true);  // CRC-32
      view.setUint32(offset + 20, f.size, true); // compressed size
      view.setUint32(offset + 24, f.size, true); // uncompressed size
      view.setUint16(offset + 28, f.pathBytes.length, true); // filename length
      view.setUint16(offset + 30, 0, true); // extra field length
      view.setUint16(offset + 32, 0, true); // comment length
      view.setUint16(offset + 34, 0, true); // disk number start
      view.setUint16(offset + 36, 0, true); // internal file attributes
      view.setUint32(offset + 38, 0, true); // external file attributes
      view.setUint32(offset + 42, localHeaderOffset, true); // relative offset of local header
      offset += 46;

      zipBuffer.set(f.pathBytes, offset);
      offset += f.pathBytes.length;
    }

    // Write End of Central Directory Record: 0x06054b50
    view.setUint32(offset, 0x06054b50, true);
    view.setUint16(offset + 4, 0, true); // disk number
    view.setUint16(offset + 6, 0, true); // disk with central directory
    view.setUint16(offset + 8, fileEntries.length, true); // total entries on disk
    view.setUint16(offset + 10, fileEntries.length, true); // total entries overall
    view.setUint32(offset + 12, centralDirSize, true); // size of central directory
    view.setUint32(offset + 16, centralDirStartOffset, true); // offset of central directory
    view.setUint16(offset + 20, 0, true); // ZIP comment length

    const blob = new Blob([zipBuffer], { type: 'application/zip' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (this.project.name.replace(/\s+/g, '_').toLowerCase()) + '_latexleaf_source.zip';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(a.href);
  }

  // Standard CRC32 table calculator
  computeCRC32(bytes) {
    if (!FileManager._crcTable) {
      const table = new Uint32Array(256);
      for (let i = 0; i < 256; i++) {
        let c = i;
        for (let k = 0; k < 8; k++) {
          c = ((c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1));
        }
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
  createSnapshot(title = 'Manual Snapshot') {
    if (!this.project) return null;
    if (!this.project.history) {
      this.project.history = [];
    }
    const snapshot = {
      id: 'snap_' + Date.now(),
      timestamp: Date.now(),
      title: title,
      author: 'Author (You)',
      files: JSON.parse(JSON.stringify(this.project.files))
    };
    this.project.history.unshift(snapshot);
    if (this.project.history.length > 30) {
      this.project.history = this.project.history.slice(0, 30);
    }
    this.save();
    return snapshot;
  }

  getSnapshots() {
    if (!this.project) return [];
    if (!this.project.history || this.project.history.length === 0) {
      // Seed initial history item if empty
      this.createSnapshot('Project Initialized / Template Loaded');
    }
    return this.project.history;
  }

  restoreSnapshot(id) {
    if (!this.project || !this.project.history) return false;
    const snap = this.project.history.find(s => s.id === id);
    if (!snap) return false;
    this.createSnapshot('Checkpoint before Restore');
    this.project.files = JSON.parse(JSON.stringify(snap.files));
    this.save();
    this.notifyAll();
    return true;
  }

  // --- Document Reviews & Inline Comments ---
  getReviewComments() {
    if (!this.project) return [];
    if (!this.project.comments) {
      this.project.comments = [
        { id: 'c1', file: 'sections/thresholds.tex', line: 41, author: 'Dr. Thorne', text: 'Verify citation key Kitaev2003 with the bib database.', time: '1 hour ago', resolved: false },
        { id: 'c2', file: 'sections/introduction.tex', line: 112, author: 'S. V. Chen', text: 'Underfull hbox warning here; rephrase sentence to balance line wrap.', time: '3 hours ago', resolved: false }
      ];
    }
    return this.project.comments;
  }

  addReviewComment(file, line, author, text) {
    if (!this.project) return null;
    if (!this.project.comments) this.project.comments = [];
    const comment = {
      id: 'c_' + Date.now(),
      file: file || this.activeFile,
      line: parseInt(line, 10) || 1,
      author: author || 'Current User',
      text: text,
      time: 'Just now',
      resolved: false
    };
    this.project.comments.unshift(comment);
    this.save();
    return comment;
  }

  toggleResolveComment(id) {
    if (!this.project || !this.project.comments) return;
    const c = this.project.comments.find(x => x.id === id);
    if (c) {
      c.resolved = !c.resolved;
      this.save();
    }
  }

  // --- Real-time Word & Page Count Analytics ---
  getWordCount() {
    if (!this.project || !this.project.files) return { words: 0, pages: 1 };
    let totalWords = 0;
    for (const [path, content] of Object.entries(this.project.files)) {
      if (path.endsWith('.tex') && typeof content === 'string') {
        // Strip comments and LaTeX commands
        const cleanText = content
          .replace(/%.*$/gm, '')
          .replace(/\\[a-zA-Z]+(\[[^\]]*\])?(\{[^\}]*\})?/g, ' ')
          .replace(/[\{\}\$]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (cleanText) {
          totalWords += cleanText.split(/\s+/).length;
        }
      }
    }
    const estimatedPages = Math.max(1, Math.ceil(totalWords / 450));
    return { words: totalWords, pages: estimatedPages };
  }
}

