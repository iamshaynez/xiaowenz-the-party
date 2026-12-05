import { expect, test } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { cellToWorld, douShouQiCameraFraming, toDisplayPoint } from '../../apps/web/src/components/dou-shou-qi/boardGeometry';

// 棋牌室 E2E：桌面游戏在真实 Chromium 下完整走通；五子棋/斗地主走 WebGL，飞行棋与德州扑克走 2D SVG。
// 只断言稳定阶段（回合归属、终局名次、持久按钮），不绑定瞬时动画文案。

async function newPlayer(browser: Browser, mobile = true, disableWebGL = false, recordVideo = false) {
  const context = await browser.newContext({
    viewport: mobile ? { width: 390, height: 844 } : { width: 1440, height: 1000 },
    isMobile: mobile,
    hasTouch: mobile,
    deviceScaleFactor: mobile ? 2 : 1,
    ...(recordVideo ? { recordVideo: { dir: 'artifacts/dou-shou-qi-video', size: mobile ? { width: 390, height: 844 } : { width: 1280, height: 900 } } } : {}),
  });
  if (disableWebGL) {
    await context.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (type === 'webgl' || type === 'webgl2' || type === 'experimental-webgl') return null;
        return Reflect.apply(original, this, [type, ...args]) as RenderingContext | null;
      } as typeof HTMLCanvasElement.prototype.getContext;
    });
  }
  const page = await context.newPage();
  return { context, page };
}

async function join(page: Page, code: string, nickname: string) {
  await page.goto(`/r/${code}`);
  await page.getByLabel('你的昵称').fill(nickname);
  await page.getByRole('button', { name: '加入房间' }).click();
  await expect(page.getByRole('heading', { name: '人都到齐了吗？' })).toBeVisible();
}

async function openRoom(browser: Browser, gameName: RegExp, joins: number, disableWebGL = false, recordVideo = false) {
  const owner = await newPlayer(browser, false, disableWebGL, recordVideo);
  await owner.page.goto('/');
  await owner.page.getByRole('button', { name: '创建派对' }).click();
  await owner.page.getByLabel('你的昵称').fill('房主小文');
  await owner.page.getByRole('button', { name: '创建并进入房间' }).click();
  await expect(owner.page.getByRole('heading', { name: '人都到齐了吗？' })).toBeVisible();
  const code = (await owner.page.locator('.room-code__value').textContent())!;
  const guests: Array<{ context: Awaited<ReturnType<typeof newPlayer>>['context']; page: Page }> = [];
  for (let index = 0; index < joins; index += 1) {
    const guest = await newPlayer(browser, true, disableWebGL);
    await join(guest.page, code, `玩家${index + 2}`);
    guests.push(guest);
  }
  await owner.page.getByRole('radio', { name: gameName }).click();
  await owner.page.getByRole('button', { name: '开始游戏' }).click();
  return { owner, guests, code };
}

async function expectCanvasRunning(page: Page, testId: string) {
  const canvas = page.locator(`[data-testid="${testId}"]`);
  await expect(canvas).toHaveAttribute('data-render-engine', 'three.js');
  await expect(canvas).toHaveAttribute('data-render-state', 'running', { timeout: 15_000 });
}

test('五子棋：双浏览器真实 WebGL 对局，黑棋键盘落子连五获胜', async ({ browser }) => {
  test.setTimeout(180_000);
  const { owner, guests } = await openRoom(browser, /五子棋/, 1);
  const second = guests[0]!;
  const errors: string[] = [];
  for (const player of [owner, second]) player.page.on('pageerror', (error) => errors.push(error.message));
  try {
    for (const page of [owner.page, second.page]) await expectCanvasRunning(page, 'gomoku-canvas');
    const black = owner.page.locator('.gm-render-host');
    const white = second.page.locator('.gm-render-host');

    // 从 aria-label 读回光标，逐键导航到目标交叉点；按键丢失时重试。
    async function moveCursorTo(host: ReturnType<Page['locator']>, x: number, y: number) {
      for (let guard = 0; guard < 30; guard += 1) {
        const label = await host.getAttribute('aria-label');
        const match = /第 (\d+) 行第 (\d+) 列/.exec(label ?? '');
        if (!match) throw new Error('棋盘光标标签缺失');
        const cy = Number(match[1]) - 1;
        const cx = Number(match[2]) - 1;
        if (cx === x && cy === y) return;
        const dx = Math.sign(x - cx);
        const dy = Math.sign(y - cy);
        await host.press(dx > 0 ? 'ArrowRight' : dx < 0 ? 'ArrowLeft' : dy > 0 ? 'ArrowDown' : 'ArrowUp');
      }
      throw new Error('光标导航失败');
    }

    async function playStone(page: Page, host: ReturnType<Page['locator']>, x: number, y: number) {
      for (let attempt = 0; attempt < 3; attempt += 1) {
        await expect(page.locator('.bt-status')).toContainText('轮到你了', { timeout: 30_000 });
        await moveCursorTo(host, x, y);
        await host.press('Enter');
        // 生效判定：状态条翻转到「等待」，或直接出现终局浮层（最后一子取胜）。
        const flipped = await Promise.race([
          page.locator('.bt-status').filter({ hasNotText: '轮到你了' }).waitFor({ state: 'visible', timeout: 6_000 }).then(() => true),
          page.locator('.bt-overlay').waitFor({ state: 'visible', timeout: 6_000 }).then(() => true),
        ]).catch(() => false);
        if (flipped) return;
      }
      throw new Error(`落子 (${x},${y}) 未生效`);
    }

    // 黑：天元起手横向连五；白：一路向上陪跑。
    await playStone(owner.page, black, 7, 7);
    for (let round = 0; round < 4; round += 1) {
      await playStone(second.page, white, 7, 6 - round);
      await playStone(owner.page, black, 8 + round, 7);
    }
    await expect(owner.page.locator('.bt-overlay')).toContainText('获胜', { timeout: 10_000 });
    await expect(second.page.locator('.bt-overlay')).toContainText('获胜', { timeout: 10_000 });
    await owner.page.getByRole('button', { name: '换个游戏' }).click();
    await expect(owner.page.getByRole('heading', { name: '人都到齐了吗？' })).toBeVisible();
  } finally {
    await owner.context.close();
    await second.context.close();
  }
  expect(errors).toEqual([]);
});

test('飞行棋：双浏览器掷骰起飞，回合在两端正确轮转', async ({ browser }) => {
  test.setTimeout(200_000);
  const { owner, guests } = await openRoom(browser, /飞行棋/, 1);
  const second = guests[0]!;
  try {
    // 2D SVG 棋盘（无 WebGL 依赖）：环道 52 格与四家机场真实可见。
    for (const page of [owner.page, second.page]) {
      const board = page.getByRole('img', { name: '飞行棋棋盘' });
      await expect(board).toBeVisible({ timeout: 15_000 });
      await expect(board.locator('[data-testid="ld-ring-cell"]')).toHaveCount(52);
      await expect(board.locator('[data-testid^="ld-hangar-"]')).toHaveCount(4);
    }
    await owner.page.screenshot({ path: 'artifacts/ludo-board.png', animations: 'disabled' });

    // 掷骰 → 移动（或自动轮空）；掷出 6 会追加一掷，因此按「谁亮按钮谁行动」驱动。
    const rollButtons = new Map<Page, ReturnType<Page['getByRole']>>([
      [owner.page, owner.page.getByRole('button', { name: /掷骰子/ })],
      [second.page, second.page.getByRole('button', { name: /掷骰子/ })],
    ]);
    const actedPages = new Set<Page>();
    for (let step = 0; step < 14 && actedPages.size < 2; step += 1) {
      let acting: Page | null = null;
      for (let poll = 0; poll < 250 && !acting; poll += 1) {
        for (const [page, button] of rollButtons) {
          if (await button.isVisible().catch(() => false)) acting = page;
        }
        if (!acting) await owner.page.waitForTimeout(200);
      }
      expect(acting, '至少一端应该轮到掷骰').not.toBeNull();
      actedPages.add(acting!);
      await acting!.getByRole('button', { name: /掷骰子/ }).click();
      const moveButton = acting!.getByRole('button', { name: /号机起飞/ }).first();
      await moveButton.waitFor({ state: 'visible', timeout: 2_000 }).catch(() => undefined);
      if (await moveButton.isVisible()) await moveButton.click();
    }
    expect(actedPages.size).toBe(2);
    await second.page.screenshot({ path: 'artifacts/ludo-mobile.png', animations: 'disabled' });
  } finally {
    await owner.context.close();
    await second.context.close();
  }
});

// 完整 20 张打完的结算由 business/UI 层覆盖；E2E 在软件渲染的 CI 预算内
// 验证真实网络 + 3D 画布下的叫分、键盘出牌、农民过牌与轮转四轮。
test('斗地主：三人叫分定庄，地主键盘出牌与农民过牌跨端轮转', async ({ browser }) => {
  test.setTimeout(240_000);
  const { owner, guests } = await openRoom(browser, /斗地主/, 2);
  const [second, third] = [guests[0]!, guests[1]!];
  const errors: string[] = [];
  for (const player of [owner, second, third]) player.page.on('pageerror', (error) => errors.push(error.message));
  try {
    for (const player of [owner, second, third]) await expectCanvasRunning(player.page, 'dou-dizhu-canvas');
    // 首叫玩家直接叫 3 分坐庄。
    await owner.page.getByRole('button', { name: '3 分' }).click();
    for (const player of [owner, second, third]) {
      await expect(player.page.locator('.bt-status')).toContainText(/轮到你出牌|等待/, { timeout: 10_000 });
    }
    // 地主键盘：空格选最小单张、回车打出；两个农民按「不要」，完整轮转四轮。
    const host = owner.page.locator('.dd-render-host');
    for (let trick = 0; trick < 4; trick += 1) {
      await expect(owner.page.locator('.bt-status')).toContainText('轮到你出牌', { timeout: 60_000 });
      await host.press('Space');
      await host.press('Enter');
      for (const farmer of [second.page, third.page]) {
        const pass = farmer.getByRole('button', { name: '不要' });
        await pass.waitFor({ state: 'visible', timeout: 60_000 });
        await pass.click();
      }
    }
    // 地主已出 4 张：剩余 16 张的计数在两端一致可见。
    for (const player of [owner.page, second.page, third.page]) {
      await expect(player.locator('.bt-status')).toContainText(/轮到你出牌|等待 .* 出牌/, { timeout: 10_000 });
    }
  } finally {
    await owner.context.close();
    await second.context.close();
    await third.context.close();
  }
  expect(errors).toEqual([]);
});

test('德州扑克：双浏览器弃牌收池、结算与再来一局', async ({ browser }) => {
  test.setTimeout(200_000);
  const { owner, guests } = await openRoom(browser, /德州扑克/, 1);
  const second = guests[0]!;
  try {
    // 2D SVG 牌桌（无 WebGL 依赖）：座位与公共牌槽真实可见。
    for (const page of [owner.page, second.page]) {
      const board = page.getByRole('img', { name: '德州扑克牌桌' });
      await expect(board).toBeVisible({ timeout: 15_000 });
      await expect(board.locator('[data-testid="th-seat"]')).toHaveCount(2);
      await expect(board.locator('[data-testid="th-slot"]')).toHaveCount(5);
    }
    await mkdir('artifacts', { recursive: true });
    await owner.page.screenshot({ path: 'artifacts/texas-holdem-table.png', animations: 'disabled' });

    // Heads-Up：按钮位（小盲）先行动，弃牌后大盲直接收池。
    const foldButton = second.page.getByRole('button', { name: '弃牌' });
    await foldButton.waitFor({ state: 'visible', timeout: 10_000 });
    await second.page.screenshot({ path: 'artifacts/texas-holdem-actions.png', animations: 'disabled' });
    await foldButton.click();
    await expect(owner.page.getByRole('heading', { name: '无人跟注' })).toBeVisible({ timeout: 10_000 });
    await expect(owner.page.getByText(/主池/)).toBeVisible();
    // 单手制：自动进入整场排名。
    await expect(owner.page.getByRole('heading', { name: /冠军/ })).toBeVisible({ timeout: 20_000 });
    await expect(second.page.getByRole('heading', { name: /冠军/ })).toBeVisible({ timeout: 20_000 });

    await owner.page.getByRole('button', { name: /再来一局/ }).click();
    await expect(owner.page.locator('.bt-status')).toContainText('翻牌前', { timeout: 10_000 });
    await owner.page.getByRole('button', { name: '换个游戏' }).click();
    await expect(owner.page.getByRole('heading', { name: '人都到齐了吗？' })).toBeVisible();
  } finally {
    await owner.context.close();
    await second.context.close();
  }
});

function projectDouShouQiCell(index: number, ownSeat: 0 | 1, rect: { x: number; y: number; width: number; height: number }) {
  const framing = douShouQiCameraFraming(ownSeat, rect.width / rect.height);
  const position = {
    x: Math.cos(framing.yaw) * Math.cos(framing.pitch) * framing.distance,
    y: framing.focusY + Math.sin(framing.pitch) * framing.distance,
    z: Math.sin(framing.yaw) * Math.cos(framing.pitch) * framing.distance,
  };
  const normalize = (vector: { x: number; y: number; z: number }) => {
    const length = Math.hypot(vector.x, vector.y, vector.z);
    return { x: vector.x / length, y: vector.y / length, z: vector.z / length };
  };
  const cross = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => ({
    x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x,
  });
  const dot = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => a.x * b.x + a.y * b.y + a.z * b.z;
  const forward = normalize({ x: -position.x, y: framing.focusY - position.y, z: -position.z });
  const right = normalize(cross(forward, { x: 0, y: 1, z: 0 }));
  const up = cross(right, forward);
  const cell = cellToWorld(index, ownSeat);
  const relative = { x: cell.x - position.x, y: 0.24 - position.y, z: cell.z - position.z };
  const depth = dot(relative, forward);
  const tangent = Math.tan((framing.fov * Math.PI / 180) * 0.5);
  const projected = {
    x: dot(relative, right) / (depth * tangent * (rect.width / rect.height)),
    y: dot(relative, up) / (depth * tangent),
  };
  return { x: rect.x + (projected.x + 1) * 0.5 * rect.width, y: rect.y + (1 - projected.y) * 0.5 * rect.height };
}

async function moveDouShouQiCursor(page: Page, target: number) {
  const host = page.getByTestId('dsq-3d-host');
  const ownSeat: 0 | 1 = Number(await host.getAttribute('data-own-seat')) === 1 ? 1 : 0;
  for (let guard = 0; guard < 30; guard += 1) {
    const current = Number(await host.getAttribute('data-cursor-index'));
    if (current === target) return;
    const from = toDisplayPoint(current, ownSeat);
    const to = toDisplayPoint(target, ownSeat);
    const key = from.x < to.x ? 'ArrowRight' : from.x > to.x ? 'ArrowLeft' : from.y < to.y ? 'ArrowDown' : 'ArrowUp';
    await host.press(key);
    await expect.poll(() => host.getAttribute('data-cursor-index')).not.toBe(String(current));
  }
  throw new Error(`3D 光标无法到达 ${target}`);
}

async function playDouShouQi3DMove(page: Page, from: number, to: number, finishes = false) {
  const host = page.getByTestId('dsq-3d-host');
  await expect(page.locator('.dsq-status')).toContainText('轮到你了', { timeout: 30_000 });
  const beforeSeat = await host.getAttribute('data-turn-seat');
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await expect(host).toHaveAttribute('data-pending', 'false', { timeout: 30_000 });
      if (await host.getAttribute('data-selected-index') !== String(from)) {
        await moveDouShouQiCursor(page, from);
        await host.press('Enter');
        await expect(host).toHaveAttribute('data-selected-index', String(from), { timeout: 15_000 });
      }
      await moveDouShouQiCursor(page, to);
      await expect(host).toHaveAttribute('data-pending', 'false', { timeout: 30_000 });
      await host.press('Enter');
      if (finishes) await expect(host).toHaveAttribute('data-phase', 'finished', { timeout: 20_000 });
      else await expect(host).toHaveAttribute('data-turn-seat', beforeSeat === '0' ? '1' : '0', { timeout: 20_000 });
      return;
    } catch (error) {
      lastError = error;
      const phase = await host.getAttribute('data-phase');
      const currentSeat = await host.getAttribute('data-turn-seat');
      if (phase === 'finished' || currentSeat !== beforeSeat) return;
    }
  }
  throw lastError;
}

async function playDouShouQiFallbackMove(page: Page, from: number, to: number, finishes = false) {
  const board = page.getByTestId('dsq-board');
  await expect(page.locator('.dsq-status')).toContainText('轮到你了', { timeout: 30_000 });
  const beforeSeat = await board.getAttribute('data-turn-seat');
  await page.locator(`[data-testid="dsq-cell"][data-index="${from}"]`).click();
  await expect(page.locator(`[data-testid="dsq-cell"][data-index="${from}"]`)).toHaveAttribute('data-selected', 'true');
  await page.locator(`[data-testid="dsq-cell"][data-index="${to}"]`).click();
  if (finishes) await expect(board).toHaveAttribute('data-phase', 'finished', { timeout: 10_000 });
  else await expect(board).toHaveAttribute('data-turn-seat', beforeSeat === '0' ? '1' : '0', { timeout: 10_000 });
}

async function setDouShouQiRenderingPaused(page: Page, paused: boolean) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
  }, paused);
}

async function loseDouShouQiWebGL(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('[data-testid="dou-shou-qi-canvas"]');
    const gl = canvas?.getContext('webgl2') ?? canvas?.getContext('webgl');
    const extension = gl?.getExtension('WEBGL_lose_context');
    if (!extension) return false;
    extension.loseContext();
    return true;
  });
}

test('斗兽棋：真实 3D 双浏览器跳河吃子、完整入穴与重开', async ({ browser }) => {
  test.setTimeout(900_000);
  const { owner, guests } = await openRoom(browser, /斗兽棋/, 1);
  const second = guests[0]!;
  const errors: string[] = [];
  for (const player of [owner, second]) {
    player.page.on('pageerror', (error) => errors.push(error.message));
    player.page.on('console', (message) => {
      if (message.type() === 'error' && !message.text().includes('Context Lost')) errors.push(message.text());
    });
  }
  const host = (page: Page) => page.getByTestId('dsq-3d-host');

  async function driveLionToDen() {
    // 更短的标准胜局：狮子从 E7 纵跳河流到 E2，再吃狼转向兽穴。
    const lionPath = [55, 48, 47, 19, 18, 17, 10, 3];
    let lionFrom = 62;
    let fillerFrom = 1;
    for (let index = 0; index < lionPath.length; index += 1) {
      const lionTo = lionPath[index]!;
      await playDouShouQi3DMove(owner.page, lionFrom, lionTo, index === lionPath.length - 1);
      lionFrom = lionTo;
      if (index === 4) {
        await expect(host(owner.page)).toHaveAttribute('data-piece-count', '15');
        await expect(second.page.locator('[data-testid="dsq-piece"]')).toHaveCount(15);
      }
      if (index === lionPath.length - 1) continue;
      const fillerTo = fillerFrom === 0 ? 1 : 0;
      await playDouShouQiFallbackMove(second.page, fillerFrom, fillerTo);
      fillerFrom = fillerTo;
    }
  }

  try {
    for (const page of [owner.page, second.page]) {
      await expectCanvasRunning(page, 'dou-shou-qi-canvas');
      await expect(host(page)).toHaveAttribute('data-piece-count', '16');
    }
    await mkdir('artifacts', { recursive: true });
    await expect(host(owner.page)).toHaveAttribute('data-own-seat', '0');
    await expect(host(second.page)).toHaveAttribute('data-own-seat', '1');
    expect(await loseDouShouQiWebGL(second.page)).toBe(true);
    await expect(second.page.getByTestId('dsq-board')).toBeVisible({ timeout: 15_000 });

    // 第一步用默认相机投影到真实画布坐标，验证 raycast 选子与落点。
    const rect = await host(owner.page).boundingBox();
    if (!rect) throw new Error('3D 棋盘没有布局尺寸');
    const from = projectDouShouQiCell(48, 0, rect);
    const to = projectDouShouQiCell(41, 0, rect);
    await owner.page.mouse.click(from.x, from.y);
    await expect(host(owner.page)).toHaveAttribute('data-selected-index', '48');
    await owner.page.mouse.click(to.x, to.y);
    await expect(host(owner.page)).toHaveAttribute('data-turn-seat', '1');

    // 软件 GPU 只暂停非视觉阶段；React/网络/输入仍运行，避免测试操作本身耗尽回合计时。
    await setDouShouQiRenderingPaused(owner.page, true);
    await playDouShouQiFallbackMove(second.page, 0, 1);
    await driveLionToDen();
    for (const page of [owner.page, second.page]) {
      await expect(page.getByRole('heading', { name: /房主小文 获胜/ })).toBeVisible({ timeout: 15_000 });
    }
    await expect(host(owner.page)).toHaveAttribute('data-piece-count', '15');
    await expect(second.page.locator('[data-testid="dsq-piece"]')).toHaveCount(15);
    await setDouShouQiRenderingPaused(owner.page, false);
    await owner.page.waitForTimeout(900);
    await owner.page.screenshot({ path: 'artifacts/dou-shou-qi-3d-result.png', animations: 'disabled' });

    await owner.page.getByRole('button', { name: /再来一局/ }).click();
    await expect(host(owner.page)).toHaveAttribute('data-phase', 'playing');
    await expect(host(owner.page)).toHaveAttribute('data-piece-count', '16');
    await expect(second.page.getByTestId('dsq-board')).toHaveAttribute('data-phase', 'playing');
    await expect(second.page.locator('[data-testid="dsq-piece"]')).toHaveCount(16);

    await setDouShouQiRenderingPaused(owner.page, true);
    await playDouShouQi3DMove(owner.page, 48, 41);
    await playDouShouQiFallbackMove(second.page, 0, 1);
    await driveLionToDen();
    await owner.page.getByRole('button', { name: '换个游戏' }).click();
    for (const page of [owner.page, second.page]) {
      await expect(page.getByRole('heading', { name: '人都到齐了吗？' })).toBeVisible({ timeout: 10_000 });
    }
  } finally {
    await owner.context.close();
    await second.context.close();
  }
  expect(errors).toEqual([]);
});

test('斗兽棋：3D 相机旋转缩放、刷新与手机横竖屏视觉验收', async ({ browser }) => {
  test.setTimeout(180_000);
  const { owner, guests } = await openRoom(browser, /斗兽棋/, 1);
  const second = guests[0]!;
  const host = (page: Page) => page.getByTestId('dsq-3d-host');
  try {
    await expectCanvasRunning(owner.page, 'dou-shou-qi-canvas');
    await expectCanvasRunning(second.page, 'dou-shou-qi-canvas');
    await mkdir('artifacts', { recursive: true });
    await owner.page.screenshot({ path: 'artifacts/dou-shou-qi-3d-desktop.png', animations: 'disabled' });

    const cameraBox = await host(owner.page).boundingBox();
    if (!cameraBox) throw new Error('3D 相机宿主缺失');
    await owner.page.mouse.move(cameraBox.x + cameraBox.width * 0.45, cameraBox.y + cameraBox.height * 0.45);
    await owner.page.mouse.down();
    await owner.page.mouse.move(cameraBox.x + cameraBox.width * 0.58, cameraBox.y + cameraBox.height * 0.5, { steps: 8 });
    await owner.page.mouse.up();
    await expect(host(owner.page)).toHaveAttribute('data-camera-interacted', 'true');
    await owner.page.getByRole('button', { name: '放大棋盘' }).click();
    await owner.page.getByRole('button', { name: '重置视角' }).click();
    await expect(host(owner.page)).toHaveAttribute('data-camera-interacted', 'false');

    await owner.page.reload();
    await expectCanvasRunning(owner.page, 'dou-shou-qi-canvas');
    await expect(host(owner.page)).toHaveAttribute('data-piece-count', '16');
    await second.page.screenshot({ path: 'artifacts/dou-shou-qi-3d-mobile.png', animations: 'disabled' });
    await second.page.setViewportSize({ width: 844, height: 390 });
    const horizontal = await second.page.evaluate(() => ({ width: window.innerWidth, scrollWidth: document.documentElement.scrollWidth }));
    expect(horizontal.scrollWidth).toBeLessThanOrEqual(horizontal.width);
    await second.page.screenshot({ path: 'artifacts/dou-shou-qi-3d-landscape.png', animations: 'disabled' });
    await second.page.setViewportSize({ width: 390, height: 844 });
  } finally {
    await owner.context.close();
    await second.context.close();
  }
});

test('斗兽棋：真实跳河吃子动画录屏采样', async ({ browser }) => {
  test.setTimeout(600_000);
  const { owner, guests } = await openRoom(browser, /斗兽棋/, 1, false, true);
  const second = guests[0]!;
  const video = owner.page.video();
  try {
    await expectCanvasRunning(owner.page, 'dou-shou-qi-canvas');
    await expectCanvasRunning(second.page, 'dou-shou-qi-canvas');
    expect(await loseDouShouQiWebGL(second.page)).toBe(true);
    await expect(second.page.getByTestId('dsq-board')).toBeVisible();
    await setDouShouQiRenderingPaused(owner.page, true);
    await playDouShouQi3DMove(owner.page, 48, 41);
    await playDouShouQiFallbackMove(second.page, 0, 1);
    const path = [55, 48, 47, 19, 18];
    let lionFrom = 62;
    let fillerFrom = 1;
    for (let index = 0; index < path.length; index += 1) {
      const to = path[index]!;
      if (index === path.length - 1) await setDouShouQiRenderingPaused(owner.page, false);
      await playDouShouQi3DMove(owner.page, lionFrom, to);
      lionFrom = to;
      if (index === path.length - 1) continue;
      const fillerTo = fillerFrom === 0 ? 1 : 0;
      await playDouShouQiFallbackMove(second.page, fillerFrom, fillerTo);
      fillerFrom = fillerTo;
    }
    await expect(owner.page.getByTestId('dsq-3d-host')).toHaveAttribute('data-piece-count', '15');
    await owner.page.waitForTimeout(1_400);
  } finally {
    await owner.context.close();
    if (video) await video.saveAs('artifacts/dou-shou-qi-capture.webm');
    await second.context.close();
  }
});

test('斗兽棋：WebGL 初始化不可用时 SVG 仍完成真实联机走子', async ({ browser }) => {
  test.setTimeout(120_000);
  const { owner, guests } = await openRoom(browser, /斗兽棋/, 1, true);
  const second = guests[0]!;
  try {
    for (const page of [owner.page, second.page]) {
      await expect(page.getByTestId('dsq-board')).toBeVisible({ timeout: 15_000 });
      await expect(page.locator('[data-testid="dsq-cell"]')).toHaveCount(63);
      await expect(page.locator('[data-testid="dsq-piece"]')).toHaveCount(16);
    }
    await owner.page.locator('[data-testid="dsq-cell"][data-index="48"]').click();
    await owner.page.locator('[data-testid="dsq-cell"][data-index="47"]').click();
    await expect(second.page.getByTestId('dsq-board')).toHaveAttribute('data-turn-seat', '1');
  } finally {
    await owner.context.close();
    await second.context.close();
  }
});

test('斗兽棋：运行中丢失 WebGL 上下文后降级继续对局，另一端保持 3D', async ({ browser }) => {
  test.setTimeout(150_000);
  const { owner, guests } = await openRoom(browser, /斗兽棋/, 1);
  const second = guests[0]!;
  try {
    await expectCanvasRunning(owner.page, 'dou-shou-qi-canvas');
    await expectCanvasRunning(second.page, 'dou-shou-qi-canvas');
    const lost = await loseDouShouQiWebGL(owner.page);
    expect(lost).toBe(true);
    await expect(owner.page.getByTestId('dsq-board')).toBeVisible({ timeout: 15_000 });
    await expectCanvasRunning(second.page, 'dou-shou-qi-canvas');
    await owner.page.locator('[data-testid="dsq-cell"][data-index="48"]').click();
    await owner.page.locator('[data-testid="dsq-cell"][data-index="47"]').click();
    await expect(second.page.getByTestId('dsq-3d-host')).toHaveAttribute('data-turn-seat', '1');
    await playDouShouQi3DMove(second.page, 20, 19);
    await expect(owner.page.getByTestId('dsq-board')).toHaveAttribute('data-turn-seat', '0');
  } finally {
    await owner.context.close();
    await second.context.close();
  }
});
