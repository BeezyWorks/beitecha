import PostalMime from 'postal-mime'

const IS_BULLETIN = /announce.*\.pdf$/i

/** The announcements PDFs of an email. Flyers and the other attachments are ignored. */
export async function bulletinsIn(raw: Uint8Array | string) {
  const email = await PostalMime.parse(raw)
  const pdfs = email.attachments
    .filter((a) => IS_BULLETIN.test(a.filename ?? ''))
    .map((a) => new Uint8Array(a.content as ArrayBuffer))
  // The mailing list strips the attachments of a very large email and links to them instead.
  if (!pdfs.length) {
    const links = (email.text ?? '').matchAll(
      /announce[^\n:]*\.pdf:\s*(https:\/\/groups\.io\/g\/yistl\/sattachment\/\S+)/gi,
    )
    for (const [, url] of links) {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`Fetching the bulletin's link: ${response.status}`)
      pdfs.push(new Uint8Array(await response.arrayBuffer()))
    }
  }
  return { subject: email.subject ?? '', pdfs }
}
