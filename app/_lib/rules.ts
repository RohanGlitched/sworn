import "server-only";
import { VERIFIERS } from "@/lib/core/verifiers";

/** The version of every rule the examiner runs today, by rule code. */
export const CURRENT_RULE: Record<string, number> = Object.fromEntries(VERIFIERS.map((v) => [v.code, v.version]));
