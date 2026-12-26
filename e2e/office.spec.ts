import { expect, test, type Page } from '@playwright/test'
import JSZip from 'jszip'


test.describe('spreadsheet', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/create')
    await page.getByRole('button', { name: /Spreadsheet|Excel/ }).first().click()
    await expect(page.locator('[data-xl-root]')).toBeVisible()
  })
  const box = (p: Page) => p.locator('input.w-28:visible')
  const go = async (p: Page, a: string) => { await box(p).click(); await box(p).fill(a); await box(p).press('Enter'); await p.waitForTimeout(80) }
  const type = async (p: Page, a: string, ...v: string[]) => { await go(p, a); for (const x of v) { await p.keyboard.type(x); await p.keyboard.press('Enter') } await p.waitForTimeout(50) }
  const raw = async (p: Page, a: string) => { await go(p, a); return p.locator('input.font-mono:visible').inputValue() }
  const cell = (p: Page, r: number, c: number) => p.locator(`[data-cell="${r},${c}"]:visible`)

  test('copied and cut formulas follow, Ctrl+D fills down', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    await type(page, 'A1', '1', '2', '3')
    await type(page, 'B1', '=A1*10')
    await go(page, 'B1'); await page.keyboard.press('Control+c')
    await go(page, 'B2'); await page.keyboard.press('Control+v'); await page.waitForTimeout(200)
    expect(await raw(page, 'B2')).toBe('=A2*10')
    await expect(cell(page, 1, 1)).toHaveText('20')
    await go(page, 'B1'); await page.keyboard.press('Control+x')
    await go(page, 'D1'); await page.keyboard.press('Control+v'); await page.waitForTimeout(200)
    expect(await raw(page, 'D1')).toBe('=A1*10')
    expect(await raw(page, 'B1')).toBe('')
    await type(page, 'H1', '5'); await go(page, 'H1:H3'); await page.keyboard.press('Control+d')
    await expect(cell(page, 2, 7)).toHaveText('5')
  })

  test('Enter goes round the selection and the name box refuses impossible cells', async ({ page }) => {
    await go(page, 'A10:B11')
    for (const v of ['w', 'x', 'y', 'z']) { await page.keyboard.type(v); await page.keyboard.press('Enter')  }
    for (const [r, c, v] of [[9, 0, 'w'], [10, 0, 'x'], [9, 1, 'y'], [10, 1, 'z']] as const) await expect(cell(page, r, c)).toHaveText(v)
    await go(page, 'A3'); await go(page, 'A0')
    expect(await box(page).inputValue()).not.toBe('A0')
  })
})

test.describe('presentation', () => {
  const stage = (p: Page) => p.locator('[style*="touch-action: none"]')
  const centre = async (p: Page, i: number) => { const b = (await stage(p).locator('[data-el]').nth(i).boundingBox())!; return [b.x + b.width / 2, b.y + b.height / 2] as const }
  const undo = (p: Page) => p.getByRole('button', { name: 'Undo' }), redo = (p: Page) => p.getByRole('button', { name: 'Redo' })
  test.beforeEach(async ({ page }) => {
    await page.goto('/#/create')
    await page.getByRole('button', { name: /Presentation|PowerPoint/ }).first().click()
    await expect(stage(page)).toBeVisible()
    await page.waitForTimeout(300)
  })

  test('opening a text without typing changes nothing; typing is one undo; redo survives a look', async ({ page }) => {
    const [x, y] = await centre(page, 0)
    await page.mouse.dblclick(x, y); await page.waitForTimeout(150); await page.keyboard.press('Escape')
    await expect(undo(page)).toBeDisabled()
    await expect(page.getByLabel('Unsaved changes')).toHaveCount(0)
    await page.keyboard.press('Escape')
    await page.mouse.dblclick(x, y); await page.waitForTimeout(150)
    await page.keyboard.press('Control+a'); await page.keyboard.type('hello'); await page.keyboard.press('Escape'); await page.keyboard.press('Escape')
    await expect(stage(page)).toContainText('hello')
    await undo(page).click()
    await expect(stage(page)).not.toContainText('hello')
    await page.mouse.dblclick(x, y); await page.waitForTimeout(150); await page.keyboard.press('Escape')
    await expect(redo(page)).toBeEnabled()
  })

  test('undoing a slide size change restores the size', async ({ page }) => {
    const size = () => stage(page).evaluate((e) => [(e as HTMLElement).offsetWidth, (e as HTMLElement).offsetHeight].map((n) => Math.round(n / 4)).join())
    const left = () => stage(page).locator('[data-el]').first().evaluate((e) => (e as HTMLElement).style.left + (e as HTMLElement).style.width)
    const [s0, l0] = [await size(), await left()]
    await page.getByRole('tab', { name: 'Design' }).click()
    await page.getByRole('button', { name: 'Slide size' }).click()
    await page.getByRole('menuitem', { name: '4:3' }).click(); await page.waitForTimeout(200)
    expect(await left()).not.toBe(l0)
    await undo(page).click(); await page.waitForTimeout(300)
    expect(await left()).toBe(l0)
    expect(await size()).toBe(s0)
  })
})

test('PowerPoint export: bullets, line breaks and transitions survive a round trip', async ({ page }) => {
  await page.goto('/#/convert/qr')
  const { b64, back } = await page.evaluate(async () => {
    const model = await import('/src/tools/presentation/model.ts' as string)
    const { exportPptx } = await import('/src/tools/presentation/pptxExport.ts' as string)
    const { importPptx } = await import('/src/tools/presentation/pptxImport.ts' as string)
    const el = model.newShape({ x: 50, y: 50, w: 600, h: 300, geom: 'rect', fill: null, line: null, paras: [
      { bullet: 'bullet', runs: [{ text: 'Un ' }, { text: 'gras', bold: true }, { text: '\nsuite' }] },
      { bullet: 'bullet', runs: [{ text: 'Deux' }] },
    ] })
    const cv = document.createElement('canvas'); cv.width = cv.height = 4
    const img = { id: 'i', kind: 'image', src: cv.toDataURL(), x: 0, y: 0, w: 50, h: 50, rot: 0, alpha: 0.4 }
    const blob: Blob = await exportPptx({ title: 't', w: 960, h: 540, slides: [
      { id: 'a', bg: '#ffffff', elements: [el, img], transition: { type: 'push-up', duration: 1.2, after: 3 } },
      { id: 'b', bg: '#ffffff', elements: [], transition: { type: 'wipe-left', duration: 0.5 } },
      { id: 'c', bg: '#ffffff', elements: [] },
    ] })
    const buf = new Uint8Array(await blob.arrayBuffer())
    return { b64: btoa(String.fromCharCode(...buf)), back: (await importPptx(buf.buffer)).deck }
  })
  const xml = await (await JSZip.loadAsync(Buffer.from(b64, 'base64'))).file('ppt/slides/slide1.xml')!.async('string')
  const paras = xml.match(/<a:p>[\s\S]*?<\/a:p>/g)!
  expect(paras).toHaveLength(2)
  for (const p of paras) expect(p).toMatch(/^<a:p><a:pPr[^>]*>.*?<a:buSzPct|^<a:p><a:pPr[^>]*><a:bu/)
  for (const p of paras) expect(p.match(/<a:pPr/g)).toHaveLength(1)
  expect(paras[0]).toContain('<a:br')
  expect(back.slides.map((s: { transition?: { type: string } }) => s.transition?.type)).toEqual(['push-up', 'wipe-left', undefined])
  expect(back.slides[0].transition).toMatchObject({ duration: 1.2, after: 3 })
  const [shape, image] = [back.slides[0].elements.find((e: { kind: string }) => e.kind === 'shape'), back.slides[0].elements.find((e: { kind: string }) => e.kind === 'image')]
  expect(shape.paras.map((p: { runs: { text: string }[] }) => p.runs.map((r) => r.text).join(''))).toEqual(['Un gras\nsuite', 'Deux'])
  expect(shape.paras[0].bullet).toBe('bullet')
  expect(image.alpha).toBeCloseTo(0.4, 1)
})

