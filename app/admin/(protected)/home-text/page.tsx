import { requireAdmin } from "@/lib/admin-auth";
import { db } from "@/lib/db";
import HomeTextView from "./home-text-view";

export default async function AdminHomeTextPage() {
  await requireAdmin();
  const row = await db.appHomeText.findUnique({ where: { id: "home" } });
  return (
    <HomeTextView
      initial={{
        titleEs: row?.titleEs ?? "",
        subtitleEs: row?.subtitleEs ?? "",
        titleEn: row?.titleEn ?? "",
        subtitleEn: row?.subtitleEn ?? "",
      }}
    />
  );
}
