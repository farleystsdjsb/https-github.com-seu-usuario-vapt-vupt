// Geometria simulada da demonstração — região de São Paulo.
// Sem chave externa de mapas: distâncias usam haversine com fator de via.

export const ROAD_FACTOR = 1.35; // distâncias em linha reta viram "ruas"
export const AVG_SPEED_KMH = 24; // velocidade média simulada

export interface Place {
  id: string;
  label: string;
  region: string;
  lat: number;
  lng: number;
}

export const PLACES: Place[] = [
  { id: "paulista", label: "Av. Paulista, 1000", region: "Bela Vista", lat: -23.5615, lng: -46.6555 },
  { id: "faria", label: "Av. Faria Lima, 1500", region: "Faria Lima", lat: -23.5765, lng: -46.6845 },
  { id: "se", label: "Praça da Sé, 1", region: "Centro", lat: -23.5503, lng: -46.6339 },
  { id: "ibirapuera", label: "Parque Ibirapuera, portão 3", region: "Ibirapuera", lat: -23.5874, lng: -46.6576 },
  { id: "congonhas", label: "Aeroporto de Congonhas", region: "Congonhas", lat: -23.6267, lng: -46.6574 },
  { id: "mercado", label: "Mercado Municipal", region: "Centro", lat: -23.5417, lng: -46.6299 },
  { id: "pinheiros", label: "Mercado dos Pinheiros", region: "Pinheiros", lat: -23.5645, lng: -46.6887 },
  { id: "liberdade", label: "Viaduto do Chá", region: "Centro", lat: -23.5453, lng: -46.6379 },
];

export function placeById(id: string): Place | undefined {
  return PLACES.find((p) => p.id === id);
}

export function haversineKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const dLat = ((bLat - aLat) * Math.PI) / 180;
  const dLng = ((bLng - aLng) * Math.PI) / 180;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((aLat * Math.PI) / 180) * Math.cos((bLat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

export function roadKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  return haversineKm(aLat, aLng, bLat, bLng) * ROAD_FACTOR;
}

export function durationMin(km: number): number {
  return Math.max(3, Math.round((km / AVG_SPEED_KMH) * 60 + 2));
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function fmtBRL(n: number): string {
  return n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}