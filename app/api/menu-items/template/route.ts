import { NextRequest, NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { requirePermission } from "@/lib/auth";
import { authRoute } from "@/lib/api-route";

// Textos de la plantilla en cada idioma. Los encabezados tienen que estar
// entre los que reconoce el importador (import/preview).
const TEMPLATES = {
  es: {
    sheet: "Menú",
    file: "plantilla-menu.xlsx",
    columns: [
      { header: "Categoría", key: "categoria", width: 20 },
      { header: "Nombre del plato", key: "nombre", width: 26 },
      { header: "Descripción", key: "descripcion", width: 34 },
      { header: "Descripción (inglés)", key: "descripcionEn", width: 34 },
      { header: "Precio", key: "precio", width: 10 },
      { header: "Destacado (Sí/No)", key: "destacado", width: 16 },
    ],
    rows: [
      {
        categoria: "Platos principales",
        nombre: "Hamburguesa clásica",
        descripcion: "Pan, carne, queso, lechuga y tomate",
        descripcionEn: "Bun, beef, cheese, lettuce and tomato",
        precio: 8.5,
        destacado: "No",
      },
      {
        categoria: "Postres",
        nombre: "Cheesecake",
        descripcion: "Con salsa de frutos rojos",
        descripcionEn: "With red berry sauce",
        precio: 5,
        destacado: "Sí",
      },
    ],
  },
  en: {
    sheet: "Menu",
    file: "menu-template.xlsx",
    columns: [
      { header: "Category", key: "categoria", width: 20 },
      { header: "Dish Name", key: "nombre", width: 26 },
      { header: "Description (English)", key: "descripcionEn", width: 34 },
      { header: "Description (Spanish)", key: "descripcion", width: 34 },
      { header: "Price", key: "precio", width: 10 },
      { header: "Featured (Yes/No)", key: "destacado", width: 18 },
    ],
    rows: [
      {
        categoria: "Main dishes",
        nombre: "Classic burger",
        descripcion: "Pan, carne, queso, lechuga y tomate",
        descripcionEn: "Bun, beef, cheese, lettuce and tomato",
        precio: 8.5,
        destacado: "No",
      },
      {
        categoria: "Desserts",
        nombre: "Cheesecake",
        descripcion: "Con salsa de frutos rojos",
        descripcionEn: "With red berry sauce",
        precio: 5,
        destacado: "Yes",
      },
    ],
  },
};

// GET /api/menu-items/template?lang=es|en — plantilla de Excel con las
// columnas correctas y un par de filas de ejemplo, lista para llenar. No trae
// fotos (esas se agregan plato por plato después, desde el dashboard —
// no hay forma práctica de meter una imagen en una celda de Excel).
export const GET = authRoute(async function GET(req: NextRequest) {
  await requirePermission("MENU");

  const template = TEMPLATES[req.nextUrl.searchParams.get("lang") === "en" ? "en" : "es"];
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(template.sheet);

  sheet.columns = template.columns;
  sheet.getRow(1).font = { bold: true };
  for (const row of template.rows) sheet.addRow(row);

  const buffer = await workbook.xlsx.writeBuffer();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return new NextResponse(buffer as any, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${template.file}"`,
    },
  });
});
