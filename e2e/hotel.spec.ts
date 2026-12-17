import AxeBuilder from '@axe-core/playwright';
import { test, type Page, type Route } from '@playwright/test';
import { expect, openElement, view } from './helpers';

// The hotel plugins on <pano-tour>: availability, hash and gyro. The availability API is
// answered here, so every state can be checked; demo.spec.ts uses the mock server.

const TOUR = 'tours/hotel.json';
const NGN = (n: number) => ({ amountMinor: n * 100, currency: 'NGN' });

/** A calendar date in Lagos, `days` after today there. */
function lagos(days = 0): string {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(new Date());
  return new Date(Date.parse(today + 'T00:00:00Z') + days * 864e5).toISOString().slice(0, 10);
}

interface Api {
  calls: URLSearchParams[];
  /** Answers the next requests with this status code, or this body. */
  answer: { status: number; body?: unknown };
}

const DEFAULT = (q: URLSearchParams) => ({
  king: { status: 'available', pricePerNight: NGN(185000) },
  suite: { status: 'limited', left: 2, pricePerNight: NGN(420000) },
  twin: {
    status: 'soldout',
    nextAvailable: { checkIn: q.get('checkOut'), checkOut: lagos(14) },
  },
  // loft is left out: it shows as unknown.
});

async function api(page: Page): Promise<Api> {
  const a: Api = { calls: [], answer: { status: 200 } };
  await page.route('**/api/test-availability?*', async (route: Route) => {
    const q = new URL(route.request().url()).searchParams;
    a.calls.push(q);
    await route.fulfill({
      status: a.answer.status,
      contentType: 'application/json',
      body: JSON.stringify(a.answer.body ?? DEFAULT(q)),
    });
  });
  return a;
}

const tour = (page: Page) => page.locator('pano-tour');
const card = (page: Page) => tour(page).getByRole('dialog');
// By position, so they work in every language.
const checkIn = (page: Page) => tour(page).locator('input[type=date]').first();
const checkOut = (page: Page) => tour(page).locator('input[type=date]').last();

async function open(page: Page, attrs: Record<string, string> = {}): Promise<Api> {
  const a = await api(page);
  await openElement(page, { src: TOUR, ...attrs });
  return a;
}

async function setDates(page: Page, a: string, b: string): Promise<void> {
  await checkIn(page).fill(a);
  await checkOut(page).fill(b);
}

/** Opens the card of the info hotspot with this id: king, suite, twin or loft. */
async function openCard(page: Page, id: string): Promise<void> {
  await tour(page).locator(`[data-id=${id}]`).click();
  await expect(card(page)).toBeVisible();
}

test.describe('availability', () => {
  test('asks for dates first, and check-in starts today in the hotel', async ({ page }) => {
    const a = await open(page);
    await expect(tour(page).getByRole('group', { name: 'Your dates' })).toBeVisible();
    await expect(tour(page).getByLabel('Check-in')).toBeVisible();
    await expect(tour(page).getByLabel('Check-out')).toBeVisible();
    await expect(checkIn(page)).toHaveAttribute('min', lagos());
    await expect(checkOut(page)).toHaveAttribute('min', lagos(1));
    await openCard(page, 'king');
    await expect(card(page)).toContainText('Choose your dates to see availability');
    await expect(card(page).getByRole('button', { name: 'Book this room' })).toHaveCount(0);
    expect(a.calls).toHaveLength(0);
  });

  test('sends one batched request per date change and badges the rooms', async ({ page }) => {
    const a = await open(page);
    await setDates(page, lagos(10), lagos(12));
    await expect(tour(page).getByText('Only 2 left').first()).toBeVisible();
    // The check-in change and the check-out change are debounced into one request.
    expect(a.calls).toHaveLength(1);
    expect(Object.fromEntries(a.calls[0])).toEqual({
      roomTypes: 'king,loft,suite,twin',
      checkIn: lagos(10),
      checkOut: lagos(12),
    });
    const twin = tour(page).getByRole('button', { name: 'About Twin room, Sold out' });
    await expect(twin).toBeVisible();
    await expect(twin).toHaveClass(/pk-sold/);
    await expect(twin).toContainText('Sold out');
    // Both hotspots of the suite, and its scene chip.
    await expect(tour(page).getByRole('button', { name: /Suite, Only 2 left$/ })).toHaveCount(3);
    await expect(tour(page).getByRole('button', { name: /^About King room$/ })).toBeVisible();
    // The scene chip of the suite has the badge too.
    await expect(
      tour(page).getByRole('navigation', { name: 'Scenes' }).getByRole('button', {
        name: 'Suite, Only 2 left',
      }),
    ).toBeVisible();
  });

  test('the card shows each status with its button', async ({ page }) => {
    await open(page);
    await setDates(page, lagos(10), lagos(12));
    await expect(tour(page).getByText('Sold out').first()).toBeVisible();

    await openCard(page, 'king');
    await expect(card(page)).toContainText('Available · ₦185,000 per night · 2 nights');
    await expect(card(page).getByRole('button', { name: 'Book this room' })).toBeVisible();
    await expect(card(page)).toContainText('Prices and availability are confirmed at checkout.');
    await page.keyboard.press('Escape');

    await openCard(page, 'suite');
    await expect(card(page)).toContainText('Only 2 left · ₦420,000 per night');
    await expect(card(page).getByRole('button', { name: 'Book this room' })).toBeVisible();
    await page.keyboard.press('Escape');

    await openCard(page, 'loft');
    await expect(card(page)).toContainText('We could not check availability');
    await expect(card(page).getByRole('button', { name: 'Check availability' })).toBeVisible();
    await page.keyboard.press('Escape');

    await openCard(page, 'twin');
    // "Dec 26 – 28" in English, "26–28 Dec" in British English.
    await expect(card(page)).toContainText(/Sold out for (\w+ \d+|\d+)\s?–\s?\d+/);
    const instead = card(page).getByRole('button', { name: /^Check .+ instead$/ });
    await instead.click();
    // The suggested dates become the guest's dates.
    await expect(checkIn(page)).toHaveValue(lagos(12));
    await expect(checkOut(page)).toHaveValue(lagos(14));
  });

  test('Book sends the book event and opens the booking URL', async ({ page, context }) => {
    await context.route('https://book.example.com/**', (r) =>
      r.fulfill({ contentType: 'text/html', body: '<title>Booking</title>' }),
    );
    await open(page);
    await setDates(page, lagos(10), lagos(12));
    await openCard(page, 'king');
    const popup = page.waitForEvent('popup');
    await card(page).getByRole('button', { name: 'Book this room' }).click();
    const p = await popup;
    expect(p.url()).toBe(`https://book.example.com/?room=king&in=${lagos(10)}&out=${lagos(12)}`);
    const book = await page.evaluate(() => window.pk.events.filter((e) => e.type === 'book'));
    expect(book).toMatchObject([
      {
        type: 'book',
        dom: true,
        detail: { roomType: 'king', checkIn: lagos(10), checkOut: lagos(12) },
      },
    ]);
  });

  test('a book listener can stop the booking URL', async ({ page }) => {
    await open(page);
    await page.evaluate(() => window.pk.el!.addEventListener('book', (e) => e.preventDefault()));
    await setDates(page, lagos(10), lagos(12));
    await openCard(page, 'loft');
    let popups = 0;
    page.on('popup', () => popups++);
    // Unknown hands off to the booking engine through the same event.
    await card(page).getByRole('button', { name: 'Check availability' }).click();
    await page.waitForTimeout(300);
    expect(popups).toBe(0);
    const book = await page.evaluate(() => window.pk.events.filter((e) => e.type === 'book'));
    expect(book.map((e) => e.detail)).toMatchObject([
      { roomType: 'loft', checkIn: lagos(10), checkOut: lagos(12) },
    ]);
  });

  test('a failed request shows unknown, never a guess', async ({ page }) => {
    const a = await open(page);
    a.answer = { status: 500, body: { error: 'down' } };
    await setDates(page, lagos(10), lagos(12));
    await expect.poll(() => a.calls.length).toBe(1);
    await openCard(page, 'king');
    await expect(card(page)).toContainText('We could not check availability');
    await expect(tour(page).locator('.pk-badge')).toHaveCount(0);
  });

  test('caches each date pair and keeps the dates for the session', async ({ page }) => {
    const a = await open(page);
    await setDates(page, lagos(10), lagos(12));
    await expect.poll(() => a.calls.length).toBe(1);
    await checkOut(page).fill(lagos(13));
    await expect.poll(() => a.calls.length).toBe(2);
    await checkOut(page).fill(lagos(12));
    await expect(tour(page).getByText('Only 2 left').first()).toBeVisible();
    await page.waitForTimeout(400);
    expect(a.calls).toHaveLength(2);

    await page.reload();
    await page.waitForFunction(() => !!window.pk);
    await expect(checkIn(page)).toHaveValue(lagos(10));
    await expect(checkOut(page)).toHaveValue(lagos(12));
    await expect(tour(page).getByText('Only 2 left').first()).toBeVisible();
  });

  test('speaks French', async ({ page }) => {
    await open(page, { lang: 'fr' });
    await expect(tour(page).getByRole('group', { name: 'Vos dates' })).toBeVisible();
    await setDates(page, lagos(10), lagos(12));
    await expect(tour(page).getByText('Plus que 2').first()).toBeVisible();
    await openCard(page, 'king');
    await expect(card(page)).toContainText(/Disponible · 185\s000\s₦ la nuit · 2 nuits/);
    await expect(card(page).getByRole('button', { name: 'Réserver cette chambre' })).toBeVisible();
  });

  test('has no serious accessibility issues with a card open', async ({ page }) => {
    await open(page);
    await setDates(page, lagos(10), lagos(12));
    await openCard(page, 'suite');
    await expect(card(page)).toContainText('Only 2 left');
    const r = await new AxeBuilder({ page }).include('pano-tour').analyze();
    const bad = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([]);
  });
});

test.describe('hash', () => {
  test('keeps the scene in the hash, and Back returns to the previous scene', async ({ page }) => {
    await open(page);
    await expect(page).toHaveURL(/#lobby$/);
    const length = await page.evaluate(() => history.length);
    await tour(page).getByRole('button', { name: 'Go to Suite' }).click();
    await expect(tour(page)).toHaveAttribute('scene', 'suite');
    await expect(page).toHaveURL(/#suite$/);
    expect(await page.evaluate(() => history.length)).toBe(length + 1);
    await page.goBack();
    await expect(tour(page)).toHaveAttribute('scene', 'lobby');
    await expect(page).toHaveURL(/#lobby$/);
    await page.goForward();
    await expect(tour(page)).toHaveAttribute('scene', 'suite');
  });

  test('a link with a scene in the hash opens that scene', async ({ page }) => {
    await api(page);
    await page.goto('/apps/demo/test/element.html?src=' + TOUR + '#suite');
    await page.waitForFunction(() => !!window.pk);
    await page.evaluate(() => window.pk.ready);
    await expect(tour(page)).toHaveAttribute('scene', 'suite');
    const first = await page.evaluate(
      () => window.pk.events.find((e) => e.type === 'scenechange')?.detail,
    );
    expect(first).toMatchObject({ from: null, to: 'suite' });
  });
});

test.describe('gyro', () => {
  const orient = (page: Page, alpha: number, beta = 90, gamma = 0, times = 1) =>
    page.evaluate(
      ([alpha, beta, gamma, times]) => {
        const make = (): Event => {
          try {
            return new DeviceOrientationEvent('deviceorientation', { alpha, beta, gamma });
          } catch {
            // WebKit has the interface but no constructor: an event with the same fields.
            const e = new Event('deviceorientation');
            for (const [k, value] of Object.entries({ alpha, beta, gamma }))
              Object.defineProperty(e, k, { value });
            return e;
          }
        };
        for (let i = 0; i < times; i++) dispatchEvent(make());
      },
      [alpha, beta, gamma, times],
    );
  const button = (page: Page) =>
    tour(page).getByRole('button', { name: 'Look around by moving your phone' });

  test('stays hidden without a sensor, then follows the phone once on', async ({ page }) => {
    // Some browsers ask for permission even on Android; answer yes.
    await page.addInitScript(() => {
      const E = DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> };
      E.requestPermission = async () => 'granted';
    });
    await open(page);
    await expect(button(page)).toBeHidden();
    await orient(page, 0);
    await expect(button(page)).toBeVisible();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    // Off: the phone moves, the view does not.
    await orient(page, 330, 90, 0, 5);
    expect((await view(page)).yaw).toBeCloseTo(0, 5);

    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
    await orient(page, 0, 90, 0, 2);
    // Turn the phone 30° to the right and tilt it 20° up.
    await orient(page, 330, 110, 0, 30);
    const v = await view(page);
    expect(v.yaw).toBeCloseTo(30, 0);
    expect(v.pitch).toBeCloseTo(20, 0);

    await button(page).click();
    await expect(button(page)).toHaveAttribute('aria-pressed', 'false');
    await orient(page, 0, 90, 0, 10);
    expect((await view(page)).yaw).toBeCloseTo(v.yaw, 5);
  });

  for (const answer of ['granted', 'denied'])
    test(`asks for permission in the tap on iOS (${answer})`, async ({ page }) => {
      await page.addInitScript((answer) => {
        // An iPhone: a touch screen, and no sensor events before permission.
        const E = DeviceOrientationEvent as unknown as { requestPermission: () => Promise<string> };
        E.requestPermission = async () => answer;
        const mm = matchMedia.bind(window);
        window.matchMedia = (q: string) =>
          q === '(pointer:coarse)' ? ({ matches: true, media: q } as MediaQueryList) : mm(q);
      }, answer);
      await open(page);
      // iOS sends no events before permission, so the button shows at once.
      await expect(button(page)).toBeVisible();
      await button(page).click();
      if (answer === 'granted') await expect(button(page)).toHaveAttribute('aria-pressed', 'true');
      else await expect(button(page)).toHaveCount(0);
    });
});
