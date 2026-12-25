// Screenshot the running app so the design can be reviewed, and report any
// console errors the page produced.
import { chromium } from 'playwright-core'
import { mkdir } from 'node:fs/promises'

const BASE = process.env.SHOOT_BASE ?? 'http://localhost:5174'
const OUT = process.env.SHOOT_OUT ?? 'shots'
const CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'

const shots = [
  { name: '1-reference', width: 1600, height: 1000, steps: [] },
  {
    name: '2-sickle',
    width: 1600,
    height: 1000,
    steps: [{ click: 'text=c.20A>T' }, { wait: 4500 }],
  },
  {
    name: '3-frameshift',
    width: 1600,
    height: 1000,
    steps: [
      { click: 'button:has-text("BRCA1")' },
      { wait: 2500 },
      { click: 'text=c.68_69del' },
      { wait: 5000 },
    ],
  },
  {
    name: '4-nonsense',
    width: 1600,
    height: 1000,
    steps: [{ click: 'text=c.118C>T' }, { wait: 5000 }],
  },
  { name: '5-mobile', width: 430, height: 1000, steps: [{ click: 'text=c.20A>T' }, { wait: 4500 }] },
]

await mkdir(OUT, { recursive: true })
const browser = await chromium.launch({ executablePath: CHROME })

for (const shot of shots) {
  const page = await browser.newPage({
    viewport: { width: shot.width, height: shot.height },
    deviceScaleFactor: 2,
  })
  const problems = []
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text().slice(0, 200)))
  page.on('pageerror', (e) => problems.push(`pageerror: ${String(e).slice(0, 200)}`))

  await page.goto(BASE, { waitUntil: 'networkidle' })
  await page.waitForTimeout(4000)

  for (const step of shot.steps) {
    if (step.click) {
      try {
        await page.click(step.click, { timeout: 8000 })
      } catch {
        problems.push(`could not click ${step.click}`)
      }
    }
    if (step.wait) await page.waitForTimeout(step.wait)
  }

  await page.screenshot({ path: `${OUT}/${shot.name}.png`, fullPage: shot.width < 600 })
  console.log(
    `${shot.name.padEnd(14)} ${shot.width}x${shot.height}  ${
      problems.length ? `${problems.length} console error(s)` : 'clean'
    }`,
  )
  for (const p of problems.slice(0, 4)) console.log(`    ${p}`)
  await page.close()
}

await browser.close()
console.log(`\nWrote screenshots to ${OUT}/`)
