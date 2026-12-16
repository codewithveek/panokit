import { h } from '../core/dom/dom';
import type { Hotspot, InfoHotspot, Tour } from '../core/tour/tour-types';
import type { PanokitPlugin } from '../core/viewer/viewer-state';
import { addDays, dateRange, formatMoney, isDate, nights, today, type Money } from './dates';

export type { Money };

export type Availability =
  | { status: 'available' | 'limited'; left?: number; pricePerNight: Money }
  | { status: 'soldout'; nextAvailable?: { checkIn: string; checkOut: string } }
  | { status: 'unknown' };

export type FetchAvailability = (query: {
  roomTypes: string[];
  /** 'YYYY-MM-DD', a calendar date in the hotel's time zone. */
  checkIn: string;
  checkOut: string;
  signal: AbortSignal;
}) => Promise<Record<string, Availability>>;

export interface AvailabilityOptions {
  /** Gets availability for the room types and dates. Or use `endpoint`. */
  fetchAvailability?: FetchAvailability;
  /**
   * Shortcut: `GET {endpoint}?roomTypes=a,b&checkIn=…&checkOut=…`, which answers with the
   * record that `fetchAvailability` returns.
   */
  endpoint?: string;
  /**
   * Opened by the Book button unless a `book` listener calls `preventDefault()`, such as
   * `https://book.example.com/?room={roomType}&in={checkIn}&out={checkOut}`.
   */
  bookingUrl?: string;
  /** The hotel's time zone, such as 'Africa/Lagos'. The earliest check-in is today there. */
  timeZone?: string;
}

/** String keys, in the order of the tables below. Sites override them with `strings`. */
const KEYS =
  'dates checkIn checkOut pick checking available perNight night nights left fewLeft soldBadge soldout unknown book instead check confirm'.split(
    ' ',
  );
const table = (s: string) => Object.fromEntries(s.split('|').map((v, i) => [KEYS[i], v]));
const STRINGS = {
  en: table(
    'Your dates|Check-in|Check-out|Choose your dates to see availability|Checking availability…|Available|{0} per night|1 night|{0} nights|Only {0} left|Few left|Sold out|Sold out for {0}|We could not check availability|Book this room|Check {0} instead|Check availability|Prices and availability are confirmed at checkout.',
  ),
  fr: table(
    'Vos dates|Arrivée|Départ|Choisissez vos dates pour voir les disponibilités|Vérification des disponibilités…|Disponible|{0} la nuit|1 nuit|{0} nuits|Plus que {0}|Presque complet|Complet|Complet du {0}|Nous n’avons pas pu vérifier les disponibilités|Réserver cette chambre|Voir le {0}|Voir les disponibilités|Les prix et les disponibilités sont confirmés au paiement.',
  ),
};

// Buttons and the date bar borrow `.pk-ui` from panokit/ui for size, colours and focus.
const CSS =
  '.pk-ui.pk-dates{display:flex;gap:8px;padding:4px 10px;cursor:auto}.pk-dates label{display:grid;font-size:12px}' +
  '.pk-badge{position:absolute;left:50%;bottom:110%;transform:translateX(-50%);white-space:nowrap;padding:0 8px;border-radius:99px;background:#15181d;color:#fff;font:600 12px/1.6 inherit}' +
  '.pk-chip .pk-badge{position:static;transform:none;margin-left:2px}.pk-sold{filter:grayscale(1)}' +
  '.pk-ui.pk-btn{width:100%;margin:0 0 12px;background:var(--pano-accent,#2563eb);color:#fff;font-weight:600}.pk-note{font-size:12px}';

const KEY = 'panokit-dates';

/**
 * `panokit/availability`: shows whether a room type is free for the guest's dates, with a
 * date bar, badges on hotspots and scene chips with `data.roomType`, and a Book button in
 * the card. It never shows whether a room is occupied now, and never guesses: a failed
 * request means `unknown`.
 */
export function availability(o: AvailabilityOptions = {}): PanokitPlugin {
  return {
    name: 'availability',
    setup(ctx) {
      const { viewer, t, lang } = ctx;
      ctx.addStrings(STRINGS);
      ctx.addStyles(CSS);
      const first = today(o.timeZone);
      let dates: { in: string; out: string } | null = null;
      try {
        const s = JSON.parse(sessionStorage.getItem(KEY) || 'null');
        if (isDate(s?.in) && isDate(s?.out) && s.in >= first && s.out > s.in) dates = s;
      } catch {}

      // ---- date bar -------------------------------------------------------------------
      const input = (label: string) => {
        const i = h('input', { type: 'date' });
        return [i, h('label', null, t(label), i)] as const;
      };
      const [cin, lin] = input('checkIn');
      const [cout, lout] = input('checkOut');
      ctx.addControl(
        h('div', { class: 'pk-ui pk-dates', role: 'group', 'aria-label': t('dates') }, lin, lout),
        'bottom',
      );
      const showDates = () => {
        cin.min = first;
        cin.value = dates?.in || '';
        cout.min = addDays(cin.value || first, 1);
        cout.value = dates?.out || '';
      };
      const setDates = (d: { in: string; out: string } | null) => {
        dates = d;
        showDates();
        try {
          sessionStorage.setItem(KEY, JSON.stringify(d));
        } catch {}
        request();
      };
      cin.onchange = cout.onchange = () => {
        const a = isDate(cin.value) && cin.value >= first ? cin.value : '';
        let b = cout.value;
        if (a && !(isDate(b) && b > a)) b = addDays(a, 1);
        setDates(a ? { in: a, out: b } : null);
      };
      showDates();

      // ---- data -----------------------------------------------------------------------
      const cache = new Map<string, { at: number; data: Record<string, Availability> }>();
      let data: Record<string, Availability> | null = null;
      let ac: AbortController | null = null;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const fetcher: FetchAvailability =
        o.fetchAvailability ||
        (async (q) => {
          const u = new URL(o.endpoint || '', document.baseURI);
          u.search = new URLSearchParams({
            roomTypes: q.roomTypes.join(','),
            checkIn: q.checkIn,
            checkOut: q.checkOut,
          }).toString();
          const r = await fetch(u, { signal: q.signal });
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        });

      const roomTypes = (tour: Tour | null): string[] => {
        const s = new Set<string>();
        for (const sc of Object.values(tour?.scenes || {})) {
          const add = (d?: Record<string, unknown>) =>
            typeof d?.roomType === 'string' && s.add(d.roomType);
          add(sc.data);
          for (const hs of sc.hotspots || []) add(hs.data);
        }
        return [...s].sort();
      };

      function request(): void {
        clearTimeout(timer);
        ac?.abort();
        data = null;
        const rooms = roomTypes(viewer.getTour());
        const d = dates;
        const key = d && `${d.in}/${d.out}`;
        const hit = key && cache.get(key);
        if (!d || !rooms.length || (hit && Date.now() - hit.at < 60000)) {
          data = hit ? hit.data : null;
          return update();
        }
        update();
        const my = (ac = new AbortController());
        timer = setTimeout(async () => {
          let r: Record<string, Availability>;
          try {
            r =
              (await fetcher({
                roomTypes: rooms,
                checkIn: d.in,
                checkOut: d.out,
                signal: my.signal,
              })) || {};
          } catch {
            if (my.signal.aborted) return;
            // Never guess: a failed request means unknown.
            r = {};
          }
          if (my.signal.aborted) return;
          const all: Record<string, Availability> = {};
          for (const room of rooms) all[room] = r[room]?.status ? r[room] : { status: 'unknown' };
          cache.set(key!, { at: Date.now(), data: all });
          data = all;
          update();
        }, 250);
      }

      // ---- badges ---------------------------------------------------------------------
      const badgeText = (a: Availability): string =>
        a.status === 'soldout'
          ? t('soldBadge')
          : a.status === 'limited'
            ? a.left
              ? t('left', a.left)
              : t('fewLeft')
            : '';
      const marked: [string, HTMLElement, string | null][] = [];
      const badge = (room: string, el: HTMLElement): void => {
        el.querySelector('.pk-badge')?.remove();
        const a = data?.[room];
        const text = a ? badgeText(a) : '';
        el.classList.toggle('pk-sold', a?.status === 'soldout');
        // The space keeps the visible text a part of the name ("Suite Only 2 left").
        if (text) el.append(h('span', { class: 'pk-badge', 'aria-hidden': 'true' }, ' ' + text));
        // Hotspots are named by aria-label, so the status goes there too.
        const m = marked.find((x) => x[1] === el);
        if (m?.[2]) el.setAttribute('aria-label', text ? `${m[2]}, ${text}` : m[2]);
      };
      const mark = (hs: Hotspot, el: HTMLElement) => {
        const room = hs.data?.roomType;
        if (typeof room !== 'string') return;
        // Scene chips are named by their text: keep that name, with the status after it.
        marked.push([room, el, el.getAttribute('aria-label') || el.textContent]);
        badge(room, el);
      };
      ctx.decorateHotspot('*', mark);
      ctx.decorateHotspot('chip', mark);

      // ---- card -----------------------------------------------------------------------
      let open: InfoHotspot | null = null;
      const book = (room: string) => {
        const d = dates;
        if (!d) return;
        const detail = { roomType: room, checkIn: d.in, checkOut: d.out };
        if (!ctx.emit('book', detail, true) || !o.bookingUrl) return;
        const url = new URL(
          o.bookingUrl.replace(/\{(\w+)\}/g, (_, k: string) =>
            encodeURIComponent(detail[k as keyof typeof detail] ?? ''),
          ),
          document.baseURI,
        );
        // The URL may come from tour.json: only web pages, never javascript: or data:.
        if (/^https?:$/.test(url.protocol)) window.open(url, '_blank', 'noopener');
      };
      const button = (label: string, fn: () => void) => {
        const b = h('button', { class: 'pk-ui pk-btn', type: 'button' }, label);
        b.onclick = fn;
        return b;
      };
      function status(room: string): Node[] {
        const d = dates;
        const a = data?.[room];
        if (!d) return [h('p', null, t('pick'))];
        if (!a) return [h('p', { role: 'status' }, t('checking'))];
        const n = nights(d.in, d.out);
        const out: Node[] = [];
        if (a.status === 'available' || a.status === 'limited') {
          const price = t('perNight', formatMoney(lang, a.pricePerNight));
          out.push(
            h(
              'p',
              null,
              a.status === 'available'
                ? [t('available'), price, n === 1 ? t('night') : t('nights', n)].join(' · ')
                : badgeText(a) + ' · ' + price,
            ),
            button(t('book'), () => book(room)),
          );
        } else if (a.status === 'soldout') {
          out.push(h('p', null, t('soldout', dateRange(lang, d.in, d.out))));
          const next = a.nextAvailable;
          if (next && isDate(next.checkIn) && isDate(next.checkOut))
            out.push(
              button(t('instead', dateRange(lang, next.checkIn, next.checkOut)), () =>
                setDates({ in: next.checkIn, out: next.checkOut }),
              ),
            );
        } else
          out.push(
            h('p', null, t('unknown')),
            button(t('check'), () => book(room)),
          );
        out.push(h('p', { class: 'pk-note' }, t('confirm')));
        return out;
      }
      const show = (hs: InfoHotspot) => {
        open = hs;
        ctx.showCard({
          title: hs.label,
          text: hs.text,
          image: hs.image,
          link: hs.link,
          body: status(hs.data!.roomType as string),
        });
      };
      ctx.on('hotspotclick', (e) => {
        const hs = e.hotspot;
        if (hs.type !== 'info' || typeof hs.data?.roomType !== 'string') return;
        e.preventDefault();
        show(hs);
      });
      ctx.on('scenechange', () => (open = null));

      function update(): void {
        for (let i = marked.length; i--;)
          if (marked[i][1].isConnected) badge(marked[i][0], marked[i][1]);
          else marked.splice(i, 1);
        if (open) show(open);
      }
      ctx.on('tourload', request);
      if (viewer.getTour()) request();
      return () => {
        clearTimeout(timer);
        ac?.abort();
      };
    },
  };
}

export default availability;
