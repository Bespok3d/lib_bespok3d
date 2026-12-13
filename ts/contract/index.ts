// SPDX-FileCopyrightText: Copyright (C) 2026 unlucio and the Bespok3d contributors
// SPDX-License-Identifier: AGPL-3.0-or-later
// @bespok3d/contract - the shared wire + boundary types of the Bespok3d SDK (ADR-0038). Collected from
// the app where they were hand-mirrored across the main<->renderer boundary and the app<->daemon wire.
// The wire and boundary shapes are pure types, erased at build time, so consumers import them with
// `import type`. `./version`, `./offer` and `./compat` are the exception: the single version
// comparator, the single update-offer rule and the single compatibility verdict both halves of the
// app and the store install path read, which have to be one implementation or the same string means
// different things on different paths. `./missing-setting` is runtime code for the same reason
// across the wire: the daemon writes the missing-setting reason and the app reads it, so the code and
// the shape live here once. `./runas` is runtime code for the same reason: the class names a plugin
// service may run as, read by the builder and the app, and in Python by the daemon once it moves here.
// `./refusal` is runtime code for the same reason: the kinds and codes of the printer's refusals,
// which the daemon writes and the app reads and translates. `./setting-fill` is runtime code for the
// same reason: the value a plugin setting starts at and whether it must be given one, which the app
// shows on the install form and the daemon uses for an install with no form.

export type {
  Endpoint,
  KernelInfo,
  DaemonStatusResult,
  PluginConfigResult,
  FileHashesResult,
  RestoreFilesResult,
  CapabilitiesResult,
  InstallLogItem,
  InstallLogPhase,
  InstallLog,
  PluginRecoveryResult,
  RecoverResult,
} from './wire.js'

export type { KeyPurpose, KeyAssignment, GenerateKeyOptions, KeyRecord } from './keys.js'

export type { B3dRoute, DriftReport, PrinterProblem, DaemonMetadata, ConfigTruthRecords } from './boundary.js'

export type { ParsedVersion } from './version.js'

export {
  parseSemanticVersion,
  compareReleases,
  compareSemanticVersions,
  isReleaseNewer,
  isDaemonVersionAtLeast,
  isNewerVersion,
  sameVersion,
} from './version.js'

export type { PackageBuild, VersionOrdering } from './offer.js'

export { isUpdateOffered, isUpgradeOffered } from './offer.js'

export {
  reportedVersionOrNull,
  declaredDaemonFloor,
  declaredJinniFloor,
  daemonMeetsFloor,
  jinniMeetsFloor,
} from './compat.js'

export { MISSING_SETTING_CODE, missingSettingBatchReason, batchReasonMissingSettings } from './missing-setting.js'

export type { RunasClass, DeclaredService } from './runas.js'

export {
  RUNAS_CLASSES,
  ROOT_RUNAS_CLASS,
  RUNAS_WHEN_UNDECLARED,
  declaredRunas,
  isRunasClass,
  unknownRunasDeclarations,
  declaresRoot,
  declaredRunasClasses,
  RUNAS_FLAG_PREFIX,
  runasFlag,
  unmappedRunasClasses,
} from './runas.js'

export { rootRunsPluginFiles } from './root-runs.js'

export type {
  RefusalKind,
  RefusalCode,
  RefusalParam,
  RefusalParamName,
  RefusalParamsOf,
  CodedRefusal,
  KnownRefusal,
} from './refusal.js'

export {
  REFUSAL_KIND,
  REFUSAL_KINDS,
  REFUSAL_PARAM_SHAPES,
  REFUSAL_CODE_PARAMS,
  REFUSAL_PREFIX,
  CODED_REFUSALS_HEADER,
  isRefusalCode,
  isKnownRefusal,
  codedRefusal,
  decodedRefusal,
} from './refusal.js'

export type { DeclaredSetting, PlainSettingValue } from './setting-fill.js'

export {
  isPlainSettingValue,
  settingAsText,
  untouchedSettingText,
  startingSettingText,
  isRequiredSetting,
} from './setting-fill.js'
