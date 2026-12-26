import { expect, test, type Page } from '@playwright/test'
import { PDFDocument, PDFName, StandardFonts, degrees } from 'pdf-lib'
import { readFile } from 'node:fs/promises'

const pdf = (name: string, bytes: Uint8Array) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from(bytes) })

async function make(texts: string[], rotate = 0) {
  const d = await PDFDocument.create()
  const f = await d.embedFont(StandardFonts.Helvetica)
  for (const s of texts) {
    const p = d.addPage([595, 842])
    p.drawText(s, { x: 72, y: 700, size: 14, font: f })
    if (rotate) p.setRotation(degrees(rotate))
  }
  return d.save()
}

/** Text of each page, read by pdf.js inside the browser */
async function texts(page: Page, bytes: Buffer): Promise<{ s: string; x: number; y: number; a: number }[][]> {
  return page.evaluate(async (b64) => {
    const { loadPdfJs } = await import('/src/tools/shared/util.ts' as string)
    const js = await loadPdfJs()
    const doc = await js.getDocument({ data: Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)) }).promise
    const out = []
    for (let i = 1; i <= doc.numPages; i++) {
      const p = await doc.getPage(i)
      const vp = p.getViewport({ scale: 1 })
      const tc = await p.getTextContent()
      out.push(tc.items.filter((r: { str?: string }) => r.str?.trim()).map((r: { str: string; transform: number[] }) => {
        const m = js.Util.transform(vp.transform, r.transform)
        return { s: r.str, x: m[4], y: m[5], a: Math.round((Math.atan2(m[1], m[0]) * 180) / Math.PI) }
      }))
    }
    return out
  }, bytes.toString('base64'))
}

async function download(page: Page, click: () => Promise<void>) {
  const [d] = await Promise.all([page.waitForEvent('download'), click()])
  return readFile((await d.path())!)
}

async function openEditor(page: Page, file: ReturnType<typeof pdf>) {
  await page.goto('/#/pdf/edit')
  await page.locator('input[type=file]').first().setInputFiles(file)
  await expect(page.locator('canvas.shadow-xl').first()).toBeVisible({ timeout: 10_000 })
  await page.waitForTimeout(500)
}
const exportPdf = async (page: Page) => {
  await page.getByRole('button', { name: 'Export PDF' }).first().click()
  return download(page, () => page.getByRole('menuitem', { name: 'Export PDF' }).click())
}

test('redaction removes the text, wherever the run is cut, and nothing else', async ({ page }) => {
  const d = await PDFDocument.create()
  const f = await d.embedFont(StandardFonts.Helvetica), b = await d.embedFont(StandardFonts.HelveticaBold)
  const p = d.addPage([595, 842])
  const k1 = p.node.newFontDictionary(f.name, f.ref), k2 = p.node.newFontDictionary(b.name, b.ref)
  p.node.set(PDFName.of('Contents'), d.context.register(d.context.flateStream(`BT ${k1} 12 Tf 72 700 Td (Patient: ) Tj ${k2} 12 Tf (JOHN) Tj ${k1} 12 Tf (SMITH) Tj ET`)))
  await page.goto('/#/pdf-tools/redact')
  await page.locator('input[type=file]').setInputFiles(pdf('a.pdf', await d.save()))
  await page.getByRole('textbox').fill('johnsmith')
  await page.getByRole('textbox').press('Enter')
  const out = await download(page, () => page.getByRole('button', { name: /redact 1/i }).click())
  const t = (await texts(page, out))[0]!.map((x) => x.s).join('')
  expect(t).toContain('Patient')
  expect(t).not.toMatch(/JOHN|SMITH/)
})

test('form tool shows the existing values and keeps the ones left alone', async ({ page }) => {
  const d = await PDFDocument.create()
  const p = d.addPage([595, 842]), form = d.getForm()
  form.createTextField('name').addToPage(p, { x: 72, y: 700, width: 200, height: 24 })
  form.getTextField('name').setText('PREFILLED')
  form.createTextField('city').addToPage(p, { x: 72, y: 660, width: 200, height: 24 })
  form.createCheckBox('agree').addToPage(p, { x: 72, y: 620, width: 16, height: 16 })
  form.getCheckBox('agree').check()
  await page.goto('/#/pdf-tools/form')
  await page.locator('input[type=file]').setInputFiles(pdf('f.pdf', await d.save()))
  await expect(page.getByLabel('name')).toHaveValue('PREFILLED')
  await expect(page.getByLabel('agree')).toBeChecked()
  await page.getByLabel('city').fill('Zürich → 日')
  await page.getByRole('checkbox', { name: /flatten/i }).uncheck()
  const out = await PDFDocument.load(await download(page, () => page.getByRole('button', { name: /fill/i }).last().click()))
  expect(out.getForm().getTextField('name').getText()).toBe('PREFILLED')
  expect(out.getForm().getTextField('city').getText()).toContain('Zürich')
  expect(out.getForm().getCheckBox('agree').isChecked()).toBe(true)
})

test('page numbers are upright and at the bottom on a rotated page', async ({ page }) => {
  await page.goto('/#/pdf-tools/numbers')
  await page.locator('input[type=file]').setInputFiles(pdf('r.pdf', await make(['ROTATED'], 90)))
  const [t] = await texts(page, await download(page, () => page.getByRole('button', { name: /apply/i }).click()))
  const n = t!.find((x) => x.s.includes('1 / 1'))!
  expect(n.a).toBe(0)
  expect(n.y).toBeGreaterThan(540)
  expect(Math.abs(n.x - 421)).toBeLessThan(30)
})

test('rotating a page carries its text along, and undo puts everything back', async ({ page }) => {
  await openEditor(page, pdf('p.pdf', await make(['Hello'])))
  await page.keyboard.press('t')
  await page.waitForTimeout(200)
  const layer = page.locator('canvas.shadow-xl').first()
  const box = (await layer.boundingBox())!
  await page.mouse.click(box.x + 150, box.y + 300)
  await page.keyboard.type('NOTE')
  await page.keyboard.press('Escape')
  const before = (await texts(page, await exportPdf(page)))[0]!
  await page.getByRole('button', { name: /Rotate 90/ }).first().click({ force: true })
  await page.waitForTimeout(300)
  const after = (await texts(page, await exportPdf(page)))[0]!
  const [h0, n0, h1, n1] = [before, after].flatMap((l) => [l.find((x) => x.s === 'Hello')!, l.find((x) => x.s === 'NOTE')!])
  expect([h1!.a, n1!.a]).toEqual([90, 90])
  // same place relative to the page: (x, y) → (H - y, x)
  for (const [a, b] of [[h0!, h1!], [n0!, n1!]]) {
    expect(Math.abs(b!.x - (842 - a!.y))).toBeLessThan(1.5)
    expect(Math.abs(b!.y - a!.x)).toBeLessThan(1.5)
  }
  await page.getByRole('button', { name: /^Undo/ }).first().click()
  const undone = (await texts(page, await exportPdf(page)))[0]!
  expect(undone.find((x) => x.s === 'NOTE')!.a).toBe(0)
})

test('editing a duplicated page leaves the first one alone', async ({ page }) => {
  await openEditor(page, pdf('p.pdf', await make(['ORIGINAL', 'Second'])))
  await page.getByRole('button', { name: /Duplicate page/ }).first().click({ force: true })
  await expect(page.getByRole('spinbutton', { name: 'Page' })).toHaveValue('2')
  await page.waitForTimeout(500)
  await page.getByRole('button', { name: /Edit text/i }).first().click()
  await page.locator('button[title="ORIGINAL"]').click()
  await page.keyboard.press('Control+a')
  await page.keyboard.type('CHANGED')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(500)
  const t = (await texts(page, await exportPdf(page))).map((l) => l.map((x) => x.s).join(' '))
  expect(t).toEqual(['ORIGINAL', 'CHANGED', 'Second'])
})

test('masking an area takes the text out of the exported file; the form stays fillable', async ({ page }) => {
  const d = await PDFDocument.load(await make(['SECRET']))
  const p = d.getPage(0)
  p.drawText('Visible', { x: 72, y: 500, size: 14 })
  d.getForm().createTextField('city').addToPage(p, { x: 72, y: 300, width: 200, height: 24 })
  await openEditor(page, pdf('p.pdf', await d.save()))
  const box = (await page.locator('canvas.shadow-xl').first().boundingBox())!
  const k = box.width / 595
  await page.keyboard.press('e')
  await page.waitForTimeout(200)
  await page.mouse.move(box.x + 60 * k, box.y + 120 * k)
  await page.mouse.down()
  await page.mouse.move(box.x + 200 * k, box.y + 155 * k, { steps: 4 })
  await page.mouse.up()
  const out = await exportPdf(page)
  expect((await texts(page, out))[0]!.map((x) => x.s).join(' ')).toBe('Visible')
  const back = await PDFDocument.load(out)
  back.getForm().getTextField('city').setText('ok')
})

test('looking at a text without changing it does not mark the file as modified', async ({ page }) => {
  await openEditor(page, pdf('p.pdf', await make(['Hello'])))
  await page.getByRole('button', { name: /Edit text/i }).first().click()
  await page.locator('button[title="Hello"]').click()
  await page.waitForTimeout(500)
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  await expect(page.locator('[title*="nsaved"], [aria-label*="nsaved"]')).toHaveCount(0)
})

test('passwords: any character, clear message when wrong, and tools say when a file is locked', async ({ page, context }) => {
  await page.goto('/#/pdf-tools/protect')
  await page.locator('input[type=file]').setInputFiles(pdf('p.pdf', await make(['Hello'])))
  for (const i of [0, 1]) await page.locator('input[type=password]').nth(i).fill('éà€1')
  const locked = pdf('locked.pdf', await download(page, () => page.getByRole('button', { name: /protect/i }).last().click()))
  expect(locked.buffer.includes('/Encrypt')).toBe(true)

  const stamp = await context.newPage()
  await stamp.goto('/#/pdf-tools/watermark')
  await stamp.locator('input[type=file]').setInputFiles(locked)
  await stamp.getByRole('button', { name: /apply/i }).click()
  await expect(stamp.locator('p.text-red-500')).toContainText(/password/i)

  const editor = await context.newPage()
  await editor.goto('/#/pdf/edit')
  await editor.locator('input[type=file]').first().setInputFiles(locked)
  await editor.locator('input[name=pw]').fill('bad')
  await editor.keyboard.press('Enter')
  await expect(editor.getByText('Wrong password')).toBeVisible()
  await editor.locator('input[name=pw]').fill('éà€1')
  await editor.keyboard.press('Enter')
  await expect(editor.locator('canvas.shadow-xl')).toBeVisible()
  expect((await texts(editor, await exportPdf(editor)))[0]![0]!.s).toBe('Hello')
})
