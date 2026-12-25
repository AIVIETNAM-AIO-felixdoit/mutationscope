import { chromium } from 'playwright-core'
const BASE = process.env.DOC_BASE ?? 'https://aivietnam-aio-felixdoit.github.io/mutationscope/'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const ctx = await b.newContext({ viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 2, ignoreHTTPSErrors: true })
const p = await ctx.newPage()
await p.goto(BASE, { waitUntil: 'networkidle' })
await p.waitForTimeout(4500)

// 1. The sequence lane, mid-change.
await p.click('text=c.20A>T'); await p.waitForTimeout(4500)
await p.locator('section', { has: p.locator('h2:has-text("Coding sequence")') }).first()
  .screenshot({ path: '../docs/screenshot-sequence.png' })

// 2. The consequence report for a frameshift.
await p.click('header button:has-text("BRCA1")'); await p.waitForTimeout(3000)
await p.click('text=c.68_69del'); await p.waitForTimeout(5000)
await p.locator('section').filter({ hasText: 'Length of the protein made' }).last()
  .screenshot({ path: '../docs/screenshot-consequence.png' })

// 3. The evidence column.
await p.click('header button:has-text("HBB")'); await p.waitForTimeout(3000)
await p.click('text=c.118C>T'); await p.waitForTimeout(6500)
const ev = p.locator('div.flex.flex-col.divide-y').first()
await ev.screenshot({ path: '../docs/screenshot-evidence.png' })

// 4. A wide shot for the banner.
await p.click('header button:has-text("BRCA1")'); await p.waitForTimeout(3000)
await p.click('text=c.68_69del'); await p.waitForTimeout(5500)
await p.screenshot({ path: '../docs/wide.png' })
await b.close()
console.log('done')
