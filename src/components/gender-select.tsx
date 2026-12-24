import { GENDERS, canonicalGender } from "@/server/family/person-fields";

export function GenderSelect({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <select
      id={id}
      className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
      value={canonicalGender(value) ?? ""}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">Select gender</option>
      {GENDERS.map((gender) => (
        <option key={gender} value={gender}>
          {gender}
        </option>
      ))}
    </select>
  );
}
