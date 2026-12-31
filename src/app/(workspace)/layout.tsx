import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import WorkspaceNav from "@/components/workspace/WorkspaceNav";

export default async function WorkspaceLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getSessionUser();
  if (!user) redirect("/login?from=/projects");

  return (
    <div className="min-h-screen">
      <WorkspaceNav name={user.name} email={user.email} role={user.role} />
      <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}
