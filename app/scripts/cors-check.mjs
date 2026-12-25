import { chromium } from 'playwright-core'
const b = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe' })
const ctx = await b.newContext({ ignoreHTTPSErrors: true })
const p = await ctx.newPage()
await p.goto('http://localhost:5174/')
const urls = {
  alphafold: 'https://alphafold.ebi.ac.uk/files/AF-P68871-F1-model_v6.pdb',
  ncbi_esearch: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=clinvar&retmode=json&retmax=1&term=rs334',
  ncbi_esummary: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=clinvar&retmode=json&id=15333',
  ensembl: 'https://rest.ensembl.org/vep/human/hgvs/ENST00000335295:c.20A%3ET?content-type=application/json',
}
for (const [name, url] of Object.entries(urls)) {
  const r = await p.evaluate(async (u) => {
    try {
      const res = await fetch(u)
      const t = await res.text()
      return { ok: res.ok, status: res.status, bytes: t.length }
    } catch (e) { return { error: String(e).slice(0, 110) } }
  }, url)
  console.log(name.padEnd(15), JSON.stringify(r))
}
await b.close()
