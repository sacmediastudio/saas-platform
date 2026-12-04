// Colores con nombre. Tailwind los toma de aquí (bg-brand, text-ink,
// text-danger-600…) y las gráficas, que necesitan el valor, también.
// Para cambiar un color en todo el panel, se cambia solo en este archivo.
import colors from "tailwindcss/colors";

export const palette = {
  // Marca
  brand: "#002D09", // verde oscuro: títulos, botones oscuros, bordes
  highlight: "#E7FF00", // amarillo lima: acción principal

  // Texto y fondos
  ink: "#343233", // texto secundario
  canvas: "#F5F5F5", // fondo de la página
  surface: { DEFAULT: "#F7F8F4", hover: "#EEEEEE" }, // cajas y campos

  // Estados
  danger: colors.red, // error, eliminar
  success: colors.green, // éxito y subidas en las estadísticas
  warning: colors.amber, // aviso, pendiente
  info: colors.blue, // en curso

  // Usos puntuales
  star: colors.amber[400], // estrellas de reseñas (no es un aviso)
  promo: { special: "#E5352B", offer: "#FF7A1A" }, // etiquetas de promociones
};

export const chartGrid = "#0000000F"; // líneas guía de las gráficas
