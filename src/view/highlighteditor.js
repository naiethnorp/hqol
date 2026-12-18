// Settings → Highlight tags: a list editor.
//   [✓] tag name | shown as (text, emoji or image URL) | preview | color | ×
// with Add, Export, Import and Reset to defaults. Every change saves at once.
// The same editor serves Settings → Hide tags (hide: true).

import { h, clear } from "../core/dom.js";
import { settings } from "../core/settings.js";
import { cleanList, cleanEntry, activeList, exportList, importList, siteHidden } from "../core/highlight.js";
import { highlightBadge } from "./badge.js";
import { toast } from "./toast.js";

export function highlightEditor({ site, ctx, hide = false }) {
  // Shown when color is "": the theme's red (--warn), or black for hide tags.
  const DEFAULT_COLOR = hide ? "#000000" : "#e5484d";
  const key = hide ? "hiddenTags" : "highlightTags";
  const defaults = () => (hide ? siteHidden(site) : site.highlightTags);
  const word = hide ? "hide" : "highlight";
  const stored = () => settings.site(site.id)[key];
  // Editor rows: may hold half-typed entries (empty name, duplicate) that the
  // saved list leaves out.
  let rows = cleanList(stored() || defaults()).map((e) => ({ ...e }));

  // Update the open page: a tag that became active starts ticked (like the
  // defaults); one turned off, renamed or removed is unticked, so it doesn't
  // stay behind as an ordinary picked tag. Hide tags the same, as hidden tags.
  const apply = (list) => {
    const f = ctx.filter;
    if (!f) return;
    const before = new Set((hide ? f.hiddenTags : f.highlightTags).map((e) => e.name));
    const active = activeList(list);
    const now = new Set(active.map((e) => e.name));
    hide ? f.setHiddenTags(active) : f.setHighlightTags(active);
    const set = (names, on) => (hide ? f.setHidden(names, on) : f.setTags(names, on));
    const added = [...now].filter((n) => !before.has(n));
    const gone = [...before].filter((n) => !now.has(n));
    if (gone.length) set(gone, false);
    if (added.length) set(added, true);
  };

  const save = () => {
    const list = cleanList(rows);
    settings.setSite(site.id, key, list);
    apply(list);
  };

  const body = h("div", { class: "hl-rows" });
  const render = () => {
    clear(body);
    const names = new Map();
    for (const r of rows) {
      const n = cleanEntry(r)?.name;
      if (n) names.set(n, (names.get(n) || 0) + 1);
    }
    body.append(
      h(
        "div",
        { class: "hl-row head" },
        h("span", { title: "In use", text: "On" }),
        h("span", { text: "Tag name" }),
        h("span", { text: "Shown as" }),
        h("span"),
        h("span", { text: "Color" }),
        h("span"),
      ),
      ...rows.map((r, i) => row(r, i, names)),
    );
    if (!rows.length) body.append(h("div", { class: "hint", text: `No ${word} tags. Add one below.` }));
  };

  const row = (r, i, names) => {
    const preview = h("span", { class: "hl-preview" });
    const showPreview = () => {
      const e = cleanEntry(r);
      clear(preview).append(e ? highlightBadge(e, { off: !r.enabled, hide }) : "");
    };
    showPreview();
    const name = cleanEntry(r)?.name;
    const dup = name && names.get(name) > 1;
    const colorIn = h("input", {
      type: "color",
      value: r.color || DEFAULT_COLOR,
      title: "Chip color",
      oninput: (e) => {
        r.color = e.target.value;
        showPreview();
      },
      onchange: () => {
        save();
        render();
      },
    });
    return h(
      "div",
      { class: ["hl-row", !r.enabled && "disabled"] },
      h("input", {
        type: "checkbox",
        checked: r.enabled,
        title: "Use this tag (off = keep it in the list but don't show it)",
        onchange: (e) => {
          r.enabled = e.target.checked;
          save();
          render();
        },
      }),
      h("input", {
        type: "text",
        value: r.name,
        placeholder: "tag name",
        class: [(!name || dup) && "bad"],
        title: dup ? "Listed twice: only the first one is used" : !name ? "Needs a tag name" : "",
        oninput: (e) => {
          r.name = e.target.value;
          showPreview();
        },
        onchange: () => {
          save();
          render();
        },
      }),
      h("input", {
        type: "text",
        value: r.code,
        placeholder: "(tag name)",
        title: "Text or emoji (up to 32 characters), or an image URL. Empty = the tag name",
        oninput: (e) => {
          r.code = e.target.value;
          showPreview();
        },
        onchange: () => {
          save();
          render();
        },
      }),
      preview,
      h(
        "span",
        { class: "hl-color" },
        colorIn,
        r.color
          ? h("button", {
              class: "link",
              text: "↺",
              title: "Default color",
              onclick: () => {
                r.color = "";
                save();
                render();
              },
            })
          : null,
      ),
      h("button", {
        class: "link x",
        text: "×",
        title: "Remove",
        onclick: () => {
          rows.splice(i, 1);
          save();
          render();
        },
      }),
    );
  };

  const importFile = h("input", {
    type: "file",
    accept: "application/json,.json",
    hidden: true,
    onchange: async (e) => {
      const f = e.target.files[0];
      e.target.value = "";
      if (!f) return;
      try {
        rows = importList(await f.text()).map((x) => ({ ...x }));
        save();
        render();
        toast(`Imported ${rows.length} ${word} tags`);
      } catch (err) {
        toast(`Import failed: ${err.message}`, { bad: true });
      }
    },
  });

  render();
  return h(
    "div",
    { class: "hl-editor" },
    body,
    h(
      "div",
      { class: "actions", style: { justifyContent: "flex-start", marginTop: "6px" } },
      h("button", {
        class: "btn",
        text: "+ Add",
        onclick: () => {
          rows.push({ name: "", code: "", color: "", enabled: true });
          render();
          body.querySelector(".hl-row:last-child input[type=text]")?.focus();
        },
      }),
      h("button", {
        class: "btn",
        text: "Export",
        onclick: () => {
          const blob = new Blob([exportList(site.id, rows, `${word}-tags`)], { type: "application/json" });
          const a = h("a", { href: URL.createObjectURL(blob), download: `hqol-${word}-${site.id}.json` });
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        },
      }),
      h("button", { class: "btn", text: "Import", onclick: () => importFile.click() }),
      importFile,
      h("button", {
        class: "btn ghost",
        text: "Reset to defaults",
        onclick: () => {
          settings.setSite(site.id, key, null);
          rows = cleanList(defaults()).map((e) => ({ ...e }));
          apply(defaults());
          render();
        },
      }),
    ),
  );
}
