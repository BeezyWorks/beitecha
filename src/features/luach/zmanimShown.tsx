import { type DaySchedule, type ZmanKey, zmanimList } from '@beitecha/engine'
import React, { createContext, useContext } from 'react'

const Shown = createContext<((id: ZmanKey) => boolean) | undefined>(undefined)

/**
 * Which zmanim this screen lists (`isZmanShown`). Its days carry all of them (`useDays`); each screen has a list of
 * its own, so what a lobby display shows needn't be what the bulletin prints.
 */
export function ZmanimShown({
  shown,
  children,
}: {
  shown: (id: ZmanKey) => boolean
  children: React.ReactNode
}) {
  return <Shown.Provider value={shown}>{children}</Shown.Provider>
}

/** A day's zmanim in time order, as this screen lists them. */
export function useZmanimList(day: Pick<DaySchedule, 'tags' | 'zmanim' | 'zmanNames'>) {
  return zmanimList(day, useContext(Shown))
}
