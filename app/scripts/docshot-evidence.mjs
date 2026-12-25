import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const ctx = await b.newContext({ viewport: { width: 1500, height: 1100 }, deviceScaleFactor: 2, ignoreHTTPSErrors: true })
const p = await ctx.newPage()
await p.goto('https://aivietnam-aio-felixdoit.github.io/mutationscope/', { waitUntil: 'networkidle' })
await p.waitForTimeout(4500)
await p.click('text=c.118C>T')
await p.waitForTimeout(7000)
// Put the evidence column fully in view, then clip to it.
const head = p.locator('h3:has-text("Has anyone seen this in a patient?")')
await head.scrollIntoViewIfNeeded()
await p.waitForTimeout(1200)
const box = await head.boundingBox()
await p.screenshot({
  path: '../docs/screenshot-evidence.png',
  clip: { x: box.x - 22, y: box.y - 26, width: 470, height: 520 },
})
console.log('evidence shot done')
await b.close()
