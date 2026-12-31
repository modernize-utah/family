import { CreateFamilyForm } from "@/components/create-family-form";
import { SharedLink } from "@/components/member-info/shared-link";

export const instant = false;

export default function NewFamilyPage() {
  return (
    <>
      <SharedLink />
      <CreateFamilyForm />
    </>
  );
}
