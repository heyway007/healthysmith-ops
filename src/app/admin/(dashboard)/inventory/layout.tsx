import { getCurrentRoles } from "@/lib/current-role";
import { canAccess } from "@/lib/role";
import { AccessDenied } from "@/components/ui/access-denied";
import { SectionTabs } from "@/components/layout/section-tabs";

export default async function InventoryLayout({ children }: { children: React.ReactNode }) {
  const roles = await getCurrentRoles();
  const allowed = canAccess(roles, ["warehouse"]);

  return (
    <div className="text-slate-900">
      <h1 className="text-xl font-semibold sm:text-2xl">คลังสินค้า & ผลิต</h1>
      {allowed && (
        <div className="mt-4">
          <SectionTabs group="inventory" roles={roles} minimal />
        </div>
      )}
      <div className="mt-6">{allowed ? children : <AccessDenied moduleName="คลังสินค้า & ผลิต" />}</div>
    </div>
  );
}
