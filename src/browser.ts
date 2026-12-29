import { getStructureRenders } from "./structureRenders";
import { buildRemecoStructurePDF } from "./remecoPDF";

// Fictional values only. This is not a pricing API.
const budget = {
  customer: "Cliente de prueba", structure_type: "Galpón", material: "Hierro torsionado",
  width: 10, length: 20, height: 5, enclousure_height: [5, 5, 5, 5],
  color_side_sheet: false, color_roof_sheet: false, includes_gate: true,
  number_of_gates: 1, gates_measurements: [{ width: 4, height: 4 }],
  total: 10000, budget_markup: 0, includes_taxes: true, includes_freight: true,
  details: "Estructura: Material de prueba; Cerramiento: Chapa de prueba",
  estimatedDelivery: "A confirmar", paymentMethods: "A convenir",
  address: { address: "Localidad de prueba" }, created_at: "2026-12-01T12:00:00Z",
} as any;

(window as any).runPoc = async ({ mode = "optimized", extraPhotos = 0 }: { mode?: "optimized" | "original"; extraPhotos?: number } = {}) => {
  const start = performance.now();
  console.log('poc_stage images_started');
  const renders = await getStructureRenders(budget, 2, { soloFotos: true, serverTest: mode === "optimized", maxFotos: extraPhotos });
  if (!renders.principal?.src?.startsWith("data:image/") || renders.fotos.length !== extraPhotos ||
      renders.fotos.some((photo) => !photo.src.startsWith("data:image/"))) {
    throw new Error("Missing expected 3D images; PDF generation aborted");
  }
  console.log('poc_stage images_completed');
  const renderMs = Math.round(performance.now() - start);
  console.log('poc_stage pdf_started');
  const pdf = await buildRemecoStructurePDF(budget, {
    dollarQuote: 1000, ivaPercentage: 21, roofSlopes: 2, includeRenders: true, budgetNumber: 1,
  }, renders);
  console.log('poc_stage pdf_completed');
  if (pdf.getNumberOfPages() !== 2) throw new Error("Expected a two-page PDF");
  return { pdf: pdf.output("datauristring").split(",")[1], pages: pdf.getNumberOfPages(),
    photos: renders.fotos.length, renderMs, totalMs: Math.round(performance.now() - start) };
};
