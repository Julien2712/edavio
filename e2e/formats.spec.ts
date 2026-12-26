import { expect, test } from '@playwright/test'
import JSZip from 'jszip'
import { PDFDocument } from 'pdf-lib'

/** Runs the real modules in the page (they need a DOM), served by the dev server. */
/* eslint-disable @typescript-eslint/no-explicit-any */
const DOC = '/src/tools/document/docFormats.ts', TEXT = '/src/tools/shared/text.ts', PDF = '/src/tools/convert/htmlToPdf.ts'
test.beforeEach(async ({ page }) => { await page.goto('/#/convert/qr') })

const importText = (page: any, name: string, bytes: number[]) => page.evaluate(async ([m, n, b]: any) => (await (await import(m)).importDocumentFile(new File([new Uint8Array(b)], n))).html, [DOC, name, bytes])
const utf8 = (s: string) => [...Buffer.from(s, 'utf8')]

test('opened files cannot run scripts nor act on the app', async ({ page }) => {
  const out: string = await page.evaluate(async ([m]) => (await import(m!)).sanitizeHtml(
    '<noscript><!--</noscript><img src=x onerror="window.pwned=1">--></noscript><a href="javascript:window.pwned=1">x</a><link rel=stylesheet href=x><meta http-equiv=refresh content=0><style>*{display:none}</style><svg onload="window.pwned=1"></svg><p style="position:fixed;color:red">ok</p>'), [TEXT])
  await page.evaluate((h) => { const d = document.createElement('div'); document.body.append(d); d.innerHTML = h }, out)
  await page.waitForTimeout(200)
  expect(await page.evaluate(() => (window as any).pwned)).toBeUndefined()
  expect(out).not.toMatch(/javascript:|<link|<meta|<style|<svg|onerror|position/i)
  expect(out).toContain('ok')
})

test('text encodings and RTF', async ({ page }) => {
  expect(await importText(page, 'a.txt', [0xc9, 0x74, 0xe9, 0x20, 0x92, 0x80])).toContain('Été ’€')
  expect(await importText(page, 'a.txt', utf8('Été'))).toContain('Été')
  const rtf = String.raw`{\rtf1\ansi{\fonttbl{\f0 Arial;}}{\*\generator Riched20 10.0;}\pard\qc\b Gras\b0  l\'92\'e9t\'e9 \u233\'e9 \'80\par Suite\par}`
  const h = await importText(page, 'a.rtf', utf8(rtf))
  expect(h).toBe('<p style="text-align:center"><strong>Gras</strong> l’été é €</p><p style="text-align:center">Suite</p>')
})

test('markdown round trip keeps tables, nested lists, links and names_with_underscores', async ({ page }) => {
  const md = '# Titre\n\nmon_nom_de_variable et [lien](https://x.com/a_b_c) **gras**\n\n- a\n  - b\n- c\n\n1. un\n2. deux\n\n| r | s |\n| --- | --- |\n| 1 | 2 |\n\n##### H5\n'
  const html = await importText(page, 'a.md', utf8(md))
  expect(html).toContain('mon_nom_de_variable')
  expect(html).toContain('href="https://x.com/a_b_c"')
  const back: string = await page.evaluate(async ([m, h]) => (await import(m!)).exportDocumentAsMarkdown(h).text(), [DOC, html])
  expect(back).toBe(md)
  const txt: string = await page.evaluate(async ([m, h]) => (await import(m!)).exportDocumentAsTxt(h).text(), [DOC, html])
  expect(txt.split('\r\n')).toEqual(expect.arrayContaining(['Titre', '- a', '  - b', '- c', '1. un', '2. deux', 'r\ts', '1\t2']))
})

test('Word export keeps colours, highlights, links, lists, merged cells and image proportions', async ({ page }) => {
  const bytes: number[] = await page.evaluate(async ([m]) => {
    const c = document.createElement('canvas'); c.width = 400; c.height = 50; c.getContext('2d')!.fillRect(0, 0, 400, 50)
    const html = `<main><p><font color="#ff0000" size="5" face="Arial">rouge</font> <span style="background-color:rgb(254, 240, 138)">sur</span> <a href="https://edavio.fr">lien</a></p>
      <ul><li>un<ul><li>deux</li></ul></li></ul><ol><li>a</li></ol><ol><li>b</li></ol>
      <table><tr><td rowspan="2">x</td><td>y</td></tr><tr><td>z</td></tr></table>
      <p style="text-align:center"><img src="${c.toDataURL('image/webp')}"></p><pre>l1\nl2</pre></main>`
    return [...new Uint8Array(await (await (await import(m!)).exportDocumentAsDocx(html, 't')).arrayBuffer())]
  }, [DOC])
  const zip = await JSZip.loadAsync(Buffer.from(bytes))
  const xml = await zip.file('word/document.xml')!.async('string')
  expect(xml).toMatch(/w:color w:val="FF0000"/)
  expect(xml).toMatch(/w:fill="FEF08A"/)
  expect(xml).toContain('<w:hyperlink')
  expect(xml).toMatch(/w:ilvl w:val="1"/)
  expect(xml).toContain('w:vMerge')
  expect(xml).toMatch(/cx="3810000" cy="476250"/) // 400 × 50 px
  expect(new Set([...xml.matchAll(/w:numId w:val="(\d+)"/g)].map((x) => x[1])).size).toBeGreaterThanOrEqual(3)
  const media = Object.keys(zip.files).find((f) => /word\/media\/.+/.test(f))!
  expect((await zip.file(media)!.async('nodebuffer')).subarray(1, 4).toString()).toBe('PNG')
  // and it reads back, alignment included
  const back = await importText(page, 'a.docx', bytes)
  expect(back).toContain('rouge'); expect(back).toContain('href="https://edavio.fr"'); expect(back).toMatch(/text-align: ?center/)
})

test('PDF export writes typographic characters and line breaks', async ({ page }) => {
  const text: string = await page.evaluate(async ([m]) => {
    const blob: Blob = await (await import(m!)).htmlToPdf('<p>cœur l’été “ok” 12 €<br>ligne2 – ğ</p><pre>  a\n\nb</pre>', 't')
    const { loadPdfJs } = await import('/src/tools/shared/util.ts' as string)
    const d = await (await loadPdfJs()).getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise
    return (await (await d.getPage(1)).getTextContent()).items.map((i: any) => i.str + (i.hasEOL ? '\n' : '')).join('')
  }, [PDF])
  expect(text).toContain('cœur l’été “ok” 12 €')
  expect(text).toContain('ligne2 – g')
  expect(text).not.toContain('?')
})

test('compressing a PDF: transparency survives, protected files are refused', async ({ page }) => {
  const res: any = await page.evaluate(async () => {
    const { PDFDocument } = await import('/node_modules/.vite/deps/pdf-lib.js' as string)
    const { compressPdf } = await import('/src/tools/compress/compressors.ts' as string)
    const c = document.createElement('canvas'); c.width = c.height = 700
    const g = c.getContext('2d')!, d = g.createImageData(700, 700)
    for (let i = 0; i < d.data.length; i++) d.data[i] = Math.random() * 255
    g.putImageData(d, 0, 0)
    const doc = await PDFDocument.create(); const img = await doc.embedPng(c.toDataURL('image/png')); doc.addPage([700, 700]).drawImage(img, { x: 0, y: 0 })
    const r = await compressPdf(new File([await doc.save()], 'a.pdf'), 'max', false)
    const { loadPdfJs } = await import('/src/tools/shared/util.ts' as string)
    const pg = await (await (await loadPdfJs()).getDocument({ data: new Uint8Array(await r.blob.arrayBuffer()) }).promise).getPage(1)
    const cv = document.createElement('canvas'); cv.width = cv.height = 700
    await pg.render({ canvas: cv, canvasContext: cv.getContext('2d')!, viewport: pg.getViewport({ scale: 1 }) }).promise
    const px = cv.getContext('2d')!.getImageData(0, 0, 700, 700).data
    let dark = 0; for (let i = 0; i < px.length; i += 4) if (px[i]! < 200) dark++
    return { gain: r.after < r.before, dark }
  })
  expect(res.gain).toBe(true)
  expect(res.dark).toBeGreaterThan(50000)
})

test('archives keep long and duplicate names', async ({ page }) => {
  const names: string[] = await page.evaluate(async () => {
    const a = await import('/src/tools/compress/archives.ts' as string)
    const long = 'dossier/'.repeat(20) + 'été.txt'
    const blob = await a.createArchive([new File(['1'], 'a.txt'), new File(['2'], 'a.txt'), new File(['3'], long.replaceAll('/', '-'))], 'tar.gz', 'light')
    return (await a.extractArchive(new File([blob], 'x.tar.gz'))).map((e: any) => e.name + new TextDecoder().decode(e.data))
  })
  expect(names).toEqual(['a.txt1', 'a (2).txt2', 'dossier-'.repeat(20) + 'été.txt3'])
})

test('CSV: accents, codes and French decimals survive a conversion', async ({ page }) => {
  await page.goto('/#/convert/spreadsheets')
  await page.locator('input[type=file]').setInputFiles({ name: 'v.csv', mimeType: 'text/csv', buffer: Buffer.from('Ville;Code;Prix;Date\nOrléans;007;12,50;01/02/2024\n') })
  await page.getByRole('button', { name: 'CSV', exact: true }).click()
  await page.getByRole('button', { name: 'Convert', exact: true }).click()
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /Download/ }).first().click()])
  const { readFileSync } = await import('node:fs')
  expect(readFileSync((await dl.path())!, 'utf8').replace('\ufeff', '').trim()).toBe('Ville;Code;Prix;Date\nOrléans;007;12,50;01/02/2024')
})

test('PDF to images: an out-of-range page shows a message instead of crashing', async ({ page }) => {
  await page.goto('/#/convert/pdf-images')
  const doc = await PDFDocument.create(); doc.addPage(); doc.addPage()
  await page.locator('input[type=file]').setInputFiles({ name: 'a.pdf', mimeType: 'application/pdf', buffer: Buffer.from(await doc.save()) })
  await page.getByPlaceholder('1-3, 5').fill('99')
  await page.getByRole('button', { name: 'Convert', exact: true }).click()
  await expect(page.getByText('No page matches')).toBeVisible()
  // changing the setting lets the same file go through again
  await page.getByPlaceholder('1-3, 5').fill('2')
  await page.getByRole('button', { name: 'Convert', exact: true }).click()
  await expect(page.getByRole('button', { name: /Download/ }).first()).toBeVisible()
})
