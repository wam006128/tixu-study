import { CHOICES, MAX_QUESTIONS, parseText, tableText } from './parse.mjs';

const formats = {
  docx: 'word', docm: 'word',
  xlsx: 'sheet', xls: 'sheet', xlsm: 'sheet', xlsb: 'sheet', ods: 'sheet',
  csv: 'csv', tsv: 'tsv', txt: 'text', md: 'text', markdown: 'text', json: 'json', pdf: 'pdf',
  png: 'image', jpg: 'image', jpeg: 'image', webp: 'image', bmp: 'image'
};
export const ACCEPT = Object.keys(formats).map((extension) => '.' + extension).join(',');
let ocrScript;
let pdfModule;
const here = (path) => new URL(path, import.meta.url).href;
const android = Boolean(window.TixuAndroid);
const workerScripts = new Map();

async function readLocalAsset(path, signal) {
  const response = await fetch(here(path), { signal });
  if (!response.ok) throw new Error('读取本地应用组件失败。');
  return response;
}

// Android WebView can load worker entry points, but may fail to fetch their dependencies.
// Fetch packaged scripts in the document and share their blob URLs with workers.
function localWorkerScript(path) {
  if (!workerScripts.has(path)) {
    workerScripts.set(path, readLocalAsset(path).then((response) => response.blob())
      .then((blob) => URL.createObjectURL(blob)).catch((error) => {
        workerScripts.delete(path);
        throw error;
      }));
  }
  return workerScripts.get(path);
}

async function readDocument(file, kind, signal) {
  const libraryPath = kind === 'word' ? 'vendor/mammoth/mammoth.min.js'
    : kind === 'sheet' ? 'vendor/xlsx.full.min.js' : null;
  const [data, parserUrl, libraryUrl] = await Promise.all([
    file.arrayBuffer(),
    android ? localWorkerScript('parse.mjs') : undefined,
    android && libraryPath ? localWorkerScript(libraryPath) : undefined
  ]);
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const worker = new Worker(here('document-worker.js'));
    const stop = () => settle(reject, signal.reason);
    function settle(callback, value) {
      worker.terminate();
      signal.removeEventListener('abort', stop);
      callback(value);
    }
    signal.addEventListener('abort', stop, { once: true });
    worker.onmessage = ({ data }) => data.error ? settle(reject, new Error(data.error)) : settle(resolve, data);
    worker.onerror = () => settle(reject, new Error('文件读取组件启动失败。请刷新页面再试。'));
    worker.postMessage({ kind, data, source: file.name, parserUrl, libraryUrl }, [data]);
  });
}

function wordText(html) {
  const template = document.createElement('template');
  template.innerHTML = html;
  const blocks = [];
  const nested = new Set(['OL', 'UL', 'TABLE']);
  function inline(node) {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent;
    if (node.nodeName === 'BR') return '\n';
    if (nested.has(node.nodeName)) return '';
    const text = [...node.childNodes].map(inline).join('');
    return /^(?:P|DIV)$/u.test(node.nodeName) ? text + '\n' : text;
  }
  function read(element, depth = 0) {
    if (element.nodeName === 'TABLE') {
      const rows = Array.from(element.rows, (row) => Array.from(row.cells, (cell) => inline(cell).trim()));
      blocks.push(tableText(rows));
      return;
    }
    if (element.nodeName === 'OL' || element.nodeName === 'UL') {
      const start = Number(element.getAttribute('start')) || 1;
      let index = 0;
      for (const item of element.children) {
        if (item.nodeName !== 'LI') continue;
        const text = inline(item).trim();
        const explicit = /^(?:第\s*[0-9０-９]+\s*题|[（(]\s*(?:[0-9０-９]+|[A-HＡ-Ｈ])\s*[）)]|(?:[0-9０-９]+|[A-HＡ-Ｈ])[.．、:：)）])/iu.test(text);
        let marker = '';
        if (!explicit && element.nodeName === 'OL') {
          if (depth === 0) marker = (start + index) + '. ';
          else if (CHOICES[index]) marker = CHOICES[index] + '. ';
        }
        if (text) blocks.push(marker + text);
        for (const child of item.children) if (nested.has(child.nodeName)) read(child, depth + 1);
        index += 1;
      }
      return;
    }
    if (/^(?:P|H[1-6]|BLOCKQUOTE)$/u.test(element.nodeName)) {
      const text = inline(element).trim();
      if (text) blocks.push(text);
      return;
    }
    for (const child of element.children) read(child, depth);
  }
  for (const element of template.content.children) read(element);
  return blocks.join('\n\n');
}

function loadOcr() {
  ocrScript ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = here('vendor/ocr/tesseract.min.js');
    script.onload = resolve;
    script.onerror = () => {
      ocrScript = undefined;
      reject(new Error('本地 OCR 组件读取失败。'));
    };
    document.head.append(script);
  });
  return ocrScript;
}

async function useOcr(report, signal, run) {
  await loadOcr();
  signal.throwIfAborted();
  let worker;
  let progress;
  const stop = () => { void worker?.terminate(); };
  let interrupt;
  const interrupted = new Promise((_, reject) => { interrupt = reject; });
  const signalAborted = () => interrupt(signal.reason);
  try {
    report('正在载入本地 OCR');
    let languages = 'chi_sim+eng';
    let corePath = here('vendor/ocr/');
    if (android) {
      // The OCR loader recognizes paths ending in .js as a specific core file.
      const [core, ...models] = await Promise.all([
        localWorkerScript('vendor/ocr/tesseract-core-lstm.wasm.js'),
        ...languages.split('+').map(async (code) => {
          const response = await readLocalAsset('vendor/ocr/lang/' + code + '.traineddata.gz', signal);
          return { code, data: new Uint8Array(await response.arrayBuffer()) };
        })
      ]);
      corePath = core + '#core.js';
      languages = models;
    }
    signal.throwIfAborted();
    const start = window.Tesseract.createWorker(languages, 1, {
      workerPath: here('vendor/ocr/worker.min.js'),
      corePath,
      langPath: here('vendor/ocr/lang'),
      workerBlobURL: false,
      cacheMethod: 'none',
      errorHandler: () => interrupt(new Error('本地 OCR 组件无法完成识别。')),
      logger: ({ status, progress: value }) => {
        if (status === 'recognizing text') report(progress + ' · ' + Math.round(value * 100) + '%');
      }
    }).then(async (instance) => {
      if (signal.aborted) {
        await instance.terminate();
        throw signal.reason;
      }
      return instance;
    });
    signal.addEventListener('abort', signalAborted, { once: true });
    worker = await Promise.race([start, interrupted]);
    signal.addEventListener('abort', stop, { once: true });
    return await Promise.race([run(async (image, label) => {
      progress = label;
      report(label);
      const result = await worker.recognize(image);
      return result.data.text.replace(/(?<=\p{Script=Han})[ \t]+(?=\p{Script=Han})/gu, '');
    }), interrupted]);
  } finally {
    signal.removeEventListener('abort', stop);
    signal.removeEventListener('abort', signalAborted);
    await worker?.terminate();
  }
}

async function readImage(file, report, signal) {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, 3000 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    context.fillStyle = 'white';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await useOcr(report, signal, (recognize) => recognize(canvas, '正在识别图片文字'));
  } finally {
    image.close();
    canvas.width = canvas.height = 0;
  }
}

function pageText(items) {
  let previous;
  const lines = [];
  let line = '';
  for (const item of items) {
    if (typeof item.str !== 'string') continue;
    const x = item.transform?.[4] ?? 0;
    const y = item.transform?.[5] ?? 0;
    if (previous && (previous.hasEOL || Math.abs(y - (previous.transform?.[5] ?? y)) > Math.max(2, (item.height || 6) * 0.6))) {
      lines.push(line);
      line = '';
    }
    if (previous && line && x - ((previous.transform?.[4] ?? x) + previous.width) > 2) line += ' ';
    line += item.str;
    previous = item;
  }
  if (line) lines.push(line);
  return lines.join('\n');
}

async function readPdf(file, report, signal) {
  pdfModule ??= import('./vendor/pdf/pdf.min.mjs');
  const pdf = await pdfModule;
  pdf.GlobalWorkerOptions.workerSrc = here('vendor/pdf/pdf.worker.min.mjs');
  signal.throwIfAborted();
  const bytes = await file.arrayBuffer();
  signal.throwIfAborted();
  const task = pdf.getDocument({
    data: bytes, isEvalSupported: false, disableFontFace: true,
    ...(android ? { useWorkerFetch: false } : {}),
    cMapUrl: here('vendor/pdf/cmaps/'), cMapPacked: true,
    standardFontDataUrl: here('vendor/pdf/standard_fonts/'),
    wasmUrl: here('vendor/pdf/wasm/'), iccUrl: here('vendor/pdf/iccs/')
  });
  const stop = () => { void task.destroy(); };
  signal.addEventListener('abort', stop, { once: true });
  try {
    const documentFile = await task.promise;
    if (documentFile.numPages > 300) throw new Error('PDF 超过 300 页，请分成几个文件再导入。');
    const texts = [];
    const scanned = [];
    const warnings = [];
    let recognized = 0;
    const imageOps = new Set([pdf.OPS.paintImageXObject, pdf.OPS.paintInlineImageXObject, pdf.OPS.paintImageMaskXObject]);
    for (let pageNumber = 1; pageNumber <= documentFile.numPages; pageNumber += 1) {
      signal.throwIfAborted();
      report('读取 PDF 第 ' + pageNumber + ' / ' + documentFile.numPages + ' 页');
      const page = await documentFile.getPage(pageNumber);
      const { items } = await page.getTextContent();
      const raw = pageText(items);
      texts.push(raw);
      const length = raw.replace(/\s/gu, '').length;
      const sparse = length < 160 && raw.split('\n').filter((line) => line.trim()).length <= 3;
      const nativeQuestion = sparse && parseText(raw).some((question) => question.options.length >= 2);
      if (!length || (sparse && !nativeQuestion && (await page.getOperatorList()).fnArray.some((op) => imageOps.has(op)))) {
        scanned.push(pageNumber);
      }
      page.cleanup();
    }
    if (scanned.length) {
      try {
        await useOcr(report, signal, async (recognize) => {
          for (const pageNumber of scanned) {
            signal.throwIfAborted();
            const page = await documentFile.getPage(pageNumber);
            const base = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: Math.min(3, 2300 / Math.max(base.width, base.height)) });
            const canvas = document.createElement('canvas');
            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);
            try {
              const render = page.render({ canvas, viewport });
              await render.promise;
              signal.throwIfAborted();
              const text = await recognize(canvas, '识别扫描版第 ' + pageNumber + ' 页');
              if (text.trim()) {
                texts[pageNumber - 1] = text;
                recognized += 1;
              } else if (texts[pageNumber - 1].trim()) warnings.push('第 ' + pageNumber + ' 页 OCR 未读到题目文字，已保留文字层。');
            } catch {
              signal.throwIfAborted();
              warnings.push('第 ' + pageNumber + ' 页 OCR 未完成，已保留可读取的文字。');
            } finally {
              canvas.width = canvas.height = 0;
              page.cleanup();
            }
          }
        });
      } catch {
        signal.throwIfAborted();
        warnings.push('扫描页 OCR 未完成，已保留可读取的文字。');
      }
    }
    return { raw: texts.join('\n\n'), ocr: recognized > 0, warnings };
  } finally {
    signal.removeEventListener('abort', stop);
    if (!task.destroyed) await task.destroy();
  }
}

export async function importFile(file, report, signal) {
  const extension = file.name.match(/\.([a-z0-9]+)$/iu)?.[1].toLowerCase();
  if (extension === 'doc') throw new Error('旧版 Word .doc 请另存为 .docx 后导入。');
  if (!Object.hasOwn(formats, extension)) throw new Error('暂不支持这个格式。请参考导入页的文件格式说明。');
  const kind = formats[extension];
  if (file.size > 40 * 1024 * 1024) throw new Error('文件超过 40 MB，请拆分后再导入。');
  if (!file.size) throw new Error('文件是空的。');
  report('正在读取 ' + file.name);
  if (kind === 'pdf' || kind === 'image') {
    const result = kind === 'pdf' ? await readPdf(file, report, signal)
      : { raw: await readImage(file, report, signal), ocr: true };
    const skipped = new Set();
    const questions = parseText(result.raw, file.name, skipped);
    if (questions.length > MAX_QUESTIONS) throw new Error('这个文件的题目超过 10,000 道，请拆分后再导入。');
    return { ...result, questions, skipped };
  }
  const document = await readDocument(file, kind, signal);
  if (kind !== 'word') return { ...document, ocr: false };
  const raw = wordText(document.html);
  const skipped = new Set();
  const questions = parseText(raw, file.name, skipped);
  if (questions.length > MAX_QUESTIONS) throw new Error('这个文件的题目超过 10,000 道，请拆分后再导入。');
  return { questions, raw, skipped, ocr: false };
}
