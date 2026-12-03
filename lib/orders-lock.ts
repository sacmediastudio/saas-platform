// Orders se desbloquea con Menú y Zertoo Eats activos. Esto dice qué
// falta y qué puede hacer al respecto quien está mirando, para no
// ofrecerle un enlace que después lo rebote.
export type OrdersLock =
  | "needsMenu"
  | "needsEats"
  // Staff sin permiso de Ajustes: no puede activar Eats.
  | "needsEatsAskOwner"
  // Prueba vencida: Ajustes está bloqueado hasta que se suscriba.
  | "needsEatsSubscribeFirst";

export function getOrdersLock({
  hasMenu,
  eatsActive,
  canEditSettings,
  trialExpired = false,
}: {
  hasMenu: boolean;
  eatsActive: boolean;
  canEditSettings: boolean;
  trialExpired?: boolean;
}): OrdersLock | null {
  if (!hasMenu) return "needsMenu";
  if (eatsActive) return null;
  if (!canEditSettings) return "needsEatsAskOwner";
  if (trialExpired) return "needsEatsSubscribeFirst";
  return "needsEats";
}
