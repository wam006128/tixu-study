self.onmessage = async ({ data: { kind, data, source, parserUrl, libraryUrl } }) => {
  try {
    const { MAX_QUESTIONS, parseJson, parseText, parseTable, decodeText, parseDelimited, isQuestionTable, tableText } = await import(parserUrl || './parse.mjs');
    let questions = [];
    let raw = '';
    let html = '';
    const skipped = new Set();
    if (kind === 'word') {
      importScripts(libraryUrl || './vendor/mammoth/mammoth.min.js');
      const converted = await self.mammoth.convertToHtml({ arrayBuffer: data }, {
        convertImage: self.mammoth.images.imgElement(async () => ({}))
      });
      html = converted.value;
    } else if (kind === 'sheet') {
      importScripts(libraryUrl || './vendor/xlsx.full.min.js');
      const workbook = self.XLSX.read(data, { type: 'array', dense: true, sheetRows: MAX_QUESTIONS + 41, cellFormula: false, bookVBA: false });
      const sheets = [];
      for (const name of workbook.SheetNames) {
        const sheet = workbook.Sheets[name];
        if (sheet['!fullref']) throw new Error('工作表行数超限，请拆分后再导入。');
        const rows = self.XLSX.utils.sheet_to_json(sheet, { header: 1, raw: false, defval: '', blankrows: false });
        const sheetRaw = tableText(rows);
        if (sheetRaw.trim()) sheets.push(sheetRaw);
        const structured = isQuestionTable(rows);
        const extracted = structured ? parseTable(rows, source, skipped, false) : parseText(sheetRaw, source, skipped);
        if (!structured && !extracted.length) extracted.push(...parseTable(rows, source, skipped));
        if (extracted.length + questions.length > MAX_QUESTIONS) throw new Error('这个文件的题目超过 10,000 道，请拆分后再导入。');
        for (const question of extracted) questions.push({ ...question, topic: question.topic || name });
      }
      raw = sheets.join('\n\n');
    } else {
      raw = decodeText(data);
      if (kind === 'json') questions = parseJson(raw, source, skipped);
      else if (kind === 'csv' || kind === 'tsv') questions = parseDelimited(raw, source, skipped, kind);
      else questions = parseText(raw, source, skipped);
    }
    if (questions.length > MAX_QUESTIONS) throw new Error('这个文件的题目超过 10,000 道，请拆分后再导入。');
    self.postMessage({ questions, raw, html, skipped });
  } catch (error) {
    const message = error?.message ?? '';
    const mismatch = /can(?:not|'t) find (?:end of central directory|main document)|invalid zip|unsupported zip|unsupported file/i.test(message);
    self.postMessage({ error: kind === 'json' && error instanceof SyntaxError ? 'JSON 格式不完整，请检查文件。'
      : mismatch ? '文件内容和扩展名不一致，或文件已损坏。请用原软件重新另存。' : message || '读取文件失败。' });
  }
};
