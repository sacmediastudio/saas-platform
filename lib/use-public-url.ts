"use client";

import { useEffect, useState } from "react";

// Enlace público completo (con dominio) para mostrar, copiar o poner en un QR.
// El servidor no conoce el dominio del navegador: si se leyera window durante
// el render, el HTML del servidor ("/menu/x") no coincidiría con el del
// cliente ("https://…/menu/x") y React descartaría la página entera. Por eso
// el primer render usa solo la ruta y el dominio se agrega después de montar.
export function usePublicUrl(path: string): string {
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  return `${origin}${path}`;
}
