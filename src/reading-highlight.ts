// Reading view: wrap each marker in a tinted span. Works on rendered text nodes, so code blocks and
// inline code (<pre>/<code>) are skipped, and comments never reach the DOM in the first place.

import { MarkdownPostProcessorContext } from "obsidian";
import { isExcluded } from "./exclusions";
import { findFirstMarker } from "./scanner";
import { MarkerTrackerSettings } from "./settings-model";

const SKIP_TAGS = new Set(["CODE", "PRE", "SCRIPT", "STYLE", "TEXTAREA"]);

function shouldSkip(node: Node, root: HTMLElement): boolean {
  for (let el = node.parentElement; el && el !== root.parentElement; el = el.parentElement) {
    if (SKIP_TAGS.has(el.tagName) || el.classList.contains("mt-inline") || el.classList.contains("frontmatter")) return true;
    if (el === root) break;
  }
  return false;
}

export function highlightMarkers(el: HTMLElement, ctx: MarkdownPostProcessorContext, s: MarkerTrackerSettings): void {
  if (!s.highlightInNotes) return;
  if (ctx.sourcePath && isExcluded(ctx.sourcePath, s.excludedFolders)) return;
  const tags = s.tags.filter((t) => t.enabled);
  if (tags.length === 0) return;
  const byId = new Map(tags.map((t) => [t.id, t] as const));

  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if (n.nodeValue && !shouldSkip(n, el)) nodes.push(n as Text);
  }

  for (const node of nodes) {
    const text = node.nodeValue ?? "";
    const hit = findFirstMarker(text, tags);
    if (!hit) continue;
    const tag = byId.get(hit.tag.id);
    if (!tag) continue;
    // Split the text node into: before | marker | after, without touching any innerHTML.
    const marker = node.splitText(hit.idx);
    marker.splitText(tag.marker.length);
    const span = doc.createElement("span");
    span.className = `mt-inline mt-color-${tag.color}`;
    marker.parentNode?.replaceChild(span, marker);
    span.appendChild(marker);
  }
}
