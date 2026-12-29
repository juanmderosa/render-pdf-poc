/** Types used by this isolated PDF proof of concept. */
export interface StructureBudget {
  customer: string;
  structure_type: string;
  material: string;
  width: number;
  length: number;
  height: number;
  enclousure_height: number[];
  color_side_sheet: boolean;
  color_roof_sheet: boolean;
  includes_gate: boolean;
  number_of_gates: number;
  gates_measurements: { width: number; height: number }[] | null;
  total: number;
  budget_markup: number;
  includes_taxes: boolean;
  includes_freight: boolean;
  details: string;
  estimatedDelivery: string;
  paymentMethods: string;
  address: { address: string } | null;
  created_at: string;
}

export type Company = Record<string, unknown>;

export interface PDFImage {
  src: string;
  title?: string;
  width?: number;
  height?: number;
  layout?: "half" | "landscape";
}