// PDF.js Live Viewer - Canvas & TextLayer Rendering with SyncTeX Jump Overlay

export class PDFViewer {
  constructor(viewportEl, options = {}) {
    this.viewport = viewportEl;
    this.options = options;
    this.pdfDoc = null;
    this.scale = 1.25;
    this.currentPage = 1;
    this.totalPages = 1;
    this.pagesRendered = new Map(); // pageNum -> { container, canvas }
    this.currentPdfData = null;
    this.isHandMode = false;
    this.isFullscreen = false;

    this.onReverseJump = options.onReverseJump || (() => {});
    this.onPageChange = options.onPageChange || (() => {});
    this.onScaleChange = options.onScaleChange || (() => {});
    this.onError = options.onError || (() => {});
    this.searchMatches = [];
    this.searchIndex = -1;
    this.renderGen = 0;
    this.activeRenderTasks = new Map();

    this.initPdfJs();
    this.attachScrollTracker();
  }

  attachScrollTracker() {
    if (!this.viewport) return;
    let rafId = null;
    this.viewport.addEventListener('scroll', () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (!this.pdfDoc || this.pagesRendered.size === 0) return;
        const vpTop = this.viewport.scrollTop + 80;
        let bestPage = this.currentPage;
        for (const [pNum, info] of this.pagesRendered.entries()) {
          const el = info.container;
          if (el.offsetTop <= vpTop && (el.offsetTop + el.offsetHeight) >= vpTop) {
            bestPage = pNum;
            break;
          }
        }
        if (bestPage !== this.currentPage) {
          this.currentPage = bestPage;
          this.onPageChange(this.currentPage, this.totalPages);
        }
      });
    }, { passive: true });
  }

  initPdfJs() {
    if (window.pdfjsLib) {
      window.pdfjsLib.GlobalWorkerOptions.workerSrc =
        'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    }
  }

  async loadPdf(data) {
    const gen = ++this.renderGen;
    for (const task of this.activeRenderTasks.values()) {
      try { task.cancel(); } catch {}
    }
    this.activeRenderTasks.clear();

    if (typeof this.currentPdfData === 'string' && this.currentPdfData.startsWith('blob:') && this.currentPdfData !== data) {
      try { URL.revokeObjectURL(this.currentPdfData); } catch {}
    }

    if (this.pdfDoc) {
      try { await this.pdfDoc.destroy(); } catch (e) {}
      this.pdfDoc = null;
    }
    if (gen !== this.renderGen) return;

    this.currentPdfData = data;
    this.viewport.innerHTML = '';
    this.pagesRendered.clear();

    if (!window.pdfjsLib) {
      throw new Error('PDF.js library not loaded.');
    }

    try {
      const loadingTask = window.pdfjsLib.getDocument(data);
      const doc = await loadingTask.promise;
      if (gen !== this.renderGen) {
        try { await doc.destroy(); } catch {}
        return;
      }
      this.pdfDoc = doc;
      this.totalPages = doc.numPages;

      for (let pageNum = 1; pageNum <= this.totalPages; pageNum++) {
        if (gen !== this.renderGen) return;
        await this.renderPage(pageNum, gen);
      }

      if (gen === this.renderGen) {
        this.currentPage = Math.min(Math.max(1, this.currentPage), this.totalPages || 1);
        this.onPageChange(this.currentPage, this.totalPages);
      }
    } catch (err) {
      if (err?.name === 'RenderingCancelledException' || gen !== this.renderGen) return;
      console.error('Error rendering PDF:', err);
      throw err;
    }
  }

  async renderPage(pageNum, expectedGen = this.renderGen) {
    if (!this.pdfDoc || expectedGen !== this.renderGen) return;
    const prevTask = this.activeRenderTasks.get(pageNum);
    if (prevTask) {
      try { prevTask.cancel(); } catch {}
      this.activeRenderTasks.delete(pageNum);
    }

    const page = await this.pdfDoc.getPage(pageNum);
    if (expectedGen !== this.renderGen) return;
    const viewport = page.getViewport({ scale: this.scale });

    let pageContainer = this.pagesRendered.get(pageNum)?.container;

    if (!pageContainer) {
      pageContainer = document.createElement('div');
      pageContainer.className = 'pdf-page-container';
      pageContainer.dataset.pageNum = pageNum;
      this.viewport.appendChild(pageContainer);

      // Reverse SyncTeX Trigger: Double-Click or Ctrl+Click on PDF page
      pageContainer.addEventListener('dblclick', (e) => {
        this.handlePdfClick(e, pageNum, pageContainer);
      });

      pageContainer.addEventListener('click', (e) => {
        if (e.ctrlKey || e.metaKey) {
          this.handlePdfClick(e, pageNum, pageContainer);
        }
      });
    }

    pageContainer.style.width = `${viewport.width}px`;
    pageContainer.style.height = `${viewport.height}px`;

    // Canvas rendering
    let canvas = pageContainer.querySelector('canvas');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'pdf-canvas';
      pageContainer.appendChild(canvas);
    }

    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const context = canvas.getContext('2d', { alpha: false });

    canvas.width = Math.floor(viewport.width * dpr);
    canvas.height = Math.floor(viewport.height * dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;

    context.save();
    context.scale(dpr, dpr);

    const renderTask = page.render({
      canvasContext: context,
      viewport: viewport
    });
    this.activeRenderTasks.set(pageNum, renderTask);
    try {
      await renderTask.promise;
    } catch (e) {
      context.restore();
      if (e?.name === 'RenderingCancelledException') return;
      throw e;
    } finally {
      this.activeRenderTasks.delete(pageNum);
    }

    context.restore();
    if (expectedGen !== this.renderGen) return;

    // TextLayer rendering for selection & text sync
    let textLayer = pageContainer.querySelector('.pdf-text-layer');
    if (textLayer) {
      textLayer.innerHTML = '';
    } else {
      textLayer = document.createElement('div');
      textLayer.className = 'pdf-text-layer';
      pageContainer.appendChild(textLayer);
    }

    try {
      const textContent = await page.getTextContent();
      window.pdfjsLib.renderTextLayer({
        textContentSource: textContent,
        container: textLayer,
        viewport: viewport,
        textDivs: []
      });
    } catch (e) {
      // Text layer fallback if needed
    }

    this.pagesRendered.set(pageNum, { container: pageContainer, canvas, viewport });
  }

  handlePdfClick(event, pageNum, container) {
    const rect = container.getBoundingClientRect();
    const clickX = event.clientX - rect.left;
    const clickY = event.clientY - rect.top;

    // Convert pixel coordinates to TeX 72pt points
    const texX = clickX / this.scale;
    const texY = clickY / this.scale;

    this.onReverseJump(pageNum, texX, texY);
  }

  // Forward SyncTeX: Highlight target box and scroll into view with spotlight pulse
  scrollToPageAndHighlight(pageNum, targetRect = null) {
    const pageData = this.pagesRendered.get(pageNum);
    if (!pageData) {
      this.currentPage = Math.max(1, Math.min(pageNum, this.totalPages || 1));
      this.onPageChange(this.currentPage, this.totalPages || 1);
      return;
    }

    const { container } = pageData;

    // Remove existing highlights
    const oldPulses = this.viewport.querySelectorAll('.synctex-spotlight-pulse, .synctex-pdf-pulse');
    oldPulses.forEach(el => el.remove());

    if (targetRect) {
      const pulse = document.createElement('div');
      pulse.className = 'synctex-spotlight-pulse';

      const scale = this.scale;
      pulse.style.left = `${Math.max(10, (targetRect.x || 54) * scale - 6)}px`;
      pulse.style.top = `${Math.max(10, (targetRect.y || 100) * scale - 4)}px`;
      pulse.style.width = `${Math.min(targetRect.width || 480, 520) * scale + 12}px`;
      pulse.style.height = `${Math.max(targetRect.height || 26, 24) * scale + 8}px`;

      container.appendChild(pulse);
      pulse.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setTimeout(() => pulse.remove(), 2500);
    } else {
      container.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    this.currentPage = pageNum;
    this.onPageChange(this.currentPage, this.totalPages);
  }

  // Hand tool panning support
  setHandMode(enabled) {
    this.isHandMode = enabled;
    if (enabled) {
      this.viewport.classList.add('hand-mode');
      this.initHandPanning();
    } else {
      this.viewport.classList.remove('hand-mode');
      this.destroyHandPanning();
    }
  }

  initHandPanning() {
    if (this._handListenersAttached) return;
    this._handListenersAttached = true;

    let isPanning = false;
    let startX = 0;
    let startY = 0;
    let scrollLeft = 0;
    let scrollTop = 0;

    this._onMouseDown = (e) => {
      if (!this.isHandMode || e.button !== 0) return;
      isPanning = true;
      startX = e.clientX;
      startY = e.clientY;
      scrollLeft = this.viewport.scrollLeft;
      scrollTop = this.viewport.scrollTop;
    };

    this._onMouseMove = (e) => {
      if (!isPanning) return;
      e.preventDefault();
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      this.viewport.scrollLeft = scrollLeft - dx;
      this.viewport.scrollTop = scrollTop - dy;
    };

    this._onMouseUp = () => {
      isPanning = false;
    };

    this.viewport.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);
  }

  destroyHandPanning() {
    if (this._onMouseDown) {
      this.viewport.removeEventListener('mousedown', this._onMouseDown);
      window.removeEventListener('mousemove', this._onMouseMove);
      window.removeEventListener('mouseup', this._onMouseUp);
      this._handListenersAttached = false;
    }
  }

  toggleFullscreen(paneEl) {
    if (!paneEl) return false;
    this.isFullscreen = paneEl.classList.toggle('fullscreen-mode');
    return this.isFullscreen;
  }

  zoomIn() {
    this.setScale(Math.min(this.scale + 0.2, 3.0));
  }

  zoomOut() {
    this.setScale(Math.max(this.scale - 0.2, 0.6));
  }

  fitWidth() {
    if (this.pdfDoc && this.pagesRendered.size > 0) {
      const firstPage = this.pagesRendered.get(1);
      if (firstPage) {
        const containerWidth = this.viewport.clientWidth - 48;
        const baseWidth = firstPage.viewport.width / this.scale;
        this.setScale(containerWidth / baseWidth);
      }
    }
  }

  async setScale(newScale) {
    const gen = ++this.renderGen;
    this.scale = Math.round(newScale * 10) / 10;
    if (this.pdfDoc) {
      for (let pageNum = 1; pageNum <= this.totalPages; pageNum++) {
        if (gen !== this.renderGen) return;
        await this.renderPage(pageNum, gen);
      }
    }
    if (gen === this.renderGen) {
      this.onScaleChange(this.scale);
    }
  }

  download(filename = 'latexleaf_document.pdf') {
    if (!this.currentPdfData) {
      this.onError('No compiled PDF available to download.');
      return;
    }

    let blob;
    if (this.currentPdfData instanceof Uint8Array || this.currentPdfData instanceof ArrayBuffer) {
      blob = new Blob([this.currentPdfData], { type: 'application/pdf' });
    } else if (typeof this.currentPdfData === 'string') {
      const a = document.createElement('a');
      a.href = this.currentPdfData;
      a.download = filename;
      a.click();
      return;
    }

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  print() {
    if (!this.currentPdfData) {
      window.print();
      return;
    }
    // If it's a blob/data URL, use a hidden iframe to print directly
    try {
      let src = '';
      if (typeof this.currentPdfData === 'string') {
        src = this.currentPdfData;
      } else {
        const blob = new Blob([this.currentPdfData], { type: 'application/pdf' });
        src = URL.createObjectURL(blob);
      }
      const iframe = document.createElement('iframe');
      iframe.style.position = 'fixed';
      iframe.style.right = '0';
      iframe.style.bottom = '0';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.src = src;
      document.body.appendChild(iframe);
      iframe.onload = () => {
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
        setTimeout(() => {
          document.body.removeChild(iframe);
          if (src.startsWith('blob:')) URL.revokeObjectURL(src);
        }, 60000);
      };
    } catch (e) {
      window.print();
    }
  }

  searchText(query) {
    this.viewport.querySelectorAll('.pdf-search-match, .pdf-search-match-active').forEach(el => {
      el.classList.remove('pdf-search-match', 'pdf-search-match-active');
      el.style.outline = '';
      el.style.backgroundColor = '';
    });
    this.searchMatches = [];
    this.searchIndex = -1;

    if (!query || !query.trim()) return { total: 0, current: 0 };
    const q = query.trim().toLowerCase();

    const textSpans = this.viewport.querySelectorAll('.pdf-text-layer span');
    for (const span of textSpans) {
      if ((span.textContent || '').toLowerCase().includes(q)) {
        span.classList.add('pdf-search-match');
        span.style.backgroundColor = 'rgba(250, 204, 21, 0.42)';
        span.style.outline = '1px solid #ca8a04';
        this.searchMatches.push(span);
      }
    }

    if (this.searchMatches.length > 0) {
      this.focusSearchMatch(0);
    }
    return { total: this.searchMatches.length, current: this.searchMatches.length > 0 ? 1 : 0 };
  }

  focusSearchMatch(idx) {
    if (!this.searchMatches.length) return { total: 0, current: 0 };
    if (this.searchIndex >= 0 && this.searchMatches[this.searchIndex]) {
      const prev = this.searchMatches[this.searchIndex];
      prev.classList.remove('pdf-search-match-active');
      prev.style.backgroundColor = 'rgba(250, 204, 21, 0.42)';
      prev.style.outline = '1px solid #ca8a04';
    }
    this.searchIndex = ((idx % this.searchMatches.length) + this.searchMatches.length) % this.searchMatches.length;
    const active = this.searchMatches[this.searchIndex];
    active.classList.add('pdf-search-match-active');
    active.style.backgroundColor = 'rgba(249, 115, 22, 0.55)';
    active.style.outline = '2px solid #ea580c';
    active.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return { total: this.searchMatches.length, current: this.searchIndex + 1 };
  }

  nextMatch() {
    return this.focusSearchMatch(this.searchIndex + 1);
  }

  prevMatch() {
    return this.focusSearchMatch(this.searchIndex - 1);
  }
}

