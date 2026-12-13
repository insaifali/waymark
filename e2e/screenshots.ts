import { chromium } from 'playwright-core';
import { DEFAULT_STATUSES } from '@waymark/core';
import type { WorkspaceProject, BoardData } from '@waymark/shared';
import { trails } from '../prisma/demo';

const day = (n: number) => new Date(Date.UTC(2026, 11, n)).toISOString();
const members = trails.people.map((p) => p.name);
const name = members[2]!;
const { key, issues } = trails.project;
const project: WorkspaceProject = {
  id: 'trails',
  key,
  name: trails.project.name,
  chat: true,
  channelId: 'chat',
  unread: 0,
  members,
  sprint: {
    name: 'Sprint 1',
    goal: 'First release of the core flow',
    start: day(13),
    end: day(26),
    done: 1,
    total: 4,
  },
  issues: issues.map((item, i) => {
    const status = DEFAULT_STATUSES[item.status]!;
    const assignee = members[(i % 3) + 1]!;
    return {
      updated: day(14 - i),
      priority: 'medium',
      points: item.points,
      watching: false,
      watchers: 0,
      key: key + '-' + (i + 1),
      title: item.title,
      type: item.type,
      status: status.name,
      category: status.category,
      assigned: assignee === name,
      assignee,
      due: day([16, 14, 21, 11, 12][i]!),
      comments: 0,
      attachments: 0,
    };
  }),
};
const board: BoardData = {
  canMove: true,
  statuses: DEFAULT_STATUSES.map((s, i) => ({
    ...s,
    id: String(i),
    color: 'slate',
    wipLimit: null,
  })),
  cards: issues.map((item, i) => ({
    id: 'card' + i,
    number: i + 1,
    type: item.type,
    title: item.title,
    description: null,
    statusId: String(item.status),
    version: 1,
    parentId: null,
    assignee: { name: project.issues[i]!.assignee! },
    _count: { comments: 0, attachments: 0 },
  })),
};
const fixtures = new Map<string, unknown>([
  ['/api/session', { userId: 'demo', name, orgRole: 'member' }],
  [
    '/api/companies',
    [{ membershipId: 'member', name: trails.name, slug: trails.slug, active: true }],
  ],
  ['/api/workspace/member', [project]],
  ['/api/notifications', { unread: 0, items: [] }],
  ['/api/privacy', { theme: 'system', company: null, owned: [] }],
  ['/api/issues/member/' + key + '/board', board],
]);
const site = 'http://localhost:5173';
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [file, path, colorScheme, width, height, selector] of [
    ['home-light', '/', 'light', 1440, 980, '.issue-tile'],
    ['board-dark', '/projects/' + key + '/board', 'dark', 1440, 980, 'text=Homepage hero redesign'],
    ['calendar-mobile', '/calendar', 'light', 390, 844, 'main time:visible'],
  ] as const) {
    const context = await browser.newContext({
      viewport: { width, height },
      timezoneId: 'Asia/Colombo',
      locale: 'en-GB',
      colorScheme,
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
    });
    const errors: string[] = [];
    await context.route('**/*', (route) => {
      const req = route.request();
      const { origin, pathname } = new URL(req.url());
      if (pathname.startsWith('/api/')) {
        const headers = {
          'access-control-allow-origin': site,
          'access-control-allow-credentials': 'true',
          'access-control-allow-headers': 'content-type',
          'access-control-allow-methods': 'GET, OPTIONS',
        };
        if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers });
        if (req.method() === 'GET' && fixtures.has(pathname))
          return route.fulfill({ json: fixtures.get(pathname), headers });
        errors.push(pathname);
      }
      if (origin === site) {
        if (req.isNavigationRequest()) return route.fulfill({ path: 'apps/web/dist/index.html' });
        if (/^\/(?:assets\/[\w.-]+|theme-init\.js|favicon\.svg)$/.test(pathname))
          return route.fulfill({ path: 'apps/web/dist' + pathname });
      }
      return route.abort();
    });
    // Answer Socket.IO connection and room acknowledgements locally.
    await context.routeWebSocket(/.*/, (ws) => {
      ws.onMessage((raw) => {
        const m = String(raw);
        if (m.startsWith('40')) ws.send('40{"sid":"demo"}');
        const ack = /^42(\d+)\[/.exec(m);
        if (ack) ws.send('43' + ack[1] + '[{"ok":true}]');
      });
      ws.send(
        '0' +
          JSON.stringify({
            sid: 'demo',
            upgrades: [],
            pingInterval: 25000,
            pingTimeout: 20000,
            maxPayload: 1e6,
          }),
      );
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.setFixedTime(new Date('2026-12-14T05:00:00Z'));
    await page.goto(site + path);
    await page
      .locator(selector)
      .first()
      .waitFor({ timeout: 6000 })
      .catch((e) => {
        console.error(errors);
        throw e;
      });
    await page.evaluate('document.fonts.ready.then(()=>true)');
    if (
      errors.length ||
      (await page.locator('html').getAttribute('data-theme')) !== colorScheme ||
      (await page.evaluate('document.documentElement.scrollWidth > innerWidth'))
    )
      throw new Error(file + ' capture failed ' + errors.join(', '));
    await page.screenshot({ path: 'docs/screenshots/' + file + '.png', animations: 'disabled' });
    await context.close();
  }
} finally {
  await browser.close();
}
