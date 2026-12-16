import { test, expect, home, tab, healthy } from './helpers';

/* Sign-in, with Supabase answered by the test itself. Nothing here reaches a real inbox or
   a real account: every auth and saved_items call is intercepted. CI builds with a dummy
   key so the sign-in block renders (see e2e.yml). */

const SUPA = /ibdnalmezctixgvjjwtm\.supabase\.co/;
const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const FAKE_JWT = b64({ alg: 'none' }) + '.' + b64({ sub: '00000000-0000-4000-8000-000000000001' }) + '.sig';

/* A build with no Supabase key has no sign-in block at all. CI always builds with one;
   locally, build with VITE_SUPABASE_PUBLISHABLE_KEY=e2e-dummy-key to run these. */
test.skip(!process.env.CI && !process.env.SIGNIN_E2E, 'Build with VITE_SUPABASE_PUBLISHABLE_KEY=e2e-dummy-key and set SIGNIN_E2E=1 to run locally');

test('the email link says what to do when it cannot send', async ({ page, errors }) => {
  await home(page);
  await tab(page, /^Saved/);
  await expect(page.locator('#goog')).toBeVisible();
  await expect(page.locator('#gsi')).toHaveCount(0);

  /* What a stranger gets today: Supabase's own mail only reaches the project's team. */
  await page.route(/\/auth\/v1\/otp/, (r) => r.fulfill({
    status: 400, contentType: 'application/json',
    body: JSON.stringify({ code: 400, error_code: 'email_address_not_authorized', msg: 'Email address not authorized' }),
  }));
  await page.locator('#em').fill('someone@example.com');
  await page.locator('#si').click();
  await expect(page.locator('#simsg')).toContainText(/Continue with Google/);
  await expect(page.locator('#simsg')).not.toContainText(/not authorized/i);
  await healthy(page, errors, 'email refused');

  await page.unroute(/\/auth\/v1\/otp/);
  await page.route(/\/auth\/v1\/otp/, (r) => r.fulfill({
    status: 429, contentType: 'application/json',
    body: JSON.stringify({ code: 429, error_code: 'over_email_send_rate_limit', msg: 'email rate limit exceeded' }),
  }));
  await page.locator('#si').click();
  await expect(page.locator('#simsg')).toContainText(/Too many/);

  await page.unroute(/\/auth\/v1\/otp/);
  await page.route(/\/auth\/v1\/otp/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await page.locator('#si').click();
  await expect(page.locator('#simsg')).toContainText('Link sent to someone@example.com');
  await healthy(page, errors, 'link sent');
});

test('Continue with Google goes to Google through the full-page route', async ({ page, errors }) => {
  await home(page);
  await tab(page, /^Saved/);
  await page.route(/\/auth\/v1\/authorize/, (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<p>google</p>' }));
  await page.locator('#goog').click();
  await page.waitForURL(SUPA);
  const url = new URL(page.url());
  expect(url.pathname).toBe('/auth/v1/authorize');
  expect(url.searchParams.get('provider')).toBe('google');
  expect(url.searchParams.get('code_challenge_method')).toBe('s256');
  expect(errors, errors.join('\n')).toEqual([]);
});

test('coming back signed in lands on Saved, with this phone’s saves on the account', async ({ page, errors }) => {
  const posted: string[] = [];
  await page.route(/\/auth\/v1\/user/, (r) => r.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ email: 'tester@example.com' }),
  }));
  await page.route(/\/rest\/v1\/saved_items/, (r) => {
    if (r.request().method() === 'POST') { posted.push(JSON.parse(r.request().postData() || '{}').title); return r.fulfill({ status: 201, body: '' }); }
    return r.fulfill({ status: 200, contentType: 'application/json', body: '[]' });
  });

  await home(page);
  await page.locator('#list .card .savebtn').first().click();
  await page.goto('about:blank');
  await page.goto('/#access_token=' + FAKE_JWT + '&refresh_token=r&token_type=bearer', { waitUntil: 'domcontentloaded' });

  await expect(page.locator('#savedwrap')).toContainText('tester@example.com');
  await expect(page.locator('#toast')).toContainText(/Signed in/);
  await expect(page).not.toHaveURL(/access_token/);
  expect(posted.length).toBe(1);
  await healthy(page, errors, 'signed in on Saved');

  await page.locator('#so').click();
  await expect(page.locator('#goog')).toBeVisible();
  await expect(page.locator('#savedwrap')).toContainText(/Saved · 1/);
});

test('if the account cannot be reached, the saves stay and it says so', async ({ page, errors }) => {
  await page.route(/\/auth\/v1\/user/, (r) => r.fulfill({
    status: 200, contentType: 'application/json', body: JSON.stringify({ email: 'tester@example.com' }),
  }));
  await page.route(/\/rest\/v1\/saved_items/, (r) => r.fulfill({ status: 503, body: '' }));

  await home(page);
  await page.locator('#list .card .savebtn').first().click();
  await page.goto('about:blank');
  await page.goto('/#access_token=' + FAKE_JWT + '&token_type=bearer', { waitUntil: 'domcontentloaded' });

  await expect(page.locator('#savedwrap')).toContainText(/couldn’t check your account/);
  await expect(page.locator('#savedwrap')).toContainText(/Saved · 1/);
  await healthy(page, errors, 'sync failed');
});
