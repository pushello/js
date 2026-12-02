/* Copyright 2013 - 2024 Waiterio LLC */

export default async function registerDevice({
  apiUrl,
  projectId,
  token,
  platform,
  environment,
  metadata,
  previousToken,
  attestation,
  wnsAuthenticationMode,
}) {
  let body = { token, platform }

  if (environment) body.environment = environment
  if (metadata) body.metadata = metadata
  if (previousToken) body.previousToken = previousToken
  if (attestation) body.attestation = attestation
  if (wnsAuthenticationMode) body.wnsAuthenticationMode = wnsAuthenticationMode

  let response = await fetch(`${apiUrl}/api/projects/${projectId}/devices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  if (!response.ok) {
    throw new Error(`registerDevice failed: HTTP ${response.status}`)
  }

  let json = await response.json()

  if (
    !Number.isSafeInteger(json.registrationVersion) ||
    json.registrationVersion < 1
  ) {
    throw new Error('registerDevice returned an invalid registrationVersion')
  }

  return {
    deviceId: json.deviceId,
    initialInterestSet: json.initialInterestSet || [],
    registrationVersion: json.registrationVersion,
  }
}
