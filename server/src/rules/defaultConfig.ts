import { ALL_RULE_IDS } from '@ntupeak/shared';
import type { RuleId, RulesConfig } from '@ntupeak/shared';

export const DEFAULT_RULES_CONFIG: RulesConfig = Object.freeze({
  version: 1,
  enabled: Object.freeze(Object.fromEntries(ALL_RULE_IDS.map((id) => [id, true])) as Record<RuleId, boolean>),
  minAge: 18,
  ocrConfidenceThreshold: 0.8,
  nameSimilarityThreshold: 0.9,
  faceReviewBelow: 0.85,
  faceRejectBelow: 0.5,
  watchlistSimilarityThreshold: 0.9,
}) as RulesConfig;
