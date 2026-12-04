import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { linkDestination } from "@/lib/smartlink-links";

function buildVCard(tenant: {
  name: string;
  contactPhone: string | null;
  contactEmail: string | null;
  address: string | null;
}) {
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${tenant.name}`,
    `ORG:${tenant.name}`,
  ];
  if (tenant.contactPhone) lines.push(`TEL;TYPE=WORK,VOICE:${tenant.contactPhone}`);
  if (tenant.contactEmail) lines.push(`EMAIL:${tenant.contactEmail}`);
  if (tenant.address) lines.push(`ADR;TYPE=WORK:;;${tenant.address}`);
  lines.push("END:VCARD");
  return lines.join("\n");
}

// GET /api/smartlink-items/[id]/go — cuenta el clic y redirige. Poner
// esto en el href (en vez de la URL directa) es lo que permite contar
// clics sin necesitar JavaScript en la página pública.
export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const item = await db.smartLinkItem.findUnique({
    where: { id: params.id },
    include: { tenant: { select: { slug: true, name: true, contactPhone: true, contactEmail: true, address: true } } },
  });
  if (!item) return NextResponse.redirect(new URL("/", _req.url));

  await db.smartLinkItem.update({
    where: { id: item.id },
    data: { clickCount: { increment: 1 } },
  }).catch(() => {});

  if (item.type === "VCARD") {
    const vcard = buildVCard(item.tenant);
    return new NextResponse(vcard, {
      headers: {
        "Content-Type": "text/vcard; charset=utf-8",
        "Content-Disposition": `attachment; filename="${item.tenant.name.replace(/[^a-z0-9]+/gi, "-")}.vcf"`,
      },
    });
  }

  const destination = linkDestination(item.type, item.value);
  // Sin destino válido se vuelve a la página de enlaces. La ruta va relativa
  // para no depender del dominio interno del servidor.
  if (!destination) return new NextResponse(null, { status: 307, headers: { Location: `/link/${item.tenant.slug}` } });

  return NextResponse.redirect(destination);
}
