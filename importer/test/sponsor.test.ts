import { describe, expect, it } from 'vitest'

import { splitSponsor, splitSponsors } from '../src/sponsor'

const split = (line: string, labelled?: boolean) => {
  const { sponsoredBy, dedication } = splitSponsor(line, labelled)
  return [sponsoredBy, dedication]
}

describe('splitSponsor', () => {
  it('parts the sponsor from the dedication', () => {
    expect(
      split(
        'Aleph and Beis Gimmel to commemorate the yahrtzeits of their grandparents, Dalet and Hey.',
      ),
    ).toEqual([
      'Aleph and Beis Gimmel',
      'To commemorate the yahrtzeits of their grandparents, Dalet and Hey.',
    ])
    expect(split('St. Aleph Eruv on the occasion of its anniversary, in honor of Beis.')).toEqual([
      'St. Aleph Eruv',
      'On the occasion of its anniversary, in honor of Beis.',
    ])
    expect(split('The Alephs, in loving memory of Beis')).toEqual([
      'The Alephs',
      'In loving memory of Beis',
    ])
  })
  it('drops "Sponsored by", even without its "by"', () => {
    expect(split('Sponsored by Aleph & Beis to thank the Rabbi.', true)).toEqual([
      'Aleph & Beis',
      'To thank the Rabbi.',
    ])
    expect(split('Sponsored Aleph & Beis in honor of a Bat Mitzvah.', true)).toEqual([
      'Aleph & Beis',
      'In honor of a Bat Mitzvah.',
    ])
    expect(split('Sponsored by Young Aleph.', true)).toEqual(['Young Aleph', undefined])
  })
  it('parts two sponsors, each with their own dedication', () => {
    const line = 'Sponsored by Aleph & Beis in memory of Gimmel, Dalet, and by Hey & Vav.'
    expect(splitSponsors(line, true)).toMatchObject([
      { sponsoredBy: 'Aleph & Beis', dedication: 'In memory of Gimmel, Dalet' },
      { sponsoredBy: 'Hey & Vav' },
    ])
    expect(splitSponsors(line, true)[1].dedication).toBeUndefined()
    expect(
      splitSponsors(
        'Co-sponsored by the Alephs in honor of Beis. Mazal Tov! And by Gimmel with sincere thanks to all.',
        true,
      ),
    ).toMatchObject([
      { sponsoredBy: 'the Alephs', dedication: 'In honor of Beis. Mazal Tov!' },
      { sponsoredBy: 'Gimmel', dedication: 'With sincere thanks to all.' },
    ])
    const unsure = 'Sponsored by Aleph in honor of Beis, loved by friends and by family.'
    expect(splitSponsors(unsure, true)).toEqual([{ line: unsure }])
  })
  it('leaves whole what it cannot part safely', () => {
    const whole = [undefined, undefined]
    expect(split('Sponsored by Aleph in memory of Beis, and by Gimmel & Dalet.', true)).toEqual(
      whole,
    )
    expect(split('Sponsored in honor of the graduates.', true)).toEqual(whole)
    expect(split('A light lunch in honor of the graduates.', true)).toEqual(whole)
    expect(split('Sponsored by Aleph. Please RSVP.', true)).toEqual(whole)
    expect(split('Thank you, everyone.')).toEqual(whole)
  })
})
