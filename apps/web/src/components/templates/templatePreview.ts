import type { Template } from '../../templates/templates';

/** Thumbnails already made (or being made), per template and theme. */
const previews = new Map<string, Promise<string | null>>();

/**
 * A picture of a template's top level, laid out as inserting it would lay
 * it out and drawn by the renderer embeds use (an SVG data URL). Made on
 * first use, off the main bundle, and kept for the visit. Null if it can't
 * be drawn: the card still works without it.
 */
export function templatePreview(
  template: Template,
  theme: 'light' | 'dark',
): Promise<string | null> {
  const key = `${template.id}:${theme}`;
  let made = previews.get(key);
  if (!made) {
    made = (async () => {
      try {
        const [{ parseMermaidFlowchart }, { previewMermaidGraph }, { renderSvgMarkup }] =
          await Promise.all([
            import('@mavisdraw/compat'),
            import('../../import/mermaidImport'),
            import('@mavisdraw/export/svg-markup'),
          ]);
        const { elements, contentsOf } = await previewMermaidGraph(
          parseMermaidFlowchart(template.mermaid),
          {
            nodeExtras: (id) => template.looks?.[id],
          },
        );
        const svg = renderSvgMarkup(elements, {
          theme,
          padding: 16,
          background: false,
          contentsOf,
        });
        return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
      } catch {
        return null;
      }
    })();
    previews.set(key, made);
  }
  return made;
}
