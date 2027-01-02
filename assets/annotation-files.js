// Annotation files contain personal data and references, never a copy of the Bible corpus.
const annotationFiles = (() => {
  const keys = { notes: "lw_notes", bookmarks: "lw_bookmarks", highlights: "lw_highlights",
    wordMarks: "lw_word_marks", annotationDates: "lw_annotation_dates" };
  const categories = { notes: "Note", bookmarks: "Bookmark", highlights: "Highlight" };
  const columns = ["ref", "kind", "note", "color", "version", "start", "end", "date"];
  const snapshot = () => Object.fromEntries(Object.keys(keys).map(k => [k, state[k]]));

  function records() {
    const rows = [];
    for (const [group, kind] of Object.entries(categories)) {
      const refs = group === "bookmarks" ? state.bookmarks : Object.keys(state[group]);
      for (const ref of refs) {
        const row = { ref, kind, date: state.annotationDates[group]?.[ref] || "" };
        if (group === "notes") row.note = state.notes[ref];
        if (group === "highlights") row.color = state.highlights[ref];
        rows.push(row);
      }
    }
    for (const mark of Object.values(state.wordMarks)) {
      if (!mark.color) continue;
      const [version, chapter, n] = JSON.parse(mark.verse);
      rows.push({ ref: chapter + ":" + n, kind: mark.kind, color: mark.color, version,
        start: mark.start, end: mark.end, date: new Date(mark.time).toISOString() });
    }
    return rows;
  }

  function scoped(rows, scope) {
    if (scope === "all") return rows;
    const passage = parsePassageReference(activePassageLabel());
    if (!passage) return [];
    const book = passage.key.replace(/ \d+$/, "");
    return rows.filter(({ ref }) => {
      const target = parsePassageReference(ref);
      if (!target) return false;
      if (scope === "book") return target.key.replace(/ \d+$/, "") === book;
      return target.key === passage.key && (scope === "chapter" || target.verses.some(n => passage.verses.includes(n)));
    });
  }

  function restorePlan(file, replace) {
    const invalid = () => { throw Error("Invalid or unsupported Big Screen Bible annotation backup."); };
    if (file?.format !== "Big Screen Bible annotations" || file.schema !== 1 || !Array.isArray(file.rows)) invalid();
    const next = structuredClone(snapshot());
    const seen = new Set();
    let added = 0, conflicts = 0, duplicates = 0;
    const changes = [], conflictRows = new Set();
    for (const row of file.rows) {
      if (!row || typeof row.ref !== "string" || row.ref.length > 1500 || /\d{4}/.test(row.ref)) invalid();
      const { ref, kind, note, color, version, start, end, date } = row;
      const parsed = parsePassageReference(ref, true);
      if (!parsed?.key || !parsed.verses.length ||
          (kind !== "Bookmark" && (!parsed.hasExplicitVerses || formatReferenceLabel(parsed.key, parsed.verses) !== ref)) ||
          typeof date !== "string" || (date && !Number.isFinite(Date.parse(date)))) invalid();
      const group = Object.keys(categories).find(k => categories[k] === kind);
      let id, existing, incoming;
      if (group) {
        if (group === "notes" && (typeof note !== "string" || !note.trim())) invalid();
        if (group === "highlights" && (parsed.verses.length !== 1 || typeof color !== "string" || !isHighlightColor(color))) invalid();
        id = group + ref;
        existing = group === "bookmarks" ? next.bookmarks.includes(ref) || undefined : next[group][ref];
        incoming = group === "notes" ? note : group === "highlights" ? color : true;
      } else {
        if (!["highlight", "underline", "circle"].includes(kind) || typeof version !== "string" ||
            !/^[\w.-]{1,80}$/.test(version) || parsed.verses.length !== 1 ||
            !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end <= start || end > 100000 ||
            typeof color !== "string" || !/^#[\da-f]{6}$/i.test(color) || !date) invalid();
        const verse = JSON.stringify([version, parsed.key, String(parsed.verse)]);
        id = wordMarkKey({ verse, start, end }, kind);
        existing = next.wordMarks[id]?.color;
        incoming = color;
      }
      if (seen.has(id)) invalid();
      seen.add(id);
      if (existing === incoming) { duplicates++; continue; }
      if (existing != null) {
        conflicts++;
        conflictRows.add(row);
        if (!replace) continue;
      } else added++;
      if (group) {
        if (group === "bookmarks") next.bookmarks.push(ref);
        else next[group][ref] = incoming;
        if (date) {
          next.annotationDates[group] ||= {};
          next.annotationDates[group][ref] = date;
        } else if (next.annotationDates[group]) delete next.annotationDates[group][ref];
      } else {
        const [verse] = JSON.parse(id);
        const time = next.wordMarks[id] ? Math.max(Date.now(), next.wordMarks[id].time + 1) : Date.parse(date);
        next.wordMarks[id] = { verse, kind, start, end, color, time };
      }
      changes.push(row);
    }
    return { next, added, conflicts, duplicates, changes, conflictRows };
  }

  function persist(next) {
    const originals = new Map();
    try {
      for (const [field, key] of Object.entries(keys)) {
        const previous = localStorage.getItem(key);
        localStorage.setItem(key, JSON.stringify(next[field]));
        originals.set(key, previous);
      }
    } catch {
      for (const [key, value] of [...originals].reverse()) {
        if (value === null) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      }
      throw Error("Could not save annotations. Check available storage.");
    }
    Object.assign(state, next);
    scheduleCloudSync();
    render();
  }

  function describe(row) {
    const location = row.version ? ` (${row.version}, characters ${row.start + 1}–${row.end})` : "";
    return [row.ref, row.kind + location, row.color, row.date].filter(Boolean).join(" · ");
  }

  function exportData(rows, format) {
    if (format === "json") return JSON.stringify({ format: "Big Screen Bible annotations", schema: 1, rows }, null, 2);
    if (format === "csv") {
      const quote = value => {
        const text = String(value ?? "");
        return '"' + (/^\s*[=+\-\x40]/.test(text) ? "'" : "") + text.replaceAll('"', '""') + '"';
      };
      return "\ufeff" + [columns.join(","), ...rows.map(row => columns.map(k => quote(row[k])).join(","))].join("\r\n");
    }
    if (format === "docx") return wordDocument(rows);
    return "# Big Screen Bible annotations\n\n" + rows.map(row =>
      "## " + describe(row) + (row.note ? "\n\n    " + row.note.replace(/\r?\n/g, "\n    ") : "")).join("\n\n");
  }

  async function save(rows, format) {
    const types = { csv: "text/csv", md: "text/markdown", json: "application/json",
      docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" };
    const file = new File([exportData(rows, format)], "Big-Screen-Bible-" + new Date().toISOString().slice(0,10) + "." + format,
      { type: types[format] });
    if (navigator.canShare?.({ files: [file] }) && (window.Capacitor?.isNativePlatform?.() || matchMedia("(pointer: coarse)").matches)) {
      await navigator.share({ files: [file] });
      return;
    }
    const capacitor = window.Capacitor;
    if (capacitor?.isNativePlatform?.()) {
      const plugin = capacitor.Plugins?.BSBPrint || capacitor.registerPlugin("BSBPrint");
      const data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(",")[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      try {
        await plugin.exportAnnotations({ data, format });
      } catch (error) {
        if (error.code === "UNIMPLEMENTED" || /not implemented|not found/i.test(error.message)) {
          throw Error("Update the app to export files, or use Big Screen Bible in a browser with your synced account.");
        }
        throw error;
      }
      return;
    }
    const link = document.createElement("a");
    link.href = URL.createObjectURL(file);
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  }

  // Minimal Office Open XML package. Store the three UTF-8 parts without compression.
  function wordDocument(rows) {
    const paragraph = (text, bold = false) => `<w:p><w:r>${bold ? "<w:rPr><w:b/></w:rPr>" : ""}
      <w:t xml:space="preserve">${escapeHtml(text.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, ""))}</w:t></w:r></w:p>`;
    const content = rows.map(row => paragraph(describe(row), true) +
      (row.note || "").split(/\r?\n/).map(line => paragraph(line)).join("")).join("");
    const parts = {
      "[Content_Types].xml": `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
        <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
        <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
      "_rels/.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
        <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
      "word/document.xml": `<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
        <w:body>${paragraph("Big Screen Bible annotations", true)}${content}</w:body></w:document>`
    };
    const encoder = new TextEncoder();
    const short = n => [n & 255, (n >>> 8) & 255];
    const long = n => [...short(n), ...short(n >>> 16)];
    const directory = [], files = [];
    let offset = 0;
    for (const [path, xml] of Object.entries(parts)) {
      const name = encoder.encode(path), data = encoder.encode(xml);
      let crc = -1;
      for (const byte of data) {
        crc ^= byte;
        for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
      }
      const common = [...short(20), ...long(0), ...short(0), ...short(33), ...long(~crc),
        ...long(data.length), ...long(data.length), ...short(name.length), ...short(0)];
      const header = new Uint8Array([...long(0x04034b50), ...common, ...name]);
      files.push(header, data);
      directory.push(...long(0x02014b50), ...short(20), ...common, ...long(0), ...short(0), ...long(0), ...long(offset), ...name);
      offset += header.length + data.length;
    }
    const count = Object.keys(parts).length;
    return new Blob([...files, new Uint8Array(directory), new Uint8Array([...long(0x06054b50), ...long(0),
      ...short(count), ...short(count), ...long(directory.length), ...long(offset), ...short(0)])]);
  }

  function passagePreview(options) {
    const rows = options.notes || options.ink || options.bookmarks || options.highlights ? scoped(records(), "selection") : [];
    const notes = options.notes ? rows.filter(r => r.kind === "Note") : [];
    const noteMarkup = r => `<span class="af-note"><strong>${escapeHtml(r.ref)}</strong> ${escapeHtml(r.note)}</span>`;
    const color = value => options.mono ? "#333333" : normalizeHighlightColor(value) || ({
      yellow: "#ffdb33", pink: "#ff80af", blue: "#74afff", green: "#65dc91", orange: "#ffa248", purple: "#bc90ff"
    })[value] || "#ffdb33";
    const highlight = (html, value) => `<span class="af-highlight" style="--ink:${color(value)}66">${html}</span>`;
    const sheet = printSheet((lines, version) => {
      const first = row => {
        const verses = parsePassageReference(row.ref).verses;
        return lines.find(line => verses.includes(line.n));
      };
      for (const line of lines) {
        const { text, n, verse } = line;
        const ref = state.reference + ":" + n;
        const marks = rows.filter(r => r.version === version && r.ref === ref && r.end <= text.length &&
          (r.kind === "highlight" ? options.highlights : options.ink));
        const boundaries = [...new Set([0, text.length, ...marks.flatMap(r => [r.start, r.end])])].sort((a,b) => a-b);
        const red = wordsOfJesusRanges(verse, version), breaks = lineBreaksForVerse(verse, version);
        let body = boundaries.slice(1).map((end, i) => {
          const start = boundaries[i];
          let html = renderRedLetterText(text.slice(start, end), red, start, [], breaks);
          for (const mark of marks.filter(r => r.start <= start && r.end >= end)) {
            if (mark.kind === "highlight") html = highlight(html, mark.color);
            else html = `<span class="af-${mark.kind}" style="--ink:${color(mark.color)}">${html}</span>`;
          }
          return html;
        }).join("");
        if (options.highlights && state.highlights[ref]) body = highlight(body, state.highlights[ref]);
        const bookmark = options.bookmarks && rows.some(r => r.kind === "Bookmark" && first(r) === line);
        const inline = ["inline", "margin"].includes(options.position) ? notes.filter(r => first(r) === line).map(noteMarkup).join("") : "";
        line.annotated = (bookmark ? '<span title="Bookmark">★ </span>' : "") + printVerseNumberMarkup(n) + body + inline;
      }
    });
    const end = notes.length && ["end", "page"].includes(options.position)
      ? `<section class="af-${options.position}"><h2>Notes</h2>${notes.map(noteMarkup).join("")}</section>` : "";
    return sheet.replace('aria-hidden="true"', '').replace(/<\/section>\s*$/, end + "</section>");
  }

  function open(tab = "export") {
    if (document.querySelector(".af-dialog")) return;
    const dialog = document.createElement("dialog");
    const owner = accountDataOwner();
    dialog.className = "af-dialog";
    dialog.setAttribute("aria-label", "Print, export and restore");
    dialog.innerHTML = `<header><strong>Annotations</strong><button aria-label="Close" data-close>×</button></header>
      <nav>${["print", "export", "restore"].map(t => `<button data-view="${t}">${t[0].toUpperCase()+t.slice(1)}</button>`).join("")}</nav>
      <div class="af-controls"></div><div role="status"></div><div class="af-preview"></div>`;
    document.body.append(dialog);
    const find = selector => dialog.querySelector(selector);
    const controls = find(".af-controls"), preview = find(".af-preview"), status = find('[role="status"]');
    // Print in normal document flow. WebKit paginates modal dialogs separately
    // and can miss explicit page breaks or reserve an empty final sheet.
    const printOutput = document.createElement("div");
    const choiceField = (id, label, options) => {
      const choices = Object.entries(options).map(([value, label]) => ({ value, label }));
      return `<div class="af-choice"><label for="${id}Toggle">${label}</label>
        ${settingsChoiceMarkup(id, choices[0].value, choices, { ariaLabel: label, wide: true })}</div>`;
    };
    const closeChoice = () => {
      if (dialog.contains(activeSettingsChoiceMenu?.trigger ?? null)) closeSettingsChoiceMenu();
    };
    const report = message => { status.textContent = message; };
    const attempt = async action => {
      if (owner !== accountDataOwner()) return dialog.close();
      try { await action(); } catch (error) {
        if (error.name !== "AbortError") report(error.message);
      }
    };
    find("[data-close]").onclick = () => dialog.close();
    dialog.addEventListener("close", () => {
      closeChoice();
      printOutput.remove();
      dialog.remove();
    });
    dialog.addEventListener("click", e => {
      if (owner !== accountDataOwner()) { e.stopImmediatePropagation(); dialog.close(); }
    }, true);
    dialog.addEventListener("keydown", e => e.stopPropagation());
    dialog.querySelectorAll("[data-view]").forEach(button => button.onclick = () => view(button.dataset.view));

    function view(mode) {
      closeChoice();
      dialog.dataset.mode = mode;
      dialog.querySelectorAll("[data-view]").forEach(b => b.setAttribute("aria-pressed", b.dataset.view === mode));
      report("");
      preview.replaceChildren();
      printOutput.remove();
      printOutput.replaceChildren();
      controls.onchange = null;
      if (mode === "print") {
        controls.innerHTML = `<div class="af-options">${Object.entries({ highlights:"Highlights", ink:"Underlines & circles",
          notes:"Notes", bookmarks:"Bookmarks", mono:"Black and white" }).map(([name,label]) =>
            `<label><input type="checkbox" name="${name}"> ${label}</label>`).join("")}</div>
          ${choiceField("afPosition", "Note placement", {
            inline: "Below verse", margin: "Margin", end: "End of passage", page: "Separate page"
          })}
          <button class="af-primary">Print / Save as PDF</button>
          <small>Choose a PDF destination in your device’s print dialog, if available.</small>`;
        const update = () => {
          const options = Object.fromEntries([...controls.querySelectorAll("input")].map(el => [el.name, el.checked]));
          options.position = find("#afPosition").value;
          find(".af-choice").hidden = !options.notes;
          preview.className = "af-preview" + (options.mono ? " af-mono" : "") + (options.notes && options.position === "margin" ? " af-margin" : "");
          preview.innerHTML = passagePreview(options);
          printOutput.className = preview.className + " af-print-output";
          printOutput.replaceChildren(preview.firstElementChild.cloneNode(true));
        };
        dialog.after(printOutput);
        if (state.isVerseOfDayActive && state.verseOfDayItem) {
          find(".af-options").hidden = true;
          report("Open the passage in Reader to include annotations.");
        }
        controls.onchange = update;
        find(".af-primary").onclick = () => printSelectedPassage();
        update();
      } else if (mode === "export") {
        controls.innerHTML = `${choiceField("afScope", "Include", {
          all: "All annotations", selection: activePassageLabel(), chapter: "Current chapter", book: "Current book"
        })}
          ${choiceField("afFormat", "Format", {
            json: "Big Screen Bible backup (.json)", docx: "Word (.docx)", md: "Markdown (.md)", csv: "Spreadsheet (.csv)"
          })}
          <small>Files include private notes, references and marking details without Scripture text. Only JSON can be restored. Keep your backup private.</small>
          <button class="af-primary">Export</button>`;
        const selected = () => scoped(records(), find("#afScope").value);
        controls.onchange = () => {
          const rows = selected();
          find(".af-primary").disabled = !rows.length;
          report(rows.length + " annotations");
          preview.innerHTML = rows.slice(0, 10).map(r => `<p>${escapeHtml(describe(r))}</p>`).join("");
        };
        controls.onchange();
        find(".af-primary").onclick = () => attempt(() => save(selected(), find("#afFormat").value));
      } else restore();
      controls.querySelectorAll("[data-settings-choice-toggle]").forEach(trigger => {
        bindSettingsChoiceTrigger(trigger);
        const select = trigger.closest("[data-settings-choice]").querySelector("select");
        select.onchange = () => {
          const label = select.selectedOptions[0].label;
          trigger.querySelector(".settings-choice-option-label").textContent = label;
          trigger.setAttribute("aria-label", select.getAttribute("aria-label") + ", " + label);
        };
      });
    }

    function restore() {
      controls.innerHTML = `<small>Choose a Big Screen Bible JSON backup. New entries will merge into your library and sync if signed in.</small>
        <input type="file" aria-label="Annotation backup" accept=".json,application/json">
        <label hidden><input type="checkbox"> Replace conflicting entries with the backup</label>
        <button class="af-primary" disabled>Restore</button>`;
      const input = find("input"), replace = find("[type=checkbox]"), apply = find(".af-primary");
      let file, before;

      const review = () => {
        apply.disabled = true;
        const plan = restorePlan(file, replace.checked);
        before = JSON.stringify(snapshot());
        replace.parentElement.hidden = !plan.conflicts;
        report(`${plan.added} new · ${plan.duplicates} identical · ${plan.conflicts} conflicts. ${plan.changes.length} to restore.`);
        const ordered = [...plan.conflictRows, ...file.rows.filter(row => !plan.conflictRows.has(row))];
        preview.innerHTML = ordered.slice(0, 50).map(row => `<p>${plan.conflictRows.has(row) ? "<strong>Conflict · </strong>" : ""}${escapeHtml(describe(row))}${row.kind === "Note" ? "<br>" + escapeHtml(row.note) : ""}</p>`).join("");
        if (file.rows.length > 50) preview.insertAdjacentHTML("beforeend", "<small>Showing the first 50 entries.</small>");
        apply.disabled = !plan.changes.length;
      };
      input.onchange = () => attempt(async () => {
        apply.disabled = true;
        replace.checked = false;
        replace.parentElement.hidden = true;
        preview.replaceChildren();
        const source = input.files[0];
        if (!source) return report("");
        if (source.size > 20 * 1024 * 1024) throw Error("Choose a backup under 20 MB.");
        const text = await source.text();
        if (input.files[0] !== source || !input.isConnected) return;
        try { file = JSON.parse(text); } catch { throw Error("This file is not valid JSON."); }
        review();
      });
      replace.onchange = () => attempt(review);
      apply.onclick = () => attempt(() => {
        if (before !== JSON.stringify(snapshot())) {
          review();
          return report("Your library changed. Review the backup again before restoring.");
        }
        const plan = restorePlan(file, replace.checked);
        persist(plan.next);
        const after = JSON.stringify(snapshot());
        controls.innerHTML = "<button>Undo restore</button>";
        preview.replaceChildren();
        report(plan.changes.length + " annotations restored. Undo is available until you leave this view.");
        controls.firstChild.onclick = () => attempt(() => {
          if (after !== JSON.stringify(snapshot())) throw Error("Your library changed. Undo would overwrite newer edits.");
          const prior = JSON.parse(before);
          // Preserve deletion timestamps so other devices cannot resurrect imported ink.
          for (const [key, mark] of Object.entries(plan.next.wordMarks)) {
            if (prior.wordMarks[key]?.color !== mark.color) {
              prior.wordMarks[key] = { ...mark, color: prior.wordMarks[key]?.color ?? null, time: Math.max(Date.now(), mark.time + 1) };
            }
          }
          persist(prior);
          controls.replaceChildren();
          report("Restore undone.");
        });
      });
    }
    view(tab);
    dialog.showModal();
  }
  document.addEventListener("click", e => {
    if (e.target.closest("[data-annotation-files]")) open();
  });
  return { open };
})();
