/* Copyright 2013 - 2024 Waiterio LLC */

export default async function unsubscribe({
  apiUrl,
  projectId,
  deviceId,
  interest,
}) {
  let response = await fetch(
    `${apiUrl}/api/projects/${projectId}/devices/${deviceId}/interests/${encodeURIComponent(interest)}`,
    { method: 'DELETE' },
  )

  if (!response.ok) {
    throw new Error(`unsubscribe failed: HTTP ${response.status}`)
  }
}
