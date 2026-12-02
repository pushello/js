/* Copyright 2013 - 2024 Waiterio LLC */
import clearUser from './clearUser.js'
import registerDevice from './registerDevice.js'
import setInterests from './setInterests.js'
import setupWebPush from './setupWebPush.js'
import setUser from './setUser.js'
import setVerifiedUser from './setVerifiedUser.js'
import subscribe from './subscribe.js'
import unregisterDevice from './unregisterDevice.js'
import unsubscribe from './unsubscribe.js'

let DEFAULT_API_URL = 'https://api.pushello.com'
let STORAGE_PREFIX = 'pushello:'
const BINDING_ID_PATTERN = /^[A-Za-z0-9_-]{43}$/u
const MAX_RETAINED_BINDINGS = 32
const VERIFIED_BINDING_FIELD = 'verifiedUserBinding'
const VERIFIED_BINDING_JOURNAL_FIELD = 'verifiedUserBindingJournal:'
const VERIFIED_BINDING_TOMBSTONE_FIELD = 'verifiedUserBindingTombstone:'

function isBindingIssuedAt(value) {
  return Number.isSafeInteger(value) && value > 0
}

function isVerifiedUserBinding(value) {
  return (
    BINDING_ID_PATTERN.test(value?.bindingId || '') &&
    isBindingIssuedAt(value?.bindingIssuedAt) &&
    (value.userId === undefined ||
      (typeof value.userId === 'string' &&
        value.userId.length > 0 &&
        value.userId.length <= 256)) &&
    (value.deviceId === undefined ||
      (typeof value.deviceId === 'string' &&
        value.deviceId.length > 0 &&
        value.deviceId.length <= 128)) &&
    (value.bindingAssertion === undefined ||
      (typeof value.bindingAssertion === 'string' &&
        value.bindingAssertion.length > 0 &&
        value.bindingAssertion.length <= 4096))
  )
}

function compareVerifiedUserBindings(first, second) {
  const timeDifference = first.bindingIssuedAt - second.bindingIssuedAt
  if (timeDifference) return timeDifference
  if (first.bindingId < second.bindingId) return -1
  if (first.bindingId > second.bindingId) return 1
  return 0
}

function normalizeVerifiedUserBindings(bindings) {
  return Array.from(
    new Map(
      bindings
        .filter(isVerifiedUserBinding)
        .map(binding => [binding.bindingId, { ...binding }]),
    ).values(),
  ).sort(compareVerifiedUserBindings)
}

function bindingsFromLegacyState(value) {
  // Version 1 stored one server-confirmed generation directly. Accept it as a
  // migration format so upgrades never lose logout authority.
  if (isVerifiedUserBinding(value)) {
    return [{ ...value }]
  }

  const confirmedBinding = isVerifiedUserBinding(value?.confirmedBinding)
    ? { ...value.confirmedBinding }
    : null
  const candidateBindings = Array.isArray(value?.candidateBindings)
    ? value.candidateBindings
    : []
  return normalizeVerifiedUserBindings([
    ...(confirmedBinding ? [confirmedBinding] : []),
    ...candidateBindings,
  ])
}

function parseLegacyVerifiedUserBindings(value) {
  try {
    return bindingsFromLegacyState(JSON.parse(value || 'null'))
  } catch {
    return []
  }
}

function parseJournalBinding(value) {
  try {
    const binding = JSON.parse(value || 'null')
    return isVerifiedUserBinding(binding) ? binding : null
  } catch {
    return null
  }
}

function getStorage() {
  if (typeof localStorage !== 'undefined') return localStorage
  return null
}

function storageKey(projectId, field) {
  return `${STORAGE_PREFIX}${projectId}:${field}`
}

function bindingJournalKey(projectId, deviceId, bindingId) {
  return storageKey(
    projectId,
    `${VERIFIED_BINDING_JOURNAL_FIELD}${encodeURIComponent(deviceId)}:${bindingId}`,
  )
}

function bindingTombstoneKey(projectId, bindingId) {
  return storageKey(
    projectId,
    `${VERIFIED_BINDING_TOMBSTONE_FIELD}${bindingId}`,
  )
}

function storageKeys(storage) {
  return Array.from({ length: storage.length }, (_, index) =>
    storage.key(index),
  ).filter(Boolean)
}

export default class Pushello {
  constructor({ projectId, apiUrl }) {
    if (!projectId) throw new Error('Pushello: projectId is required')
    this.projectId = projectId
    this.apiUrl = apiUrl || DEFAULT_API_URL
    this._deviceId = null
    this._registrationVersion = null
    this._interests = new Set()
    this._verifiedUserBindings = []

    let storage = getStorage()
    if (storage) {
      try {
        this._deviceId = storage.getItem(storageKey(projectId, 'deviceId'))
        let registrationVersion = Number(
          storage.getItem(storageKey(projectId, 'registrationVersion')),
        )
        if (
          Number.isSafeInteger(registrationVersion) &&
          registrationVersion > 0
        ) {
          this._registrationVersion = registrationVersion
        }
        this._verifiedUserBindings = this._readVerifiedUserBindings(
          this._deviceId,
        )
        let cachedInterests = storage.getItem(
          storageKey(projectId, 'interests'),
        )
        if (cachedInterests) {
          this._interests = new Set(JSON.parse(cachedInterests))
        }
      } catch {
        // Storage can be unavailable or contain malformed state. The SDK can
        // still operate ephemerally for the lifetime of this instance.
      }
    }
  }

  get deviceId() {
    return this._deviceId
  }

  get interests() {
    return Array.from(this._interests)
  }

  get registrationVersion() {
    return this._registrationVersion
  }

  get verifiedUserBindingId() {
    return this.verifiedUserBindings.at(-1)?.bindingId || null
  }

  get verifiedUserBindings() {
    this._verifiedUserBindings = this._readVerifiedUserBindings(this._deviceId)
    return this._verifiedUserBindings.map(binding => ({ ...binding }))
  }

  async registerDevice({
    token,
    platform,
    environment,
    metadata,
    attestation,
    wnsAuthenticationMode,
  }) {
    let storage = getStorage()
    let previousToken =
      storage?.getItem(storageKey(this.projectId, 'token')) || undefined
    let storedRegistration

    if (storage) {
      // Serialize before the network side effect. A registration that cannot
      // be retained cannot participate safely in a later stale-logout retry.
      // Attestation is deliberately not retained or replayed: it may be a
      // short-lived proof, and omission preserves the server's existing value.
      storedRegistration = JSON.stringify({
        environment,
        metadata,
        platform,
        token,
        wnsAuthenticationMode,
      })
    }

    let { deviceId, initialInterestSet, registrationVersion } =
      await registerDevice({
        apiUrl: this.apiUrl,
        projectId: this.projectId,
        token,
        platform,
        environment,
        metadata,
        previousToken: previousToken !== token ? previousToken : undefined,
        attestation,
        wnsAuthenticationMode,
      })

    this._deviceId = deviceId
    this._registrationVersion = registrationVersion
    this._interests = new Set(initialInterestSet)
    // Repeat-token registration clears routing on the server, but a bind can
    // race after that clear. Keep the per-generation journal and reload only
    // entries scoped to the returned device so a lost bind response remains
    // exactly clearable.
    this._verifiedUserBindings = this._readVerifiedUserBindings(deviceId)

    if (storage) {
      storage.setItem(storageKey(this.projectId, 'deviceId'), deviceId)
      storage.setItem(
        storageKey(this.projectId, 'registrationVersion'),
        String(registrationVersion),
      )
      storage.setItem(storageKey(this.projectId, 'token'), token)
      storage.setItem(
        storageKey(this.projectId, 'registration'),
        storedRegistration,
      )
      if (wnsAuthenticationMode) {
        storage.setItem(
          storageKey(this.projectId, 'wnsAuthenticationMode'),
          wnsAuthenticationMode,
        )
      } else {
        storage.removeItem(storageKey(this.projectId, 'wnsAuthenticationMode'))
      }
      storage.setItem(
        storageKey(this.projectId, 'interests'),
        JSON.stringify(initialInterestSet),
      )
    }

    return { deviceId, initialInterestSet, registrationVersion }
  }

  // Re-registers without asking a native shell for its provider token again.
  // This is used after a protected unbind reports that another tab advanced
  // registrationVersion. Provider metadata (especially the WebPush
  // subscription keys) is retained alongside token/platform so the refresh
  // cannot accidentally make an otherwise valid device undeliverable.
  async refreshStoredDeviceRegistration() {
    let storage = getStorage()
    let serialized = storage?.getItem(
      storageKey(this.projectId, 'registration'),
    )

    if (!serialized) {
      throw new Error('Pushello: stored device registration is missing')
    }

    let registration
    try {
      registration = JSON.parse(serialized)
    } catch {
      throw new Error('Pushello: stored device registration is invalid')
    }

    if (
      typeof registration?.token !== 'string' ||
      registration.token.length === 0 ||
      typeof registration.platform !== 'string' ||
      registration.platform.length === 0
    ) {
      throw new Error('Pushello: stored device registration is invalid')
    }

    // Registration records written before the mode was embedded kept it in a
    // dedicated key. Fold that value into the refresh call so an existing
    // Entra channel can never silently revert to the historical legacy mode.
    registration.wnsAuthenticationMode ||= storage?.getItem(
      storageKey(this.projectId, 'wnsAuthenticationMode'),
    )

    return this.registerDevice(registration)
  }

  async unregisterDevice() {
    if (!this._deviceId) return

    const deviceId = this._deviceId

    await unregisterDevice({
      apiUrl: this.apiUrl,
      projectId: this.projectId,
      deviceId,
    })

    this._deviceId = null
    this._registrationVersion = null
    this._interests = new Set()
    this._verifiedUserBindings = []

    let storage = getStorage()
    if (storage) {
      storage.removeItem(storageKey(this.projectId, 'deviceId'))
      storage.removeItem(storageKey(this.projectId, 'registrationVersion'))
      storage.removeItem(storageKey(this.projectId, 'token'))
      storage.removeItem(storageKey(this.projectId, 'registration'))
      storage.removeItem(storageKey(this.projectId, 'wnsAuthenticationMode'))
      storage.removeItem(storageKey(this.projectId, 'interests'))
    }
  }

  async subscribe(interest) {
    this._assertRegistered()
    await subscribe({
      apiUrl: this.apiUrl,
      projectId: this.projectId,
      deviceId: this._deviceId,
      interest,
    })
    this._interests.add(interest)
    this._persistInterests()
  }

  async unsubscribe(interest) {
    this._assertRegistered()
    await unsubscribe({
      apiUrl: this.apiUrl,
      projectId: this.projectId,
      deviceId: this._deviceId,
      interest,
    })
    this._interests.delete(interest)
    this._persistInterests()
  }

  async setInterests(interests) {
    this._assertRegistered()
    await setInterests({
      apiUrl: this.apiUrl,
      projectId: this.projectId,
      deviceId: this._deviceId,
      interests,
    })
    this._interests = new Set(interests)
    this._persistInterests()
  }

  async setUser(userId) {
    this._assertRegistered()
    await setUser({
      apiUrl: this.apiUrl,
      projectId: this.projectId,
      deviceId: this._deviceId,
      userId,
    })
    // Keep exact generations journaled. Another tab can bind immediately
    // after the server applies this clear but before this response arrives.
  }

  async setVerifiedUser(userId, assertion, candidateBinding) {
    this._assertRegistered()
    if (
      !candidateBinding ||
      !BINDING_ID_PATTERN.test(candidateBinding.bindingId || '') ||
      !isBindingIssuedAt(candidateBinding.bindingIssuedAt) ||
      typeof assertion !== 'string' ||
      assertion.length === 0 ||
      assertion.length > 4096
    ) {
      throw new Error('Pushello: invalid verified binding generation')
    }
    // Persist the deterministic assertion generation and signed revocation
    // proof before the request. If the server commits but its response is
    // lost, logout can still fence and clear this exact candidate.
    this._addVerifiedUserBindingCandidate(candidateBinding, userId, assertion)
    let result
    try {
      result = await setVerifiedUser({
        apiUrl: this.apiUrl,
        assertion,
        projectId: this.projectId,
        deviceId: this._deviceId,
        userId,
      })
    } catch (error) {
      if (error?.definitiveRejection) {
        const rejectedBinding = this._verifiedUserBindings.find(
          binding => binding.bindingId === candidateBinding.bindingId,
        )
        if (rejectedBinding) this._removeVerifiedUserBinding(rejectedBinding)
      }
      throw error
    }
    if (result) {
      if (
        result.bindingId !== candidateBinding.bindingId ||
        result.bindingIssuedAt !== candidateBinding.bindingIssuedAt
      ) {
        // The signed proof only authenticates the deterministic candidate.
        // Keep it journaled and treat an unexpected result as ambiguous.
        throw new Error('Pushello: verified binding generation mismatch')
      }

      // The union API returns the generation advanced by this HMAC bind. Keep
      // accepting the pre-generation response during rolling deployment: that
      // older API did not advance the CAS version, so the stored value remains
      // valid there.
      if (result.registrationVersion !== undefined) {
        const storage = getStorage()
        try {
          storage?.setItem(
            storageKey(this.projectId, 'registrationVersion'),
            String(result.registrationVersion),
          )
        } catch {
          // The server committed the HMAC binding and advanced the shared
          // generation. Do not report success unless that generation can be
          // retained for the later direct-CAS logout path.
          throw new Error(
            'Pushello: durable storage is required for registrationVersion',
          )
        }
        this._registrationVersion = result.registrationVersion
      }
      this._confirmVerifiedUserBinding(result, userId, assertion)
    }
  }

  async clearUser(userId) {
    if (!this._deviceId) return
    // Clear only generations this instance owned before logout started. A
    // stale tab must not discover and detach a newer same-user generation
    // appended by another tab while this clear is in flight.
    const bindings = this._verifiedUserBindings.filter(
      binding => !binding.userId || binding.userId === userId,
    )

    let firstError
    for (const binding of bindings) {
      try {
        await clearUser({
          apiUrl: this.apiUrl,
          bindingAssertion: binding.bindingAssertion,
          bindingId: binding.bindingId,
          bindingIssuedAt: binding.bindingIssuedAt,
          projectId: this.projectId,
          deviceId: binding.deviceId,
          userId: binding.userId || userId,
        })
        this._removeVerifiedUserBinding(binding)
      } catch (error) {
        firstError ||= error
      }
    }

    // Also clear a legacy/unverified association. This predicate only matches
    // a server row without a binding generation, so it cannot detach a
    // concurrent verified bind from this or another tab.
    try {
      await clearUser({
        apiUrl: this.apiUrl,
        projectId: this.projectId,
        deviceId: this._deviceId,
        userId,
      })
    } catch (error) {
      firstError ||= error
    }

    if (firstError) throw firstError
  }

  // One-call entry point for browsers: fetches the project's VAPID public
  // key, prompts the user for Notification permission, subscribes the active
  // Service Worker registration to the push service, then registers the
  // resulting PushSubscription with Pushello as a WebPush device.
  // `serviceWorkerRegistration` must be obtained by the caller (e.g.
  // `await navigator.serviceWorker.ready`) — the SW file lives in the app,
  // not in this library.
  async registerWebPushDevice({ serviceWorkerRegistration, metadata } = {}) {
    let subscription = await setupWebPush({
      apiUrl: this.apiUrl,
      projectId: this.projectId,
      serviceWorkerRegistration,
    })

    let subscriptionJson = subscription.toJSON()

    return this.registerDevice({
      token: subscriptionJson.endpoint,
      platform: 'WebPush',
      metadata: {
        ...(metadata || {}),
        subscription: subscriptionJson,
      },
    })
  }

  _assertRegistered() {
    if (!this._deviceId) {
      throw new Error(
        'Pushello: call registerDevice({ token, platform }) before subscribing',
      )
    }
  }

  _persistInterests() {
    let storage = getStorage()
    if (storage) {
      storage.setItem(
        storageKey(this.projectId, 'interests'),
        JSON.stringify(Array.from(this._interests)),
      )
    }
  }

  _readVerifiedUserBindings(deviceId) {
    if (!deviceId) return []

    const storage = getStorage()
    if (!storage) return this._verifiedUserBindings

    try {
      const journalPrefix = storageKey(
        this.projectId,
        VERIFIED_BINDING_JOURNAL_FIELD,
      )
      const journalBindings = storageKeys(storage)
        .filter(key => key.startsWith(journalPrefix))
        .map(key => parseJournalBinding(storage.getItem(key)))
        .filter(
          binding =>
            binding?.deviceId === deviceId &&
            !storage.getItem(
              bindingTombstoneKey(this.projectId, binding.bindingId),
            ),
        )
      const legacyKey = storageKey(this.projectId, VERIFIED_BINDING_FIELD)
      const legacyBindings = parseLegacyVerifiedUserBindings(
        storage.getItem(legacyKey),
      )
        .filter(
          binding =>
            !storage.getItem(
              bindingTombstoneKey(this.projectId, binding.bindingId),
            ),
        )
        .map(binding => ({ ...binding, deviceId }))

      // Migrate the former aggregate cache into independent append-only keys.
      // A tab can no longer overwrite another tab's in-flight candidate.
      legacyBindings.forEach(binding => {
        storage.setItem(
          bindingJournalKey(this.projectId, deviceId, binding.bindingId),
          JSON.stringify(binding),
        )
      })
      if (legacyBindings.length > 0) storage.removeItem(legacyKey)

      return normalizeVerifiedUserBindings([
        ...journalBindings,
        ...legacyBindings,
      ])
    } catch {
      // Keep the in-memory journal when browser storage is unavailable.
      return this._verifiedUserBindings
    }
  }

  _writeVerifiedUserBinding(binding, { required = false } = {}) {
    const storage = getStorage()
    if (!storage) {
      if (required) {
        throw new Error(
          'Pushello: durable storage is required for verified binding',
        )
      }
      return false
    }

    try {
      if (
        storage.getItem(bindingTombstoneKey(this.projectId, binding.bindingId))
      ) {
        if (required) {
          throw new Error('Pushello: verified binding generation was revoked')
        }
        return false
      }
      storage.setItem(
        bindingJournalKey(this.projectId, binding.deviceId, binding.bindingId),
        JSON.stringify(binding),
      )
      return true
    } catch (error) {
      if (required) throw error
      return false
    }
  }

  _addVerifiedUserBindingCandidate(binding, userId, bindingAssertion) {
    const storedBindings = this._readVerifiedUserBindings(this._deviceId)
    if (
      !storedBindings.some(item => item.bindingId === binding.bindingId) &&
      storedBindings.length >= MAX_RETAINED_BINDINGS
    ) {
      throw new Error(
        'Pushello: too many unresolved verified binding generations',
      )
    }

    const journalBinding = {
      ...binding,
      bindingAssertion,
      deviceId: this._deviceId,
      userId,
    }
    this._writeVerifiedUserBinding(journalBinding, { required: true })
    this._verifiedUserBindings = normalizeVerifiedUserBindings([
      ...this._verifiedUserBindings,
      journalBinding,
    ])
  }

  _confirmVerifiedUserBinding(binding, userId, bindingAssertion) {
    const journalBinding = {
      ...binding,
      bindingAssertion,
      deviceId: this._deviceId,
      userId,
    }
    if (!this._writeVerifiedUserBinding(journalBinding)) return

    // A confirmed generation is the server's tuple-ordered winner. Older
    // exact IDs cannot become current later, so they are safe to prune; newer
    // in-flight IDs remain journaled until confirmed, rejected, or cleared.
    this._readVerifiedUserBindings(this._deviceId)
      .filter(
        candidate =>
          candidate.bindingId !== binding.bindingId &&
          compareVerifiedUserBindings(candidate, binding) <= 0,
      )
      .forEach(candidate => {
        this._removeVerifiedUserBinding(candidate)
      })

    this._verifiedUserBindings = normalizeVerifiedUserBindings([
      journalBinding,
      ...this._verifiedUserBindings.filter(
        candidate => compareVerifiedUserBindings(candidate, binding) > 0,
      ),
    ])
  }

  _removeVerifiedUserBinding(binding) {
    const storage = getStorage()
    if (storage) {
      try {
        // The tombstone prevents a concurrently running pre-migration tab's
        // aggregate value from resurrecting an already-cleared generation.
        storage.setItem(
          bindingTombstoneKey(this.projectId, binding.bindingId),
          new Date().toISOString(),
        )
        storage.removeItem(
          bindingJournalKey(
            this.projectId,
            binding.deviceId,
            binding.bindingId,
          ),
        )
      } catch {
        // Best-effort cache cleanup; the exact server clear is authority.
      }
    }

    this._verifiedUserBindings = this._verifiedUserBindings.filter(
      candidate => candidate.bindingId !== binding.bindingId,
    )
  }
}
