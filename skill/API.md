# Beitecha REST API

For putting the shul's times on its own website (Wix, WordPress, Squarespace, custom code) or in another program.

- **Reading needs no key.** Computed times, zmanim, dates and notices are public JSON, open to any website (CORS `*`).
- **Changing things needs an API key**, sent from a server or script, never from a web page.
- The site or program calls this API itself each time it needs data. Don't build a site on the MCP: that is for chat
  assistants and needs a person to sign in. Don't paste today's times into a page either; they go stale.

Base URL: `https://beitecha.baderech.app/v1/shuls/YOUR-SHUL`

## Reading (public, GET, no key)

| Path | Returns |
|---|---|
| `/week` | The shul's current week, Sunday to Shabbos, plus `today` |
| `/days?from=YYYY-MM-DD&to=YYYY-MM-DD` | A range, both ends included, at most 62 days. Default: 7 days from today |
| `/day/YYYY-MM-DD` | One day (the day's fields at the top level, no `days`) |
| `/zmanim?from=&to=` | Zmanim and Hebrew dates only. Default: today |
| `/next` | The next event by the shul's clock, as `next` (null if none) |
| `/upcoming?days=14` | A flat `events` list, each with its `date` and any `sponsor` |
| `/notices` | Announcements and sponsorships, now (`current: true`) and coming |
| `/info` | Name, address, time zone, brand color, bulletin link |

`?lang=en|he` and `?names=en|he|both` override the shul's own language and names.

```
curl "https://beitecha.baderech.app/v1/shuls/YOUR-SHUL/days?from=2026-12-25&to=2026-12-26"
```

```json
{
  "timeZone": "America/Chicago", "language": "en", "from": "2026-12-25", "to": "2026-12-26",
  "days": [{
    "date": "2026-12-25", "weekday": 5,
    "hebrew": { "day": 15, "month": "Tevet", "year": 5787, "text": "15th of Tevet, 5787" },
    "holidays": [], "parsha": "Parshas Vayechi", "tags": ["erevShabbos"],
    "zmanim": [{ "id": "candleLighting", "name": "Candle lighting", "time": { "minutes": 987, "iso": "2026-12-25T16:27:00-06:00" } }],
    "events": [{
      "id": "shacharis", "ref": "shacharis@2026-12-25", "name": "Shacharis", "kind": "tefila", "tefila": "shacharis",
      "time": { "minutes": 480, "iso": "2026-12-25T08:00:00-06:00" }, "cancelled": false, "source": "rule"
    }]
  }]
}
```

What to know when showing it:

- **One-time changes are already applied.** A cancelled event stays in the list with `cancelled: true` (its `time` may
  be null): cross it out or leave it out, never show it as on. Show an event's `note` if it has one.
- **Times are the shul's.** `minutes` counts from midnight in `timeZone`. Format from `minutes`, or from `iso` with
  `timeZone`; never in the visitor's own zone. Don't compute or adjust times yourself.
- `kind: "tefila"` is a minyan; anything else is a shiur or program. If `relative.text` is there ("after Maariv"), it is
  how the shul says the time.
- Candle lighting (`candleLighting`), havdalah (`havdalah`) and the end of a fast (`fastEnds`) are zmanim, there only on
  their days. A fast that begins at dawn begins at `alos`, on a day tagged `fast`. A shul can hide zmanim or add its
  own, so list what comes back by `name` and don't assume an id is there.
- `tags` include `shabbos`, `erevShabbos`, `yomTov`, `erevYomTov`, `cholHamoed`, `roshChodesh`, `fast`, `chanukah`.
- Optional fields are left out when empty. Put text on the page as text, not HTML.
- Yahrzeits, birthdays and refuah names are not in the public reads.

Answers carry an `ETag` and may be cached for a few minutes. The limit is 300 requests a minute per IP address: calls
from visitors' browsers are fine; a server that fetches for all visitors should cache for a few minutes.

### On a web page

```html
<div id="times">Loading…</div>
<script>
  const url = 'https://beitecha.baderech.app/v1/shuls/YOUR-SHUL/week'
  const clock = (m) => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, '0')} ${Math.floor(m / 60) % 24 < 12 ? 'AM' : 'PM'}`
  const box = document.getElementById('times')
  const add = (tag, text) => box.appendChild(Object.assign(document.createElement(tag), { textContent: text }))
  fetch(url)
    .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
    .then(({ days }) => {
      box.textContent = ''
      for (const d of days) {
        add('h3', [d.date, d.hebrew.text, d.parsha, ...d.holidays].filter(Boolean).join(' · '))
        for (const e of d.events) if (!e.cancelled && e.time) add('p', `${e.name}: ${clock(e.time.minutes)}`)
      }
    })
    .catch(() => (box.textContent = 'Times are not available right now.'))
</script>
```

In Wix, put this in an HTML embed element. In WordPress, use a Custom HTML block. Style it to match the site.

## Changing things (API key)

Someone on the shul's team makes a key in Beitecha → Assistants & API → Create API key, choosing what it may change,
whether that goes live or waits for approval, and when it expires. Send it as a header:
`Authorization: Bearer bk_sec_…`. Keep it in a server's secret store: anyone who sees it can use it, and browsers can't
call these routes from another site.

| Request | Does |
|---|---|
| `POST /operations` | Makes one change; the body is one operation |
| `POST /changes/ID/undo` | Undoes a change this key made |
| `GET /changes?status=pending` | Changes this key made that wait for approval |
| `GET /schedule` | The weekly events with their rules (`?part=settings` for settings), if the key may change them |

```
curl -X POST "https://beitecha.baderech.app/v1/shuls/YOUR-SHUL/operations" \
  -H "Authorization: Bearer $BEITECHA_KEY" -H "Content-Type: application/json" \
  -H "Idempotency-Key: $(uuidgen)" \
  -d '{"op":"notice.create","kind":"announcement","text":"Kiddush after davening","from":"2026-12-26","to":"2026-12-26"}'
```

`"urgent": true` on `notice.create` or `notice.update` keeps a notice across the top of the shul's touch frame until it ends. Keep it for things like "The eruv is down".

Other operations, by the `ref` that `/upcoming` gives:

- `{"op":"sponsor.create","ref":"kiddush@2026-12-26","sponsoredBy":"The Cohens","inHonorOf":"Dovid's bar mitzvah"}`
  (a second sponsor of the same event: add `"also":true`; `"replace":true` takes the place of the one there)
- `{"op":"change.retime","ref":"shacharis@2026-12-27","time":"08:30"}`, `{"op":"change.cancel","ref":"…"}`,
  `{"op":"change.note","ref":"…","note":"…"}`
- `{"op":"event.create","name":"Siyum","date":"2026-12-27","time":"20:00"}`
- `{"op":"notice.update","id":"…","text":"…"}`, `{"op":"notice.delete","id":"…"}`

The answer has a `changeId` and a `status`: `applied` (live) or `pending` (waiting for approval).

## Errors

`{ "error": { "code": "…", "message": "…" } }`. 400 a bad date or field (the message says which), 401 a missing, wrong
or expired key, 403 the key may not do that, 404 no such shul (check the name in the URL; for a key, also that it is
this shul's and assistants are on), 409 a conflict, 429 too many requests (wait a minute).
