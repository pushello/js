/* Copyright 2013 - 2026 Waiterio LLC */

export default async function setVerifiedUser({
  apiUrl,
  assertion,
  deviceId,
  projectId,
  userId,
}) {
  let response = await fetch(
    `${apiUrl}/api/projects/${projectId}/devices/${deviceId}/verified-user`,
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ assertion, userId }),
    },
  )

  if (!response.ok) {
    const error = new Error(`setVerifiedUser failed: HTTP ${response.status}`)
    error.definitiveRejection =
      response.status >= 400 &&
      response.status < 500 &&
      ![408, 425, 429].includes(response.status)
    throw error
  }

  if (response.status === 204) return null

  const result = await response.json()
  if (
    typeof result?.bindingId !== 'string' ||
    !/^[A-Za-z0-9_-]{43}$/u.test(result.bindingId) ||
    !Number.isSafeInteger(result.bindingIssuedAt) ||
    result.bindingIssuedAt <= 0 ||
    (result.registrationVersion !== undefined &&
      (!Number.isSafeInteger(result.registrationVersion) ||
        result.registrationVersion < 1))
  ) {
    throw new Error('setVerifiedUser failed: invalid binding generation')
  }

  return result
}
