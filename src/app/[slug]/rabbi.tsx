import { useLocalSearchParams } from 'expo-router'
import React from 'react'

import { RabbiScreen } from '@/features/rabbi/RabbiScreen'

export default function RabbiPage() {
  const { slug } = useLocalSearchParams<{ slug: string }>()
  return <RabbiScreen slug={slug} />
}
