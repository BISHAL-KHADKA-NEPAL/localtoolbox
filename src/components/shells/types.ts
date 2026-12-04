/**
 * Shell types — RE-EXPORT ONLY.
 * Single definition lives in src/lib/registry.ts (ToolMeta is a discriminated
 * union on `shell`; shell configs are defined once there). Do NOT redefine
 * shell interfaces in this file.
 */

export type {
  ShellType,
  ToolStatus,
  ToolMeta,
  TextToolMeta,
  FileToolMeta,
  BatchToolMeta,
  GeneratorToolMeta,
  PagesToolMeta,
  TwoPaneToolMeta,
  ToolMetaFor,
  ToolDependencies,
  OptionDef,
  RangeOptionDef,
  SelectOptionDef,
  BooleanOptionDef,
  ColorOptionDef,
  TextOptionDef,
  FileOptionDef,
  TextShellConfig,
  FileShellConfig,
  BatchShellConfig,
  GeneratorShellConfig,
  PageShellConfig,
  TwoPaneSideConfig,
  TwoPaneShellConfig,
  ShellConfigMap,
  ShellConfig,
  ShellProps,
  ProcessFnFor,
  TextProcessFn,
  FileProcessFn,
  BatchProcessFn,
  GeneratorProcessFn,
  TwoPaneProcessFn,
  AnyProcessFn,
} from '@/lib/registry';