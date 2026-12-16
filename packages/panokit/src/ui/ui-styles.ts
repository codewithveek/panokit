/**
 * Styles of `panokit/ui`. Theme with --pano-accent, --pano-ink, --pano-surface, --pano-radius,
 * --pano-font and --pano-hotspot-size. Colours meet 4.5:1 with the defaults.
 */
export const uiCss =
  '.pk-h{background:var(--pano-accent,#2563eb);box-shadow:0 2px 8px #0006;transition:opacity .2s}' +
  '.pk-h:before{position:absolute;inset:0;display:grid;place-items:center;font:700 calc(var(--s)*.42)/1 Georgia,serif}' +
  '[part~=hotspot-info]:before{content:"i"}[part~=hotspot-link]:before{content:"\\2197";font-family:system-ui}' +
  '[part~=hotspot-scene]:before{content:"";inset:auto;left:50%;top:58%;width:26%;height:26%;border:solid;border-width:3px 0 0 3px;transform:translate(-50%,-50%) rotate(45deg)}' +
  '.pk-h:hover .pk-l,.pk-h:focus-visible .pk-l{clip:auto;width:auto;height:auto;left:50%;top:calc(100% + 6px);transform:translateX(-50%);padding:2px 10px;border-radius:99px}' +
  '.pk-l,.pk-ui,.pk-chip,.pk-card{background:var(--pano-surface,#fff);color:var(--pano-ink,#15181d)}' +
  '.pk-ui,.pk-chip,.pk-x{min-width:44px;min-height:44px;border:0;font:inherit;cursor:pointer}' +
  '.pk-ui,.pk-chip,.pk-card{box-shadow:0 2px 8px #0005}' +
  '.pk-ui{display:grid;place-items:center;border-radius:var(--pano-radius,12px)}.pk-ui[hidden]{display:none}.pk-ui svg{width:22px;fill:currentColor}' +
  '.pk-te{flex-direction:column}.pk-chips{display:flex;gap:6px;max-width:100%;overflow-x:auto;padding:2px}' +
  '.pk-chip{flex:none;padding:0 14px;border-radius:99px}' +
  '.pk-chip[aria-current],.pk-ui[aria-pressed=true]{background:var(--pano-accent,#2563eb);color:#fff;font-weight:600}' +
  '.pk :focus-visible{outline:3px solid var(--pano-accent,#2563eb);outline-offset:2px}' +
  '.pk-card{position:absolute;top:8px;left:8px;width:min(340px,calc(100% - 16px));max-height:calc(100% - 16px);overflow:auto;box-sizing:border-box;padding:16px;border-radius:var(--pano-radius,12px);outline:0}' +
  '.pk-card img{display:block;width:calc(100% + 32px);margin:-16px -16px 12px}' +
  '.pk-card h2{margin:0 40px 8px 0;font-size:1.25em}.pk-card p{margin:0 0 12px}.pk-card a{color:var(--pano-accent,#2563eb);font-weight:600}' +
  '.pk-x{position:absolute;top:4px;right:4px;border-radius:50%;background:inherit;color:inherit;font-size:24px}';
