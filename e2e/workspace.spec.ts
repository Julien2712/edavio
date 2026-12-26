import { expect, test, type Page } from '@playwright/test'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'

const fx = (n: string) => path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', n)
const MOD = 'ControlOrMeta'

test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    try { localStorage.setItem('i18nextLng', 'en') } catch { /* ignore */ }
    // no native picker in a test browser: saving falls back to a download
    delete (window as { showSaveFilePicker?: unknown }).showSaveFilePicker
  })
})

const tabs = (page: Page) => page.getByRole('tablist', { name: 'Open tabs' }).getByRole('tab')
const dots = (page: Page) => page.getByLabel('Unsaved changes')
const create = async (page: Page, name: RegExp) => { await page.goto('/#/create'); await page.getByRole('button', { name }).first().click() }
const save = async (page: Page) => { const [d] = await Promise.all([page.waitForEvent('download'), page.keyboard.press(`${MOD}+s`)]); return fs.readFileSync((await d.path())!, 'utf8') }

test('unsaved dot: appears on edit, goes on save, on undo back to the saved state, and comes back', async ({ page }) => {
  await create(page, /Spreadsheet|Excel/)
  await expect(page.locator('[data-xl-root]')).toBeVisible()
  await expect(dots(page)).toHaveCount(0)
  await page.keyboard.type('12'); await page.keyboard.press('Enter')
  await expect(dots(page)).toHaveCount(1)
  await save(page)
  await expect(dots(page)).toHaveCount(0)
  await page.keyboard.type('13'); await page.keyboard.press('Enter')
  await expect(dots(page)).toHaveCount(1)
  await page.keyboard.press(`${MOD}+z`)
  await expect(dots(page)).toHaveCount(0)
})

test('unsaved dot still works past the undo limit', async ({ page }) => {
  await create(page, /Spreadsheet|Excel/)
  await expect(page.locator('[data-xl-root]')).toBeVisible()
  for (let i = 0; i < 70; i++) { await page.keyboard.type(String(i)); await page.keyboard.press('Enter') }
  await save(page)
  await expect(dots(page)).toHaveCount(0)
  await page.keyboard.type('x'); await page.keyboard.press('Enter')
  await expect(dots(page)).toHaveCount(1)
})

test('the keyboard only acts on the visible tab, including in a second spreadsheet', async ({ page }) => {
  await create(page, /Spreadsheet|Excel/)
  await expect(page.locator('[data-xl-root]')).toBeVisible()
  await page.keyboard.type('first'); await page.keyboard.press('Enter')
  await create(page, /Spreadsheet|Excel/)
  await expect(tabs(page)).toHaveCount(2)
  await expect(page.locator('[data-xl-root]:visible')).toHaveCount(1)
  await page.keyboard.type('second'); await page.keyboard.press('Enter')
  const b = JSON.parse(await save(page)) as { data: { wb: unknown } }
  expect(JSON.stringify(b)).toContain('second')
  expect(JSON.stringify(b)).not.toContain('first')
  await page.keyboard.press(`${MOD}+z`)
  await tabs(page).first().getByRole('button').first().click()
  const a = JSON.stringify(JSON.parse(await save(page)))
  expect(a).toContain('first')
  expect(a).not.toContain('second')
})

test('opening a file from an editor uses a new tab and keeps the current document', async ({ page }) => {
  await page.goto('/#/pdf/edit')
  await page.locator('input[type=file]').first().setInputFiles(fx('sample.pdf'))
  await expect(page.getByLabel('Next page')).toBeVisible()
  await expect(dots(page)).toHaveCount(0)
  fs.copyFileSync(fx('sample.pdf'), test.info().outputPath('other.pdf'))
  await page.locator('input[type=file][accept*=pdf]').first().setInputFiles(test.info().outputPath('other.pdf'))
  await expect(tabs(page)).toHaveCount(2)
  await expect(tabs(page).nth(0)).toContainText('sample')
  await expect(tabs(page).nth(1)).toContainText('other')
})

test('closing a tab with unsaved work asks, and Escape cancels', async ({ page }) => {
  await create(page, /Presentation|PowerPoint/)
  await page.getByLabel('Speaker notes').fill('hello')
  await expect(dots(page)).toHaveCount(1)
  await page.getByRole('button', { name: 'Close tab' }).click()
  await expect(page.getByRole('alertdialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(tabs(page)).toHaveCount(1)
  // Ctrl+S from another page must not save the hidden document
  await page.getByRole('link', { name: 'Edavio' }).click()
  await expect(page).toHaveURL(/#\/$/)
  const downloads: string[] = []
  page.on('download', (d) => downloads.push(d.suggestedFilename()))
  await page.keyboard.press(`${MOD}+s`)
  await page.waitForTimeout(500)
  // (the browser itself may offer to save the page as HTML)
  expect(downloads.filter((n) => n.endsWith('.edavio'))).toEqual([])
})

test('an unreadable project tells the user', async ({ page }) => {
  await page.goto('/#/')
  await page.getByLabel('Open a file').setInputFiles({ name: 'broken.edavio', mimeType: 'application/octet-stream', buffer: Buffer.from('nope') })
  await expect(page.getByRole('alert')).toContainText('Invalid')
})

test('documents: links can be inserted, with and without selected text', async ({ page }) => {
  await create(page, /Document|Word/)
  const ed = page.locator('[contenteditable=true]')
  await ed.click()
  await page.keyboard.type('hello world')
  await page.keyboard.press(`${MOD}+a`)
  await page.getByTitle('Insert link').click()
  await page.getByLabel('Link address').fill('example.com')
  await page.keyboard.press('Enter')
  await expect(ed.locator('a')).toHaveAttribute('href', 'https://example.com')
  await expect(ed.locator('a')).toHaveText('hello world')
  await expect(dots(page)).toHaveCount(1)
})

test('unsaved work is offered back after an unexpected quit, saved work is not', async ({ page, context }) => {
  await page.clock.install()
  await create(page, /Presentation|PowerPoint/)
  await page.getByLabel('Speaker notes').fill('keep me')
  await page.clock.runFor(21000)
  await page.waitForTimeout(400)
  const again = await context.newPage()
  await page.close()
  await again.goto('/#/')
  await again.getByRole('button', { name: 'Restore' }).click()
  await expect(again.getByLabel('Speaker notes')).toHaveValue('keep me')
  await expect(dots(again)).toHaveCount(1)
  await save(again)
  await expect(dots(again)).toHaveCount(0)
  const third = await context.newPage()
  await again.close()
  await third.goto('/#/')
  await third.waitForTimeout(600)
  await expect(third.getByRole('alertdialog')).toHaveCount(0)
})
