import { runSimulation } from '../../simulation/steps'
import type { SimulationConfig } from '../../simulation/types'
import { CASE_BY_ID, wasRepaired, type CaseEvidence, type CaseId } from './cases'
import { BUILD_CHALLENGE_BY_ID, challengeSolved, challengeSpec, challengeTopology } from '../build/challenges'
import { runConnectivityTest } from '../build/connectivity'
import type { Topology } from '../build/model'
import { evaluateObjective, isBuildChallenge, isBuildMission, type BuildMissionId } from '../build/objectives'
import { simulateNetwork } from './network'

/** What the player actually did: which configuration was transmitted and how far the journey was followed. */
export interface JourneyEvidence {
  config: SimulationConfig
  /** The highest step index the player reached. */
  reachedStep: number
}

/** What the player built: the topology they ended with, and whether a challenge was seen failing first. */
export interface BuildEvidence {
  missionId: BuildMissionId
  topology: Topology
  /** Challenges only: the test was run on the broken network and failed before the repair. */
  failureSeen: boolean
}

export type Evidence = JourneyEvidence | CaseEvidence | BuildEvidence

const isCase = (e: Evidence): e is CaseEvidence => 'caseId' in e
const isBuild = (e: Evidence): e is BuildEvidence => 'topology' in e

function delivered(config: SimulationConfig, reached: number, result: ReturnType<typeof runSimulation>): boolean {
  if (result.failure || result.steps.length === 0) return false
  const last = result.steps[result.steps.length - 1]
  const matches = last.header?.fields.find((f) => f.name === 'Matches original payload')?.value === 'PASS'
  return matches && reached === result.steps.length - 1 && config.message.length > 0
}

/**
 * Re-runs the deterministic simulation and confirms that the journey really reached the final step of a
 * successful delivery. Used by the mission logic, so a reward cannot be claimed without completing the journey.
 */
export function verifyJourneyEvidence(e: Evidence | undefined): boolean {
  if (!e || isCase(e) || isBuild(e)) return false
  return delivered(e.config, e.reachedStep, runSimulation(e.config))
}

/**
 * A troubleshooting case counts only when the problem was seen, something was actually repaired, and the message
 * was then delivered in the repaired network. The delivery is recomputed here, not trusted.
 */
export function verifyCaseEvidence(caseId: CaseId, e: Evidence | undefined): boolean {
  if (!e || isBuild(e) || !isCase(e) || e.caseId !== caseId) return false
  const def = CASE_BY_ID[caseId]
  if (!def || !e.failureSeen || !wasRepaired(def, e.config, e.env)) return false
  // The case must really have been broken to begin with.
  if (!simulateNetwork(def.initial.config, def.initial.env).result.failure) return false
  return delivered(e.config, e.reachedStep, simulateNetwork(e.config, e.env).result)
}

/**
 * A construction mission counts only when the objective holds for the topology the player really built. The checks run
 * real connectivity tests, so nothing is taken on trust. Challenges also need proof that the problem was seen first,
 * that the network really started broken, and that something was changed.
 */
export function verifyBuildEvidence(missionId: string, e: Evidence | undefined): boolean {
  if (!e || !isBuild(e) || e.missionId !== missionId || !isBuildMission(missionId)) return false
  if (!evaluateObjective(missionId, e.topology).met) return false
  if (isBuildChallenge(missionId)) {
    const start = challengeTopology(missionId)
    const spec = challengeSpec(missionId, start)
    if (!e.failureSeen || !spec || runConnectivityTest(start, spec).delivered || JSON.stringify(e.topology) === JSON.stringify(start)) return false
    return challengeSolved(missionId, e.topology) && !!BUILD_CHALLENGE_BY_ID[missionId]
  }
  return true
}
