/* Copyright 2013 - 2024 Waiterio LLC */

export default async function subscribe({
  apiUrl,
  projectId,
  deviceId,
  interest,
}) {
  let response = await fetch(
    `${apiUrl}/api/projects/${projectId}/devices/${deviceId}/interests/${encodeURIComponent(interest)}`,
    { method: 'PUT' },
  )

  if (!response.ok) {
    throw new Error(`subscribe failed: HTTP ${response.status}`)
  }
}
