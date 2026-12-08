const assert = require("node:assert/strict");
const { test } = require("node:test");
const modules = Promise.all([import("../studio/model.mjs"), import("../src/core.mjs")]);

test("JSON reads v1 canonical blank and populated charts and rejects incompatible files", async () => {
  const [{ sample, parseJson }, { createChartBlock }] = await modules;
  assert.deepEqual(parseJson(JSON.stringify(createChartBlock("starter"))), createChartBlock("starter"));
  for (const type of ["bar", "line", "pie", "combo"]) assert.deepEqual(parseJson(JSON.stringify(sample(type))), sample(type));
  const model = sample();
  assert.throws(() => parseJson(JSON.stringify({ ...model, schemaVersion: 2 })), /schemaVersion 1/);
  assert.throws(() => parseJson(JSON.stringify({ ...model, series: [{ ...model.series[0], values: [null] }] })), /数値/);
  model.items[1].id = model.items[0].id;
  assert.throws(() => parseJson(JSON.stringify(model)), /重複しない/);
});

test("history is transactional, bounded, independent and identifies the saved revision", async () => {
  const [{ sample, makeHistory, editCell }] = await modules;
  const a = makeHistory(sample()), b = makeHistory(sample());
  const candidate = structuredClone(a.model);
  editCell(candidate, 2, 1, "-12.5");
  a.apply(candidate);
  assert.equal(a.model.series[0].values[1], -12.5);
  assert.equal(b.model.series[0].values[1], 154);
  assert.equal(a.dirty, true);
  a.markSaved();
  a.undo();
  assert.equal(a.dirty, true);
  a.redo();
  assert.equal(a.dirty, false);
  a.undo();
  assert.equal(a.apply(a.model), false);
  assert.equal(a.canRedo, true);
  a.apply({ ...a.model, title: "別の編集" });
  assert.equal(a.canRedo, false);
  const invalid = structuredClone(a.model);
  invalid.series[0].values[0] = Infinity;
  assert.throws(() => a.apply(invalid), /数値/);
  assert.equal(a.model.series[0].values[0], 120);
  for (let n = 0; n < 120; n++) a.apply({ ...a.model, title: String(n) });
  let undos = 0;
  while (a.canUndo) { a.undo(); undos++; }
  assert.equal(undos, 99);
});

test("CSV and TSV round trip UTF-8, embedded quotes, delimiters, CRLF, negatives and decimals", async () => {
  const [{ parseTable, exportTable, replaceTable, sample }] = await modules;
  for (const separator of [",", "\t"]) {
    const text = `\uFEFF項目${separator}"展示""室"\r\n"川,${separator}越\r\n北館"${separator}-1.5\r\n`;
    const rows = parseTable(text, separator);
    const model = replaceTable(sample(), rows);
    assert.deepEqual(parseTable(exportTable(model, separator), separator),
      [["項目", '展示"室'], [`川,${separator}越\n北館`, "-1.5"]]);
  }
});

test("invalid numbers, pie negatives, malformed delimited data and spreadsheet formulas give actionable errors", async () => {
  const [{ sample, editCell, exportTable, parseTable, replaceTable }] = await modules;
  for (const value of ["", "Infinity", "0xff", "120人", "1,000"]) {
    assert.throws(() => editCell(sample(), 1, 1, value), /4月・展示室.*半角/);
  }
  assert.throws(() => editCell(sample("pie"), 1, 1, -2), /0以上/);
  assert.throws(() => parseTable('x,"y\n', ","), /閉じ引用符/);
  assert.throws(() => parseTable("x,y\na,b,c", ","), /2行目/);
  assert.throws(() => replaceTable(sample(), [["項目", "系列"], ["5月", ""]]), /半角/);
  const model = sample();
  for (const label of ["=SUM(A1)", " @NOW()", "  =HYPERLINK(\u0022x\u0022)", "-name"]) {
    model.items[0].label = label;
    assert.throws(() => exportTable(model, ","), /数式/);
  }
});

test("range paste and structural edits keep values coupled and enforce table limits", async () => {
  const [{ sample, makeHistory, reshape, pasteCells, replaceTable, rectCells, selectedRows }] = await modules;
  const model = sample();
  const max = Array.from({ length: 50 }, (_, i) => [`行${i}`, String(i), "-0.5", "15"]);
  replaceTable(model, [["項目", "甲", "乙", "丙"], ...max]);
  assert.equal(model.items.length, 50);
  assert.equal(model.series[2].values[49], 15);
  assert.throws(() => reshape(model, "row", "add"), /これ以上/);
  assert.throws(() => reshape(model, "column", "add"), /これ以上/);
  const moved = reshape(model, "row", "up", 49);
  assert.equal(moved.items[48].label, "行49");
  assert.equal(moved.series[0].values[48], 49);
  const reordered = reshape(moved, "column", "down", 0);
  assert.equal(reordered.series[1].name, "甲");
  const history = makeHistory(reordered);
  const draft = structuredClone(history.model);
  assert.throws(() => pasteCells(draft, [["8", "×"]], { row: 1, column: 1 }), /半角/);
  assert.equal(history.model.series[0].values[0], -0.5);
  const reversed = rectCells({ row: 2, column: 2 }, { row: 1, column: 1 });
  assert.deepEqual(selectedRows(history.model, reversed), [["-0.5", "0"], ["-0.5", "1"]]);
});
