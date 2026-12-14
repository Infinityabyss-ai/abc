(() => {
  const STORAGE_KEY = "customWebsitePresets";
  const LABEL = "My websites";
  let active = false;
  let panel = null;

  const api = globalThis.browser || globalThis.chrome;
  const readPresets = async () => {
    try {
      const result = await api.storage.local.get(STORAGE_KEY);
      return Array.isArray(result[STORAGE_KEY]) ? result[STORAGE_KEY] : [];
    } catch {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    }
  };
  const writePresets = async (presets) => {
    try { await api.storage.local.set({ [STORAGE_KEY]: presets }); }
    catch { localStorage.setItem(STORAGE_KEY, JSON.stringify(presets)); }
  };
  const textOf = (element) => (element?.textContent || "").trim();
  const findText = (text) => [...document.querySelectorAll("button, div, span")]
    .find((element) => textOf(element) === text && element.offsetParent !== null);
  const setNativeValue = (element, value) => {
    const prototype = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(prototype, "value").set.call(element, value);
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
  };
  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  async function openInManualForm(preset) {
    active = false;
    panel?.remove();
    panel = null;
    const manual = findText("Add manually");
    manual?.click();
    for (let attempt = 0; attempt < 30; attempt += 1) {
      await delay(100);
      const url = document.querySelector('input[placeholder="https://"]');
      const name = document.querySelector('input[placeholder="Website name"]');
      const description = document.querySelector('textarea[placeholder*="description"]');
      if (url && name && description) {
        setNativeValue(url, preset.url);
        setNativeValue(name, preset.name);
        setNativeValue(description, preset.description || "");
        url.dispatchEvent(new Event("blur", { bubbles: true }));
        name.dispatchEvent(new Event("blur", { bubbles: true }));
        return;
      }
    }
  }

  function field(label, name, type = "input") {
    const wrap = document.createElement("label");
    wrap.className = "custom-preset-field";
    wrap.textContent = label;
    const control = document.createElement(type);
    control.name = name;
    control.required = name !== "description";
    if (name === "url") control.placeholder = "https://example.com";
    wrap.append(control);
    return wrap;
  }

  async function render(dialog) {
    panel?.remove();
    panel = document.createElement("section");
    panel.className = "custom-presets-panel";
    panel.innerHTML = `<header><div><h2>${LABEL}</h2><p>Reusable sites stored on this device</p></div><div class="custom-preset-header-actions"><button class="custom-preset-bulk">Bulk add</button><button class="custom-preset-new">+ New website</button></div></header><div class="custom-preset-content"></div>`;
    dialog.append(panel);
    const content = panel.querySelector(".custom-preset-content");
    const presets = await readPresets();

    const showList = () => {
      content.replaceChildren();
      if (!presets.length) {
        content.innerHTML = '<div class="custom-preset-empty"><strong>No saved websites yet</strong><span>Create a reusable website, then click it here whenever you want to add it.</span></div>';
        return;
      }
      const grid = document.createElement("div");
      grid.className = "custom-preset-grid";
      presets.forEach((preset, index) => {
        const card = document.createElement("article");
        card.className = "custom-preset-card";
        let host = preset.url;
        try { host = new URL(/^https?:\/\//i.test(preset.url) ? preset.url : `https://${preset.url}`).hostname; } catch {}
        card.innerHTML = `<button class="custom-preset-open"><span class="custom-preset-avatar">${(preset.name || host).slice(0, 2).toUpperCase()}</span><span><strong></strong><small></small><em></em></span></button><button class="custom-preset-delete" title="Delete">×</button>`;
        card.querySelector("strong").textContent = preset.name;
        card.querySelector("small").textContent = preset.description || host;
        card.querySelector("em").textContent = host;
        card.querySelector(".custom-preset-open").onclick = () => openInManualForm(preset);
        card.querySelector(".custom-preset-delete").onclick = async () => {
          presets.splice(index, 1); await writePresets(presets); showList();
        };
        grid.append(card);
      });
      content.append(grid);
    };

    const showForm = () => {
      content.replaceChildren();
      const form = document.createElement("form");
      form.className = "custom-preset-form";
      form.append(field("Website address", "url"), field("Website name", "name"), field("Description (optional)", "description", "textarea"));
      form.insertAdjacentHTML("beforeend", '<div class="custom-preset-actions"><button type="button">Cancel</button><button type="submit">Save website</button></div>');
      form.querySelector('[type="button"]').onclick = showList;
      form.onsubmit = async (event) => {
        event.preventDefault();
        const data = new FormData(form);
        presets.unshift({ id: crypto.randomUUID(), url: data.get("url").trim(), name: data.get("name").trim(), description: data.get("description").trim() });
        await writePresets(presets); showList();
      };
      content.append(form);
      form.elements.url.focus();
    };
    const showBulkForm = () => {
      content.replaceChildren();
      const form = document.createElement("form");
      form.className = "custom-preset-form custom-preset-bulk-form";
      form.innerHTML = `<h3>Bulk add websites</h3><p>Add one website per line. Use <code>URL | Name | Description</code>, or enter only a URL and the name will be generated automatically.</p><label class="custom-preset-field">Websites<textarea name="websites" required placeholder="https://github.com | GitHub | Code hosting and collaboration\nhttps://wikipedia.org\nexample.com | Example"></textarea></label><div class="custom-preset-bulk-result" aria-live="polite"></div><div class="custom-preset-actions"><button type="button">Cancel</button><button type="submit">Add websites</button></div>`;
      form.querySelector('[type="button"]').onclick = showList;
      form.onsubmit = async (event) => {
        event.preventDefault();
        const lines = form.elements.websites.value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
        const additions = [];
        const invalid = [];
        for (const line of lines) {
          const [rawUrl, rawName = "", rawDescription = ""] = line.split("|").map((part) => part.trim());
          try {
            const parsed = new URL(/^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`);
            if (!parsed.hostname.includes(".") && parsed.hostname !== "localhost") throw new Error();
            const host = parsed.hostname.replace(/^www\./i, "");
            const generatedName = host.split(".")[0].replace(/[-_]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
            additions.push({ id: crypto.randomUUID(), url: parsed.href, name: rawName || generatedName, description: rawDescription || host });
          } catch { invalid.push(rawUrl || line); }
        }
        if (invalid.length) {
          form.querySelector(".custom-preset-bulk-result").textContent = `Check these invalid addresses: ${invalid.join(", ")}`;
          return;
        }
        const known = new Set(presets.map((preset) => preset.url.replace(/\/$/, "").toLowerCase()));
        const unique = additions.filter((preset) => !known.has(preset.url.replace(/\/$/, "").toLowerCase()));
        presets.unshift(...unique);
        await writePresets(presets);
        showList();
      };
      content.append(form);
      form.elements.websites.focus();
    };
    panel.querySelector(".custom-preset-new").onclick = showForm;
    panel.querySelector(".custom-preset-bulk").onclick = showBulkForm;
    showList();
  }

  function enhance() {
    const popular = findText("Popular");
    const manual = findText("Add manually");
    if (!popular || !manual || document.querySelector(".custom-presets-tab")) return;
    const tab = document.createElement("div");
    tab.className = `${manual.className} custom-presets-tab`;
    tab.textContent = LABEL;
    tab.tabIndex = 0;
    tab.onclick = () => {
      active = true;
      let dialog = popular.parentElement;
      while (dialog?.parentElement && (dialog.getBoundingClientRect().width < 700 || dialog.getBoundingClientRect().height < 400)) dialog = dialog.parentElement;
      if (!dialog) return;
      dialog.classList.add("custom-presets-host");
      render(dialog);
    };
    tab.onkeydown = (event) => { if (event.key === "Enter" || event.key === " ") tab.click(); };
    manual.insertAdjacentElement("afterend", tab);
  }

  new MutationObserver(() => {
    if (active && !findText("Popular")) { active = false; panel = null; }
    enhance();
  }).observe(document.documentElement, { childList: true, subtree: true });
  enhance();
})();
