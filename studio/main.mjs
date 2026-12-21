import { render } from "../src/renderer.mjs";
import { MAX_CHART_ITEMS, MAX_CHART_SERIES, chartDatumDescription, chartSeriesUnit, createChartBlock } from "../src/core.mjs";
import { chartTypes, sample, editCell, validateModel, parseJson, makeHistory, reshape, rectCells, cellText,
  selectedRows, assertSafeTable, parseTable, replaceTable, pasteCells, writeTable, exportTable } from "./model.mjs";
import { graphic, pngBlob, download } from "./output.mjs";
import { layout, steps } from "./view.mjs";

function add(parent, tag, text) {
  const node = parent.ownerDocument.createElement(tag);
  if (text !== undefined) node.textContent = text;
  parent.append(node);
  return node;
}

function button(parent, text, action) {
  const element = add(parent, "button", text);
  element.type = "button";
  if (action) element.dataset.action = action;
  return element;
}

function chooseDelimiter(text) {
  let quoted = false;
  for (const char of text) {
    if (char === '"') quoted = !quoted;
    if (!quoted && char === "\t") return "\t";
    if (!quoted && (char === "\n" || char === "\r")) break;
  }
  return ",";
}

let nextMountId = 0;

export function mountStudio(root, { mode = "integrated", history = makeHistory(sample()), handoff = null, onFlow = null } = {}) {
  layout(root, mode);
  const prefix = `chart-studio-${++nextMountId}-`;
  const all = (selector) => [...root.querySelectorAll(selector)];
  const find = (selector) => root.querySelector(selector.startsWith("#") ? `#${prefix}${selector.slice(1)}` : selector);
  for (const element of all("[id]")) element.id = prefix + element.id;
  for (const attribute of ["aria-controls", "aria-labelledby", "aria-describedby"]) {
    for (const element of all(`[${attribute}]`)) {
      element.setAttribute(attribute, element.getAttribute(attribute).split(/\s+/).map((id) => prefix + id).join(" "));
    }
  }
  const table = find("table"), preview = find("[data-preview]"), status = find("[data-status]");
  const direct = find("[data-direct-value]");
  const viewport = matchMedia("(max-width: 780px)");
  const events = new AbortController();
  const options = { signal: events.signal };
  const current = () => history.model;
  let panel = mode === "steps" ? "type" : mode === "chart" ? "preview" : "data";
  let anchor = { row: 1, column: 1 }, active = { ...anchor };
  let draft = null, fileKind = null, busy = false, markedSeries = null;
  let composing = false;
  if (handoff) {
    ({ active, anchor, markedSeries } = handoff);
    if (handoff.draft) panel = handoff.draft.direct ? "preview" : "data";
    else if (mode === "steps") panel = "type";
  }

  function say(text = "", error = false) {
    status.textContent = text;
    status.classList.toggle("problem", error);
  }

  function updateHistory() {
    const badge = find("[data-dirty]");
    const state = draft ? (draft.error ? "invalid" : "editing") : history.dirty ? "unsaved" : "saved";
    badge.dataset.saveState = state;
    badge.textContent = {
      invalid: "入力の修正が必要",
      editing: "編集中・未確定",
      unsaved: "未保存の変更",
      saved: "未保存の変更なし"
    }[state];
    find('[data-action="undo"]').disabled = !history.canUndo || Boolean(draft);
    find('[data-action="redo"]').disabled = !history.canRedo || Boolean(draft);
    find("[data-pending-controls]").hidden = !draft;
    direct.disabled = Boolean(draft?.cell);
    find('[data-action="confirm-value"]').disabled = draft?.input !== direct || Boolean(draft.error) || composing;
    find('[data-action="apply-draft"]').disabled = !draft || Boolean(draft.error) || composing;
    find('[data-action="row-add"]').disabled = current().items.length >= MAX_CHART_ITEMS;
    find('[data-action="column-add"]').disabled = current().series.length >= MAX_CHART_SERIES;
  }

  function updatePanels(focus = false) {
    root.dataset.panelActive = panel;
    for (const element of all("[data-panel]")) {
      const name = element.dataset.panel;
      const showWide = name !== "type" && (mode === "integrated" ? name !== "output" || panel === "output" : name === panel || name === "preview" || name === "data");
      element.hidden = mode === "steps" || viewport.matches ? name !== panel : !showWide;
    }
    for (const nav of all("[data-tab]")) nav.setAttribute("aria-pressed", String(nav.dataset.tab === panel));
    if (mode === "steps") {
      find('[data-action="back"]').disabled = panel === steps[0];
      const next = find('[data-action="next"]');
      next.hidden = panel === steps.at(-1);
      next.textContent = panel === "preview" ? "保存・出力へ" : "次へ";
    }
    if (focus) {
      const heading = find(`#heading-${panel}`);
      heading.tabIndex = -1;
      heading.focus();
    }
  }

  function selectionRange() { return rectCells(anchor, active); }

  function accessibleCell(model, row, column) {
    if (!row) return `系列名  ${cellText(model, row, column)}`;
    if (!column) return `項目名  ${cellText(model, row, column) || "未入力"}`;
    return `${model.items[row - 1].label} · ${model.series[column - 1].name} · ${cellText(model, row, column)}${chartSeriesUnit(model, model.series[column - 1])}`;
  }

  function drawTable() {
    const model = current();
    const head = table.tHead;
    const body = table.tBodies[0];
    head.replaceChildren();
    body.replaceChildren();
    for (let row = 0; row <= model.items.length; row++) {
      const tr = add(row ? body : head, "tr");
      for (let column = 0; column <= model.series.length; column++) {
        const isHeading = row === 0 || column === 0;
        const td = add(tr, isHeading ? "th" : "td");
        if (isHeading) td.scope = row === 0 ? "col" : "row";
        if (!row && !column) {
          add(td, "span", "項目");
          add(td, "small", "分類・時点");
          continue;
        }
        const cell = button(td, cellText(model, row, column) || "未入力");
        cell.className = "cell";
        cell.dataset.cell = `${row}:${column}`;
        cell.setAttribute("aria-label", accessibleCell(model, row, column));
        cell.setAttribute("aria-pressed", "false");
        if (!row) {
          add(td, "small", `系列 ${column}`);
          const select = button(td, "系列を選択");
          select.className = "series-header";
          select.dataset.seriesId = model.series[column - 1].id;
          select.setAttribute("aria-label", `${model.series[column - 1].name}の系列を選択`);
        }
      }
    }
    find("[data-count]").textContent = `${model.items.length}項目 · ${model.series.length}系列`;
  }

  function drawSettings() {
    const model = current();
    for (const select of all("select[data-setting]")) {
      const key = select.dataset.setting;
      if (key === "pieSeriesId" || key === "comboLineSeriesId") {
        select.replaceChildren();
        for (const entry of model.series) add(select, "option", entry.name).value = entry.id;
      }
    }
    for (const field of all("[data-setting]")) {
      const key = field.dataset.setting;
      const value = model[key] ?? model.appearance[key];
      if (field.type === "checkbox") field.checked = value === true;
      else field.value = value ?? "";
    }
    for (const item of all("[data-type]")) item.setAttribute("aria-pressed", String(model.chartType === item.dataset.type));
    for (const element of all("[data-type-only]")) element.hidden = !element.dataset.typeOnly.split(" ").includes(model.chartType);
    for (const element of all("[data-dual]")) element.hidden = model.chartType !== "combo" || model.appearance.comboAxisMode !== "dual";
    find("[data-stacks]").hidden = model.chartType !== "bar" || model.appearance.barMode !== "stacked";
    find("[data-sample-kind]").value = model.chartType;
  }

  function drawPreview(model = current()) {
    const previous = preview.querySelector(".chart-scroll")?.scrollLeft ?? 0;
    const quietPoints = !model.appearance.showPoints && (model.chartType === "line" || model.chartType === "combo");
    const svg = render(preview, quietPoints ? { ...model, appearance: { ...model.appearance, showPoints: true } } : model);
    if (!svg) return;
    svg.setAttribute("role", "group");
    svg.setAttribute("aria-label", model.title || "グラフのデータ点");
    preview.querySelector(".chart-scroll").scrollLeft = previous;
    for (const mark of preview.querySelectorAll("[data-item-id][data-series-id]")) {
      const row = model.items.findIndex(({ id }) => id === mark.dataset.itemId);
      const entry = model.series.find(({ id }) => id === mark.dataset.seriesId);
      mark.setAttribute("role", "button");
      mark.setAttribute("tabindex", "-1");
      mark.setAttribute("aria-label", chartDatumDescription({
        item: model.items[row], series: entry, value: entry.values[row], unit: chartSeriesUnit(model, entry)
      }));
      if (mark.matches(".chart-point")) {
        if (quietPoints && model.items.filter(({ label }) => label).length > 1) mark.setAttribute("data-quiet-point", "");
        const target = mark.cloneNode(false);
        target.removeAttribute("role");
        target.removeAttribute("tabindex");
        target.removeAttribute("aria-label");
        target.setAttribute("aria-hidden", "true");
        target.setAttribute("r", "13");
        target.setAttribute("fill", "transparent");
        target.classList.replace("chart-point", "point-target");
        mark.before(target);
      }
    }
  }

  function drawSeries() {
    const element = find("[data-series]");
    element.replaceChildren();
    for (const entry of current().series) {
      const action = button(element, entry.name);
      action.dataset.seriesId = entry.id;
      action.style.setProperty("--series-color", entry.color);
    }
  }

  function drawStructure() {
    const element = find("[data-structure]");
    const wasFocused = element.contains(document.activeElement) ? document.activeElement.dataset.action : undefined;
    element.replaceChildren();
    for (const [axis, index, count, min] of [
      ["row", active.row, current().items.length, 1],
      ["column", active.column, current().series.length, current().chartType === "combo" ? 2 : 1]
    ]) {
      if (!index) continue;
      const name = axis === "row" ? "行" : "列";
      const controls = add(element, "div");
      controls.className = "control-group";
      add(controls, "span", `${name}${index}`);
      button(controls, axis === "row" ? "↑" : "←", `${axis}-up`).disabled = index <= 1;
      button(controls, axis === "row" ? "↓" : "→", `${axis}-down`).disabled = index >= count;
      button(controls, "削除", `${axis}-delete`).disabled = count <= min;
      for (const control of controls.querySelectorAll("button")) {
        const action = control.dataset.action.split("-")[1];
        control.setAttribute("aria-label", `${name}${index}を${{ up: axis === "row" ? "上へ移動" : "左へ移動", down: axis === "row" ? "下へ移動" : "右へ移動", delete: "削除" }[action]}`);
      }
    }
    if (wasFocused) {
      const previous = element.querySelector(`[data-action="${wasFocused}"]`);
      if (previous?.disabled) focusCell();
      else previous?.focus();
    }
  }

  function paintSelection({ rebuildStructure = true } = {}) {
    const model = current();
    const range = selectionRange();
    const item = model.items[active.row - 1];
    const entry = model.series[active.column - 1];
    for (const cell of all("[data-cell]")) {
      const [row, column] = cell.dataset.cell.split(":").map(Number);
      const selected = row >= range.top && row <= range.bottom && column >= range.left && column <= range.right;
      const principal = row === active.row && column === active.column;
      cell.setAttribute("aria-pressed", String(selected || model.series[column - 1]?.id === markedSeries));
      cell.tabIndex = principal ? 0 : -1;
      cell.toggleAttribute("data-current", principal);
    }
    let firstMark = null, activeMark = null;
    for (const mark of preview.querySelectorAll("[data-item-id][data-series-id]")) {
      const row = model.items.findIndex(({ id }) => id === mark.dataset.itemId) + 1;
      const column = model.series.findIndex(({ id }) => id === mark.dataset.seriesId) + 1;
      const inRange = row >= Math.max(1, range.top) && row <= range.bottom && column >= Math.max(1, range.left) && column <= range.right;
      const selected = inRange || (markedSeries ? mark.dataset.seriesId === markedSeries : Boolean(!active.column && item?.id === mark.dataset.itemId));
      mark.toggleAttribute("data-highlight", selected);
      if (mark.classList.contains("point-target")) continue;
      mark.setAttribute("aria-pressed", String(selected));
      mark.setAttribute("tabindex", "-1");
      firstMark ??= mark;
      if (row === active.row && column === active.column) activeMark = mark;
    }
    (activeMark ?? firstMark)?.setAttribute("tabindex", "0");
    for (const choice of all("[data-series-id]:not(svg *)")) {
      choice.setAttribute("aria-pressed", String(choice.dataset.seriesId === markedSeries));
    }
    const named = [item ? item.label || "項目名未入力" : null, entry?.name].filter(Boolean).join("・");
    const count = (range.bottom - range.top + 1) * (range.right - range.left + 1);
    const val = item && entry ? `（${entry.values[active.row - 1]}${chartSeriesUnit(model, entry)}）` : "";
    const hiddenPie = model.chartType === "pie" && entry && model.appearance.pieSeriesId !== entry.id;
    const selected = `選択中  ${count > 1 ? `${count}セル · ` : ""}${named}${val}`;
    find("[data-selection]").textContent = selected + (hiddenPie ? " · 円に表示していない系列" : "");
    find("[data-table-selection]").textContent = selected;
    find("[data-direct-container]").hidden = !item || !entry;
    if (item && entry && draft?.input !== direct) {
      direct.value = entry.values[active.row - 1];
      find("[data-direct-label]").textContent = `${item.label}・${entry.name}の値`;
    }
    if (rebuildStructure) drawStructure();
  }

  function redraw() {
    const model = current();
    active.row = Math.min(active.row, model.items.length);
    active.column = Math.min(active.column, model.series.length);
    if (!active.row && !active.column) active.row = 1;
    anchor.row = Math.min(anchor.row, model.items.length);
    anchor.column = Math.min(anchor.column, model.series.length);
    if (!model.series.some(({ id }) => id === markedSeries)) markedSeries = null;
    drawTable();
    drawSettings();
    drawPreview();
    drawSeries();
    paintSelection();
    updateHistory();
  }

  function cellFor({ row, column }) { return find(`[data-cell="${row}:${column}"]`); }
  function focusCell() { cellFor(active)?.focus(); }

  function select(row, column, extend = false, series = null) {
    active = { row, column };
    if (!extend) anchor = { ...active };
    markedSeries = series;
    paintSelection();
  }

  function draftError(input, message) {
    input.toggleAttribute("aria-invalid", Boolean(message));
    if (message) input.setAttribute("aria-invalid", "true");
    const description = input === direct ? find("#direct-problem") : input.parentElement.querySelector(".input-problem");
    if (description) description.textContent = message;
    if (message) say(message + " グラフは最後に確定した値を表示しています。", true);
    else if (draft) say("編集中 · 値を確定するかEnterを押してください。Escで取り消せます。");
  }

  function startGridEdit(cell, initialText, focus = true) {
    if (!requireResolvedDraft()) return;
    const previous = cellText(current(), active.row, active.column);
    const { row, column } = active;
    const input = add(cell.parentElement, "textarea");
    input.className = "cell-edit";
    input.rows = 1;
    input.inputMode = row && column ? "decimal" : "text";
    input.setAttribute("aria-label", cell.getAttribute("aria-label") + "を編集");
    const note = add(cell.parentElement, "small");
    note.className = "input-problem";
    note.id = prefix + "active-cell-problem";
    input.setAttribute("aria-describedby", note.id);
    cell.hidden = true;
    input.value = initialText ?? previous;
    draft = { input, target: { ...active }, cell, note, error: "", initialValue: previous };
    if (focus) input.focus();
    if (focus && initialText === undefined) input.select();
    updateDraft();
  }

  function startDirect(input) {
    if (draft || !active.row || !active.column) return;
    draft = { input, target: { ...active }, error: "", initialValue: cellText(current(), active.row, active.column) };
    updateDraft();
  }

  function updateDraft() {
    if (!draft) return;
    const { input, target } = draft;
    const next = structuredClone(current());
    try {
      editCell(next, target.row, target.column, input.value);
      draft.candidate = validateModel(next);
      draft.error = "";
    } catch (error) {
      draft.candidate = null;
      draft.error = error.message;
    }
    draftError(input, draft.error);
    drawPreview(current());
    paintSelection({ rebuildStructure: false });
    updateHistory();
  }

  function finishDraft({ cancel = false, focus = false } = {}) {
    if (!draft) return true;
    if (composing && !cancel) return false;
    if (!cancel && draft.error) {
      if (focus) draft.input.focus();
      return false;
    }
    const { candidate, input, cell, note, target: draftTarget } = draft;
    draft = null;
    composing = false;
    if (cell) {
      input.remove();
      note.remove();
      cell.hidden = false;
    } else {
      input.removeAttribute("aria-invalid");
      find("#direct-problem").textContent = "";
    }
    const changed = !cancel && candidate && history.apply(candidate);
    const model = current();
    if (changed) {
      for (const control of all("[data-cell]")) {
        const [row, column] = control.dataset.cell.split(":").map(Number);
        control.textContent = cellText(model, row, column) || "未入力";
        control.setAttribute("aria-label", accessibleCell(model, row, column));
      }
      if (draftTarget.row === 0) {
        drawSeries();
        drawSettings();
        for (const header of all(".series-header")) {
          const entry = model.series.find(({ id }) => id === header.dataset.seriesId);
          header.setAttribute("aria-label", `${entry.name}の系列を選択`);
        }
      }
    }
    drawPreview();
    paintSelection({ rebuildStructure: false });
    updateHistory();
    if (focus && cell) focusCell();
    if (focus && input === direct) find('[data-action="confirm-value"]').focus();
    say(cancel ? "編集を取り消しました。" : changed ? "変更を反映しました。" : "");
    return true;
  }

  function requireResolvedDraft() {
    if (!draft) return true;
    say("編集中の値を確定するか取り消してから続けてください。", true);
    return false;
  }

  function commit(operation, message, onSuccess) {
    if (!requireResolvedDraft()) return false;
    try {
      const model = structuredClone(current());
      const changed = history.apply(operation(model) ?? model);
      onSuccess?.();
      redraw();
      say(changed ? message : "変更はありません。");
      return true;
    } catch (error) { say(error.message, true); return false; }
  }

  function moveCell(row, column, extend = false) {
    const r = Math.max(0, Math.min(row, current().items.length));
    let c = Math.max(0, Math.min(column, current().series.length));
    if (!r && !c) c = 1;
    select(r, c, extend);
    focusCell();
  }

  function goTo(key, focus = false) {
    panel = key;
    if (mode === "integrated" && !viewport.matches && key === "output") updatePanels();
    else updatePanels(focus);
    if (mode === "integrated" && !viewport.matches && key === "output" && focus) {
      const heading = find("#heading-output");
      heading.tabIndex = -1;
      heading.focus();
    }
  }

  function useMark(mark, key = false) {
    if (!requireResolvedDraft()) return;
    const row = current().items.findIndex(({ id }) => id === mark.dataset.itemId) + 1;
    const column = current().series.findIndex(({ id }) => id === mark.dataset.seriesId) + 1;
    if (!row || !column) return;
    select(row, column);
    say("グラフの要素と対応セルを選択しました。");
    if (key) [...preview.querySelectorAll('[role="button"]')].find((node) =>
      node.dataset.itemId === mark.dataset.itemId && node.dataset.seriesId === mark.dataset.seriesId)?.focus();
  }

  function changeShape(action, control) {
    const [target, operation] = action.split("-");
    const axis = target === "row" ? "row" : "column";
    const index = active[axis] - 1;
    if (!requireResolvedDraft()) return;
    if (operation === "delete" && !confirm(`${axis === "row" ? "項目の行" : "系列の列"}を削除しますか？「元に戻す」で復元できます。`)) return;
    const result = commit((model) => reshape(model, target, operation, index), "表の構成を変更しました。", () => {
      if (operation === "add") active[axis] = (axis === "row" ? current().items : current().series).length;
      if (operation === "up" || operation === "down") active[axis] += operation === "up" ? -1 : 1;
      anchor = { ...active };
      markedSeries = null;
    });
    if (result) {
      if (operation === "add" || operation === "delete") focusCell();
      else find(`[data-action="${action}"]:not(:disabled)`)?.focus();
      if (!document.activeElement || document.activeElement === document.body) focusCell();
    } else if (!control.disabled) control.focus();
  }

  function paste(text) {
    if (!text) return;
    commit((model) => pasteCells(model, parseTable(text, chooseDelimiter(text)), {
      row: selectionRange().top, column: selectionRange().left
    }), "貼り付けたセルを反映しました。");
    if (panel === "data") focusCell();
  }

  function copy() {
    const range = selectionRange();
    const rows = selectedRows(current(), range);
    assertSafeTable(rows, range);
    return writeTable(rows, "\t");
  }

  function restore(action) {
    if (!requireResolvedDraft()) return;
    if (action === "undo") history.undo();
    else history.redo();
    redraw();
    if (panel === "data" && root.contains(document.activeElement) === false) focusCell();
    say(action === "undo" ? "ひとつ前の状態に戻しました。" : "取り消した変更を適用しました。");
  }

  function startBusy(label) {
    busy = true;
    root.setAttribute("aria-busy", "true");
    for (const b of all("[data-output], [data-file]")) b.disabled = true;
    say(label);
  }

  function stopBusy() {
    busy = false;
    root.removeAttribute("aria-busy");
    for (const b of all("[data-output], [data-file]")) b.disabled = false;
  }

  async function exportFile(format) {
    if (busy) return;
    startBusy("ファイルを作成しています…");
    const model = current();
    const scale = Number(find("[data-scale]").value);
    try {
      let file;
      if (format === "json") file = new Blob([JSON.stringify(model, null, 2) + "\n"], { type: "application/json" });
      else if (format === "csv" || format === "tsv") {
        file = new Blob([exportTable(model, format === "csv" ? "," : "\t")],
          { type: format === "csv" ? "text/csv;charset=utf-8" : "text/tab-separated-values;charset=utf-8" });
      } else {
        const image = graphic(model);
        file = format === "svg" ? new Blob([image.text], { type: "image/svg+xml;charset=utf-8" }) : await pngBlob(image, scale);
      }
      const name = (model.title || "chart").replace(/[<>:"/\\|?*\u0000-\u001F]/g, "-").slice(0, 85);
      download(`${name}.${format}`, file);
      if (format === "json" && model === current()) history.markSaved();
      updateHistory();
      say(`${format.toUpperCase()}のダウンロードを開始しました。${draft ? " 編集中の値は含めていません。" : ""}`);
    } catch (error) { say(error.message, true); }
    finally { stopBusy(); }
  }

  async function importFile(file, kind) {
    if (!file || busy || !requireResolvedDraft()) return;
    const before = current();
    startBusy("ファイルを読み込んでいます…");
    try {
      if (file.size > 1048576) throw new Error("1 MB以下のファイルを選んでください。");
      const encoding = new TextDecoder("utf-8", { fatal: true });
      let text;
      try { text = encoding.decode(await file.arrayBuffer()); }
      catch { throw new Error("UTF-8で保存し直してから読み込んでください。"); }
      if (before !== current() || draft) throw new Error("読み込み中に表が変わりました。編集を確定してから再度開いてください。");
      const next = kind === "json" ? parseJson(text) : validateModel(replaceTable(
        structuredClone(current()), parseTable(text, /\.tsv$/i.test(file.name) ? "\t" : /\.csv$/i.test(file.name) ? "," : chooseDelimiter(text))
      ));
      if (!confirm("現在のグラフに取り込みますか？直前の状態へは「元に戻す」で戻れます。")) { say("取り込みを取り消しました。"); return; }
      history.apply(next);
      if (kind === "json") history.markSaved();
      markedSeries = null;
      anchor = active = { row: 1, column: 1 };
      redraw();
      say("ファイルを読み込みました。");
    } catch (error) { say(error.message, true); }
    finally { stopBusy(); }
  }

  root.addEventListener("click", (event) => {
    const target = event.target;
    const mark = target.closest("[data-item-id][data-series-id]");
    if (mark) { useMark(mark); return; }
    const hit = target.closest("button");
    if (!hit || hit.disabled) return;
    if (hit.dataset.tab) { goTo(hit.dataset.tab, true); return; }
    if (hit.dataset.cell) {
      if (!requireResolvedDraft()) return;
      const [row, column] = hit.dataset.cell.split(":").map(Number);
      select(row, column, event.shiftKey);
      if (!event.shiftKey && (event.detail === 0 || event.detail > 1)) {
        startGridEdit(cellFor(active));
      } else focusCell();
      return;
    }
    if (hit.dataset.seriesId) {
      if (!requireResolvedDraft()) return;
      const column = current().series.findIndex(({ id }) => id === hit.dataset.seriesId) + 1;
      select(0, column, false, hit.dataset.seriesId);
      return;
    }
    if (hit.dataset.type) {
      commit((model) => { model.chartType = hit.dataset.type; }, `${chartTypes[hit.dataset.type][0]}に変更しました。`);
      return;
    }
    if (hit.dataset.output) { void exportFile(hit.dataset.output); return; }
    if (hit.dataset.file) {
      if (!requireResolvedDraft()) return;
      fileKind = hit.dataset.file;
      const input = find("[data-file-input]");
      input.accept = fileKind === "json" ? ".json,application/json" : ".csv,.tsv,text/csv,text/tab-separated-values";
      input.click();
      return;
    }
    const action = hit.dataset.action;
    if (action === "confirm-value" || action === "apply-draft") {
      if (!composing && draft && (action !== "confirm-value" || draft.input === direct)) {
        updateDraft();
        finishDraft({ focus: true });
      }
      return;
    }
    if (action === "cancel-draft") { finishDraft({ cancel: true }); return; }
    if (action === "return-draft" && draft) {
      goTo(draft.input === direct ? "preview" : "data");
      draft.input.focus();
      return;
    }
    if (onFlow && action === "open-editor") { onFlow("integrated"); return; }
    if (onFlow && action === "back-to-guide") { onFlow("steps"); return; }
    if (action === "next" || action === "back") {
      goTo(steps[steps.indexOf(panel) + (action === "next" ? 1 : -1)], true);
      return;
    }
    if (action === "undo" || action === "redo") { restore(action); return; }
    if (action?.startsWith("row-") || action?.startsWith("column-")) { changeShape(action, hit); return; }
    if (action === "paste-text") { paste(find("[data-paste-text]").value); return; }
    if (action === "copy-text") {
      const output = find("[data-copy-text]");
      try {
        output.value = copy();
        output.focus();
        output.select();
      } catch (error) { say(error.message, true); }
      return;
    }
    if (!requireResolvedDraft()) return;
    if (action === "edit-cell") { startGridEdit(cellFor(active)); return; }
    if (action === "find-cell") { goTo("data"); focusCell(); }
    if (action === "open-settings") {
      goTo("settings", true);
      if (current().chartType === "pie" && markedSeries) find('[data-setting="pieSeriesId"]').focus();
    }
    if (action === "sample" || action === "new") {
      const replace = action === "sample" ? "サンプルに置き換える" : "新しいグラフを作る";
      if (!confirm(`現在のグラフを置き換えて${replace}操作を続けますか？「元に戻す」で復元できます。`)) return;
      const next = action === "sample" ? sample(find("[data-sample-kind]").value) : createChartBlock("new-chart");
      commit(() => next, action === "sample" ? "サンプルを読み込みました。" : "項目名と数値を入力してください。", () => {
        active = anchor = { row: 1, column: 1 };
        markedSeries = null;
      });
      if (action === "new") {
        if (onFlow) onFlow("steps");
        else goTo(mode === "steps" ? "type" : "data", true);
      }
    }
  }, options);

  root.addEventListener("input", (event) => {
    if (event.isComposing) return;
    if (event.target === direct && !draft) startDirect(direct);
    if (event.target === draft?.input) updateDraft();
  }, options);

  root.addEventListener("compositionstart", (event) => {
    if (event.target === direct && !draft) startDirect(direct);
    if (event.target === draft?.input) {
      composing = true;
      updateHistory();
    }
  }, options);

  root.addEventListener("compositionend", (event) => {
    composing = false;
    if (event.target === direct && !draft) startDirect(direct);
    if (event.target === draft?.input) updateDraft();
  }, options);

  root.addEventListener("change", (event) => {
    const input = event.target;
    if (input.matches("[data-file-input]")) {
      const file = input.files[0];
      input.value = "";
      void importFile(file, fileKind);
    }
    if (!input.dataset.setting) return;
    const key = input.dataset.setting;
    const value = input.type === "checkbox" ? input.checked : input.value;
    const result = commit((model) => {
      if (key === "title" || key === "unit") model[key] = value;
      else model.appearance[key] = value;
    }, "設定をグラフに反映しました。");
    if (!result) drawSettings();
  }, options);

  root.addEventListener("keydown", (event) => {
    if (event.isComposing || composing) return;
    const target = event.target;
    const key = event.key;
    if (target === draft?.input) {
      if (key === "Escape") { event.preventDefault(); finishDraft({ cancel: true, focus: true }); }
      if (key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        updateDraft();
        finishDraft({ focus: true });
      }
      return;
    }
    if (draft && key === "Escape") { event.preventDefault(); finishDraft({ cancel: true }); return; }
    const editable = target.matches("input, textarea, select");
    if (!editable && (event.ctrlKey || event.metaKey) && /^(z|y)$/i.test(key)) {
      event.preventDefault();
      if (key.toLowerCase() === "y" || event.shiftKey) restore("redo");
      else restore("undo");
      return;
    }
    const arrow = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[key];
    if (target.dataset.cell) {
      const [row, column] = target.dataset.cell.split(":").map(Number);
      if (arrow || key === "Home" || key === "End") {
        event.preventDefault();
        if (!requireResolvedDraft()) return;
        const [r, c] = arrow ?? [0, 0];
        moveCell(row + r, key === "Home" ? 0 : key === "End" ? current().series.length : column + c, event.shiftKey);
      } else if (key === "Enter" || key === "F2") {
        event.preventDefault();
        if (!requireResolvedDraft()) return;
        select(row, column);
        startGridEdit(target);
      }
    } else if (target.matches("[data-item-id][role=button]")) {
      if (key === "Enter" || key === " ") { event.preventDefault(); useMark(target, true); }
      if (arrow) {
        event.preventDefault();
        const nodes = [...preview.querySelectorAll("[data-item-id][role=button]")];
        const index = nodes.indexOf(target) + arrow[0] + arrow[1];
        if (nodes[index]) useMark(nodes[index], true);
      }
    }
  }, options);

  root.addEventListener("copy", (event) => {
    if (event.target.dataset.cell && event.clipboardData) {
      event.preventDefault();
      try { event.clipboardData.setData("text/plain", copy()); }
      catch (error) { say(error.message, true); }
    }
  }, options);
  root.addEventListener("paste", (event) => {
    if (event.target.dataset.cell && event.clipboardData) {
      event.preventDefault();
      paste(event.clipboardData.getData("text/plain"));
    }
  }, options);
  viewport.addEventListener("change", () => updatePanels(), options);

  if (onFlow) {
    const bar = find(".step-actions") ?? find(".history");
    button(bar, mode === "steps" ? "統合編集画面へ" : "作成ガイドへ", mode === "steps" ? "open-editor" : "back-to-guide");
  }
  redraw();
  updatePanels();
  if (handoff?.draft) {
    const { direct: wasDirect, value } = handoff.draft;
    if (wasDirect) {
      startDirect(direct);
      direct.value = value;
      updateDraft();
    } else startGridEdit(cellFor(active), value, false);
  }
  return {
    get model() { return current(); },
    get hasUncommittedEdit() { return composing || Boolean(draft && draft.input.value !== draft.initialValue); },
    beforeSwitch() { return !busy && requireResolvedDraft(); },
    handoff() {
      if (busy || composing) return null;
      return {
        active: { ...active }, anchor: { ...anchor }, markedSeries,
        draft: draft ? { direct: draft.input === direct, value: draft.input.value } : null
      };
    },
    destroy() { events.abort(); }
  };
}

const studio = document.querySelector("#studio");
const variants = document.querySelector("#variants");
if (studio && variants) {
  const histories = new Map();
  const guided = new URLSearchParams(location.search).get("flow") === "guided";
  const history = guided ? makeHistory(sample()) : null;
  let controller;
  if (guided) {
    document.querySelector(".header-note").textContent = "第4次 · 統合UI候補";
    document.querySelector(".intro p").textContent = "新規グラフは作成ガイドから、手元のグラフは統合編集画面から開けます。";
    document.querySelector("details.comparison").hidden = true;
    variants.querySelectorAll('[data-mode="table"],[data-mode="chart"]').forEach((node) => node.remove());
    variants.querySelector('[data-mode="steps"]').textContent = "C 作成ガイド";
    variants.querySelector('[data-mode="integrated"]').textContent = "D 統合編集";
  }
  function open(mode) {
    const handoff = guided ? controller?.handoff() : null;
    if (controller && (guided ? !handoff : !controller.beforeSwitch())) return;
    controller?.destroy();
    if (!guided && !histories.has(mode)) histories.set(mode, makeHistory(sample()));
    controller = mountStudio(studio, { mode, history: history ?? histories.get(mode), handoff, onFlow: guided ? open : null });
    for (const choice of variants.querySelectorAll("button")) {
      choice.setAttribute("aria-pressed", String(choice.dataset.mode === mode));
      if (handoff && choice.dataset.mode === mode) choice.focus();
    }
  }
  variants.addEventListener("click", (event) => {
    const mode = event.target.closest("[data-mode]")?.dataset.mode;
    if (mode && mode !== studio.dataset.mode) open(mode);
  });
  window.addEventListener("beforeunload", (event) => {
    if (!controller?.hasUncommittedEdit && !history?.dirty && ![...histories.values()].some((history) => history.dirty)) return;
    event.preventDefault();
    event.returnValue = true;
  });
  const requestedMode = location.hash.slice(1);
  open((guided ? ["steps", "integrated"] : ["table", "chart", "steps", "integrated"]).includes(requestedMode) ? requestedMode : "integrated");
}
