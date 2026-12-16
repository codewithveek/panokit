/**
 * Core styles: layout and a plain hotspot ring. `panokit/ui` adds the full look.
 * Theme with --pano-accent, --pano-ink, --pano-surface, --pano-radius, --pano-font,
 * --pano-hotspot-size and --pano-fade-color.
 */
export const coreCss =
  ':host{display:block;position:relative;min-height:240px;overflow:hidden;contain:layout paint;' +
  'font:14px/1.4 var(--pano-font,system-ui,sans-serif);color:var(--pano-ink,#15181d);-webkit-tap-highlight-color:transparent}' +
  ':host(.pk-fs){position:fixed!important;inset:0!important;z-index:2147483647;width:auto!important;height:auto!important}' +
  '.pk,canvas,.pk-fade,.pk-hs,.pk-fb,.pk-msg{position:absolute;inset:0}' +
  '.pk{overflow:hidden;background:#000;outline:0;user-select:none;-webkit-user-select:none}' +
  '.pk:focus-visible{box-shadow:inset 0 0 0 3px var(--pano-accent,#2563eb)}' +
  'canvas{width:100%;height:100%;touch-action:none;cursor:grab}' +
  '.pk-fade{background:var(--pano-fade-color,#000);opacity:0}' +
  '.pk-fade,.pk-hs,.pk-hint,.pk-slot{pointer-events:none}' +
  '.pk-hs{overflow:hidden;overflow:clip}' +
  '.pk-h{--s:var(--pano-hotspot-size,44px);position:absolute;left:0;top:0;width:var(--s);height:var(--s);margin:calc(var(--s)/-2);box-sizing:border-box;' +
  'padding:0;border:3px solid #fff;border-radius:50%;background:#0008;color:#fff;font:inherit;cursor:pointer;pointer-events:auto}' +
  '.pk-h:focus-visible{outline:3px solid var(--pano-accent,#2563eb);outline-offset:2px}' +
  '.pk-off{opacity:0;pointer-events:none}.pk-busy{border-style:dotted}' +
  '.pk-l,.pk-sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}' +
  '.pk-slot{position:absolute;display:flex;flex-wrap:wrap;gap:8px}.pk-slot>*{pointer-events:auto}' +
  '.pk-ts{top:8px;left:8px}.pk-te{top:8px;right:8px}.pk-b{bottom:8px;left:8px;right:8px;justify-content:center}' +
  '.pk-btn{min-width:44px;min-height:44px}' +
  '.pk-msg{display:grid;place-content:center;justify-items:center;padding:24px;text-align:center;color:#fff;background:#000b}' +
  '.pk-hint{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);padding:8px 16px;border-radius:99px;background:#000c;color:#fff;opacity:0;transition:opacity .2s}' +
  '.pk-on{opacity:1}.pk-fb{overflow:auto hidden}.pk-fb img{height:100%;max-width:none}[hidden]{display:none!important}';
