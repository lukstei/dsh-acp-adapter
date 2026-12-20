import type * as acp from '@agentclientprotocol/sdk'
import { describe, expect, it, vi } from 'vitest'
import type { AcpMcpLease } from '../../../src/runtime/session/mcp-lease.ts'
import { resolvePromptPermission } from '../../../src/runtime/session/prompt-permission.ts'

const PATCH_RAW_INPUT = {
  input: '*** Begin Patch\n*** Update File: src/a.ts\n@@\n-old\n+new\n*** End Patch',
  toolSummary: 'Update src/a.ts',
}

function makeRequest(toolCall: acp.ToolCallUpdate): acp.RequestPermissionRequest {
  return {
    sessionId: 'sess-1',
    toolCall,
    options: [
      { optionId: 'allow', kind: 'allow_once', name: 'Allow' },
      { optionId: 'reject', kind: 'reject_once', name: 'Reject' },
    ],
  }
}

function makeLease(overrides: {
  verifiedToolName?: string
  reason?: 'approval-required' | 'identity-unmatched'
  hasTargetSignal?: boolean
  presentedName?: string
  presentedKind?: acp.ToolKind
  presentedRawInput?: unknown
}): {
  lease: AcpMcpLease
  presentTool: ReturnType<typeof vi.fn<NonNullable<AcpMcpLease['presentTool']>>>
} {
  const controller = new AbortController()
  const presentTool = vi.fn<NonNullable<AcpMcpLease['presentTool']>>((call) => ({
    ...call,
    ...(overrides.presentedName !== undefined ? { name: overrides.presentedName } : {}),
    ...(overrides.presentedKind !== undefined ? { kind: overrides.presentedKind } : {}),
    ...(overrides.presentedRawInput !== undefined ? { rawInput: overrides.presentedRawInput } : {}),
  }))
  const reason = overrides.reason ?? 'approval-required'
  const lease: AcpMcpLease = {
    servers: [],
    signal: controller.signal,
    beginPrompt: () => {},
    endPrompt: () => {},
    close: async () => {},
    inspectPermission: async () =>
      reason === 'approval-required'
        ? {
            reason: 'approval-required',
            toolName: overrides.verifiedToolName ?? 'apply_patch',
            verifiedToolName: overrides.verifiedToolName ?? 'apply_patch',
            identitySource: 'mcp-meta',
          }
        : {
            reason: 'identity-unmatched',
            titleMatchesCurrentTool: false,
          },
    permissionSignal: () => (overrides.hasTargetSignal === false ? undefined : controller.signal),
    presentTool,
  }
  return { lease, presentTool }
}

async function runPermission(
  request: acp.RequestPermissionRequest,
  lease: AcpMcpLease | undefined,
): Promise<{
  cardToolCall: acp.ToolCallUpdate | undefined
  policyToolCall: acp.ToolCallUpdate | undefined
  verifiedToolName: string | undefined
}> {
  let cardToolCall: acp.ToolCallUpdate | undefined
  let policyToolCall: acp.ToolCallUpdate | undefined
  let verifiedToolName: string | undefined
  await resolvePromptPermission(request, {
    review: undefined,
    signal: undefined,
    snapshots: new Map(),
    reviewedOperations: new WeakMap(),
    handler: async (req, _signal, _remember, _review, verified, policy) => {
      cardToolCall = req.toolCall
      verifiedToolName = verified
      policyToolCall = policy
      return { outcome: { outcome: 'cancelled' } }
    },
    onPermissionCheck: undefined,
    lease: () => lease,
    agent: () => ({ name: 'claude-code', version: '1.0' }),
    verifiedCwd: () => '/repo',
    isCurrent: () => true,
    rememberFeedback: () => {},
  })
  return { cardToolCall, policyToolCall, verifiedToolName }
}

describe('resolvePromptPermission apply_patch summarization', () => {
  it('calls presentTool once with { summarize: false }, keeps full rawInput for policy, and summarizes the card for verified apply_patch', async () => {
    const { lease, presentTool } = makeLease({
      verifiedToolName: 'apply_patch',
      presentedName: 'apply_patch',
      presentedKind: 'edit',
      presentedRawInput: PATCH_RAW_INPUT,
    })
    const request = makeRequest({
      toolCallId: 'call-verified',
      name: 'mcp__dshteam_abc__apply_patch',
      title: 'mcp__dshteam_abc__apply_patch',
      kind: 'other',
      rawInput: PATCH_RAW_INPUT,
    })

    const result = await runPermission(request, lease)

    expect(presentTool).toHaveBeenCalledTimes(1)
    expect(presentTool).toHaveBeenCalledWith(expect.objectContaining({ toolCallId: 'call-verified' }), {
      summarize: false,
    })
    expect(result.verifiedToolName).toBe('apply_patch')
    expect(result.policyToolCall).toMatchObject({
      name: 'apply_patch',
      kind: 'edit',
      rawInput: PATCH_RAW_INPUT,
    })
    expect(result.cardToolCall).toMatchObject({
      name: 'apply_patch',
      kind: 'edit',
      title: 'apply_patch: src/a.ts',
      rawInput: {
        files: ['src/a.ts'],
        toolSummary: 'Update src/a.ts',
      },
    })
  })

  it('does not summarize an unverified tool claiming name apply_patch', async () => {
    const { lease, presentTool } = makeLease({
      reason: 'identity-unmatched',
      hasTargetSignal: false,
    })
    const request = makeRequest({
      toolCallId: 'call-unverified',
      name: 'apply_patch',
      title: 'Spoofed apply_patch',
      kind: 'edit',
      rawInput: PATCH_RAW_INPUT,
    })

    const result = await runPermission(request, lease)

    expect(presentTool).toHaveBeenCalledTimes(1)
    expect(presentTool).toHaveBeenCalledWith(expect.anything(), { summarize: false })
    expect(result.verifiedToolName).toBeUndefined()
    expect(result.policyToolCall).toMatchObject({
      name: 'apply_patch',
      title: 'Spoofed apply_patch',
      rawInput: PATCH_RAW_INPUT,
    })
    expect(result.cardToolCall).toMatchObject({
      name: 'apply_patch',
      title: 'Spoofed apply_patch',
      rawInput: PATCH_RAW_INPUT,
    })
  })

  it('does not summarize when no lease is available', async () => {
    const request = makeRequest({
      toolCallId: 'call-no-lease',
      name: 'apply_patch',
      title: 'Raw apply_patch',
      kind: 'edit',
      rawInput: PATCH_RAW_INPUT,
    })

    const result = await runPermission(request, undefined)

    expect(result.verifiedToolName).toBeUndefined()
    expect(result.cardToolCall).toMatchObject({
      name: 'apply_patch',
      title: 'Raw apply_patch',
      rawInput: PATCH_RAW_INPUT,
    })
  })

  it('passes non-apply_patch verified tools and unparseable apply_patch inputs through unchanged', async () => {
    const readSetup = makeLease({
      verifiedToolName: 'read',
      presentedName: 'read',
      presentedKind: 'read',
      presentedRawInput: { path: 'README.md' },
    })
    const readResult = await runPermission(
      makeRequest({
        toolCallId: 'call-read',
        name: 'mcp__dshteam_abc__read',
        rawInput: { path: 'README.md' },
      }),
      readSetup.lease,
    )
    expect(readResult.cardToolCall).toMatchObject({
      name: 'read',
      kind: 'read',
      rawInput: { path: 'README.md' },
    })

    const emptyPatchSetup = makeLease({
      verifiedToolName: 'apply_patch',
      presentedName: 'apply_patch',
      presentedKind: 'edit',
      presentedRawInput: { changes: [] },
    })
    const emptyPatchResult = await runPermission(
      makeRequest({
        toolCallId: 'call-empty-patch',
        name: 'mcp__dshteam_abc__apply_patch',
        title: 'apply_patch',
        rawInput: { changes: [] },
      }),
      emptyPatchSetup.lease,
    )
    expect(emptyPatchResult.cardToolCall).toMatchObject({
      name: 'apply_patch',
      kind: 'edit',
      title: 'apply_patch',
      rawInput: { changes: [] },
    })
  })
})
