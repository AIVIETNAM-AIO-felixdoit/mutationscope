// Capture the Devpost gallery images from the live site, at 3:2.
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const URL = process.env.SITE ?? 'https://aivietnam-aio-felixdoit.github.io/mutationscope/'
const OUT = '../submit/gallery'
await mkdir(OUT, { recursive: true })

const browser = await chromium.launch({
  executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  args: ['--force-device-scale-factor=1', '--hide-scrollbars'],
})
const page = await browser.newPage({ viewport: { width: 1800, height: 1200 }, deviceScaleFactor: 1 })

const errors = []
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()))
page.on('pageerror', (e) => errors.push(String(e)))

async function go(gene) {
  await page.goto(URL, { waitUntil: 'networkidle' })
  if (gene !== 'HBB') {
    await page.click(`button:has-text("${gene}")`)
    await page.waitForTimeout(1500)
  }
  // wait for the structure to finish loading
  await page
    .waitForFunction(() => !document.body.innerText.includes('Loading the predicted structure'), { timeout: 60000 })
    .catch(() => {})
  await page.waitForTimeout(2500)
}

async function apply(hgvs) {
  const box = page.locator('#variant')
  await box.fill(hgvs)
  await page.click('button:has-text("Apply change")')
  await page.waitForTimeout(6000)
}

async function shot(name, scrollTo = 0) {
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), scrollTo)
  await page.waitForTimeout(900)
  await page.screenshot({ path: `${OUT}/${name}.png` })
  console.log('shot', name)
}

// 01  the reference, before anything changes
await go('HBB')
await shot('01-reference')

// 02  one base changed, the codon row and the missense report
await apply('c.20A>T')
await shot('02-sickle-sequence', 330)

// 03  the residue on the predicted fold
await shot('03-structure', 180)

// 04  the evidence column: ClinVar and gnomAD
await shot('04-evidence', 900)

// 05  BRCA1, the reading frame shifted
await go('BRCA1')
await apply('c.68_69del')
await shot('05-frameshift', 330)

// 06  the decay arithmetic
await shot('06-decay', 700)

// 07  a variant no database has ever seen
await go('PAH')
await apply('c.7A>C')
await shot('07-no-record', 820)

// 08  every rule and database cited
await go('HBB')
await page.click('button:has-text("Sources")')
await page.waitForTimeout(1600)
await shot('08-sources')

console.log(errors.length ? `console errors: ${errors.join(' | ')}` : 'no console errors')
await browser.close()
