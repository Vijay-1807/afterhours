import { randomUUID } from 'node:crypto';
import { test, expect, type Page } from '@playwright/test';

async function capture(page: Page, name: string, fullPage = false) {
  if (!process.env.UPDATE_SCREENSHOTS) return;
  await expect(page.locator('.toast-region')).toBeEmpty({ timeout: 6500 });
  await page.evaluate(async () => {
    await document.fonts.ready;
    for (const img of document.images) img.loading = 'eager';
    await Promise.all(Array.from(document.images, img => img.decode().catch(() => undefined)));
  });
  await page.screenshot({ path: 'docs/screenshots/' + name + '.png', fullPage, animations: 'disabled' });
}

test('desktop visitors can search, filter, and identify sold-out events', async ({ page }) => {
  await page.goto('/#box-office');
  await page.getByRole('main').getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('button', { name: 'Continue as guest', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('4 events', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sold out', exact: true })).toBeDisabled();
  await capture(page, 'discover-desktop', true);
  await page.getByRole('searchbox').fill('Football Arena');
  await expect(page.getByRole('heading', { name: 'The Floodlight Derby' })).toBeVisible();
  await expect(page.getByText('1 event', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await page.getByRole('button', { name: 'Conferences', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Open Studio Summit' })).toBeVisible();
  await expect(page.getByText('1 event', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'All events', exact: true }).click();
  await expect(page.getByText('4 events', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await page.getByLabel('Max. price (₹)').fill('700');
  await page.getByRole('button', { name: 'Apply filters' }).click();
  await expect(page.getByText('1 event', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'The Floodlight Derby' })).toBeVisible();
});

test('a new user can complete a booking, review the record and cancel it', { tag: '@core' }, async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Book Night Signal', exact: true }).click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Browser Reviewer');
  await page.getByLabel('Email').fill('customer-' + randomUUID() + '@afterhours.test');
  await page.getByLabel('Password').fill('reviewer-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Book tickets' })).toBeVisible();
  await page.getByRole('button', { name: 'Add one ticket' }).click();
  await expect(page.getByLabel('Tickets', { exact: true })).toHaveValue('2');
  await expect(page.getByText('₹2,998', { exact: true })).toBeVisible();
  await capture(page, 'ticket-checkout');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByRole('dialog', { name: 'Book tickets' })).toBeVisible();
  await capture(page, 'ticket-checkout-mobile');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('button', { name: 'Confirm booking' }).click();
  await expect(page.getByRole('dialog', { name: 'Booking confirmed' })).toBeVisible();
  await page.getByRole('button', { name: 'View my bookings' }).click();
  await expect(page.getByRole('heading', { name: 'My bookings.' })).toBeVisible();
  await expect(page.getByText('2 tickets', { exact: true })).toBeVisible();
  await capture(page, 'my-bookings', true);
  await page.getByRole('button', { name: 'Cancel booking', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm cancellation' }).click();
  await expect(page.getByText('cancelled', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cancel booking', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await page.getByRole('link', { name: 'My bookings', exact: true }).click();
  await expect(page.getByText('Sign in to see your tickets')).toBeVisible();
});

test('an admin can create, edit, restock, and remove a listing', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Email').fill('admin@afterhours.test');
  await page.getByLabel('Password').fill('afterhours-admin');
  await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Box office', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Box office.' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Night Signal' })).toBeVisible();
  await capture(page, 'box-office', true);
  await page.getByRole('button', { name: 'Add event', exact: true }).click();
  await page.getByLabel('Event name').fill('Late Set');
  await page.getByLabel('Venue').fill('Studio Hall, Mumbai');
  await page.getByLabel('Event code').fill('LATE-SET');
  await page.getByLabel('Starts at (IST)').fill('2099-06-25T20:00');
  await page.getByLabel('Ticket price (₹)').fill('499');
  await page.getByLabel('Available seats').fill('0');
  await page.getByRole('dialog').getByRole('button', { name: 'Add event', exact: true }).click();
  const row = page.locator('article').filter({ hasText: 'LATE-SET' });
  await expect(row.getByRole('heading', { name: 'Late Set', exact: true })).toBeVisible();
  await row.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Event name').fill('The Late Set');
  await page.getByRole('dialog').getByRole('button', { name: 'Edit event', exact: true }).click();
  await expect(row.getByRole('heading', { name: 'The Late Set' })).toBeVisible();
  await row.getByRole('button', { name: 'Add seats', exact: true }).click();
  await page.getByLabel('Seats to add').fill('3');
  await page.getByRole('dialog').getByRole('button', { name: 'Add seats', exact: true }).click();
  await expect(row.getByText('3 available · ₹499')).toBeVisible();
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete event', exact: true }).click();
  await expect(row).toHaveCount(0);
});

test('mobile discovery and dialogs fit the viewport and support keyboard dismissal', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.getByText('4 events', { exact: true })).toBeVisible();
  expect(await page.locator('html').evaluate(element => element.scrollWidth)).toBe(390);
  await capture(page, 'discover-mobile', true);
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Filter events' });
  await expect(dialog).toBeVisible();
  expect((await dialog.boundingBox())!.width).toBeLessThan(390);
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Filters', exact: true })).toBeFocused();
});

test('favicon, refraction and reduced-motion settings render at narrow and tablet widths', async ({ page, request }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Afterhours - Upcoming events');
  const icon = page.locator('link[rel="icon"]');
  const href = await icon.getAttribute('href');
  const asset = await request.get(href!);
  expect(asset.ok()).toBe(true);
  expect(asset.headers()['content-type']).toContain('image/png');
  expect((await request.get('/favicon.ico')).ok()).toBe(true);
  expect((await request.get('/glass-map.png')).ok()).toBe(true);
  await expect(page.locator('.glass-lens')).toBeVisible();
  const glass = page.locator('.glass-lens');
  await expect(glass).not.toHaveCSS('backdrop-filter', 'none');

  for (const width of [320, 680, 768, 1024]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.locator('html').evaluate(element => element.scrollWidth)).toBe(width);
    await expect(page.getByRole('button', { name: 'Book Night Signal', exact: true })).toBeVisible();
  }

  await page.emulateMedia({ contrast: 'more', reducedMotion: 'reduce' });
  await expect(glass).toHaveCSS('backdrop-filter', 'none');
  await page.getByRole('button', { name: 'Filters', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCSS('animation-name', 'none');
});


test('reviewers can sign in on mobile and inspect the Box office without edit controls', { tag: '@core' }, async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/#box-office');
  await page.getByRole('main').getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Email').fill('box-office-review@afterhours.test');
  await page.getByLabel('Password').fill('afterhours-review-demo');
  await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Read-only reviewer access.', { exact: false })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Night Signal', exact: true })).toBeVisible();
  for (const action of ['Add event', 'Edit', 'Add seats', 'Delete']) {
    await expect(page.getByRole('button', { name: action, exact: true })).toHaveCount(0);
  }
  expect(await page.locator('html').evaluate(element => element.scrollWidth)).toBe(390);
  await capture(page, 'box-office-mobile', true);
});


test('checkout resumes after reload when a response is lost after the last seat commits', { tag: '@core' }, async ({ page, request }) => {
  const email = 'retry-' + randomUUID() + '@afterhours.test';
  const password = 'checkout-test-pass';
  const registration = await request.post('/api/auth/register', { data: { name: 'Retry Tester', email, password } });
  expect(registration.status()).toBe(201);
  const customerHeaders = { Authorization: 'Bearer ' + (await registration.json()).token };
  const admin = await request.post('/api/auth/login', { data: { email: 'admin@afterhours.test', password: 'afterhours-admin' } });
  const adminHeaders = { Authorization: 'Bearer ' + (await admin.json()).token };
  const suffix = randomUUID().slice(0, 8);
  const name = 'Last Seat ' + suffix;
  const created = await request.post('/api/events', { headers: adminHeaders, data: {
    code: 'RETRY-' + suffix, name, venue: 'Studio Hall', category: 'theatre',
    startsAt: '2099-06-25T14:30:00Z', priceMinor: 49900, seats: 1,
  } });
  expect(created.status()).toBe(201);
  const event = await created.json();
  const path = '/api/events/' + event.id + '/book';

  try {
    await page.goto('/');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill(password);
    await page.getByRole('dialog').getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.getByRole('button', { name: 'Book ' + name, exact: true }).click();

    let first: { id: string; totalMinor: number } | undefined;
    await page.route('**' + path, async route => {
      const committed = await route.fetch();
      expect(committed.status()).toBe(201);
      first = await committed.json();
      await route.abort('connectionreset');
    }, { times: 1 });
    await page.getByRole('button', { name: 'Confirm booking' }).click();
    await expect(page.getByRole('alert')).toContainText('Could not reach Afterhours');
    await page.reload();
    await page.getByRole('button', { name: 'Resume booking for ' + name, exact: true }).click();
    await expect(page.getByLabel('Tickets', { exact: true })).toHaveValue('1');
    const replayPromise = page.waitForResponse(response => response.url().endsWith(path));
    await page.getByRole('button', { name: 'Retry booking', exact: true }).click();
    const replay = await replayPromise;
    expect(replay.status()).toBe(201);
    expect(await replay.json()).toEqual(first);
    await expect(page.getByRole('dialog', { name: 'Booking confirmed' })).toBeVisible();

    const history = await request.get('/api/bookings/me', { headers: customerHeaders });
    const { bookings } = await history.json();
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({ id: first!.id, tickets: 1, totalMinor: 49900 });
    const catalogue = await request.get('/api/catalog');
    const { events } = await catalogue.json();
    expect(events.find((entry: { id: string }) => entry.id === event.id).seatsAvailable).toBe(0);
  } finally {
    await request.delete('/api/events/' + event.id, { headers: adminHeaders });
  }
});
