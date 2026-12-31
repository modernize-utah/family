import { parseDefinition, type InfoDefinition } from "@/lib/member-info/dsl";
import work from "./work.json";
import school from "./school.json";
import sport from "./sport.json";
import privateLessons from "./private_lessons.json";
import insurance from "./insurance.json";
import performance from "./performance.json";
import healthcareProvider from "./healthcare_provider.json";
import medication from "./medication.json";
import bank from "./bank.json";
import curriculum from "./curriculum.json";
import healthCondition from "./health_condition.json";
import general from "./general.json";

/**
 * Built-in types, keyed by type. Each file lists that type's versions in order.
 * Released versions never change: append a new version to the file instead.
 */
const RAW_GLOBAL_TYPES: Record<string, unknown[]> = {
  work: work,
  school: school,
  sport: sport,
  private_lessons: privateLessons,
  insurance: insurance,
  performance: performance,
  healthcare_provider: healthcareProvider,
  medication: medication,
  bank: bank,
  curriculum: curriculum,
  health_condition: healthCondition,
  general: general,
};

export const GLOBAL_INFO_TYPES: ReadonlyMap<string, readonly InfoDefinition[]> = new Map(
  Object.entries(RAW_GLOBAL_TYPES).map(([key, versions]) => [key, versions.map(parseDefinition)]),
);

export function globalInfoType(key: string): readonly InfoDefinition[] | undefined {
  return GLOBAL_INFO_TYPES.get(key);
}
