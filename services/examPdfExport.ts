/**
 * Shared PDF & Print utilities for the Examination & Results Hub.
 *
 * Why modern-screenshot (SVG <foreignObject>) is the primary capture engine:
 * - html2canvas 1.4.1 draws text in JS and CANNOT shape Bengali conjuncts or
 *   vowel signs (যুক্তাক্ষর ও কার-চিহ্ন) or Arabic Bismillah correctly, and
 *   distorts Tailwind flexbox/pill/border layouts.
 * - modern-screenshot asks the browser's OWN Blink/WebKit + HarfBuzz engine
 *   to paint the cloned DOM + embedded Anek Bangla / Inter / Arabic webfonts
 *   into a crisp high-DPI canvas. Output matches the live preview 1:1 with
 *   perfect Bengali shaping, zero broken glyphs, and safe A4 margins.
 * - html2canvas remains strictly as an automatic safety fallback if a
 *   browser/WebView ever fails SVG <foreignObject> capture.
 *
 * Why direct body print portal replaces hidden 0x0 iframes:
 * - Hidden 0x0 opacity:0 iframes calling iframe.contentWindow.print() are
 *   silently blocked/ignored in sandboxed preview iframes and mobile Chrome,
 *   and lose Tailwind Play CDN dynamic styles.
 * - Mounting #lds-direct-print-portal directly onto document.body and calling
 *   window.print() reuses the live page's exact styles, decoded webfonts, and
 *   loaded images for crisp native vector Save-as-PDF.
 */

export interface VectorPrintOptions {
  title: string;
  orientation: 'portrait' | 'landscape';
  marginMm?: number;
  extraCss?: string;
}

export interface CaptureOptions {
  width: number;
  height?: number;
  scale?: number;
  backgroundColor?: string;
}

const TRANSPARENT_PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

let embeddedFontCssPromise: Promise<string> | null = null;

export function sanitizePdfFilename(raw: string, fallback = 'document'): string {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, '_')
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_+|_+$/g, '');
  return cleaned || fallback;
}

export function isLikelyMobileBrowser(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || window.innerWidth < 768;
}

export function computeSafeCanvasScale(
  cssWidth: number,
  cssHeight: number,
  desiredScale = 2.2,
): number {
  const mobile = isLikelyMobileBrowser();
  const maxDim = mobile ? 8192 : 14000;
  const maxPixels = mobile ? 14_000_000 : 42_000_000;
  let scale = mobile ? Math.min(desiredScale, 2.0) : desiredScale;
  const safeW = Math.max(1, cssWidth);
  const safeH = Math.max(1, cssHeight);
  if (safeW * scale > maxDim) scale = maxDim / safeW;
  if (safeH * scale > maxDim) scale = maxDim / safeH;
  if (safeW * safeH * scale * scale > maxPixels) {
    scale = Math.sqrt(maxPixels / (safeW * safeH));
  }
  return Math.max(1, Number(scale.toFixed(2)));
}

/**
 * Fetches Google Fonts CSS (Anek Bangla, Inter, IBM Plex Sans Arabic) once and
 * keeps the @font-face declarations cached with inlined woff2 data URIs so
 * every SVG <foreignObject> capture renders identical Bengali conjuncts.
 */
async function loadEmbeddedFontCss(): Promise<string> {
  if (typeof document === 'undefined' || typeof fetch === 'undefined') return '';
  if (!embeddedFontCssPromise) {
    embeddedFontCssPromise = (async () => {
      try {
        const links = Array.from(
          document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]'),
        );
        if (links.length === 0) return '';

        const cssChunks: string[] = [];
        const urlCache = new Map<string, string>();

        const toDataUri = async (url: string): Promise<string> => {
          if (urlCache.has(url)) return urlCache.get(url)!;
          try {
            const resp = await fetch(url, { mode: 'cors', cache: 'force-cache' });
            if (!resp.ok) return url;
            const blob = await resp.blob();
            const dataUrl = await new Promise<string>((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : url);
              reader.onerror = () => resolve(url);
              reader.readAsDataURL(blob);
            });
            urlCache.set(url, dataUrl);
            return dataUrl;
          } catch {
            return url;
          }
        };

        for (const link of links) {
          try {
            const res = await fetch(link.href, { mode: 'cors', cache: 'force-cache' });
            if (!res.ok) continue;
            let cssText = await res.text();
            // Inline referenced woff2/ttf URLs so SVG foreignObject can paint fonts offline/sandboxed.
            const fontUrls = Array.from(
              new Set(
                Array.from(cssText.matchAll(/url\((['"]?)(https:\/\/fonts\.gstatic\.com\/[^'")]+)\1\)/g)).map(
                  (m) => m[2],
                ),
              ),
            );
            const replacements = await Promise.all(
              fontUrls.map(async (u) => [u, await toDataUri(u)] as const),
            );
            for (const [orig, inlined] of replacements) {
              if (inlined !== orig) {
                cssText = cssText.split(orig).join(inlined);
              }
            }
            cssChunks.push(cssText);
          } catch {
            // Skip unreachable stylesheet cleanly.
          }
        }
        return cssChunks.join('\n');
      } catch {
        return '';
      }
    })();
  }
  return embeddedFontCssPromise;
}

/**
 * Waits for web fonts and all <img> elements inside a cloned capture root
 * to finish decoding so logos, signatures, and Anek Bangla glyphs never
 * vanish during PDF export.
 */
export async function waitForAssetsAndFonts(root: ParentNode, timeoutMs = 4000): Promise<void> {
  const fontWait =
    typeof document !== 'undefined' && (document as any).fonts?.ready
      ? (document as any).fonts.ready.catch(() => {})
      : Promise.resolve();

  const imgs = Array.from(root.querySelectorAll<HTMLImageElement>('img'));
  const imgWaits = imgs.map((img) => {
    if (img.complete && img.naturalWidth > 0) return Promise.resolve();
    return new Promise<void>((resolve) => {
      const done = () => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        resolve();
      };
      img.addEventListener('load', done, { once: true });
      img.addEventListener('error', done, { once: true });
      if (img.complete) done();
    });
  });

  await Promise.race([
    Promise.all([fontWait, ...imgWaits]),
    new Promise<void>((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

/**
 * Minimal capture-only CSS injected into offscreen clones.
 * Preserves the exact live preview geometry and colors while ensuring
 * Bengali glyphs and table cells are never clipped or shadowed.
 */
export const BENGALI_CAPTURE_CSS = `
  *, *::before, *::after {
    box-sizing: border-box !important;
    box-shadow: none !important;
    text-shadow: none !important;
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
    animation: none !important;
    transition: none !important;
  }
  html, body {
    background: #ffffff !important;
    -webkit-font-smoothing: antialiased;
    text-rendering: geometricPrecision;
  }
  p, span, div, h1, h2, h3, h4, h5, h6, th, td, label, li {
    letter-spacing: normal !important;
  }
  th, td {
    vertical-align: middle !important;
  }
  table {
    border-collapse: collapse !important;
  }
`;

/**
 * Strips preview-only UI chrome and normalizes images/shadows on an
 * offscreen clone before capture.
 */
export function prepareCloneForCanvas(clone: HTMLElement): void {
  clone
    .querySelectorAll('[data-html2canvas-ignore], .pdf-exclude, .print\\:hidden, .no-print')
    .forEach((el) => el.remove());

  clone.querySelectorAll<HTMLElement>('*').forEach((el) => {
    if (el.style) {
      el.style.boxShadow = 'none';
      if (el.style.outlineStyle === 'auto') el.style.outline = 'none';
    }
    if (el.tagName === 'IMG') {
      const img = el as HTMLImageElement;
      if (!img.getAttribute('crossorigin')) {
        img.setAttribute('crossorigin', 'anonymous');
      }
      if (!img.style.objectFit) {
        img.style.objectFit = 'contain';
      }
    }
    el.classList.remove(
      'shadow-2xl',
      'shadow-xl',
      'shadow-lg',
      'shadow-md',
      'shadow-sm',
      'shadow',
      'shadow-xs',
      'backdrop-blur-sm',
      'backdrop-blur-md',
      'animate-fadeIn',
      'overflow-x-auto',
    );
  });
}

/**
 * Renders any DOM element into a high-DPI HTMLCanvasElement using the
 * browser's OWN HarfBuzz + CSS layout engine (modern-screenshot SVG
 * <foreignObject>). Guarantees 100% identical Bengali conjuncts, Arabic
 * Bismillah, colors, gradients, borders, QR codes, and alignment vs preview.
 * Falls back cleanly to html2canvas if SVG capture is unavailable/blocked.
 */
export async function captureElementToCanvas(
  element: HTMLElement,
  options: CaptureOptions,
): Promise<HTMLCanvasElement> {
  const width = Math.max(1, Math.round(options.width));
  const height = Math.max(
    1,
    Math.round(options.height ?? Math.max(element.offsetHeight, element.scrollHeight, 100)),
  );
  const safeScale = computeSafeCanvasScale(width, height, options.scale ?? 2.2);
  const bg = options.backgroundColor ?? '#ffffff';

  try {
    const [{ domToCanvas }, fontCss] = await Promise.all([
      import('modern-screenshot'),
      loadEmbeddedFontCss(),
    ]);

    const canvas = await domToCanvas(element, {
      width,
      height,
      scale: safeScale,
      backgroundColor: bg,
      timeout: 15000,
      maximumCanvasSize: isLikelyMobileBrowser() ? 8192 : 14000,
      font: fontCss
        ? { cssText: fontCss }
        : { preferredFormat: 'woff2' },
      features: {
        copyScrollbar: false,
        removeAbnormalAttributes: true,
        removeControlCharacter: true,
        fixSvgXmlDecode: true,
        restoreScrollPosition: false,
      },
      fetch: {
        requestInit: { mode: 'cors', cache: 'force-cache' },
        placeholderImage: TRANSPARENT_PIXEL,
      },
      filter: (node) => {
        if (node instanceof Element) {
          if (
            node.hasAttribute('data-html2canvas-ignore') ||
            node.classList.contains('pdf-exclude') ||
            node.classList.contains('no-print') ||
            node.classList.contains('print:hidden')
          ) {
            return false;
          }
        }
        return true;
      },
      onCloneNode: (cloned) => {
        if (cloned instanceof HTMLElement) {
          cloned.style.position = 'static';
          cloned.style.left = '0';
          cloned.style.top = '0';
          cloned.style.margin = '0';
          cloned.style.transform = 'none';
          cloned.style.overflow = 'visible';
        }
      },
    });

    if (canvas && canvas.width > 0 && canvas.height > 0) {
      return canvas;
    }
    throw new Error('modern-screenshot returned an empty canvas');
  } catch (err) {
    console.warn('Native SVG capture failed, falling back to html2canvas:', err);
    const { default: html2canvas } = await import('html2canvas');
    return html2canvas(element, {
      scale: safeScale,
      useCORS: true,
      allowTaint: true,
      backgroundColor: bg,
      logging: false,
      scrollX: 0,
      scrollY: 0,
      width,
      height,
    });
  }
}

/**
 * Prints any rendered DOM node as a crisp, native-vector PDF directly from
 * the top-level window using a temporary #lds-direct-print-portal element.
 *
 * Replaces hidden 0x0 iframe printing (which browsers & sandboxed preview
 * iframes silently block and which loses Tailwind Play CDN dynamic styles).
 */
export async function printElementAsVectorPdf(
  source: HTMLElement,
  options: VectorPrintOptions,
): Promise<boolean> {
  if (typeof document === 'undefined' || !source) return false;
  const marginMm = options.marginMm ?? 6;
  const prevTitle = document.title;

  // Clean up any leftover portal from an interrupted print.
  document.getElementById('lds-direct-print-portal')?.remove();
  document.getElementById('lds-direct-print-style')?.remove();

  const portal = document.createElement('div');
  portal.id = 'lds-direct-print-portal';
  portal.setAttribute('aria-hidden', 'true');

  const clone = source.cloneNode(true) as HTMLElement;
  clone
    .querySelectorAll('[data-html2canvas-ignore], .pdf-exclude, .print\\:hidden, .no-print')
    .forEach((el) => el.remove());
  // Ensure inner scroll/clip containers expand cleanly for multi-page vector printing.
  clone.querySelectorAll<HTMLElement>('.overflow-x-auto, .overflow-y-auto, .overflow-hidden').forEach((el) => {
    if (!el.classList.contains('pointer-events-none')) {
      el.style.overflow = 'visible';
    }
  });
  clone.querySelectorAll<HTMLElement>('.truncate').forEach((el) => {
    el.style.whiteSpace = 'normal';
    el.style.overflow = 'visible';
    el.style.textOverflow = 'clip';
  });
  portal.appendChild(clone);

  const styleEl = document.createElement('style');
  styleEl.id = 'lds-direct-print-style';
  styleEl.textContent = `
    @media screen {
      #lds-direct-print-portal {
        position: fixed !important;
        left: -99999px !important;
        top: 0 !important;
        width: ${options.orientation === 'landscape' ? '1123px' : '794px'} !important;
        opacity: 0 !important;
        pointer-events: none !important;
        overflow: hidden !important;
        z-index: -1 !important;
      }
    }
    @media print {
      @page {
        size: A4 ${options.orientation};
        margin: ${marginMm}mm;
      }
      html, body {
        background: #ffffff !important;
        color: #0f172a !important;
        margin: 0 !important;
        padding: 0 !important;
        width: 100% !important;
        height: auto !important;
        min-height: 0 !important;
        overflow: visible !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      body > *:not(#lds-direct-print-portal) {
        display: none !important;
      }
      #lds-direct-print-portal {
        display: block !important;
        position: static !important;
        width: 100% !important;
        margin: 0 !important;
        padding: 0 !important;
        background: #ffffff !important;
        opacity: 1 !important;
        overflow: visible !important;
      }
      #lds-direct-print-portal *,
      #lds-direct-print-portal *::before,
      #lds-direct-print-portal *::after {
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      #lds-direct-print-portal table {
        border-collapse: collapse !important;
      }
      #lds-direct-print-portal thead {
        display: table-header-group !important;
      }
      #lds-direct-print-portal tfoot {
        display: table-row-group !important;
      }
      #lds-direct-print-portal tr,
      #lds-direct-print-portal .break-inside-avoid,
      #lds-direct-print-portal .a4-page-wrapper,
      #lds-direct-print-portal .a4-sheet-page {
        break-inside: avoid !important;
        page-break-inside: avoid !important;
      }
      #lds-direct-print-portal .a4-page-wrapper,
      #lds-direct-print-portal .a4-sheet-page {
        box-shadow: none !important;
        border: none !important;
        margin: 0 auto !important;
      }
      #lds-direct-print-portal .overflow-x-auto,
      #lds-direct-print-portal .overflow-y-auto,
      #lds-direct-print-portal .overflow-hidden {
        overflow: visible !important;
      }
      #lds-direct-print-portal button:not(.print-include) {
        display: none !important;
      }
      #lds-direct-print-portal .print\\:hidden,
      #lds-direct-print-portal .no-print,
      #lds-direct-print-portal .pdf-exclude,
      #lds-direct-print-portal [data-html2canvas-ignore] {
        display: none !important;
      }
      ${options.extraCss || ''}
    }
  `;

  document.head.appendChild(styleEl);
  document.body.appendChild(portal);

  let cleaned = false;
  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    document.title = prevTitle;
    portal.remove();
    styleEl.remove();
  };

  try {
    await waitForAssetsAndFonts(portal, 2500);
    await new Promise((r) => setTimeout(r, 120));

    document.title = options.title;
    window.addEventListener('afterprint', () => setTimeout(cleanup, 300), { once: true });
    window.focus();
    window.print();
    // Safety cleanup if a browser/webview never fires afterprint.
    setTimeout(cleanup, 45000);
    return true;
  } catch (err) {
    console.error('Vector PDF print failed:', err);
    cleanup();
    return false;
  }
}

export function escapeHtml(raw: string | number | undefined | null): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface DirectPdfOptions {
  filename: string;
  orientation?: 'portrait' | 'landscape';
  marginMm?: number;
  desiredScale?: number;
  extraCss?: string;
  /** Optional footer text placed bottom-left on each page */
  footerLeft?: string;
}

/**
 * Renders any DOM element offscreen into a crisp, row-boundary-sliced A4 PDF
 * using the browser's own HarfBuzz Bengali shaper (via captureElementToCanvas)
 * and triggers a 1-click download. Repeats <thead> headers across pages.
 */
export async function exportStyledElementToPdf(
  source: HTMLElement,
  options: DirectPdfOptions,
): Promise<boolean> {
  if (typeof document === 'undefined' || !source) return false;
  const orientation = options.orientation ?? 'portrait';
  const marginMm = options.marginMm ?? 8;
  const pageW = orientation === 'landscape' ? 297 : 210;
  const pageH = orientation === 'landscape' ? 210 : 297;
  const baseStageW = orientation === 'landscape' ? 1123 : 794;

  const stage = document.createElement('div');
  stage.style.position = 'fixed';
  stage.style.left = '-9999px';
  stage.style.top = '0';
  stage.style.zIndex = '-99999';
  stage.style.width = `${baseStageW}px`;
  stage.style.backgroundColor = '#ffffff';
  stage.style.margin = '0';
  stage.style.padding = '0';
  stage.style.overflow = 'visible';
  stage.style.boxSizing = 'border-box';

  try {
    const { jsPDF } = await import('jspdf');

    const clone = source.cloneNode(true) as HTMLElement;
    clone.style.width = '100%';
    clone.style.maxWidth = '100%';
    clone.style.margin = '0';
    clone.style.boxShadow = 'none';
    clone.style.overflow = 'visible';
    prepareCloneForCanvas(clone);

    const captureCss = document.createElement('style');
    captureCss.textContent = `
      ${BENGALI_CAPTURE_CSS}
      table { width: 100% !important; }
      .overflow-hidden, .overflow-x-auto, .overflow-y-auto { overflow: visible !important; }
      ${options.extraCss || ''}
    `;
    clone.appendChild(captureCss);
    stage.appendChild(clone);
    document.body.appendChild(stage);

    await waitForAssetsAndFonts(clone);
    await new Promise((r) => setTimeout(r, 120));

    // Prevent horizontal clipping on wide tables.
    const tableEl = clone.querySelector('table') as HTMLElement | null;
    const captureW = Math.max(baseStageW, tableEl ? Math.ceil(tableEl.scrollWidth) + 32 : baseStageW);
    if (captureW > baseStageW) {
      stage.style.width = `${captureW}px`;
      await new Promise((r) => setTimeout(r, 60));
    }

    const cloneRect = clone.getBoundingClientRect();
    const theadEl = clone.querySelector('thead') as HTMLElement | null;
    const bodyRows = Array.from(clone.querySelectorAll<HTMLElement>('tbody tr'));
    const unbreakableBlocks = Array.from(clone.querySelectorAll<HTMLElement>('[data-pdf-keep]'));
    const totalH = Math.max(clone.offsetHeight, clone.scrollHeight, 100);

    const relTop = (el: HTMLElement) => Math.max(0, Math.round(el.getBoundingClientRect().top - cloneRect.top));
    const relBottom = (el: HTMLElement) => Math.min(totalH, Math.round(el.getBoundingClientRect().bottom - cloneRect.top));

    const theadTop = theadEl ? relTop(theadEl) : 0;
    const theadBottom = theadEl ? relBottom(theadEl) : 0;
    const theadH = Math.max(0, theadBottom - theadTop);

    const breakPoints: number[] = [];
    for (const tr of bodyRows) breakPoints.push(relBottom(tr));
    for (const blk of unbreakableBlocks) breakPoints.push(relTop(blk));
    breakPoints.sort((a, b) => a - b);

    const canvas = await captureElementToCanvas(stage, {
      width: captureW,
      height: totalH,
      scale: options.desiredScale ?? 2.2,
      backgroundColor: '#ffffff',
    });

    const pdf = new jsPDF({ orientation, unit: 'mm', format: 'a4', compress: true });
    const footerMm = 5;
    const usableW = pageW - marginMm * 2;
    const usableH = pageH - marginMm * 2 - footerMm;
    const pxPerMm = canvas.width / usableW;
    const cssPerMm = captureW / usableW;
    const maxSliceCss = usableH * cssPerMm;
    const firstKeepTop = unbreakableBlocks.length > 0 ? Math.min(...unbreakableBlocks.map(relTop)) : totalH;

    const slices: Array<{ startCss: number; endCss: number; repeatHeader: boolean }> = [];
    let cursor = 0;
    while (totalH - cursor > 2) {
      const isFirst = slices.length === 0;
      const repeatHeader = !isFirst && theadH > 0 && theadH < maxSliceCss * 0.35 && cursor < firstKeepTop;
      const budget = maxSliceCss - (repeatHeader ? theadH : 0);
      let end = cursor + budget;
      if (end >= totalH - 2) {
        end = totalH;
      } else {
        const safeBreak = [...breakPoints].reverse().find((bp) => bp > cursor + 40 && bp <= end);
        if (safeBreak) end = safeBreak;
      }
      slices.push({ startCss: cursor, endCss: end, repeatHeader });
      cursor = end;
    }

    const cssToCanvasY = (y: number) => Math.round(y * (canvas.height / totalH));
    const theadSrcY = cssToCanvasY(theadTop);
    const theadSrcH = Math.max(0, cssToCanvasY(theadBottom) - theadSrcY);

    for (let i = 0; i < slices.length; i++) {
      const s = slices[i];
      const srcY = cssToCanvasY(s.startCss);
      const srcEnd = cssToCanvasY(s.endCss);
      const bodySrcH = Math.max(1, srcEnd - srcY);
      const extraHeadH = s.repeatHeader ? theadSrcH : 0;

      const pageCanvas = document.createElement('canvas');
      pageCanvas.width = canvas.width;
      pageCanvas.height = bodySrcH + extraHeadH;
      const ctx = pageCanvas.getContext('2d');
      if (!ctx) continue;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      if (s.repeatHeader && theadSrcH > 0) {
        ctx.drawImage(canvas, 0, theadSrcY, canvas.width, theadSrcH, 0, 0, canvas.width, theadSrcH);
      }
      ctx.drawImage(canvas, 0, srcY, canvas.width, bodySrcH, 0, extraHeadH, canvas.width, bodySrcH);

      if (i > 0) pdf.addPage('a4', orientation);
      const drawH = pageCanvas.height / pxPerMm;
      pdf.addImage(pageCanvas.toDataURL('image/png'), 'PNG', marginMm, marginMm, usableW, drawH, undefined, 'FAST');

      if (slices.length > 1 || options.footerLeft) {
        pdf.setFontSize(8);
        pdf.setTextColor(100, 116, 139);
        if (options.footerLeft) {
          pdf.text(options.footerLeft, marginMm, pageH - 3);
        }
        if (slices.length > 1) {
          pdf.text(`Page ${i + 1} / ${slices.length}`, pageW - marginMm, pageH - 3, { align: 'right' });
        }
      }
    }

    const baseName = sanitizePdfFilename(options.filename.replace(/\.pdf$/i, ''), 'document');
    pdf.save(`${baseName}.pdf`);
    return true;
  } catch (err) {
    console.error('Direct PDF export failed:', err);
    return false;
  } finally {
    if (document.body.contains(stage)) {
      document.body.removeChild(stage);
    }
  }
}
