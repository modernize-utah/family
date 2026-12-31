import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/** Optional suffix and maiden name inputs shared by the member and profile forms. */
export function SuffixMaidenNameFields({
  idPrefix = "",
  suffix,
  maidenName,
  onSuffixChange,
  onMaidenNameChange,
}: {
  idPrefix?: string;
  suffix: string;
  maidenName: string;
  onSuffixChange: (value: string) => void;
  onMaidenNameChange: (value: string) => void;
}) {
  const suffixId = idPrefix ? `${idPrefix}Suffix` : "suffix";
  const maidenNameId = idPrefix ? `${idPrefix}MaidenName` : "maidenName";
  return (
    <div className="grid gap-3 md:grid-cols-2">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={suffixId}>Suffix</Label>
        <Input
          id={suffixId}
          value={suffix}
          maxLength={80}
          placeholder="Jr., III"
          onChange={(event) => onSuffixChange(event.target.value)}
        />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={maidenNameId}>Maiden name</Label>
        <Input
          id={maidenNameId}
          value={maidenName}
          maxLength={80}
          onChange={(event) => onMaidenNameChange(event.target.value)}
        />
      </div>
    </div>
  );
}
