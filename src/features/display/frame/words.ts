import type { Language } from '@beitecha/engine'

/** What the frame says that no other surface does (the rest is the engine's `makeT`). */
const WORDS = {
  en: {
    luach: 'Luach Hayom',
    tefila: 'Zmanei Tefila',
    shiurim: 'Shiurim',
    news: 'Announcements',
    morning: 'Morning',
    afternoon: 'Afternoon',
    omer: (n: number) => `Day ${n} of the Omer`,
    changed: 'New time',
    noTefilos: 'No minyanim are listed for this day.',
    noShiurim: 'No shiurim are listed this week.',
    noNews: 'No announcements right now.',
    noTimes: 'No times are listed.',
    noClock: 'Waiting for the time',
    noClockWhy: 'This screen lost power. The times come back once it is on the Wi-Fi.',
  },
  he: {
    luach: 'לוח היום',
    tefila: 'זמני תפילה',
    shiurim: 'שיעורים',
    news: 'הודעות',
    morning: 'בוקר',
    afternoon: 'אחר הצהריים',
    omer: (n: number) => `${n} לעומר`,
    changed: 'שעה חדשה',
    noTefilos: 'אין תפילות ביום זה.',
    noShiurim: 'אין שיעורים השבוע.',
    noNews: 'אין הודעות כרגע.',
    noTimes: 'אין זמנים.',
    noClock: 'ממתין לשעה',
    noClockWhy: 'המסך נותק מהחשמל. הזמנים יחזרו כשיתחבר לרשת.',
  },
}

export const words = (language: Language) => WORDS[language]
