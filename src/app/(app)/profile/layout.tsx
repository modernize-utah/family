import { ProfileShell } from "@/components/profile-shell";

export const instant = false;

export default function ProfileLayout({ children }: { children: React.ReactNode }) {
  return <ProfileShell>{children}</ProfileShell>;
}
