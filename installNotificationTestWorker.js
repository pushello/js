/* Copyright 2013 - 2026 Waiterio LLC */
import {
  getNotificationTestUser,
  safeNotificationTestPath,
} from './notificationTestDisplay.js'

export default function installNotificationTestWorker(worker, { icon }) {
  worker.addEventListener('push', event => {
    let data
    try {
      data = event.data?.json()
    } catch {
      return
    }
    if (data?.notificationTest !== true) return
    event.waitUntil(
      (async () => {
        const path = safeNotificationTestPath(data.url, worker.location.origin)
        if (
          !path ||
          !data.recipientUserId ||
          (await getNotificationTestUser()) !== data.recipientUserId
        ) {
          return
        }
        await worker.registration.showNotification('Notification', {
          // Browser lock screens cannot separate private and public copy.
          body: 'Open the app to view this notification.',
          icon,
          tag: data.tag,
          data: {
            notificationTest: true,
            url: path,
            recipientUserId: data.recipientUserId,
          },
        })
      })(),
    )
  })
  worker.addEventListener('notificationclick', event => {
    const data = event.notification.data
    if (data?.notificationTest !== true) return
    event.notification.close()
    event.waitUntil(
      (async () => {
        const path = safeNotificationTestPath(data.url, worker.location.origin)
        if (
          !path ||
          (await getNotificationTestUser()) !== data.recipientUserId
        ) {
          return
        }
        await worker.clients.openWindow(
          new URL(path, worker.location.origin).href,
        )
      })(),
    )
  })
}
