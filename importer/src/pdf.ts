import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs'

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

export async function readItems(data: Uint8Array): Promise<Item[]> {
  const doc = await getDocument({ data, verbosity: 0 }).promise
  const out: Item[] = []
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p)
    await page.getOperatorList() // loads the fonts, for their names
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
  return out
}
