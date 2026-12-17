import { h } from '../core/dom/dom';
import type { CardContent, CardImpl, ModuleContext } from '../core/viewer/viewer-state';

/**
 * The info card: a non-modal dialog with a title, an image, text, a link and any nodes a
 * plugin adds. It takes focus when it opens and gives it back when it closes.
 */
export function createCard(ctx: ModuleContext): CardImpl {
  const el = h('div', {
    class: 'pk-card',
    part: 'card',
    role: 'dialog',
    'aria-labelledby': 'pk-ct',
    tabindex: -1,
    hidden: true,
  });
  let back: HTMLElement | null = null;
  ctx.addLayer(el);

  const card: CardImpl = {
    show(c: CardContent, from?: Element | null) {
      const x = h('button', { class: 'pk-x', type: 'button', 'aria-label': ctx.t('close') }, '×');
      x.onclick = () => card.close();
      const link = typeof c.link === 'string' ? { href: c.link, label: ctx.t('more') } : c.link;
      el.replaceChildren(
        x,
        c.image ? h('img', { src: c.image, alt: '' }) : '',
        h('h2', { id: 'pk-ct' }, c.title || ''),
        c.text ? h('p', null, c.text) : '',
        link
          ? h(
              'a',
              {
                href: link.href,
                target: '_blank',
                rel: 'noopener noreferrer',
                'aria-label': ctx.t('newtab', link.label),
              },
              link.label,
            )
          : '',
        ...[c.body || []].flat(),
      );
      if (!back)
        back = (from || (el.getRootNode() as ShadowRoot).activeElement) as HTMLElement | null;
      el.hidden = false;
      el.focus();
    },
    close() {
      if (el.hidden) return false;
      el.hidden = true;
      el.replaceChildren();
      back?.focus();
      back = null;
      return true;
    },
  };
  return card;
}
