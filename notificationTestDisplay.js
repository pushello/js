/* Copyright 2013 - 2026 Waiterio LLC */
const CACHE = 'notification-test-display-v1'
const KEY = '/__notification-test-display'

export async function setNotificationTestUser(userId) {
  const cache = await caches.open(CACHE)
  await cache.put(KEY, new Response(JSON.stringify({ userId: userId || null })))
}

export async function getNotificationTestUser() {
  try {
    const cache = await caches.open(CACHE)
    const response = await cache.match(KEY)
    return response ? (await response.json()).userId : null
  } catch {
    return null
  }
}

export function safeNotificationTestPath(value, origin) {
  if (
    typeof value !== 'string' ||
    !value.startsWith('/') ||
    value.startsWith('//') ||
    [...value].some(
      character => character === '\\' || character.charCodeAt(0) <= 32,
    )
  ) {
    return null
  }
  try {
    const url = new URL(value, origin)
    return url.origin === origin ? url.pathname + url.search : null
  } catch {
    return null
  }
}
