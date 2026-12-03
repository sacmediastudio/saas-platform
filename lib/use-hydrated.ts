"use client";

import { useEffect, useState } from "react";

// false en el servidor y en el primer render del navegador; true después.
//
// Para las fechas: el servidor corre en UTC y el navegador en la hora del
// usuario, así que una fecha escrita durante el primer render puede salir
// distinta en cada lado (02:00 UTC del 2 es todavía el 1 en Aruba) y React
// descarta la página entera. Escribiéndola después de montar, aparece una
// sola vez y en la hora del navegador.
export function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    setHydrated(true);
  }, []);
  return hydrated;
}
