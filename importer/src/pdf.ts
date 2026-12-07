// unpdf carries a build of pdf.js that also runs in a Worker.
import { getDocumentProxy, getResolvedPDFJS } from 'unpdf'

/** One run of text where it sits on the page (points, y from the bottom). */
export interface Item {
  page: number
  x: number
  y: number
  width: number
  height: number
  bold: boolean
  str: string
}

/** A line drawn across the whole page: what is above it is read before what is below. */
export interface Rule {
  page: number
  y: number
}

export async function readPdf(data: Uint8Array): Promise<{ items: Item[]; rules: Rule[] }> {
  const { OPS } = await getResolvedPDFJS()
  // Without the extra properties this build leaves out font names, and so what is bold.
  const doc = await getDocumentProxy(data, { verbosity: 0, fontExtraProperties: true })
  const out: Item[] = []
  const rules: Rule[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    // The operator list also loads the fonts, for their names.
    const { fnArray, argsArray } = await page.getOperatorList()
    fnArray.forEach((fn, i) => {
      const box = fn === OPS.constructPath ? argsArray[i][2] : undefined
      if (box && box[2] - box[0] > 400 && box[3] - box[1] < 3) rules.push({ page: p, y: box[1] })
    })
    const { items } = await page.getTextContent()
    for (const i of items) {
      if (!('str' in i) || !i.str.trim()) continue
      const font = page.commonObjs.has(i.fontName)
        ? String(page.commonObjs.get(i.fontName).name)
        : ''
      const [, , , , x, y] = i.transform
      out.push({
        page: p,
        x,
        y,
        width: i.width,
        height: i.height,
        bold: /bold/i.test(font),
        str: i.str,
      })
    }
  }
  return { items: out, rules }
}
