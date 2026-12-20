/** Peer-specific evidence bound to a tool call in the current prompt. A missing name
 * means the peer supplied conflicting or incomplete identity for that operation. */
export interface CorrelatedMcpIdentity {
  readonly source: 'devin-meta'
  readonly qualifiedName?: string
}

/** Wire evidence is accepted only from ordinary ACP JSON objects. */
export function plainToolRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const prototype = Object.getPrototypeOf(value)
  return prototype === Object.prototype || prototype === null ? (value as Record<string, unknown>) : undefined
}

export function qualifiedMcpTool(serverName: string, value: unknown): string | undefined {
  const prefix = `mcp__${serverName}__`
  return typeof value === 'string' && value.startsWith(prefix) ? value.slice(prefix.length) : undefined
}

const PATCH_FILE_HEADER = /^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/

function extractPatchFiles(patch: string): string[] {
  const files: string[] = []
  const seen = new Set<string>()
  for (const line of patch.split(/\r?\n/)) {
    const match = PATCH_FILE_HEADER.exec(line)
    const file = match?.[1]?.trim()
    if (file !== undefined && file.length > 0 && !seen.has(file)) {
      seen.add(file)
      files.push(file)
    }
  }
  return files
}

export function summarizeApplyPatchPresentation(
  rawInput: unknown,
): { rawInput: { files: string[]; toolSummary?: string }; title?: string } | undefined {
  const input = plainToolRecord(rawInput)
  if (typeof input?.input !== 'string' || input.input.length === 0) return undefined
  const files = extractPatchFiles(input.input)
  const toolSummary = typeof input.toolSummary === 'string' && input.toolSummary.length > 0 ? input.toolSummary : undefined
  const title =
    files.length === 1 ? `apply_patch: ${files[0]}` : files.length > 1 ? `apply_patch: ${files.length} files` : undefined
  return {
    rawInput: {
      files,
      ...(toolSummary !== undefined ? { toolSummary } : {}),
    },
    ...(title !== undefined ? { title } : {}),
  }
}
