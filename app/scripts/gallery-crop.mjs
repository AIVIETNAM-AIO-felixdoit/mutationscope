import { chromium } from 'playwright-core'
const URL = 'https://aivietnam-aio-felixdoit.github.io/mutationscope/'
const OUT = '../submit/gallery'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', args: ['--hide-scrollbars'] })
const page = await b.newPage({ viewport: { width: 1280, height: 2700 }, deviceScaleFactor: 1 })
async function run(gene, hgvs, anchor, out) {
  await page.goto(URL, { waitUntil: 'networkidle' })
  if (gene !== 'HBB') { await page.click(`button:has-text("${gene}")`); await page.waitForTimeout(1500) }
  await page.waitForFunction(() => !document.body.innerText.includes('Loading the predicted structure'), { timeout: 60000 }).catch(() => {})
  await page.waitForTimeout(2000)
  await page.locator('#variant').fill(hgvs)
  await page.click('button:has-text("Apply change")')
  await page.waitForTimeout(7000)
  const y = await page.evaluate((t) => {
    const el = [...document.querySelectorAll('h2,h3,p,div,span')].find((n) => n.textContent.trim().startsWith(t))
    return el ? el.getBoundingClientRect().top + window.scrollY : 0
  }, anchor)
  const top = Math.max(0, Math.round(y - 120))
  await page.screenshot({ path: `${OUT}/${out}.png`, clip: { x: 0, y: top, width: 1280, height: 853 } })
  console.log(out, 'anchor at', y, '-> clip top', top)
}
await run('PAH', 'c.7A>C', 'Has anyone seen this in a patient?', '07-no-record')
await run('HBB', 'c.20A>T', 'Has anyone seen this in a patient?', '04-evidence')
await b.close()
