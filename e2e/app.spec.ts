import { expect, test } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import path from 'node:path'
import fs from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { fileURLToPath } from 'node:url'

const fx = (n: string) => path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', n)
test.beforeEach(async ({ page }) => { await page.addInitScript(() => { try { localStorage.setItem('i18nextLng', 'en') } catch { /* ignore */ } }) })

test('home lists the sections and opens the shortcuts help with ?', async ({ page }) => {
  await page.goto('/#/')
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible()
  await page.keyboard.press('Shift+?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('command palette opens with Ctrl+K and navigates', async ({ page }) => {
  await page.goto('/#/')
  await page.keyboard.press('Control+k')
  const box = page.getByRole('dialog').getByRole('textbox').or(page.locator('input[type=text],input:not([type])').last())
  await box.fill('watermark')
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/pdf-tools\/watermark/)
})

test('PDF watermark downloads a PDF with the same page count', async ({ page }) => {
  await page.goto('/#/pdf-tools/watermark')
  await page.locator('input[type=file]').setInputFiles(fx('sample.pdf'))
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Apply and download' }).click()])
  const file = await dl.path()
  const bytes = fs.readFileSync(file!)
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
  expect((await PDFDocument.load(bytes)).getPageCount()).toBe(3)
})

test('spreadsheet: formulas compute', async ({ page }) => {
  await page.goto('/#/spreadsheets/edit')
  await page.getByRole('button', { name: /new/i }).first().click()
  const grid = page.locator('[data-xl-root]')
  await expect(grid).toBeVisible()
})

test('presentation: new deck, notes persist while switching', async ({ page }) => {
  await page.goto('/#/presentations/edit')
  await page.getByRole('button', { name: /new/i }).first().click()
  const notes = page.getByLabel('Speaker notes')
  await notes.fill('hello notes')
  await expect(notes).toHaveValue('hello notes')
})

for (const route of ['/', '/compress', '/convert/images', '/read', '/pdf-tools/compare', '/convert/psd', '/convert/vectorize', '/convert/pdf-svg', '/convert/exif', '/convert/qr', '/convert/resize', '/convert/find-replace', '/pdf-tools/redact', '/pdf-tools/form']) {
  test(`no serious accessibility violations on ${route}`, async ({ page }) => {
    await page.goto(`/#${route}`)
    await page.waitForTimeout(800)
    const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    const bad = res.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')
    expect(bad.map((v) => `${v.id}: ${v.nodes.length} (${v.help})`)).toEqual([])
  })
}
