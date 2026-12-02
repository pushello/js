/* Copyright 2013 - 2026 Waiterio LLC */
import { setNotificationTestUser } from './notificationTestDisplay.js'
import Pushello from './Pushello.js'

export default function createNotificationTestDevice({
  apiUrl,
  getIdentity,
  getConfiguration,
  post,
}) {
  let generation = 0
  let client
  let registration
  let pendingRegistration
  let activeIdentity
  let observedIdentity
  const pushSupported = () =>
    typeof Notification !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.serviceWorker) &&
    typeof PushManager !== 'undefined'
  const getPermissionStatus = () => {
    if (!pushSupported()) return 'unsupported'
    const status = Notification.permission
    return status === 'granted' || status === 'denied' || status === 'default'
      ? status
      : 'unsupported'
  }
  const currentIdentity = () => {
    const identity = getIdentity()
    return identity?.accessToken && identity.organizationId && identity.userId
      ? {
          organizationId: identity.organizationId,
          userId: identity.userId,
        }
      : null
  }
  const sameIdentity = (first, second) =>
    Boolean(
      first &&
      second &&
      first.organizationId === second.organizationId &&
      first.userId === second.userId,
    )
  observedIdentity = currentIdentity()
  const block = event => {
    const nextIdentity = currentIdentity()
    if (
      event?.key === 'accessToken' &&
      sameIdentity(observedIdentity, nextIdentity)
    ) {
      observedIdentity = nextIdentity
      return false
    }
    observedIdentity = nextIdentity
    generation += 1
    const userIds = new Set([
      activeIdentity?.userId,
      ...(client?.verifiedUserBindings || []).map(binding => binding.userId),
    ])
    activeIdentity = null
    setNotificationTestUser(null).catch(() => {})
    registration
      ?.getNotifications()
      .then(notifications => {
        for (const notification of notifications) {
          if (notification.data?.notificationTest) notification.close()
        }
      })
      .catch(() => {})
    if (client) {
      for (const userId of userIds) {
        if (userId) client.clearUser(userId).catch(() => {})
      }
    }
    return true
  }
  const register = async () => {
    if (!pushSupported()) return false
    const expectedGeneration = generation
    const identity = currentIdentity()
    observedIdentity = identity
    const current = () =>
      expectedGeneration === generation &&
      identity?.userId &&
      sameIdentity(identity, currentIdentity())
    // Invoke the prompt directly from the user's click, before any network await.
    if ((await Notification.requestPermission()) !== 'granted' || !current()) {
      return false
    }
    const configuration = await getConfiguration()
    if (!configuration.pushAvailable || !configuration.projectId) {
      throw new Error('Push notifications are not configured for this product.')
    }
    client = new Pushello({ projectId: configuration.projectId, apiUrl })
    registration = await navigator.serviceWorker.register('/service-worker.js')
    let timer
    try {
      registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise((resolve, reject) => {
          timer = setTimeout(
            () => reject(new Error('Service worker did not activate in time')),
            10000,
          )
        }),
      ])
    } finally {
      clearTimeout(timer)
    }
    await setNotificationTestUser(null)
    for (const oldUserId of new Set(
      client.verifiedUserBindings.map(binding => binding.userId),
    )) {
      if (oldUserId) await client.clearUser(oldUserId)
    }
    if (!current()) return false
    await client.registerWebPushDevice({
      serviceWorkerRegistration: registration,
    })
    await client.setInterests([])
    if (!current()) return false
    const binding = await post('pushello/device-user-binding-assertion', {
      deviceId: client.deviceId,
    })
    if (!current() || binding.userId !== identity.userId) return false
    await client.setVerifiedUser(identity.userId, binding.assertion, binding)
    if (!current()) {
      await client.clearUser(identity.userId)
      return false
    }
    await setNotificationTestUser(identity.userId)
    if (!current()) {
      await setNotificationTestUser(null)
      await client.clearUser(identity.userId)
      return false
    }
    activeIdentity = identity
    return true
  }
  const send = async body => {
    if (!client?.deviceId) {
      throw new Error('Request push permission on this device first.')
    }
    return post('notification-tests', {
      ...body,
      deviceId: client.deviceId,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    })
  }
  const preserveLocalStorageKey = key =>
    Boolean(
      client?.projectId && key.startsWith(`pushello:${client.projectId}:`),
    )
  return {
    block,
    getPermissionStatus,
    preserveLocalStorageKey,
    clearSessionStorage: storage => {
      block()
      if (!client) return storage.clear()
      // Selective removal keeps concurrent exact-generation cleanup journals
      // intact. Never snapshot and restore a stale copy over another tab.
      const keys = Array.from({ length: storage.length }, (_, index) =>
        storage.key(index),
      )
      for (const key of keys) {
        if (key !== null && !preserveLocalStorageKey(key)) {
          storage.removeItem(key)
        }
      }
      return undefined
    },
    register: () => {
      pendingRegistration ||= register().finally(() => {
        pendingRegistration = null
      })
      return pendingRegistration
    },
    send,
  }
}
